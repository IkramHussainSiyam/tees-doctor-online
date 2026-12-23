-- Tees Doctor Online: chosen medicine option and clinician decisions.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

-- ---------------------------------------------------------------------------
-- 1. The medicine option the patient chose (product, strength, pack), as the
--    id in the assessment file, e.g. "regaine-foam-5-1m".
-- ---------------------------------------------------------------------------
alter table public.consultations
  add column if not exists product_option_id text;

-- The option that was paid for (copied from the payment attempt).
alter table public.orders
  add column if not exists product_option_id text;

-- ---------------------------------------------------------------------------
-- 2. The clinician's decision. `status` already has approved / declined;
--    these record when, how and why.
-- ---------------------------------------------------------------------------
alter table public.consultations
  add column if not exists decided_at timestamptz,
  -- 'semble-label' (clinician added a label in Semble) or 'admin' (team API)
  add column if not exists decision_source text,
  -- Shown to the patient when declined, if the clinician gave one.
  add column if not exists decision_note text;

-- ---------------------------------------------------------------------------
-- 3. Declined: the payment is refunded automatically.
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists refund_reference text,
  add column if not exists refunded_at timestamptz;

-- ---------------------------------------------------------------------------
-- 4. Semble events we act on (decision labels): when and with what result.
--    A failed one is retried when Semble sends it again.
-- ---------------------------------------------------------------------------
alter table public.semble_events
  add column if not exists processed_at timestamptz,
  add column if not exists process_result text;
