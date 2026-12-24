/**
 * Sends a submitted consultation to Semble, so clinicians see it on the
 * patient's Consultations tab.
 *
 * SEMBLE_SYNC_MODE in .env decides what happens:
 *   off      nothing is sent
 *   dry-run  the payload is built and saved in Supabase (semble_syncs), and
 *            nothing is sent. Safe to use with a live Semble token.
 *   live     the patient, records and photo ID are written to Semble
 *
 * Every attempt is logged in semble_syncs, so a failure is never silent and
 * can be retried with syncConsultation(id) again.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import type { AnswerSnapshot, Flag } from "$/lib/assessment/engine";
import { SEMBLE_MARK_TEST_PATIENTS, SEMBLE_SYNC_MODE } from "astro:env/server";
import {
  createFreeTextRecord,
  createPatient,
  searchPatients,
  uploadPatientDocument,
  type FreeTextRecord,
  type NewPatient,
} from "./client";

type IdentityDocument = { kind: string; path: string; name: string };

export type SemblePayload = {
  patient: NewPatient;
  records: FreeTextRecord[];
  documents: IdentityDocument[];
};

const formatPence = (pence: number) => `£${(pence / 100).toFixed(2)}`;

async function loadConsultation(consultationId: string) {
  const db = getSupabaseAdmin();

  const { data: consultation, error } = await db
    .from("consultations")
    .select("*, orders(*)")
    .eq("id", consultationId)
    .single();
  if (error || !consultation) {
    throw new Error(`Consultation ${consultationId} not found`);
  }

  const { data: profile } = await db
    .from("profiles")
    .select("*")
    .eq("id", consultation.user_id)
    .single();
  if (!profile) throw new Error("Patient profile not found");

  const { data: auth } = await db.auth.admin.getUserById(consultation.user_id);
  const email = auth.user?.email;
  if (!email) throw new Error("Patient email not found");

  const order = Array.isArray(consultation.orders)
    ? consultation.orders[0]
    : consultation.orders;
  if (!order) throw new Error("Order not found");

  // Photo ID not asked for again: the consultation where it was checked.
  let reusedFrom: { reference: string; checkedAt: string } | null = null;
  if (consultation.identity_reused_from) {
    const { data } = await db
      .from("consultations")
      .select("reference, decided_at, updated_at")
      .eq("id", consultation.identity_reused_from)
      .maybeSingle();
    if (data) {
      reusedFrom = {
        reference: data.reference,
        checkedAt: data.decided_at ?? data.updated_at,
      };
    }
  }

  return { consultation, profile, order, email, reusedFrom };
}

const londonDate = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London" });

export async function buildPayload(
  consultationId: string,
): Promise<SemblePayload> {
  const { consultation, profile, order, email, reusedFrom } =
    await loadConsultation(consultationId);

  const snapshot = consultation.answers.snapshot as AnswerSnapshot[];
  const flags = consultation.flags as Flag[];
  const documents = consultation.identity_documents as IdentityDocument[];
  const address = order.delivery_address as {
    line1: string;
    line2?: string;
    city: string;
    postcode: string;
  };

  const summary = [
    `Reference: ${consultation.reference}`,
    `Assessment: ${consultation.assessment_title}`,
    `Submitted online: ${londonDate(consultation.created_at)}`,
    consultation.patient_declared_at
      ? `Patient declaration: confirmed they are ordering for themselves and their answers are true and complete (${londonDate(consultation.patient_declared_at)})`
      : "Patient declaration: not recorded",
    flags.length === 0
      ? "Flagged for review: none"
      : `Flagged for review:\n${flags.map((f) => `- ${f.note}`).join("\n")}`,
  ].join("\n");

  const records: FreeTextRecord[] = [
    {
      sectionTitle: "Online assessment",
      question: "Summary",
      answer: summary,
    },
    ...snapshot.map((item) => ({
      sectionTitle: item.section,
      question: item.question,
      answer: item.details
        ? `${item.answer}\nDetails: ${item.details}`
        : item.answer || "(no answer)",
    })),
    {
      sectionTitle: "Order",
      question: "Order and payment",
      answer: [
        `${order.product_name}: ${formatPence(order.product_price_pence)}`,
        `Delivery (${order.delivery_method}): ${formatPence(order.delivery_price_pence)}`,
        `Total paid: ${formatPence(order.total_pence)}`,
        order.payment_job_reference
          ? `Payment: Cashflows, payment job ${order.payment_job_reference} (payment ${order.payment_reference ?? "-"})`
          : `Payment: ${order.payment_provider}, ref ${order.payment_reference ?? "-"}`,
        `Deliver to: ${[address.line1, address.line2, address.city, address.postcode].filter(Boolean).join(", ")}`,
      ].join("\n"),
    },
    {
      sectionTitle: "Clinician decision",
      question: "How to record your decision",
      answer: [
        `Requested: ${order.product_name}`,
        'Approve: add the label "Online: Approved" to this patient. The payment is kept and the order goes ahead.',
        'Decline: add the label "Online: Declined". The patient is refunded in full automatically and told treatment online is not suitable.',
        "The website removes the label once it has applied the decision. If the patient has more than one consultation waiting, decide the oldest first.",
      ].join("\n"),
    },
    {
      sectionTitle: "Identity check",
      question: "Photo ID",
      answer:
        documents.length > 0
          ? `Uploaded: ${documents.map((d) => d.name).join(", ")}. See Documents.`
          : reusedFrom
            ? `Not asked for again: photo ID was checked and approved on ${reusedFrom.reference} (${londonDate(reusedFrom.checkedAt)}). See that consultation's documents. The patient's name and date of birth can't be changed online since then.`
            : "Not uploaded",
    },
  ];

  return {
    patient: {
      first: profile.first_name,
      last: profile.last_name,
      email,
      dob: profile.dob,
      phoneNumber: profile.phone,
      address: [address.line1, address.line2].filter(Boolean).join(", "),
      city: address.city,
      postcode: address.postcode,
    },
    records,
    documents,
  };
}

/** Finds the patient in Semble by email and date of birth, or creates them. */
async function findOrCreatePatient(patient: NewPatient) {
  const matches = await searchPatients(patient.email);
  const existing = matches.find(
    (p) =>
      p.email?.toLowerCase() === patient.email.toLowerCase() &&
      p.dob?.slice(0, 10) === patient.dob,
  );
  if (existing) return existing.id;

  const created = await createPatient(patient);
  return created.id;
}

