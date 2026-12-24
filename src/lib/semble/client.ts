/**
 * A small GraphQL client for Semble. Server only: the token gives access to
 * the whole practice, so it must never reach the browser.
 *
 * Docs: https://docs.semble.io
 */
import { SEMBLE_API_TOKEN, SEMBLE_API_URL } from "astro:env/server";

export class SembleError extends Error {}

export async function sembleRequest<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  if (!SEMBLE_API_TOKEN) {
    throw new SembleError("SEMBLE_API_TOKEN is missing from .env");
  }

  const response = await fetch(SEMBLE_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-token": SEMBLE_API_TOKEN,
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new SembleError(`Semble returned HTTP ${response.status}`);
  }

  const json = (await response.json()) as {
    data?: T;
    errors?: { message: string }[];
  };

  if (json.errors?.length) {
    throw new SembleError(json.errors.map((e) => e.message).join("; "));
  }
  if (!json.data) {
    throw new SembleError("Semble returned no data");
  }

  return json.data;
}

/** Semble mutations return `{ data, error }`: turn `error` into an exception. */
export function unwrap<T>(
  payload: { data: T | null; error: string | null } | null,
  what: string,
): T {
  if (!payload || payload.error || !payload.data) {
    throw new SembleError(`${what} failed: ${payload?.error ?? "no data"}`);
  }
  return payload.data;
}

// ---------------------------------------------------------------------------
// Patients
// ---------------------------------------------------------------------------

type SemblePatient = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  dob: string | null;
};

export async function searchPatients(search: string) {
  const data = await sembleRequest<{
    patients: { data: SemblePatient[] };
  }>(
    `query SearchPatients($search: String) {
      patients(search: $search) {
        data { id firstName lastName email dob }
      }
    }`,
    { search },
  );
  return data.patients.data;
}

export type NewPatient = {
  first: string;
  last: string;
  email: string;
  dob: string; // YYYY-MM-DD
  phoneNumber: string;
  address: string;
  city: string;
  postcode: string;
};

export async function createPatient(patient: NewPatient) {
  const data = await sembleRequest<{
    createPatient: { data: { id: string } | null; error: string | null };
  }>(
    `mutation CreatePatient($patientData: CreatePatientDataInput) {
      createPatient(patientData: $patientData) {
        data { id }
        error
      }
    }`,
    {
      patientData: {
        ...patient,
        country: "GB", // ISO 3166 code: Semble allows 2 characters
        phoneType: "Mobile",
        labels: [],
      },
    },
  );
  return unwrap(data.createPatient, "createPatient");
}

// ---------------------------------------------------------------------------
// Consultation records (what clinicians see in the Consultations tab)
// ---------------------------------------------------------------------------

export type FreeTextRecord = {
  sectionTitle: string;
  question: string;
  answer: string;
};

/**
 * Semble stores one question and answer per record. The first record starts
 * a consultation; the rest pass its consultationId to join it.
 */
export async function createFreeTextRecord(
  patientId: string,
  record: FreeTextRecord,
  consultationId?: string,
) {
  const data = await sembleRequest<{
    createFreeTextRecord: {
      data: { id: string; consultationId: string | null } | null;
      error: string | null;
    };
  }>(
    `mutation CreateFreeTextRecord($recordData: CreateFreeTextRecordDataInput!) {
      createFreeTextRecord(recordData: $recordData) {
        data { id consultationId }
        error
      }
    }`,
    { recordData: { patientId, consultationId, ...record } },
  );
  return unwrap(data.createFreeTextRecord, "createFreeTextRecord");
}

// ---------------------------------------------------------------------------
// Documents (photo ID)
// ---------------------------------------------------------------------------

/** Creates the document in Semble, then uploads the file to its upload URL. */
export async function uploadPatientDocument(
  patientId: string,
  name: string,
  file: Blob,
) {
  const data = await sembleRequest<{
    createPatientDocument: {
      data: { id: string; uploadUrl: string | null } | null;
      error: string | null;
    };
  }>(
    `mutation CreatePatientDocument($patient: ID!, $name: String!, $type: String!) {
      createPatientDocument(patient: $patient, name: $name, type: $type) {
        data { id uploadUrl }
        error
      }
    }`,
    { patient: patientId, name, type: file.type },
  );

  const document = unwrap(data.createPatientDocument, "createPatientDocument");
  if (!document.uploadUrl) {
    throw new SembleError("createPatientDocument returned no upload URL");
  }

  const upload = await fetch(document.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
    signal: AbortSignal.timeout(60_000),
  });
  if (!upload.ok) {
    throw new SembleError(`Document upload returned HTTP ${upload.status}`);
  }

  return document.id;
}

// ---------------------------------------------------------------------------
// Patient labels (the clinician's decision, see lib/consultations/decision.ts)
// ---------------------------------------------------------------------------

/** A label on a patient: `id` is this patient's copy, `referenceId` the label. */
export type PatientLabel = {
  id: string;
  referenceId: string;
  text: string | null;
};

export async function getPatientLabels(patientId: string) {
  const data = await sembleRequest<{
    patient: { labels: PatientLabel[] | null } | null;
  }>(
    `query PatientLabels($id: ID!) {
      patient(id: $id) { labels { id referenceId text } }
    }`,
    { id: patientId },
  );
  return data.patient?.labels ?? [];
}

export async function removePatientLabel(
  patientId: string,
  patientLabelId: string,
) {
  const data = await sembleRequest<{
    removePatientLabel: { data: { id: string } | null; error: string | null };
  }>(
    `mutation RemovePatientLabel($patientId: ID!, $labelId: ID!) {
      removePatientLabel(patientId: $patientId, labelId: $labelId) {
        data { id }
        error
      }
    }`,
    { patientId, labelId: patientLabelId },
  );
  return unwrap(data.removePatientLabel, "removePatientLabel");
}

// ---------------------------------------------------------------------------
// Patient communications
// ---------------------------------------------------------------------------

/**
 * Emails the patient through Semble, from the sender set in the practice's
 * Semble settings. It appears in the patient's communications in Semble.
 */
export async function sendPatientEmail(
  patientId: string,
  subject: string,
  message: string,
) {
  const data = await sembleRequest<{
    sendEmail: { data: { id: string } | null; error: string | null };
  }>(
    `mutation SendEmail($patientId: ID!, $subject: String!, $message: String!) {
      sendEmail(patientId: $patientId, subject: $subject, message: $message) {
        data { id }
        error
      }
    }`,
    { patientId, subject, message },
  );
  return unwrap(data.sendEmail, "sendEmail");
}
