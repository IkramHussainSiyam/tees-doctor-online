/**
 * POST /api/admin/consultations/decision   (internal, for the team only)
 *
 * Approves or declines a submitted consultation without Semble: for testing,
 * demos and corrections. Declining refunds the payment automatically.
 *
 *   curl -X POST https://<site>/api/admin/consultations/decision \
 *     -H "Authorization: Bearer $ADMIN_API_TOKEN" \
 *     -H "Content-Type: application/json" \
 *     -d '{"reference":"TOD-1014","decision":"declined","note":"..."}'
 */
import { getSupabaseAdmin } from "$/db/supabase";
import {
  DecisionError,
  decideConsultation,
} from "$/lib/consultations/decision";
import { hasBearerToken } from "$/lib/security";
import type { APIRoute } from "astro";
import { ADMIN_API_TOKEN } from "astro:env/server";
import { z } from "astro/zod";

export const prerender = false;

const bodySchema = z.object({
  reference: z.string().regex(/^TOD-\d+$/),
  decision: z.enum(["approved", "declined"]),
  note: z.string().max(1000).optional(),
});

export const POST: APIRoute = async ({ request }) => {
  if (!hasBearerToken(request, ADMIN_API_TOKEN)) {
    return new Response("Unauthorized", { status: 401 });
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json(
      {
        error:
          'Expected {"reference":"TOD-1234","decision":"approved"|"declined","note"?}',
      },
      { status: 400 },
    );
  }

  const { data: consultation } = await getSupabaseAdmin()
    .from("consultations")
    .select("id")
    .eq("reference", parsed.data.reference)
    .maybeSingle();
  if (!consultation)
    return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const result = await decideConsultation(
      consultation.id,
      parsed.data.decision,
      {
        source: "admin",
        note: parsed.data.note,
      },
    );
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[admin decision]", parsed.data.reference, message);
    return Response.json(
      { error: message },
      { status: error instanceof DecisionError ? 409 : 502 },
    );
  }
};