export async function syncConsultation(consultationId: string) {
  if (SEMBLE_SYNC_MODE === "off") return { status: "skipped" as const };

  const db = getSupabaseAdmin();
  const { data: previous } = await db
    .from("semble_syncs")
    .select("*")
    .eq("consultation_id", consultationId)
    .maybeSingle();

  let mode: "dry-run" | "live" = "dry-run";
  let payload: SemblePayload | undefined;
  let patientId: string | undefined = previous?.semble_patient_id ?? undefined;

  const log = async (fields: Record<string, unknown>) => {
    const { error } = await db.from("semble_syncs").upsert({
      consultation_id: consultationId,
      mode,
      attempts: (previous?.attempts ?? 0) + 1,
      updated_at: new Date().toISOString(),
      ...fields,
    });
    if (error) console.error(`[semble] could not log sync: ${error.message}`);
  };

  try {
    payload = await buildPayload(consultationId);
    mode = SEMBLE_SYNC_MODE === "live" ? "live" : "dry-run";

    if (previous?.status === "success" && previous.mode === mode) {
      return { status: "success" as const, mode };
    }

    // Testing on the live account: make test patients impossible to miss.
    if (mode === "live" && SEMBLE_MARK_TEST_PATIENTS) {
      payload.patient.first = `TEST ${payload.patient.first}`;
    }

    if (mode === "dry-run") {
      await log({ status: "success", payload, last_error: null });
      return { status: "success" as const, mode };
    }

    patientId ??= await findOrCreatePatient(payload.patient);

    // Save the patient id straight away, so a retry doesn't create a
    // second patient if a later step fails.
    await log({ status: "pending", semble_patient_id: patientId, payload });

    const { data: consultation } = await db
      .from("consultations")
      .select("user_id")
      .eq("id", consultationId)
      .single();
    if (consultation) {
      await db
        .from("profiles")
        .update({ semble_patient_id: patientId })
        .eq("id", consultation.user_id); // current logged in user
    }

    let sembleConsultationId: string | undefined;
    for (const record of payload.records) {
      const created = await createFreeTextRecord(
        patientId,
        record,
        sembleConsultationId,
      );
      sembleConsultationId ??= created.consultationId ?? undefined;
    }

    for (const document of payload.documents) {
      const { data: file, error } = await db.storage
        .from("identity-documents")
        .download(document.path);
      if (error || !file) throw new Error(`Could not read ${document.path}`);
      await uploadPatientDocument(patientId, document.name, file);
    }

    await log({
      status: "success",
      semble_patient_id: patientId,
      semble_consultation_id: sembleConsultationId ?? null,
      payload,
      last_error: null,
    });
    return { status: "success" as const, mode };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[semble] sync failed for ${consultationId}: ${message}`);
    await log({
      status: "failed",
      semble_patient_id: patientId ?? null,
      payload: payload ?? null,
      last_error: message,
    });
    return { status: "failed" as const, mode, error: message };
  }
}
