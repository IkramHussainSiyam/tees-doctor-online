import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection, reference } from "astro:content";
import { assessmentSchema } from "./lib/assessment/schema";
import { marked } from "marked";

const legal = defineCollection({
  loader: glob({ base: "./src/content/legal", pattern: "**/*.mdx" }),
  schema: z.object({
    title: z.string(),
    lastUpdated: z.string(),
  }),
});

const treatments = defineCollection({
  loader: glob({ base: "./src/content/treatments", pattern: "**/*.mdx" }),
  schema: ({ image }) =>
    z.object({
      // 1. Main Contents / Hero
      category: z.string(),
      title: z.string(),
      description: z.string(),
      list: z.array(z.string()),
      buttonText: z.string(),
      buttonLink: z.string(),
      image: image(),

      // 2. About Section
      about: z.object({
        eyebrow: z.string(),
        title: z.string(),
        description: z.string(),
        cards: z.array(
          z.object({
            title: z.string(),
            list: z.array(z.string()),
          }),
        ),
      }),

      // 3. Treatment Options Section (Optional)
      treatmentOptions: z
        .object({
          eyebrow: z.string(),
          title: z.string(),
          description: z.string(),
          cards: z.array(
            z.object({
              image: image(),
              category: z.string(),
              title: z.string(),
              titleBracket: z.string().optional(), // e.g. "(Most Popular)"
              description: z.string(),
              // Short benefit points, shown with check marks.
              list: z.array(z.string()).optional(),
              buttonText: z.string(),
              buttonLink: z.string(),
              // The assessment this card starts. When it has medicine
              // options, the card shows dropdowns and the price.
              assessment: reference("assessments").optional(),
            }),
          ),
        })
        .optional(),

      // 4. Process Section
      process: z.object({
        eyebrow: z.string(),
        title: z.string(),
        steps: z.array(
          z.object({
            stepCount: z.string(), // String allows "01", "Step 1", etc.
            title: z.string(),
            description: z.string(),
          }),
        ),
      }),

      // 5. Delivery Options Section
      deliveryOptions: z.object({
        eyebrow: z.string(),
        title: z.string(),
        cards: z.array(
          z.object({
            title: z.string(),
            description: z.string(),
            price: z.string(),
          }),
        ),
        secondaryDescription: z
          .string()
          .transform((val) => marked.parseInline(val)),
        buttonText: z.string(),
        buttonLink: z.string(),
      }),

      // 6. FAQ Section
      faq: z.object({
        eyebrow: z.string(),
        title: z.string(),
        description: z.string(),
        buttonText: z.string(),
        buttonLink: z.string(),
        items: z.array(
          z.object({
            title: z.string(),
            description: z.string().transform((val) => marked.parseInline(val)),
          }),
        ),
      }),
    }),
});

// One file per assessment. A treatment can have several (e.g. one per
// medicine). The file name is the assessment's URL slug.
const assessments = defineCollection({
  loader: glob({ base: "./src/content/assessments", pattern: "**/*.yaml" }),
  schema: assessmentSchema.extend({
    treatment: reference("treatments"),
  }),
});

export const collections = { legal, treatments, assessments };
