-- Tees Doctor Online: patients, consultations, orders and the Semble sync log.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- Security model: patients can only READ their own rows. Every write goes
-- through the website's server with the secret key, after the server has
-- re-checked the answers. So a patient cannot mark an order paid, change
-- answers after submitting, or skip a stop rule.

-- ---------------------------------------------------------------------------
-- Profiles: one per patient account (auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  dob date not null,
  phone text not null,
  semble_patient_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Consultations: one per completed assessment
-- ---------------------------------------------------------------------------
create sequence if not exists public.consultation_reference_seq start 1001;

create table if not exists public.consultations (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'TOD-' || nextval('public.consultation_reference_seq'),
  user_id uuid not null references auth.users (id) on delete cascade,
  treatment_slug text not null,
  assessment_id text not null,
  assessment_title text not null,
  -- Snapshot of every question and answer as the patient saw them, so the
  -- record still reads correctly if the assessment content changes later.
  answers jsonb not null,
  -- Answers the rules marked for the clinician to look at.
  flags jsonb not null default '[]'::jsonb,
  status text not null default 'awaiting_payment' check (status in (
    'awaiting_payment', -- questions done, account created
    'awaiting_identity', -- paid, waiting for photo ID
    'submitted',        -- ID uploaded, waiting for clinician
    'approved',
    'declined',
    'dispatched'
  )),
  identity_documents jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists consultations_user_id_idx
  on public.consultations (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Orders: delivery and payment for a consultation
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null unique
    references public.consultations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  product_name text not null,
  product_price_pence integer not null,
  delivery_method text not null,
  delivery_price_pence integer not null,
  total_pence integer not null,
  delivery_address jsonb not null,
  payment_provider text not null default 'mock',
  payment_reference text,
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Semble sync log: one row per consultation, retried until it succeeds
-- ---------------------------------------------------------------------------
create table if not exists public.semble_syncs (
  consultation_id uuid primary key
    references public.consultations (id) on delete cascade,
  mode text not null check (mode in ('dry-run', 'live')),
  status text not null default 'pending'
    check (status in ('pending', 'success', 'failed')),
  attempts integer not null default 0,
  last_error text,
  semble_patient_id text,
  semble_consultation_id text,
  -- What was (or in dry-run, would have been) sent to Semble.
  payload jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security: read your own rows, nothing else
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.consultations enable row level security;
alter table public.orders enable row level security;
alter table public.semble_syncs enable row level security; -- server only

drop policy if exists "Read own profile" on public.profiles;
create policy "Read own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

drop policy if exists "Read own consultations" on public.consultations;
create policy "Read own consultations" on public.consultations
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Read own orders" on public.orders;
create policy "Read own orders" on public.orders
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Private storage bucket for photo ID. Only the server reads and writes it.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'identity-documents',
  'identity-documents',
  false,
  10485760, -- 10 MB
  array['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
)
on conflict (id) do nothing;
