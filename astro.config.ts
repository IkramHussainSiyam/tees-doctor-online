import { defineConfig, fontProviders } from "astro/config";
import { createNoindexSitemapFilter } from "./config.helper";

import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";

const noindexSitemapFilter = createNoindexSitemapFilter();

// https://astro.build/config
export default defineConfig({
  site: "https://example.com",
  integrations: [
    react(),
    noindexSitemapFilter.integration,
    sitemap({ filter: noindexSitemapFilter.filter }),
  ],
  fonts: [
    {
      name: "Montserrat",
      cssVariable: "--font-body",
      provider: fontProviders.local(),
      options: {
        variants: [
          {
            weight: 400,
            style: "normal",
            src: ["./src/assets/fonts/Montserrat-Regular.ttf"],
          },
          {
            weight: 500,
            style: "normal",
            src: ["./src/assets/fonts/Montserrat-Medium.ttf"],
          },
          {
            weight: 600,
            style: "normal",
            src: ["./src/assets/fonts/Montserrat-SemiBold.ttf"],
          },
          {
            weight: 700,
            style: "normal",
            src: ["./src/assets/fonts/Montserrat-Bold.ttf"],
          },
        ],
      },
    },

    {
      name: "PTSerif",
      cssVariable: "--font-heading",
      provider: fontProviders.local(),
      options: {
        variants: [
          {
            weight: 400,
            style: "normal",
            src: ["./src/assets/fonts/PTSerif-Regular.ttf"],
          },
          {
            weight: 700,
            style: "normal",
            src: ["./src/assets/fonts/PTSerif-Bold.ttf"],
          },
        ],
      },
    },
  ],
});
