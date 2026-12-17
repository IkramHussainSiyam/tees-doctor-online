import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

const legal = defineCollection({
  loader: glob({ base: "./src/content/legal", pattern: "**/*.mdx" }),
  schema: z.object({
    title: z.string(),
    lastUpdated: z.string(),
  }),
});

export const collections = { legal };
