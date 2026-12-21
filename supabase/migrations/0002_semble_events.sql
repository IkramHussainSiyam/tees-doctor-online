-- Tees Doctor Online: Semble webhook events and test cleanup.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

-- ---------------------------------------------------------------------------
-- Every webhook Semble sends us, exactly as received. For now this is how we
-- learn which events fire when a clinician approves or declines; later the
-- same table drives order status updates.
-- ---------------------------------------------------------------------------
create table if not exists public.semble_events (
  event_id text primary key, -- Semble's eventId: a resend is ignored
  event_type text not null,
  subscription_id text,
  identifiers jsonb not null default '{}'::jsonb,
  metadata jsonb,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

create index if not exists semble_events_type_idx
  on public.semble_events (event_type, received_at desc);

-- Server only: no policies, so no patient can read it.
alter table public.semble_events enable row level security;

-- ---------------------------------------------------------------------------
-- Test patients removed from Semble by scripts/semble-cleanup.mjs
-- ---------------------------------------------------------------------------
alter table public.semble_syncs
  drop constraint if exists semble_syncs_status_check;

alter table public.semble_syncs
  add constraint semble_syncs_status_check
  check (status in ('pending', 'success', 'failed', 'deleted'));
