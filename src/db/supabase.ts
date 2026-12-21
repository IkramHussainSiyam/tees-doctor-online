import { createServerClient, parseCookieHeader } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AstroCookies } from "astro";
import {
  SUPABASE_KEY,
  SUPABASE_SECRET_KEY,
  SUPABASE_URL,
} from "astro:env/server";

/**
 * Supabase client for one request, signed in as the visitor (if they are).
 * Uses the publishable key, so row level security applies: a patient can
 * only read their own rows. Server only.
 */
export function createSupabaseServerClient(
  request: Request,
  cookies: AstroCookies,
) {
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    cookies: {
      getAll() {
        return parseCookieHeader(request.headers.get("Cookie") ?? "").map(
          ({ name, value }) => ({ name, value: value ?? "" }),
        );
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) {
          cookies.set(name, value, options);
        }
      },
    },
  });
}

let admin: SupabaseClient | undefined;

/**
 * Supabase client with the secret key. It bypasses row level security, so it
 * must only ever run on the server, after the server has checked who the
 * patient is and what they are allowed to do.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (!SUPABASE_SECRET_KEY) {
    throw new Error(
      "SUPABASE_SECRET_KEY is missing from .env. Find it in Supabase under Project Settings -> API Keys -> Secret keys.",
    );
  }

  admin ??= createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return admin;
}
