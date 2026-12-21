/**
 * GET /auth/confirm
 *
 * Where links in Supabase's emails land (password reset now; email
 * verification later). Turns the link into a signed-in session, then sends
 * the visitor on to `next`.
 *
 * Handles both link styles:
 *   ?token_hash=...&type=recovery  works in any browser (recommended: set in
 *                                  Supabase's email template)
 *   ?code=...                      Supabase's default; only works in the
 *                                  browser that asked for the email
 */
import type { EmailOtpType } from "@supabase/supabase-js";
import type { APIRoute } from "astro";

export const prerender = false;

const OTP_TYPES = new Set<EmailOtpType>(["recovery", "signup", "email", "email_change", "invite", "magiclink"]);

export const GET: APIRoute = async ({ url, locals, redirect }) => {
  const nextParam = url.searchParams.get("next") ?? "/account";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/account";

  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const code = url.searchParams.get("code");

  let ok = false;
  if (tokenHash && type && OTP_TYPES.has(type)) {
    const { error } = await locals.supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    ok = !error;
  } else if (code) {
    const { error } = await locals.supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  }

  return redirect(ok ? next : "/forgot-password?expired=1");
};
