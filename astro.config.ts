import { defineConfig, envField, fontProviders } from "astro/config";
import vercel from "@astrojs/vercel";
import { createNoindexSitemapFilter } from "./config.helper";

import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";

const noindexSitemapFilter = createNoindexSitemapFilter();

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",

  // Pages are still prerendered by default. Pages and actions that need the
  // server (login, account, assessment) opt out with `prerender = false`.
  // Hosting: Vercel for staging. To move to Cloudflare later, swap this for
  // @astrojs/cloudflare; nothing else in the app depends on the host.
  adapter: vercel({
    // The ID photo upload also sends everything to Semble: allow time for it.
    maxDuration: 60,
  }),

  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: "server", access: "secret" }),
      SUPABASE_KEY: envField.string({ context: "server", access: "secret" }),
      SUPABASE_SECRET_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      SEMBLE_API_URL: envField.string({
        context: "server",
        access: "secret",
        default: "https://open.semble.io/graphql",
      }),
      SEMBLE_API_TOKEN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      // off: never call Semble. dry-run: build the payload and save it in
      // Supabase without calling Semble. live: write to Semble.
      SEMBLE_SYNC_MODE: envField.enum({
        context: "server",
        access: "secret",
        values: ["off", "dry-run", "live"],
        default: "dry-run",
      }),
      // While testing on the clinic's live Semble account: add "TEST" to every
      // patient's first name, so test patients are easy to find and remove.
      // Turn off at launch.
      SEMBLE_MARK_TEST_PATIENTS: envField.boolean({
        context: "server",
        access: "secret",
        default: false,
      }),
      // The site's address, for links in emails (e.g. the account page).
      SITE_URL: envField.string({
        context: "server",
        access: "public",
        optional: true,
      }),
      // How long a patient's photo ID counts as checked after a clinician
      // approved a consultation that included it. Until then they aren't
      // asked for it again. Confirm with the clinic before launch.
      ID_CHECK_VALID_MONTHS: envField.number({
        context: "server",
        access: "secret",
        default: 12,
        int: true,
        gt: 0,
      }),
      // How long consultations, orders and payments are kept after a patient
      // deletes their account. Confirm with the clinic before launch.
      CLINICAL_RECORD_RETENTION_YEARS: envField.number({
        context: "server",
        access: "secret",
        default: 8,
        int: true,
        gt: 0,
      }),
      // Given by Semble when the webhook subscription is created.
      SEMBLE_WEBHOOK_SECRET: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      // Cashflows payments. Test: https://gateway-inta.cashflows.com
      // Live: https://gateway.cashflows.com (with the live account's ID/key).
      CASHFLOWS_API_URL: envField.string({
        context: "server",
        access: "secret",
        default: "https://gateway-inta.cashflows.com",
      }),
      CASHFLOWS_CONFIGURATION_ID: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      CASHFLOWS_API_KEY: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
      // Protects the internal /api/semble/resync endpoint.
      ADMIN_API_TOKEN: envField.string({
        context: "server",
        access: "secret",
        optional: true,
      }),
    },
  },
  integrations: [
    mdx(),
    react(),
    noindexSitemapFilter.integration,
    sitemap({ filter: noindexSitemapFilter.filter }),
  ],
  fonts: [
    {
      name: "Manrope",
      cssVariable: "--font-body",
      provider: fontProviders.local(),
      options: {
        variants: [
          {
            weight: 400,
            style: "normal",
            src: ["./src/assets/fonts/Manrope-Regular.ttf"],
          },
          {
            weight: 500,
            style: "normal",
            src: ["./src/assets/fonts/Manrope-Medium.ttf"],
          },
          {
            weight: 600,
            style: "normal",
            src: ["./src/assets/fonts/Manrope-SemiBold.ttf"],
          },
          {
            weight: 700,
            style: "normal",
            src: ["./src/assets/fonts/Manrope-Bold.ttf"],
          },
        ],
      },
    },

    {
      name: "Inter Tight",
      cssVariable: "--font-heading",
      provider: fontProviders.local(),
      options: {
        variants: [
          {
            weight: 400,
            style: "normal",
            src: ["./src/assets/fonts/InterTight-Regular.ttf"],
          },
          {
            weight: 500,
            style: "normal",
            src: ["./src/assets/fonts/InterTight-Medium.ttf"],
          },
          {
            weight: 600,
            style: "normal",
            src: ["./src/assets/fonts/InterTight-SemiBold.ttf"],
          },
          {
            weight: 700,
            style: "normal",
            src: ["./src/assets/fonts/InterTight-Bold.ttf"],
          },
        ],
      },
    },
  ],
});
