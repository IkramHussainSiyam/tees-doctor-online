/**
 * A clinician's decision on a submitted consultation.
 *
 *   approved  the payment is kept and the order goes ahead
 *   declined  the payment is refunded in full, automatically, and the patient
 *             is told treatment online isn't suitable
 *
 * How a decision arrives:
 *   - Semble: the clinician adds the label "Online: Approved" or
 *     "Online: Declined" to the patient (see scripts/semble-labels.mjs and
 *     /api/semble/webhook)
 *   - the team API /api/admin/consultations/decision, for testing and
 *     corrections
 *
 * A clinician can change their mind: an approved consultation can still be
 * declined (and refunded) until it is dispatched. A decline can't become an
 * approval, because the money has already gone back.
 *
 * Safe to run twice: a decided consultation is left as it is, and Cashflows
 * refuses to refund a payment twice.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { refundPayment } from "$/lib/payments/cashflows";
import { notifyDecision } from "./notify-decision";

export type Decision = "approved" | "declined";
export type DecisionSource = "semble-label" | "admin";

/** Semble label titles. Must match scripts/semble-labels.mjs. */
export const DECISION_LABELS: Record<string, Decision> = {
  "online: approved": "approved",
  "online: declined": "declined",
};

export const decisionForLabel = (text: string | null | undefined) =>
  DECISION_LABELS[(text ?? "").trim().toLowerCase()];

export class DecisionError extends Error {}

/** Which statuses each decision can be made from. */
const DECIDABLE_FROM: Record<Decision, string[]> = {
  approved: ["submitted"],
  declined: ["submitted", "approved"],
};

export async function decideConsultation(
  consultationId: string,
  decision: Decision,
  { source, note }: { source: DecisionSource; note?: string },
) {
  const db = getSupabaseAdmin();
  const { data: consultation } = await db
    .from("consultations")
    .select("id, reference, status, orders(*)")
    .eq("id", consultationId)
    .maybeSingle();

  if (!consultation) throw new DecisionError("Consultation not found");
  const from = DECIDABLE_FROM[decision];
  if (
    consultation.status === decision ||
    (["approved", "declined", "dispatched"].includes(consultation.status) &&
      !from.includes(consultation.status))
  ) {
    return {
      result: "unchanged" as const,
      status: consultation.status as string,
    };
  }
  if (!from.includes(consultation.status)) {
    throw new DecisionError(
      `${consultation.reference} is ${consultation.status}: only submitted consultations can be decided`,
    );
  }

  const order = Array.isArray(consultation.orders)
    ? consultation.orders[0]
    : consultation.orders;
  let refundReference: string | null = null;

  // Declined: give the money back first. If the refund fails, nothing else
  // changes, so the decision can simply be applied again.
  if (decision === "declined" && order?.payment_status === "paid") {
    if (!order.payment_job_reference || !order.payment_reference) {
      throw new DecisionError(
        `${consultation.reference}: no Cashflows payment to refund`,
      );
    }
    const refund = await refundPayment({
      jobReference: order.payment_job_reference,
      paymentReference: order.payment_reference,
      amountPence: order.total_pence,
    });
    refundReference = refund.refundReference;
    const { error } = await db
      .from("orders")
      .update({
        payment_status: "refunded",
        refund_reference: refundReference,
        refunded_at: new Date().toISOString(),
      })
      .eq("id", order.id);
    if (error)
      throw new DecisionError(
        `Refunded, but could not save it: ${error.message}`,
      );
  }

  const now = new Date().toISOString();
  const { data: updated, error } = await db
    .from("consultations")
    .update({
      status: decision,
      decided_at: now,
      decision_source: source,
      decision_note: note?.trim() || null,
      updated_at: now,
    })
    .eq("id", consultation.id)
    .eq("status", consultation.status) // someone else may have decided meanwhile
    .select("id");
  if (error) throw new DecisionError(error.message);

  const result = updated?.length
    ? ("decided" as const)
    : ("unchanged" as const);

  // Tell the patient (email through Semble) and log it in Semble. Never
  // undoes the decision: a failed email is saved and retried.
  if (result === "decided") {
    await notifyDecision(consultation.id).catch((err) =>
      console.error("[decision] notify", consultation.reference, err),
    );
  }

  return { result, status: decision as string, refundReference };
}

/**
 * The consultation a Semble label is about. Labels belong to the patient, not
 * a consultation, so:
 *   - either label decides their oldest consultation still with a clinician
 *     (with two waiting, the clinician decides them oldest first)
 *   - with none waiting, "Online: Declined" reverses their latest approval,
 *     if it hasn't been dispatched
 */
export async function consultationForSembleDecision(
  semblePatientId: string,
  decision: Decision,
) {
  const { data, error } = await getSupabaseAdmin()
    .from("semble_syncs")
    .select("consultation_id, consultations!inner(id, status, created_at)")
    .eq("semble_patient_id", semblePatientId)
    .eq("mode", "live")
    .in("consultations.status", DECIDABLE_FROM[decision]);
  if (error) throw new DecisionError(error.message);

  const rows = (data ?? []) as unknown as {
    consultation_id: string;
    consultations: { status: string; created_at: string };
  }[];
  const byAge = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    a.consultations.created_at.localeCompare(b.consultations.created_at);

  const waiting = rows
    .filter((r) => r.consultations.status === "submitted")
    .sort(byAge);
  if (waiting[0]) return waiting[0].consultation_id;
  const approved = rows
    .filter((r) => r.consultations.status === "approved")
    .sort(byAge);
  return approved.at(-1)?.consultation_id ?? null;
}
