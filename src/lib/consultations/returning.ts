/**
 * What we already know about a returning patient.
 *
 * Photo ID: uploading it isn't enough. It counts as checked once a clinician
 * has approved a consultation that included it (they see the photos when
 * reviewing). For ID_CHECK_VALID_MONTHS after that approval the patient
 * isn't asked again, unless the assessment says `requireIdEveryTime`.
 *
 * Name and date of birth: locked once any ID has been checked, so they always
 * match the photo ID. Changes go through the clinic.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { ID_CHECK_VALID_MONTHS } from "astro:env/server";
import { z } from "astro/zod";

export type CheckedIdentity = {
  consultationId: string;
  reference: string;
  checkedAt: string;
};

/** The patient's most recent clinician-checked photo ID, if any. */
export async function latestCheckedIdentity(
  userId: string,
): Promise<CheckedIdentity | null> {
  const { data, error } = await getSupabaseAdmin()
    .from("consultations")
    .select("id, reference, identity_documents, decided_at, updated_at")
    .eq("user_id", userId)
    .in("status", ["approved", "dispatched"])
    .is("identity_reused_from", null)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`checked identity: ${error.message}`);

  const row = (data ?? []).find(
    (c) =>
      Array.isArray(c.identity_documents) && c.identity_documents.length > 0,
  );
  if (!row) return null;
  return {
    consultationId: row.id,
    reference: row.reference,
    checkedAt: row.decided_at ?? row.updated_at,
  };
}

/** The checked ID, if it's recent enough not to ask again. */
export function stillValid(identity: CheckedIdentity | null, now = new Date()) {
  if (!identity) return null;
  const expires = new Date(identity.checkedAt);
  expires.setMonth(expires.getMonth() + ID_CHECK_VALID_MONTHS);
  return expires > now ? identity : null;
}

/** Photo ID to reuse for a new consultation, or null to ask for it. */
export async function reusableIdentity(
  userId: string,
  { requireIdEveryTime }: { requireIdEveryTime: boolean },
) {
  if (requireIdEveryTime) return null;
  return stillValid(await latestCheckedIdentity(userId));
}

export const addressSchema = z.object({
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(100),
  postcode: z.string().trim().min(1).max(10),
});
export type Address = z.infer<typeof addressSchema>;

/** The patient's saved delivery address, or the one on their last order. */
export async function savedAddress(userId: string): Promise<Address | null> {
  const db = getSupabaseAdmin();
  const { data: profile } = await db
    .from("profiles")
    .select("delivery_address")
    .eq("id", userId)
    .maybeSingle();
  const saved = addressSchema.safeParse(profile?.delivery_address);
  if (saved.success) return saved.data;

  const { data: order } = await db
    .from("orders")
    .select("delivery_address")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = addressSchema.safeParse(order?.delivery_address);
  return last.success ? last.data : null;
}
