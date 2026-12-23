/**
 * POST /api/admin/semble/check-decisions   (internal, for the team only)
 *
 * Asks Semble for "Online: Approved" / "Online: Declined" labels on every
 * patient with a consultation waiting for a clinician, and applies them.
 * A safety net for missed webhooks: run it on a timer (e.g. every 10
 * minutes) or by hand.
 *
 *   curl -X POST https://<site>/api/admin/semble/check-decisions \
 *     -H "Authorization: Bearer $ADMIN_API_TOKEN"
 */
import { hasBearerToken } from "$/lib/security";
import { checkSembleDecisions } from "$/lib/semble/decisions";
import type { APIRoute } from "astro";
import { ADMIN_API_TOKEN } from "astro:env/server";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  if (!hasBearerToken(request, ADMIN_API_TOKEN)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    return Response.json(await checkSembleDecisions());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[check-decisions]", message);
    return Response.json({ error: message }, { status: 502 });
  }
};
