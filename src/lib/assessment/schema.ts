import { z } from "astro/zod";

/**
 * The shape of one assessment file in src/content/assessments/*.yaml.
 *
 * Rules are data, not code, so clinicians' sign-off maps straight onto the
 * file: each rule says which answer triggers it and what happens.
 */

const answerMatch = z.union([z.string(), z.array(z.string())]);

const ruleSchema = z.discriminatedUnion("action", [
  // End the assessment and show the "We can't treat this online" screen.
  z.object({
    action: z.literal("stop"),
    when: answerMatch,
    // Shown to the patient on the stop screen.
    message: z.string(),
    // Show Samaritans, NHS 111 and 999 on the stop screen.
    crisis: z.boolean().default(false),
  }),
  // Send the patient to a different assessment (e.g. female -> Regaine).
  z.object({
    action: z.literal("redirect"),
    when: answerMatch,
    message: z.string(),
    href: z.string(),
    linkText: z.string(),
  }),
  // Let the patient carry on, but flag the answer for the clinician.
  z.object({
    action: z.literal("review"),
    when: answerMatch,
    note: z.string(),
  }),
]);

const optionSchema = z.object({
  value: z.string(),
  label: z.string(),
  // Selecting this clears the other options ("None of these").
  exclusive: z.boolean().default(false),
});

const baseQuestion = {
  id: z
    .string()
    .regex(/^[a-z0-9-]+$/, "Use lower-case letters, numbers and dashes"),
  section: z.string(),
  label: z.string(),
  help: z.string().optional(),
  // Markdown shown above the answers, for long information screens.
  body: z.string().optional(),
  required: z.boolean().default(true),
  // Only ask this question when an earlier answer matches.
  showIf: z.object({ question: z.string(), equals: answerMatch }).optional(),
  // Ask for more detail in a text box when the answer matches.
  followUp: z
    .object({
      when: answerMatch,
      label: z.string(),
      required: z.boolean().default(true),
    })
    .optional(),
  rules: z.array(ruleSchema).default([]),
};

const questionSchema = z.discriminatedUnion("type", [
  z.object({ ...baseQuestion, type: z.literal("yes-no") }),
  z.object({
    ...baseQuestion,
    type: z.literal("single"),
    options: z.array(optionSchema).min(2),
  }),
  z.object({
    ...baseQuestion,
    type: z.literal("multi"),
    options: z.array(optionSchema).min(2),
  }),
  z.object({ ...baseQuestion, type: z.literal("text") }),
  // Several yes/no questions on one screen, under one heading. The answer
  // holds "item-id:yes" or "item-id:no" for each item, so rules match on
  // e.g. `when: "self-harm:yes"`.
  z.object({
    ...baseQuestion,
    type: z.literal("yes-no-group"),
    items: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z0-9-]+$/),
          label: z.string(),
        }),
      )
      .min(1),
  }),
  // A list of checkboxes, each one agreed separately.
  z.object({
    ...baseQuestion,
    type: z.literal("consents"),
    consents: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          required: z.boolean().default(true),
        }),
      )
      .min(1),
  }),
]);

const pence = z.number().int().nonnegative();

export const assessmentSchema = z.object({
  title: z.string(),
  // Shown under the title: "About 6 minutes. Ages 18 to 65. ..."
  summary: z.string(),
  intro: z.object({
    steps: z.array(z.string()),
    medicines: z.string(),
  }),
  order: z.object({
    // Used when the assessment has no `options`.
    productName: z.string(),
    pricePence: pence,
    // Medicine options the patient picks from: product (brand or form),
    // strength and pack. Each combination has its own price. Shown as three
    // dropdowns on the treatment page and in the order step.
    options: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z0-9-]+$/),
          product: z.string(),
          strength: z.string(),
          pack: z.string(),
          pricePence: pence,
        }),
      )
      .refine((list) => new Set(list.map((o) => o.id)).size === list.length, {
        message: "Option ids must be unique",
      })
      .optional(),
    deliveryOptions: z
      .array(
        z.object({
          id: z.string(),
          label: z.string(),
          description: z.string(),
          pricePence: pence,
        }),
      )
      .min(1),
  }),
  // Set to false until a clinician has signed off the questions and rules.
  clinicallyApproved: z.boolean().default(false),
  // Ask for photo ID on every consultation, even from a patient whose ID a
  // clinician has already accepted (e.g. for higher-risk medicines).
  requireIdEveryTime: z.boolean().default(false),
  questions: z.array(questionSchema).min(1),
});

export type AssessmentData = z.infer<typeof assessmentSchema>;
export type Question = AssessmentData["questions"][number];
export type Rule = Question["rules"][number];
export type QuestionType = Question["type"];
