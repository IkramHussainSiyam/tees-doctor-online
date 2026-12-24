/**
 * Server actions for accounts and the assessment journey.
 *
 * The browser runs the same rules for instant feedback, but nothing it sends
 * is trusted: every action re-checks the answers, ownership, status and
 * prices here before writing anything.
 */
import { getSupabaseAdmin } from "$/db/supabase";
import {
  AVATAR_BUCKET,
  AVATAR_TYPES,
  MAX_AVATAR_BYTES,
  deletePatientAccount,
  deletionBlockers,
} from "$/lib/account";
import {
  cleanAnswers,
  evaluate,
  snapshotAnswers,
  type Answers,
} from "$/lib/assessment/engine";
import { findOption, orderLine } from "$/lib/assessment/options";
import { latestCheckedIdentity } from "$/lib/consultations/returning";
import { createPaymentJob } from "$/lib/payments/cashflows";
import { settleOpenAttempts } from "$/lib/payments/settle";
import { syncConsultation } from "$/lib/semble/sync";
import { createClient } from "@supabase/supabase-js";
import { ActionError, defineAction } from "astro:actions";
import { SUPABASE_KEY, SUPABASE_URL } from "astro:env/server";
import { getEntry } from "astro:content";
import { z } from "astro/zod";

const answersSchema = z.record(
  z.string().max(80),
  z.object({
    value: z.union([
      z.string().max(2000),
      z.array(z.string().max(200)).max(50),
    ]),
    details: z.string().max(2000).optional(),
  }),
);

const ukPostcode = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;
const ukMobile = /^(?:\+44\s?7|07)\d{3}\s?\d{6}$/;

const ID_TYPES = [
  "image/jpeg",
  "image/png",
  "image/heic",
  "image/heif",
  "image/webp",
];
const MAX_ID_BYTES = 10 * 1024 * 1024;

