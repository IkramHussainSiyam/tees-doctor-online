import { defineConfig, fontProviders } from "astro/config";
import { createNoindexSitemapFilter } from "./config.helper";

import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";

import alpinejs from "@astrojs/alpinejs";

const noindexSitemapFilter = createNoindexSitemapFilter();

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",
  integrations: [
    mdx(),
    react(),
    noindexSitemapFilter.integration,
    sitemap({ filter: noindexSitemapFilter.filter }),
    alpinejs(),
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
