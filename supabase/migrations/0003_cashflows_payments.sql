-- Cashflows payments.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- Each click on "Pay" creates a payment job at Cashflows and one row here,
-- holding the order exactly as the patient chose it (address, delivery,
-- total). The `orders` row is only written once Cashflows confirms the money
-- was taken, from that snapshot. So a patient who changes delivery between
-- attempts, or pays in two tabs, can never end up with an order that doesn't
-- match what they paid.

create table if not exists public.payment_attempts (
  -- Cashflows' payment job reference.
  job_reference text primary key,
  payment_reference text,
  consultation_id uuid not null
    references public.consultations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Sent to Cashflows; unique per attempt (e.g. TOD-1003-LZ4K2A).
  order_number text not null unique,
  amount_pence integer not null,
  -- The order as chosen, copied into `orders` once paid.
  order_details jsonb not null,
  -- pending: not paid yet. paid: this attempt became the order.
  -- duplicate: paid, but the consultation was already paid by another
  -- attempt. Needs a refund in the Cashflows portal.
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'cancelled', 'duplicate')),
  -- Cashflows' own status word, as last seen (Pending, Paid, ...).
  provider_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_attempts_consultation_idx
  on public.payment_attempts (consultation_id);

-- Server only: no policies, so patients can't read or write it directly.
alter table public.payment_attempts enable row level security;

-- Which Cashflows payment job paid for the order.
alter table public.orders
  add column if not exists payment_job_reference text unique;
