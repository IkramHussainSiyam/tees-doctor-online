#!/usr/bin/env node
/**
 * Deletes TEST patients that our own tests created in Semble.
 *
 *   node scripts/semble-cleanup.mjs           list what would be deleted
 *   node scripts/semble-cleanup.mjs --delete  delete them
 *
 * A patient is only deleted when ALL of these are true:
 *   - our semble_syncs log says we created/used it in live mode
 *   - in Semble, its email is in SEMBLE_LIVE_EMAILS
 *   - in Semble, its first name starts with "TEST"
 * So real patients can't be touched, even by mistake.
 *
 * Reads .env from the project root.
 */
process.loadEnvFile(new URL("../.env", import.meta.url));

const {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  SEMBLE_API_URL = "https://open.semble.io/graphql",
  SEMBLE_API_TOKEN,
  SEMBLE_LIVE_EMAILS = "",
} = process.env;

const doDelete = process.argv.includes("--delete");
const allowlist = SEMBLE_LIVE_EMAILS.split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SEMBLE_API_TOKEN) {
  console.error("Missing SUPABASE_URL, SUPABASE_SECRET_KEY or SEMBLE_API_TOKEN in .env");
  process.exit(1);
}
if (allowlist.length === 0) {
  console.error("SEMBLE_LIVE_EMAILS is empty: refusing to delete anything.");
  process.exit(1);
}

const db = (path, init = {}) =>
  fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SUPABASE_SECRET_KEY,
      Authorization: `Bearer ${SUPABASE_SECRET_KEY}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

async function semble(query, variables = {}) {
  const res = await fetch(SEMBLE_API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-token": SEMBLE_API_TOKEN },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; "));
  return json.data;
}

const res = await db(
  "semble_syncs?select=consultation_id,semble_patient_id,status&mode=eq.live&status=neq.deleted&semble_patient_id=not.is.null",
);
const rows = await res.json();
const byPatient = Map.groupBy(rows, (r) => r.semble_patient_id);

if (byPatient.size === 0) {
  console.log("No test patients to clean up.");
  process.exit(0);
}

for (const [patientId, syncs] of byPatient) {
  const { patient } = await semble(
    `query ($id: ID!) { patient(id: $id) { id firstName lastName email } }`,
    { id: patientId },
  );

  if (!patient) {
    console.log(`- ${patientId}: not in Semble any more, marking as deleted`);
  } else {
    const isTest =
      allowlist.includes((patient.email ?? "").toLowerCase()) &&
      (patient.firstName ?? "").startsWith("TEST");

    const label = `${patient.firstName} ${patient.lastName} <${patient.email}> (${patientId})`;
    if (!isTest) {
      console.log(`- SKIP ${label}: not a TEST patient on the allowlist`);
      continue;
    }
    if (!doDelete) {
      console.log(`- would delete ${label}`);
      continue;
    }

    const { deletePatient } = await semble(
      `mutation ($id: ID!) { deletePatient(id: $id) { data { id } error } }`,
      { id: patientId },
    );
    if (deletePatient?.error) {
      console.log(`- FAILED ${label}: ${deletePatient.error}`);
      continue;
    }
    console.log(`- deleted ${label}`);
  }

  if (!doDelete && patient) continue;

  for (const sync of syncs) {
    await db(`semble_syncs?consultation_id=eq.${sync.consultation_id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "deleted", updated_at: new Date().toISOString() }),
    });
  }
  await db(`profiles?semble_patient_id=eq.${patientId}`, {
    method: "PATCH",
    body: JSON.stringify({ semble_patient_id: null }),
  });
}

if (!doDelete) console.log("\nNothing deleted. Run again with --delete to delete.");
