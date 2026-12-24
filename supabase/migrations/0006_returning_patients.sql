-- Returning patients: a saved delivery address, photo ID that isn't asked
-- for again once a clinician has accepted it, and the patient's declaration
-- on every consultation.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

-- The address used for deliveries unless the patient picks another one.
-- { line1, line2?, city, postcode }
alter table public.profiles
  add column if not exists delivery_address jsonb;

alter table public.consultations
  -- Photo ID wasn't asked for again: it was checked on this earlier
  -- consultation (approved by a clinician, within the validity period).
  add column if not exists identity_reused_from uuid
    references public.consultations (id) on delete set null,
  -- When the patient confirmed they're ordering for themselves and their
  -- answers are true.
  add column if not exists patient_declared_at timestamptz;
