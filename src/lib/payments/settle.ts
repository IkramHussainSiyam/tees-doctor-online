/**
 * Turn a Cashflows payment job into an order, once Cashflows confirms it.
 *
 * Called from three places, in any order and any number of times:
 *  - the patient coming back from the payment page (/api/payments/cashflows/return)
 *  - Cashflows' notification (/api/payments/cashflows/notify)
 *  - the next "Pay" click, before starting another attempt
 *
 * Nothing the browser or the notification says is trusted: the status is
 * always read from Cashflows' API. Safe to run twice: the order is unique
 * per consultation and per payment job.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { reusableIdentity } from "$/lib/consultations/returning";
import { syncConsultation } from "$/lib/semble/sync";
import { getEntry } from "astro:content";
import { getPaymentJob, toAmount } from "./cashflows";

export type PaymentState =
  "paid" | "pending" | "failed" | "cancelled" | "duplicate" | "unknown";

type Attempt = {
  job_reference: string;
  consultation_id: string;
  user_id: string;
  amount_pence: number;
  order_details: Record<string, unknown>;
  status: PaymentState;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function stateFor(providerStatus: string): PaymentState {
  switch (providerStatus.toLowerCase()) {
    case "paid":
      return "paid";
    case "pending":
      return "pending";
    case "cancelled":
    case "canceled":
      return "cancelled";
    default:
      return "failed";
  }
}

/** The patient's checked photo ID, if this consultation can use it. */
async function identityToReuse(consultationId: string, userId: string) {
  try {
    const { data } = await getSupabaseAdmin()
      .from("consultations")
      .select("assessment_id")
      .eq("id", consultationId)
      .single();
    const assessment =
      data && (await getEntry("assessments", data.assessment_id));
    return await reusableIdentity(userId, {
      requireIdEveryTime: assessment?.data.requireIdEveryTime ?? true,
    });
  } catch (err) {
    // Can't tell: ask for photo ID, which is always safe.
    console.error("[payments] identity check", consultationId, err);
    return null;
  }
}

export async function settlePayment(
  jobReference: string,
  // Just back from the payment page: Cashflows may need a moment to record
  // the result, so ask again a few times before calling it pending.
  { retries = 0 }: { retries?: number } = {},
): Promise<{ state: PaymentState; consultationId?: string }> {
  const db = getSupabaseAdmin();

  const { data: attempt, error } = await db
    .from("payment_attempts")
    .select(
      "job_reference, consultation_id, user_id, amount_pence, order_details, status",
    )
    .eq("job_reference", jobReference)
    .maybeSingle<Attempt>();

  if (error) throw new Error(`payment_attempts: ${error.message}`);
  if (!attempt) return { state: "unknown" };

  const consultationId = attempt.consultation_id;
  if (attempt.status === "paid" || attempt.status === "duplicate") {
    return { state: attempt.status, consultationId };
  }

  // A job can hold several payments (the patient may retry on Cashflows'
  // page). The job itself stays "Pending" after a failed card, so its
  // latest payment says what happened.
  const read = async () => {
    const job = await getPaymentJob(jobReference);
    const latest = job.payments.at(-1);
    const paidPayment = job.payments.find((p) => stateFor(p.status) === "paid");
    const state: PaymentState = paidPayment
      ? "paid"
      : stateFor(latest?.status ?? job.paymentStatus);
    return { job, paidPayment, latest, state };
  };

  let { job, paidPayment, latest, state } = await read();
  for (let i = 0; i < retries && state === "pending"; i++) {
    await sleep(1500);
    ({ job, paidPayment, latest, state } = await read());
  }

  // We set the amount ourselves, but check what Cashflows actually holds.
  if (
    state === "paid" &&
    (job.currency !== "GBP" ||
      job.amountToCollect !== toAmount(attempt.amount_pence))
  ) {
    console.error("[payments] amount mismatch", {
      jobReference,
      expected: toAmount(attempt.amount_pence),
      got: `${job.currency} ${job.amountToCollect}`,
    });
    state = "failed";
  }

  const now = new Date().toISOString();

  if (state === "paid") {
    const { error: orderError } = await db.from("orders").insert({
      ...attempt.order_details,
      consultation_id: consultationId,
      user_id: attempt.user_id,
      payment_provider: "cashflows",
      payment_job_reference: jobReference,
      payment_reference: paidPayment?.reference ?? null,
      payment_status: "paid",
      paid_at: now,
    });

    if (orderError?.code === "23505") {
      // Already an order for this consultation: this run lost a race with
      // another settle of the same job (fine), or the patient paid twice.
      const { data: existing } = await db
        .from("orders")
        .select("payment_job_reference")
        .eq("consultation_id", consultationId)
        .maybeSingle();
      if (existing?.payment_job_reference !== jobReference) {
        state = "duplicate";
        console.error(
          `[payments] DUPLICATE payment: job ${jobReference} paid for consultation ` +
            `${consultationId}, which was already paid. Refund it in the Cashflows portal.`,
        );
      }
    } else if (orderError) {
      throw new Error(`orders: ${orderError.message}`);
    }

    if (state === "paid") {
      // Photo ID a clinician has already accepted: don't ask again, send
      // the consultation straight to the clinician.
      const reused = await identityToReuse(consultationId, attempt.user_id);

      const { data: moved } = await db
        .from("consultations")
        .update({
          status: reused ? "submitted" : "awaiting_identity",
          identity_reused_from: reused?.consultationId ?? null,
          // What was paid for, if they changed it at checkout.
          ...(attempt.order_details.product_option_id
            ? { product_option_id: attempt.order_details.product_option_id }
            : {}),
          updated_at: now,
        })
        .eq("id", consultationId)
        .eq("status", "awaiting_payment")
        .select("id");

      // Only the run that moved it sends it. A failed sync is logged in
      // semble_syncs and can be retried (/api/semble/resync).
      if (reused && moved?.length) {
        await syncConsultation(consultationId).catch((err) =>
          console.error("[payments] semble sync", consultationId, err),
        );
      }
    }
  }

  await db
    .from("payment_attempts")
    .update({
      status: state,
      provider_status: (paidPayment ?? latest)?.status ?? job.paymentStatus,
      payment_reference: (paidPayment ?? latest)?.reference ?? null,
      updated_at: now,
    })
    .eq("job_reference", jobReference)
    .in("status", ["pending", "failed", "cancelled"]);

  return { state, consultationId };
}

/** Re-check every unpaid attempt of a consultation; true if any was paid. */
export async function settleOpenAttempts(consultationId: string) {
  const { data } = await getSupabaseAdmin()
    .from("payment_attempts")
    .select("job_reference")
    .eq("consultation_id", consultationId)
    // A failed or cancelled attempt can still be paid: Cashflows' page has
    // a Retry button.
    .in("status", ["pending", "failed", "cancelled"]);

  let paid = false;
  for (const { job_reference } of data ?? []) {
    try {
      const { state } = await settlePayment(job_reference);
      if (state === "paid") paid = true;
    } catch (error) {
      console.error("[payments] settle", job_reference, error);
    }
  }
  return paid;
}
