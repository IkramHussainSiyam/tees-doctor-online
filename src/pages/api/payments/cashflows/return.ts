/**
 * GET /api/payments/cashflows/return
 *
 * Where Cashflows sends the patient after the payment page, with
 * ?outcome=success|failed|cancelled&paymentjobref=...&paymentref=...
 *
 * The outcome in the URL is only a hint: the payment is checked with
 * Cashflows, then the patient goes back to their assessment, which opens at
 * the photo ID step if paid, or at the order step with a message if not.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { settlePayment, type PaymentState } from "$/lib/payments/settle";
import type { APIRoute } from "astro";

export const prerender = false;

export const GET: APIRoute = async ({ url, redirect }) => {
  const jobReference = url.searchParams.get("paymentjobref") ?? "";

  let state: PaymentState = "unknown";
  let consultationId: string | undefined;
  try {
    ({ state, consultationId } = await settlePayment(jobReference, {
      retries: url.searchParams.get("outcome") === "success" ? 3 : 0,
    }));
  } catch (error) {
    console.error("[cashflows.return]", jobReference, error);
    state = "pending";
  }

  if (!consultationId) {
    // Not one of ours, or the payment couldn't be found: their account
    // page lists every assessment, with a link to carry on.
    return redirect("/account", 303);
  }

  const { data: consultation } = await getSupabaseAdmin()
    .from("consultations")
    .select("treatment_slug, assessment_id")
    .eq("id", consultationId)
    .single();

  if (!consultation) return redirect("/account", 303);

  const target = new URL(
    `/treatments/${consultation.treatment_slug}/assessment/${consultation.assessment_id}`,
    url.origin,
  );
  target.searchParams.set("consultation", consultationId);
  if (state !== "paid") target.searchParams.set("payment", state);
  return redirect(target.pathname + target.search, 303);
};
