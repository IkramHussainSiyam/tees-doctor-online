#!/usr/bin/env node
/**
 * Creates the two Semble labels clinicians use to decide an online
 * consultation, if they don't exist yet:
 *
 *   Online: Approved   -> payment kept, order goes ahead
 *   Online: Declined   -> payment refunded, patient told to see their GP/NHS
 *
 * The clinician adds one to the patient in Semble. Semble tells our webhook
 * (patient.label.added); the site applies the decision and removes the label
 * again, so it can be used for the patient's next consultation.
 *
 *   node scripts/semble-labels.mjs          list labels, create missing ones
 *
 * Reads .env from the project root. The titles must match
 * src/lib/consultations/decision.ts.
 */
process.loadEnvFile(new URL("../.env", import.meta.url));

const { SEMBLE_API_URL = "https://open.semble.io/graphql", SEMBLE_API_TOKEN } = process.env;

const LABELS = [
  { title: "Online: Approved", color: "#2E9E5B" },
  { title: "Online: Declined", color: "#D64545" },
];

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

const { labels } = await semble(`{ labels { data { id title color } } }`);
for (const { title, color } of LABELS) {
  const existing = labels.data.find((l) => l.title === title);
  if (existing) {
    console.log(`exists   ${title} (${existing.id})`);
    continue;
  }
  const { createLabel } = await semble(
    `mutation ($labelData: CreateLabelData) {
      createLabel(labelData: $labelData) { data { id title } error }
    }`,
    { labelData: { title, color } },
  );
  if (createLabel.error) throw new Error(createLabel.error);
  console.log(`created  ${title} (${createLabel.data.id})`);
}
