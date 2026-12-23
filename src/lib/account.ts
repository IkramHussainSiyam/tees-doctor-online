/**
 * Patient account helpers: profile photo, initials, and account deletion.
 *
 * Deleting an account (see supabase/migrations/0004_account_deletion.sql):
 *   deleted now   login, profile, profile photo, photo ID files, unpaid and
 *                 unsubmitted assessments, payment attempts that took no money
 *   kept, locked  consultations a clinician has decided on, with their order
 *                 and payment, for CLINICAL_RECORD_RETENTION_YEARS, then
 *                 deleted automatically. No patient can read them.
 *   not touched   Semble: it is the clinic's medical record system.
 *
 * Deletion is refused while anything is still in progress (paid but not
 * reviewed, with a clinician, being prepared, a payment still going through),
 * so nobody loses an order or money they are owed.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import { settleOpenAttempts } from "$/lib/payments/settle";
import { CLINICAL_RECORD_RETENTION_YEARS } from "astro:env/server";

export const AVATAR_BUCKET = "avatars";
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const IDENTITY_BUCKET = "identity-documents";

/** A payment started this recently might still complete at Cashflows. */
const OPEN_PAYMENT_WINDOW_MS = 2 * 60 * 60 * 1000;

export const RETENTION_YEARS = CLINICAL_RECORD_RETENTION_YEARS;

/** "Jane Smith" -> "JS"; falls back to the email's first letter. */
export function initialsFor(
  profile: { first_name?: string | null; last_name?: string | null } | null,
  email?: string | null,
) {
  const letters = [profile?.first_name, profile?.last_name]
    .map((name) => name?.trim().charAt(0) ?? "")
    .join("");
  return (letters || email?.charAt(0) || "?").toUpperCase();
}

/** A link to the profile photo that works for one hour, or null. */
export async function avatarUrl(path: string | null | undefined) {
  if (!path) return null;
  const { data, error } = await getSupabaseAdmin()
    .storage.from(AVATAR_BUCKET)
    .createSignedUrl(path, 60 * 60);
  if (error) {
    console.error("[account] avatar link", error.message);
    return null;
  }
  return data.signedUrl;
}

/** Every file in a bucket under `prefix/`, however deep. */
async function listFiles(bucket: string, prefix: string): Promise<string[]> {
  const storage = getSupabaseAdmin().storage.from(bucket);
  const { data, error } = await storage.list(prefix, { limit: 1000 });
  if (error) throw new Error(`list ${bucket}/${prefix}: ${error.message}`);

  const paths: string[] = [];
  for (const item of data ?? []) {
    const path = `${prefix}/${item.name}`;
    // Folders come back without an id.
    if (item.id) paths.push(path);
    else paths.push(...(await listFiles(bucket, path)));
  }
  return paths;
}

async function removeFolder(bucket: string, prefix: string) {
  const paths = await listFiles(bucket, prefix);
  if (paths.length === 0) return 0;
  const { error } = await getSupabaseAdmin().storage.from(bucket).remove(paths);
  if (error) throw new Error(`remove ${bucket}/${prefix}: ${error.message}`);
  return paths.length;
}

export type DeletionBlocker = {
  reference: string;
  title: string;
  reason: string;
};

/**
 * Why the account can't be deleted yet; empty when it can. Checks Cashflows
 * first, so a payment that has just gone through is counted.
 */
export async function deletionBlockers(
  userId: string,
): Promise<DeletionBlocker[]> {
  const db = getSupabaseAdmin();

  const { data: unpaid } = await db
    .from("consultations")
    .select("id")
    .eq("user_id", userId)
    .eq("status", "awaiting_payment");
  for (const { id } of unpaid ?? []) await settleOpenAttempts(id);

  const [{ data: consultations }, { data: attempts }] = await Promise.all([
    db
      .from("consultations")
      .select("id, reference, assessment_title, status")
      .eq("user_id", userId),
    db
      .from("payment_attempts")
      .select("consultation_id, status, created_at")
      .eq("user_id", userId),
  ]);

  const REASONS: Record<string, string> = {
    awaiting_identity:
      "You've paid, but we haven't received your photo ID yet. Please upload it, or contact us to cancel and arrange a refund.",
    submitted: "A clinician is reviewing this assessment.",
    approved: "Your treatment is being prepared for dispatch.",
  };

  const blockers: DeletionBlocker[] = [];
  const now = Date.now();

  for (const c of consultations ?? []) {
    const reason = REASONS[c.status];
    const related = (attempts ?? []).filter((a) => a.consultation_id === c.id);

    if (reason) {
      blockers.push({
        reference: c.reference,
        title: c.assessment_title,
        reason,
      });
    } else if (related.some((a) => a.status === "duplicate")) {
      blockers.push({
        reference: c.reference,
        title: c.assessment_title,
        reason:
          "You were charged twice for this order. Please contact us so we can refund you first.",
      });
    } else if (
      c.status === "awaiting_payment" &&
      related.some(
        (a) =>
          a.status === "pending" &&
          now - new Date(a.created_at).getTime() < OPEN_PAYMENT_WINDOW_MS,
      )
    ) {
      blockers.push({
        reference: c.reference,
        title: c.assessment_title,
        reason:
          "A payment for this assessment was started in the last two hours and may still go through. Please try again later.",
      });
    }
  }

  return blockers;
}

/** What deletion will keep, for the confirmation page. */
export async function retainedSummary(userId: string) {
  const { data } = await getSupabaseAdmin()
    .from("consultations")
    .select("reference, assessment_title, status")
    .eq("user_id", userId)
    .in("status", ["declined", "dispatched"])
    .order("created_at", { ascending: false });
  return data ?? [];
}

/**
 * Delete the account. Call only after deletionBlockers() came back empty and
 * the patient confirmed with their password. Each step is safe to repeat, so
 * if one fails the patient can simply try again.
 */
export async function deletePatientAccount(userId: string) {
  const db = getSupabaseAdmin();

  // 1. Database: remove or lock away, in one transaction.
  const { data: result, error } = await db.rpc("delete_patient_account", {
    p_user_id: userId,
    p_retention_years: RETENTION_YEARS,
  });
  if (error) throw new Error(`delete_patient_account: ${error.message}`);

  // 2. Files: photo ID (already copied to Semble) and profile photo.
  await removeFolder(IDENTITY_BUCKET, userId);
  await removeFolder(AVATAR_BUCKET, userId);

  // 3. The login. The profile goes with it; retained records were unlinked
  //    in step 1, so they stay.
  const { error: authError } = await db.auth.admin.deleteUser(userId);
  if (authError) throw new Error(`deleteUser: ${authError.message}`);

  return result as {
    retained: number;
    removed: number;
    retain_until: string | null;
  };
}
