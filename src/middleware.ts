import { createSupabaseServerClient } from "$/db/supabase";
import { defineMiddleware } from "astro:middleware";

const PROTECTED_PREFIXES = ["/account"];

export const onRequest = defineMiddleware(async (context, next) => {
  // Prerendered pages are built ahead of time: there is no visitor yet.
  if (context.isPrerendered) {
    return next();
  }

  const supabase = createSupabaseServerClient(context.request, context.cookies);
  context.locals.supabase = supabase;

  // getUser() checks the session with Supabase, unlike getSession(), which
  // trusts the cookie as it is.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  context.locals.user = user;

  const { pathname } = context.url;
  if (!user && PROTECTED_PREFIXES.some((p) => pathname.startsWith(p))) {
    return context.redirect(
      `/patient-login?next=${encodeURIComponent(pathname)}`,
    );
  }

  return next();
});
