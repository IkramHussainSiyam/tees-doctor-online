#!/usr/bin/env node
/**
 * Manages our Semble webhook subscription.
 *
 *   node scripts/semble-webhook.mjs list
 *   node scripts/semble-webhook.mjs create https://<site>/api/semble/webhook
 *   node scripts/semble-webhook.mjs delete <webhookId>
 *
 * `create` saves the signing secret Semble returns into .env as
 * SEMBLE_WEBHOOK_SECRET (it is never printed). Copy that value into the
 * hosting provider's environment variables too.
 *
 * Reads .env from the project root.
 */
import { readFileSync, writeFileSync } from "node:fs";

const envFile = new URL("../.env", import.meta.url);
process.loadEnvFile(envFile);

const { SEMBLE_API_URL = "https://open.semble.io/graphql", SEMBLE_API_TOKEN } =
  process.env;

// Events that may tell us a clinician approved or declined. We record them
// all, then keep the ones that actually fire. See docs.semble.io webhooks.
const EVENT_TYPES = [
  "prescription.created",
  "prescription.eprescription.generated",
  "clinicalReport.status.updated",
  "patient.label.added",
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

const [command, arg] = process.argv.slice(2);

if (command === "list") {
  const { webhooks } = await semble(
    `{ webhooks { id label url eventTypes deliveryPaused } }`,
  );
  console.log(webhooks.length ? JSON.stringify(webhooks, null, 2) : "No webhooks.");
} else if (command === "create" && arg?.startsWith("https://")) {
  const { createWebhook } = await semble(
    `mutation ($input: CreateWebhookInput) {
      createWebhook(input: $input) { data { id secret } error }
    }`,
    { input: { label: "Tees Doctor Online website", url: arg, eventTypes: EVENT_TYPES } },
  );
  if (createWebhook.error || !createWebhook.data) {
    console.error("Semble refused:", createWebhook.error);
    process.exit(1);
  }

  const line = `SEMBLE_WEBHOOK_SECRET=${createWebhook.data.secret}`;
  const env = readFileSync(envFile, "utf8");
  writeFileSync(
    envFile,
    /^SEMBLE_WEBHOOK_SECRET=.*$/m.test(env)
      ? env.replace(/^SEMBLE_WEBHOOK_SECRET=.*$/m, line)
      : `${env.trimEnd()}\n${line}\n`,
  );
  console.log(`Created webhook ${createWebhook.data.id} for ${arg}`);
  console.log(`Events: ${EVENT_TYPES.join(", ")}`);
  console.log("Signing secret saved to .env as SEMBLE_WEBHOOK_SECRET.");
} else if (command === "delete" && arg) {
  const { deleteWebhook } = await semble(
    `mutation ($id: ID) { deleteWebhook(id: $id) { error } }`,
    { id: arg },
  );
  if (deleteWebhook?.error) {
    console.error("Semble refused:", deleteWebhook.error);
    process.exit(1);
  }
  console.log(`Deleted webhook ${arg}`);
} else {
  console.log(
    "Usage: node scripts/semble-webhook.mjs list | create <https url> | delete <id>",
  );
  process.exit(1);
}
