/**
 * POST /api/semble/resync   (internal, for the team only)
 *
 * Sends one consultation to Semble again, e.g. after a failed sync or after
 * switching SEMBLE_SYNC_MODE to live. It never creates a duplicate patient:
 * the Semble patient id from earlier attempts is reused.
 *
 *   curl -X POST https://<site>/api/semble/resync \
 *     -H "Authorization: Bearer $ADMIN_API_TOKEN" \
 *     -H "Content-Type: application/json" \
 *     -d '{"consultationId":"<uuid>"}'
 */
import { hasBearerToken } from "$/lib/security";
import { syncConsultation } from "$/lib/semble/sync";
import type { APIRoute } from "astro";
import { ADMIN_API_TOKEN } from "astro:env/server";
import { z } from "astro/zod";

export const prerender = false;

const bodySchema = z.object({ consultationId: z.uuid() });

export const POST: APIRoute = async ({ request }) => {
  if (!hasBearerToken(request, ADMIN_API_TOKEN)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "consultationId (uuid) is required" }, { status: 400 });
  }

  const result = await syncConsultation(parsed.data.consultationId);
  return Response.json(result, { status: result.status === "failed" ? 502 : 200 });
};
