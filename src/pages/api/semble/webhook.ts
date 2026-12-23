/**
 * POST /api/semble/webhook
 *
 * Receives Semble webhook events. Each request is signed by Semble:
 *   X-Webhook-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>
 * where the HMAC is of "<t>.<raw body>" with the subscription's secret.
 * Unsigned, wrongly signed or stale requests are rejected.
 *
 * Every event is stored in semble_events. "patient.label.added" with the
 * label "Online: Approved" or "Online: Declined" decides the patient's
 * waiting consultation (see src/lib/semble/decisions.ts).
 *
 * Docs: https://docs.semble.io/docs/webhooks/guide/
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { handleLabelAdded } from "$/lib/semble/decisions";
import { hmacSha256Hex, timingSafeEqual } from "$/lib/security";
import type { APIRoute } from "astro";
import { SEMBLE_WEBHOOK_SECRET } from "astro:env/server";

export const prerender = false;

const TOLERANCE_SECONDS = 5 * 60;

function parseSignature(header: string | null) {
  const parts = Object.fromEntries(
    (header ?? "").split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")];
    }),
  );
  return { timestamp: parts.t, signature: parts.v1 };
}

export const POST: APIRoute = async ({ request }) => {
  if (!SEMBLE_WEBHOOK_SECRET) {
    console.error("[semble webhook] SEMBLE_WEBHOOK_SECRET is not set");
    return new Response("Not configured", { status: 503 });
  }

  // The signature covers the exact bytes sent, so read the raw body first.
  const body = await request.text();
  const { timestamp, signature } = parseSignature(
    request.headers.get("X-Webhook-Signature"),
  );

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (
    !timestamp ||
    !signature ||
    !Number.isFinite(age) ||
    age > TOLERANCE_SECONDS
  ) {
    return new Response("Invalid signature", { status: 401 });
  }

  const expected = await hmacSha256Hex(
    SEMBLE_WEBHOOK_SECRET,
    `${timestamp}.${body}`,
  );
  if (!timingSafeEqual(expected, signature.toLowerCase())) {
    return new Response("Invalid signature", { status: 401 });
  }

  let event: {
    eventId?: string;
    eventType?: string;
    subscriptionId?: string;
    identifiers?: Record<string, string>;
    metadata?: Record<string, unknown>;
  };
  try {
    event = JSON.parse(body);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  if (!event.eventId || !event.eventType) {
    return new Response("Missing eventId or eventType", { status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from("semble_events")
    .upsert(
      {
        event_id: event.eventId,
        event_type: event.eventType,
        subscription_id: event.subscriptionId ?? null,
        identifiers: event.identifiers ?? {},
        metadata: event.metadata ?? null,
        payload: event,
      },
      { onConflict: "event_id", ignoreDuplicates: true },
    );

  if (error) {
    // A 5xx makes Semble retry later, so the event isn't lost.
    console.error("[semble webhook] could not store event", error.message);
    return new Response("Could not store event", { status: 500 });
  }

  // A clinician's decision label: act on it, once.
  if (event.eventType === "patient.label.added") {
    const db = getSupabaseAdmin();
    const { data: stored } = await db
      .from("semble_events")
      .select("processed_at")
      .eq("event_id", event.eventId)
      .single();
    if (stored?.processed_at) return new Response(null, { status: 204 });

    try {
      const result = await handleLabelAdded(event.identifiers ?? {});
      await db
        .from("semble_events")
        .update({
          processed_at: new Date().toISOString(),
          process_result: result,
        })
        .eq("event_id", event.eventId);
      console.info("[semble webhook]", event.eventId, result);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[semble webhook] decision failed", event.eventId, message);
      await db
        .from("semble_events")
        .update({ process_result: `failed: ${message.slice(0, 500)}` })
        .eq("event_id", event.eventId);
      // Semble retries, and the decision is safe to apply again.
      return new Response("Could not apply decision", { status: 500 });
    }
  }

  return new Response(null, { status: 204 });
};