function ageOn(dob: string, today = new Date()) {
  const birth = new Date(`${dob}T00:00:00Z`);
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() &&
      today.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

async function loadAssessment(assessmentId: string) {
  const assessment = await getEntry("assessments", assessmentId);
  if (!assessment) {
    throw new ActionError({
      code: "NOT_FOUND",
      message: "Assessment not found.",
    });
  }
  return assessment;
}

/** The consultation, if it belongs to the signed-in patient. */
async function loadOwnConsultation(consultationId: string, userId: string) {
  const { data } = await getSupabaseAdmin()
    .from("consultations")
    .select("*")
    .eq("id", consultationId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!data) {
    throw new ActionError({
      code: "NOT_FOUND",
      message: "We couldn't find that assessment.",
    });
  }
  return data;
}

/** Where an already paid consultation carries on: photo ID, or done. */
async function alreadyPaid(consultationId: string) {
  const { data } = await getSupabaseAdmin()
    .from("consultations")
    .select("status, reference")
    .eq("id", consultationId)
    .single();
  return {
    paid: true as const,
    next:
      data?.status === "awaiting_identity"
        ? ("identity" as const)
        : ("submitted" as const),
    reference: (data?.reference ?? "") as string,
  };
}

export const server = {
  // -------------------------------------------------------------------------
  // Accounts
  // -------------------------------------------------------------------------
  auth: {
    login: defineAction({
      accept: "form",
      input: z.object({
        email: z.email(),
        password: z.string().min(1),
      }),
      handler: async ({ email, password }, context) => {
        const { error } = await context.locals.supabase.auth.signInWithPassword(
          {
            email,
            password,
          },
        );
        if (error) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "That email and password don't match. Please try again.",
          });
        }
        return { ok: true };
      },
    }),

    logout: defineAction({
      accept: "form",
      handler: async (_input, context) => {
        await context.locals.supabase.auth.signOut();
        return { ok: true };
      },
    }),

    // Step 1 of a password reset: email a link. Always answers the same way,
    // so nobody can use this form to find out who has an account.
    requestPasswordReset: defineAction({
      accept: "form",
      input: z.object({ email: z.email() }),
      handler: async ({ email }, context) => {
        const redirectTo = new URL(
          "/auth/confirm?next=/reset-password",
          context.url.origin,
        ).href;

        const { error } =
          await context.locals.supabase.auth.resetPasswordForEmail(email, {
            redirectTo,
          });
        if (error) {
          // Logged for us, not shown: the answer must not reveal anything.
          console.error("[auth.requestPasswordReset]", error.message);
          if (error.status === 429) {
            throw new ActionError({
              code: "TOO_MANY_REQUESTS",
              message:
                "Too many requests. Please wait a few minutes and try again.",
            });
          }
        }
        return { ok: true };
      },
    }),

    // Step 2: the link signs the patient in (see /auth/confirm), then they
    // choose a new password here.
    updatePassword: defineAction({
      accept: "form",
      input: z
        .object({
          password: z.string().min(10, "Use at least 10 characters.").max(72),
          confirm: z.string(),
        })
        .refine((d) => d.password === d.confirm, {
          message: "The passwords don't match.",
          path: ["confirm"],
        }),
      handler: async ({ password }, context) => {
        if (!context.locals.user) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "This reset link has expired. Please ask for a new one.",
          });
        }
        const { error } = await context.locals.supabase.auth.updateUser({
          password,
        });
        if (error) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: /different|same/i.test(error.message)
              ? "Please choose a password you haven't used before."
              : "We couldn't update your password. Please try again.",
          });
        }
        return { ok: true };
      },
    }),
  },

  // -------------------------------------------------------------------------
  // Account page: profile photo and account deletion
  // -------------------------------------------------------------------------
  account: {
    updatePhoto: defineAction({
      accept: "form",
      input: z.object({ photo: z.instanceof(File) }),
      handler: async ({ photo }, context) => {
        const user = context.locals.user;
        if (!user) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "Please log in to continue.",
          });
        }
        if (!AVATAR_TYPES.includes(photo.type)) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: "Please choose a JPG, PNG or WebP photo.",
          });
        }
        if (photo.size === 0 || photo.size > MAX_AVATAR_BYTES) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: "The photo must be under 5 MB.",
          });
        }

        const db = getSupabaseAdmin();
        const { data: profile } = await db
          .from("profiles")
          .select("avatar_path")
          .eq("id", user.id)
          .maybeSingle();
        if (!profile) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message:
              "Please complete an assessment first, so we have your details.",
          });
        }

        // A new name each time, so browsers never show the old photo.
        const extension = photo.type.split("/")[1];
        const path = `${user.id}/avatar-${Date.now()}.${extension}`;
        const { error } = await db.storage
          .from(AVATAR_BUCKET)
          .upload(path, photo, { contentType: photo.type });
        if (error) {
          console.error("[account.updatePhoto]", error.message);
          throw new ActionError({
            code: "INTERNAL_SERVER_ERROR",
            message: "We couldn't upload your photo. Please try again.",
          });
        }

        await db
          .from("profiles")
          .update({ avatar_path: path, updated_at: new Date().toISOString() })
          .eq("id", user.id);
        if (profile.avatar_path) {
          await db.storage.from(AVATAR_BUCKET).remove([profile.avatar_path]);
        }
        return { ok: true };
      },
    }),

    removePhoto: defineAction({
      accept: "form",
      handler: async (_input, context) => {
        const user = context.locals.user;
        if (!user) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "Please log in to continue.",
          });
        }
        const db = getSupabaseAdmin();
        const { data: profile } = await db
          .from("profiles")
          .select("avatar_path")
          .eq("id", user.id)
          .maybeSingle();
        if (profile?.avatar_path) {
          await db.storage.from(AVATAR_BUCKET).remove([profile.avatar_path]);
          await db
            .from("profiles")
            .update({ avatar_path: null })
            .eq("id", user.id);
        }
        return { ok: true };
      },
    }),

    delete: defineAction({
      accept: "form",
      input: z.object({
        password: z.string().min(1, "Please enter your password."),
        confirm: z
          .string()
          .trim()
          .refine(
            (v) => v === "DELETE",
            "Please type DELETE in capital letters.",
          ),
      }),
      handler: async ({ password }, context) => {
        const user = context.locals.user;
        if (!user?.email) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "Please log in to continue.",
          });
        }

        // Check the password with a separate client, so the patient's own
        // session isn't touched if it's wrong.
        const check = createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: { autoRefreshToken: false, persistSession: false },
        });
        const { error: passwordError } = await check.auth.signInWithPassword({
          email: user.email,
          password,
        });
        if (passwordError) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "That password isn't right. Please try again.",
          });
        }

        const blockers = await deletionBlockers(user.id);
        if (blockers.length > 0) {
          throw new ActionError({
            code: "CONFLICT",
            message:
              "Your account can't be deleted yet. See the reasons on this page.",
          });
        }

        try {
          // Sign out everywhere first; the login is deleted next.
          await context.locals.supabase.auth.signOut({ scope: "global" });
          await deletePatientAccount(user.id);
        } catch (error) {
          console.error("[account.delete]", user.id, error);
          throw new ActionError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "Something went wrong while deleting your account. Please log in and try again, or contact us.",
          });
        }
        return { ok: true };
      },
    }),
  },

  // -------------------------------------------------------------------------
  // Step 1 + 2: answers and account
  // -------------------------------------------------------------------------
  assessment: {
    submit: defineAction({
      input: z.object({
        assessmentId: z.string(),
        answers: answersSchema,
        // The medicine option chosen on the treatment page, if any.
        optionId: z.string().max(80).optional(),
        // "I'm ordering this for myself, and my answers are true", ticked on
        // every consultation.
        declaration: z.literal(true, {
          error:
            "Please confirm you're ordering for yourself and your answers are true.",
        }),
        // Required when the patient is not signed in yet.
        details: z
          .object({
            firstName: z.string().trim().min(1).max(100),
            lastName: z.string().trim().min(1).max(100),
            dob: z.iso.date(),
            phone: z
              .string()
              .trim()
              .regex(ukMobile, "Enter a UK mobile number"),
            email: z.email().optional(),
            password: z.string().min(10).max(72).optional(),
            agreeTerms: z.literal(true),
          })
          .optional(),
      }),
      handler: async (
        { assessmentId, answers, optionId, details: sent },
        context,
      ) => {
        const entry = await loadAssessment(assessmentId);
        const assessment = entry.data;

        // 1. Check the answers first, so a stopped assessment never creates
        //    an account or saves anything.
        const outcome = evaluate(assessment, answers as Answers);
        if (outcome.kind === "invalid") {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: `Please check your answer to: ${
              assessment.questions.find((q) => q.id === outcome.questionId)
                ?.label
            }`,
          });
        }
        if (outcome.kind === "stop") {
          throw new ActionError({
            code: "FORBIDDEN",
            message: "These answers mean we can't treat this online.",
          });
        }

        const db = getSupabaseAdmin();
        let user = context.locals.user;

        // Once a clinician has accepted their photo ID, name and date of
        // birth stay as they were checked: only the phone number can change.
        let details = sent;
        if (user && details) {
          const { data: profile } = await db
            .from("profiles")
            .select("first_name, last_name, dob")
            .eq("id", user.id)
            .maybeSingle();
          if (profile && (await latestCheckedIdentity(user.id))) {
            details = {
              ...details,
              firstName: profile.first_name,
              lastName: profile.last_name,
              dob: profile.dob,
            };
          }
        }

        if (details && ageOn(details.dob) < 18) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: "You must be 18 or over to use this service.",
          });
        }

        // 2. Create the account if the patient isn't signed in.
        if (!user) {
          if (!details?.email || !details.password) {
            throw new ActionError({
              code: "BAD_REQUEST",
              message: "Please enter your email and a password.",
            });
          }

          const { data: created, error } = await db.auth.admin.createUser({
            email: details.email,
            password: details.password,
            // Confirmed now so the journey isn't interrupted. Turn on email
            // verification before launch if the client wants it.
            email_confirm: true,
          });
          if (error || !created.user) {
            const exists = /already|registered|exists/i.test(
              error?.message ?? "",
            );
            throw new ActionError({
              code: exists ? "CONFLICT" : "INTERNAL_SERVER_ERROR",
              message: exists
                ? "There is already an account with this email. Please log in to continue."
                : "We couldn't create your account. Please try again.",
            });
          }

          const { error: signInError } =
            await context.locals.supabase.auth.signInWithPassword({
              email: details.email,
              password: details.password,
            });
          if (signInError) {
            throw new ActionError({
              code: "INTERNAL_SERVER_ERROR",
              message:
                "Your account was created, but we couldn't sign you in. Please log in.",
            });
          }
          user = created.user;
        }

        // 3. Save or update the profile.
        if (details) {
          const { error } = await db.from("profiles").upsert({
            id: user.id,
            first_name: details.firstName,
            last_name: details.lastName,
            dob: details.dob,
            phone: details.phone,
            updated_at: new Date().toISOString(),
          });
          if (error) {
            console.error("[assessment.submit] profile", error);
            throw new ActionError({
              code: "INTERNAL_SERVER_ERROR",
              message: "We couldn't save your details. Please try again.",
            });
          }
        } else {
          const { data: profile } = await db
            .from("profiles")
            .select("id")
            .eq("id", user.id)
            .maybeSingle();
          if (!profile) {
            throw new ActionError({
              code: "BAD_REQUEST",
              message: "Please enter your details.",
            });
          }
        }

        // 4. Save the consultation.
        const clean = cleanAnswers(assessment, answers as Answers);
        const { data: consultation, error } = await db
          .from("consultations")
          .insert({
            user_id: user.id,
            treatment_slug: entry.data.treatment.id,
            assessment_id: entry.id,
            assessment_title: assessment.title,
            answers: {
              raw: clean,
              snapshot: snapshotAnswers(assessment, clean),
            },
            flags: outcome.flags,
            // Unknown ids are dropped: the patient picks again at checkout.
            product_option_id:
              findOption(assessment.order, optionId)?.id ?? null,
            patient_declared_at: new Date().toISOString(),
          })
          .select("id, reference")
          .single();

        if (error || !consultation) {
          console.error("[assessment.submit] consultation", error);
          throw new ActionError({
            code: "INTERNAL_SERVER_ERROR",
            message: "We couldn't save your assessment. Please try again.",
          });
        }

        return { consultationId: consultation.id as string };
      },
    }),
  },

  // -------------------------------------------------------------------------
  // Step 3: order and payment (Cashflows hosted payment page)
  // -------------------------------------------------------------------------
  order: {
    // Starts a payment: returns the Cashflows page to send the patient to.
    // The order itself is saved once Cashflows confirms the payment (see
    // src/lib/payments/settle.ts).
    checkout: defineAction({
      input: z.object({
        consultationId: z.uuid(),
        // Required when the assessment has medicine options.
        optionId: z.string().max(80).optional(),
        deliveryMethod: z.string(),
        address: z.object({
          line1: z.string().trim().min(1).max(200),
          line2: z.string().trim().max(200).optional(),
          city: z.string().trim().min(1).max(100),
          postcode: z.string().trim().regex(ukPostcode, "Enter a UK postcode"),
        }),
        // Make this the patient's default delivery address. Their first
        // address is always saved.
        saveAddress: z.boolean().optional(),
      }),
      handler: async (input, context) => {
        const user = context.locals.user;
        if (!user) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "Please log in to continue.",
          });
        }

        const consultation = await loadOwnConsultation(
          input.consultationId,
          user.id,
        );
        // An earlier attempt may have been paid without the patient coming
        // back (closed tab): check before taking money again.
        if (
          consultation.status !== "awaiting_payment" ||
          (await settleOpenAttempts(consultation.id))
        ) {
          return await alreadyPaid(consultation.id);
        }

        // Prices always come from the assessment file, never the browser.
        const { order } = (await loadAssessment(consultation.assessment_id))
          .data;
        const delivery = order.deliveryOptions.find(
          (d) => d.id === input.deliveryMethod,
        );
        if (!delivery) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: "Please choose a delivery method.",
          });
        }
        const line = orderLine(
          order,
          input.optionId ?? consultation.product_option_id,
        );
        if (!line) {
          throw new ActionError({
            code: "BAD_REQUEST",
            message: "Please choose your treatment.",
          });
        }

        const db = getSupabaseAdmin();
        const { data: profile } = await db
          .from("profiles")
          .select("first_name, last_name, phone")
          .eq("id", user.id)
          .single();

        const total = line.pricePence + delivery.pricePence;
        // Cashflows refuses a repeated order number, so each attempt gets
        // its own: TOD-1003-LZ4K2A.
        const orderNumber = `${consultation.reference}-${Date.now().toString(36).toUpperCase()}`;
        const address = {
          ...input.address,
          postcode: input.address.postcode.toUpperCase(),
        };

        // Remember the address for next time. A one-off address (work, a
        // hotel) doesn't replace the saved one unless they asked.
        const { data: saved } = await db
          .from("profiles")
          .select("delivery_address")
          .eq("id", user.id)
          .maybeSingle();
        if (input.saveAddress || !saved?.delivery_address) {
          const { error } = await db
            .from("profiles")
            .update({ delivery_address: address })
            .eq("id", user.id);
          if (error) console.error("[order.checkout] save address", error);
        }

        let job;
        try {
          job = await createPaymentJob({
            amountPence: total,
            orderNumber,
            email: user.email ?? "",
            name: `${profile?.first_name ?? ""} ${profile?.last_name ?? ""}`.trim(),
            returnUrl: new URL(
              "/api/payments/cashflows/return",
              context.url.origin,
            ).href,
            shipping: {
              firstName: profile?.first_name ?? "",
              lastName: profile?.last_name ?? "",
              ...address,
              phone: profile?.phone,
            },
          });
        } catch (error) {
          console.error("[order.checkout] cashflows", error);
          throw new ActionError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "We couldn't start the payment. You have not been charged. Please try again.",
          });
        }

        const { error } = await db.from("payment_attempts").insert({
          job_reference: job.jobReference,
          payment_reference: job.paymentReference,
          consultation_id: consultation.id,
          user_id: user.id,
          order_number: orderNumber,
          amount_pence: total,
          order_details: {
            product_name: line.name,
            product_price_pence: line.pricePence,
            product_option_id: line.optionId,
            delivery_method: delivery.label,
            delivery_price_pence: delivery.pricePence,
            total_pence: total,
            delivery_address: address,
          },
        });
        if (error) {
          console.error("[order.checkout] attempt", error);
          throw new ActionError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "We couldn't start the payment. You have not been charged. Please try again.",
          });
        }

        return { paid: false as const, checkoutUrl: job.checkoutUrl };
      },
    }),
  },

  // -------------------------------------------------------------------------
  // Step 4: photo ID, then send everything to Semble
  // -------------------------------------------------------------------------
  identity: {
    upload: defineAction({
      accept: "form",
      input: z.object({
        consultationId: z.uuid(),
        photoId: z.instanceof(File),
        facePhoto: z.instanceof(File),
      }),
      handler: async ({ consultationId, photoId, facePhoto }, context) => {
        const user = context.locals.user;
        if (!user) {
          throw new ActionError({
            code: "UNAUTHORIZED",
            message: "Please log in to continue.",
          });
        }

        const consultation = await loadOwnConsultation(consultationId, user.id);
        if (consultation.status !== "awaiting_identity") {
          throw new ActionError({
            code: "CONFLICT",
            message:
              consultation.status === "awaiting_payment"
                ? "Please complete payment first."
                : "Your photo ID has already been received.",
          });
        }

        const files = [
          { kind: "photo-id", label: "Photo ID", file: photoId },
          { kind: "face-photo", label: "Face photo", file: facePhoto },
        ];

        for (const { label, file } of files) {
          if (!ID_TYPES.includes(file.type)) {
            throw new ActionError({
              code: "BAD_REQUEST",
              message: `${label}: please upload a JPG, PNG or HEIC photo.`,
            });
          }
          if (file.size === 0 || file.size > MAX_ID_BYTES) {
            throw new ActionError({
              code: "BAD_REQUEST",
              message: `${label}: the photo must be under 10 MB.`,
            });
          }
        }

        const db = getSupabaseAdmin();
        const documents = [];

        for (const { kind, label, file } of files) {
          const extension = file.type.split("/")[1] ?? "jpg";
          const path = `${user.id}/${consultation.id}/${kind}.${extension}`;
          const { error } = await db.storage
            .from("identity-documents")
            .upload(path, file, { contentType: file.type, upsert: true });
          if (error) {
            console.error("[identity.upload]", error);
            throw new ActionError({
              code: "INTERNAL_SERVER_ERROR",
              message: "We couldn't upload your photos. Please try again.",
            });
          }
          documents.push({
            kind,
            path,
            name: `${consultation.reference} ${label}.${extension}`,
          });
        }

        await db
          .from("consultations")
          .update({
            status: "submitted",
            identity_documents: documents,
            updated_at: new Date().toISOString(),
          })
          .eq("id", consultation.id);

        // The patient's submission is complete whatever happens next. A
        // failed sync is logged in semble_syncs and can be retried.
        const sync = await syncConsultation(consultation.id);

        return {
          reference: consultation.reference as string,
          semble: sync.status,
        };
      },
    }),
  },
};
