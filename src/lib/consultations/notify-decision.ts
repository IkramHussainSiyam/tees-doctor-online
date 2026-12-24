/**
 * Tells the patient about a clinician's decision, and records it in Semble.
 *
 *   - an email through Semble (sendEmail), from the practice's Semble sender
 *   - a "Clinician decision" record in the consultation's Semble record, so
 *     the history stays visible after the label is removed
 *
 * Once per decision: `decision_notified_status` holds the decision the patient
 * was last told about, so an approval reversed by a decline sends both, and a
 * re-run sends nothing. A failed email never undoes the decision: it's saved
 * in `decision_notify_error` and retried by checkSembleDecisions.
 *
 * No medicine names in emails: they're often read on lock screens and in
 * shared inboxes. The details are on the patient's account page.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { createFreeTextRecord, sendPatientEmail } from "$/lib/semble/client";
import { SITE_URL } from "astro:env/server";

const formatPence = (pence: number) => `£${(pence / 100).toFixed(2)}`;
const londonDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London" });

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

type Email = { subject: string; paragraphs: string[] };

function emailFor(c: {
  reference: string;
  status: "approved" | "declined";
  firstName: string;
  note: string | null;
  totalPence: number | null;
  refunded: boolean;
}): Email {
  const greeting = `Dear ${c.firstName},`;
  const account = SITE_URL
    ? `You can see the details any time in your account: ${new URL("/account", SITE_URL).href}`
    : "You can see the details any time in your Tees Online Doctor account.";

  if (c.status === "approved") {
    return {
      subject: `Your treatment has been approved (${c.reference})`,
      paragraphs: [
        greeting,
        `Good news: our clinician has reviewed your online consultation ${c.reference} and approved your treatment.`,
        c.totalPence !== null
          ? `Your payment of ${formatPence(c.totalPence)} is confirmed. Your order is now being prepared, and we'll let you know when it's on its way.`
          : "Your order is now being prepared, and we'll let you know when it's on its way.",
        account,
        "Tees Online Doctor",
      ],
    };
  }

  return {
    subject: `An update on your consultation (${c.reference})`,
    paragraphs: [
      greeting,
      `Our clinician has reviewed your online consultation ${c.reference} and decided that this treatment isn't suitable for you online.`,
      ...(c.note ? [`Their note: ${c.note}`] : []),
      c.refunded && c.totalPence !== null
        ? `We've refunded your payment of ${formatPence(c.totalPence)} in full. It can take 3 to 5 working days to reach your account.`
        : "Any payment you made will be refunded in full.",
      "Please speak to your GP, or call NHS 111 for advice. In an emergency, call 999.",
      account,
      "Tees Online Doctor",
    ],
  };
}

const toHtml = (email: Email) =>
  email.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("");

/** Labels are per patient: say which of their consultations still wait. */
async function stillWaiting(semblePatientId: string) {
  const { data } = await getSupabaseAdmin()
    .from("semble_syncs")
    .select("consultations!inner(reference, status, created_at)")
    .eq("semble_patient_id", semblePatientId)
    .eq("mode", "live")
    .eq("consultations.status", "submitted");
  const refs = (
    (data ?? []) as unknown as {
      consultations: { reference: string; created_at: string };
    }[]
  )
    .map((r) => r.consultations)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((c) => c.reference);
  return refs.length
    ? `Still waiting for a decision: ${refs.join(", ")}. The next label decides ${refs[0]}.`
    : null;
}

export async function notifyDecision(consultationId: string) {
  const db = getSupabaseAdmin();
  const { data: c, error } = await db
    .from("consultations")
    .select(
      "id, reference, status, decision_note, decision_source, decided_at, decision_notified_status, user_id, orders(total_pence, payment_status, refund_reference), semble_syncs(mode, semble_patient_id, semble_consultation_id)",
    )
    .eq("id", consultationId)
    .single();
  if (error || !c) throw new Error(`consultation ${consultationId} not found`);

  if (c.status !== "approved" && c.status !== "declined")
    return "skipped: not decided";
  if (c.decision_notified_status === c.status) return "skipped: already told";

  const one = <T>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v) ?? null;
  const order = one(c.orders);
  const sync = one(c.semble_syncs);
  if (sync?.mode !== "live" || !sync.semble_patient_id) {
    // Never reached Semble (dry-run): nothing to email through.
    return "skipped: not in Semble";
  }

  const { data: profile } = await db
    .from("profiles")
    .select("first_name")
    .eq("id", c.user_id)
    .maybeSingle();

  const email = emailFor({
    reference: c.reference,
    status: c.status,
    firstName: profile?.first_name ?? "patient",
    note: c.decision_note,
    totalPence: order?.total_pence ?? null,
    refunded: order?.payment_status === "refunded",
  });

  try {
    await sendPatientEmail(
      sync.semble_patient_id,
      email.subject,
      toHtml(email),
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db
      .from("consultations")
      .update({ decision_notify_error: message })
      .eq("id", c.id);
    console.error("[decision email]", c.reference, message);
    return `email failed: ${message}`;
  }

  await db
    .from("consultations")
    .update({
      decision_notified_status: c.status,
      decision_notified_at: new Date().toISOString(),
      decision_notify_error: null,
    })
    .eq("id", c.id);

  // History for the clinic, in the same Semble consultation as the answers.
  // Best effort: the patient has already been told.
  const how =
    c.decision_source === "semble-label"
      ? `the label "Online: ${c.status === "approved" ? "Approved" : "Declined"}"`
      : "the team admin tool";
  const lines = [
    `${c.reference}: ${c.status === "approved" ? "Approved" : "Declined"} via ${how}, ${londonDate(c.decided_at ?? new Date().toISOString())}.`,
    c.status === "declined" && order?.refund_reference
      ? `Refunded ${formatPence(order.total_pence)} in full (Cashflows refund ${order.refund_reference}).`
      : null,
    c.decision_note ? `Note: ${c.decision_note}` : null,
    `Patient emailed: "${email.subject}".`,
    await stillWaiting(sync.semble_patient_id),
  ].filter(Boolean);
  await createFreeTextRecord(
    sync.semble_patient_id,
    {
      sectionTitle: "Clinician decision",
      question: "Decision",
      answer: lines.join("\n"),
    },
    sync.semble_consultation_id ?? undefined,
  ).catch((err) => console.error("[decision record]", c.reference, err));

  return "emailed";
}

/** Retries decision emails that failed in the last 7 days. */
export async function retryDecisionEmails() {
  const { data } = await getSupabaseAdmin()
    .from("consultations")
    .select("id, status, decision_notified_status")
    .in("status", ["approved", "declined"])
    .not("decision_notify_error", "is", null)
    .gte("decided_at", new Date(Date.now() - 7 * 86_400_000).toISOString())
    .limit(100);
  const pending = (data ?? []).filter(
    (c) => c.decision_notified_status !== c.status,
  );
  const results = [];
  for (const c of pending) {
    results.push({
      consultationId: c.id,
      result: await notifyDecision(c.id).catch((e) => `failed: ${e}`),
    });
  }
  return results;
}
