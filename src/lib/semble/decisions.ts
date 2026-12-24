/**
 * Clinician decisions made in Semble with the labels "Online: Approved" and
 * "Online: Declined" (see scripts/semble-labels.mjs).
 *
 * Two ways in, both ending in applyLabel():
 *   - handleLabelAdded: Semble's webhook (patient.label.added), instant once
 *     the webhook is registered for the deployed site
 *   - checkSembleDecisions: we ask Semble ourselves. Runs when a patient
 *     opens their account page and from /api/admin/semble/check-decisions
 *     (e.g. on a timer). Catches anything a webhook missed, and works on
 *     localhost, which Semble can't reach.
 *
 * Applying a label decides the patient's oldest waiting consultation, then
 * removes the label so it's ready for their next one.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { retryDecisionEmails } from "$/lib/consultations/notify-decision";
import {
  decideConsultation,
  consultationForSembleDecision,
  decisionForLabel,
} from "$/lib/consultations/decision";
import {
  getPatientLabels,
  removePatientLabel,
  type PatientLabel,
} from "./client";

async function applyLabel(patientId: string, label: PatientLabel) {
  const decision = decisionForLabel(label.text);
  if (!decision) return `ignored: "${label.text}" is not a decision label`;

  const consultationId = await consultationForSembleDecision(
    patientId,
    decision,
  );
  if (!consultationId) {
    // Left on the patient, so the clinic can see it did nothing.
    return `ignored: ${decision}, but this patient has no consultation it can apply to`;
  }

  const outcome = await decideConsultation(consultationId, decision, {
    source: "semble-label",
  });
  await removePatientLabel(patientId, label.id);

  return `${outcome.result}: consultation ${consultationId} ${decision}${
    outcome.refundReference ? `, refund ${outcome.refundReference}` : ""
  }`;
}

/** Webhook: one label was just added. */
export async function handleLabelAdded(identifiers: Record<string, string>) {
  const { patientId, labelId } = identifiers;
  if (!patientId || !labelId) return "ignored: no patientId or labelId";

  // The event only carries ids: read the label to see what it says.
  const labels = await getPatientLabels(patientId);
  const label = labels.find(
    (l) => l.id === labelId || l.referenceId === labelId,
  );
  if (!label) return "ignored: label no longer on the patient";

  return applyLabel(patientId, label);
}

/**
 * Ask Semble for decision labels on every patient with a consultation waiting
 * for a clinician, or approved in the last 30 days and not yet dispatched (a
 * clinician can still decline it). With `userId`, only that account's.
 */
export async function checkSembleDecisions({
  userId,
}: { userId?: string } = {}) {
  let query = getSupabaseAdmin()
    .from("consultations")
    .select("id, semble_syncs!inner(semble_patient_id, mode)")
    .or(
      `status.eq.submitted,and(status.eq.approved,updated_at.gte.${new Date(
        Date.now() - 30 * 86_400_000,
      ).toISOString()})`,
    )
    .eq("semble_syncs.mode", "live")
    .not("semble_syncs.semble_patient_id", "is", null)
    .limit(200);
  if (userId) query = query.eq("user_id", userId);

  const { data, error } = await query;
  if (error) throw new Error(`waiting consultations: ${error.message}`);

  const patientIds = new Set(
    (data ?? []).flatMap((row) => {
      const sync = Array.isArray(row.semble_syncs)
        ? row.semble_syncs[0]
        : row.semble_syncs;
      return sync?.semble_patient_id ? [sync.semble_patient_id as string] : [];
    }),
  );

  const results: { patientId: string; result: string }[] = [];
  for (const patientId of patientIds) {
    try {
      const labels = await getPatientLabels(patientId);
      // At most one decision per patient per run: each label decides one
      // consultation, and is then removed.
      const label = labels.find((l) => decisionForLabel(l.text));
      if (label)
        results.push({ patientId, result: await applyLabel(patientId, label) });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[semble decisions]", patientId, message);
      results.push({ patientId, result: `failed: ${message}` });
    }
  }
  // Decision emails that failed earlier (e.g. Semble was down).
  if (!userId)
    await retryDecisionEmails().catch((err) =>
      console.error("[semble decisions] email retry", err),
    );

  return { checked: patientIds.size, results };
}
