-- Tees Doctor Online: account deletion and profile photos.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.
--
-- When a patient deletes their account:
--   deleted now   login, profile, profile photo, photo ID files, unpaid and
--                 unsubmitted assessments, unpaid payment attempts
--   kept, locked  consultations a clinician has decided on (declined or
--                 dispatched), with their order and successful payments.
--                 Unlinked from any login, readable by no patient, and
--                 deleted automatically once `retain_until` passes.
--
-- Until now every table deleted its rows with the login (on delete cascade),
-- which would also have wiped the clinical and payment records the clinic
-- has to keep. Those links now become empty instead.

-- ---------------------------------------------------------------------------
-- 1. Retained records survive the login being deleted
-- ---------------------------------------------------------------------------
alter table public.consultations alter column user_id drop not null;
alter table public.consultations drop constraint if exists consultations_user_id_fkey;
alter table public.consultations
  add constraint consultations_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

alter table public.orders alter column user_id drop not null;
alter table public.orders drop constraint if exists orders_user_id_fkey;
alter table public.orders
  add constraint orders_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

alter table public.payment_attempts alter column user_id drop not null;
alter table public.payment_attempts drop constraint if exists payment_attempts_user_id_fkey;
alter table public.payment_attempts
  add constraint payment_attempts_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

-- Who the retained record belongs to, copied from the profile when the
-- account is deleted, so the clinic can still identify the patient.
alter table public.consultations
  add column if not exists patient_snapshot jsonb,
  add column if not exists account_deleted_at timestamptz,
  add column if not exists retain_until timestamptz;

create index if not exists consultations_retain_until_idx
  on public.consultations (retain_until)
  where retain_until is not null;

-- ---------------------------------------------------------------------------
-- 2. Deletion log: proof each request was carried out. No personal details.
-- ---------------------------------------------------------------------------
create table if not exists public.account_deletions (
  id uuid primary key default gen_random_uuid(),
  -- The deleted login's id. It no longer points to anything.
  user_id uuid not null,
  deleted_at timestamptz not null default now(),
  retained_consultations integer not null default 0,
  removed_consultations integer not null default 0,
  retain_until timestamptz
);

-- Server only: no policies.
alter table public.account_deletions enable row level security;

-- ---------------------------------------------------------------------------
-- 3. The database part of a deletion, in one transaction.
--    Files and the login itself are removed by the website afterwards.
--    Safe to run twice: a second run finds nothing left to change.
-- ---------------------------------------------------------------------------
create or replace function public.delete_patient_account(
  p_user_id uuid,
  p_retention_years integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snapshot jsonb;
  v_removed integer;
  v_retained integer;
  v_retain_until timestamptz;
begin
  if p_retention_years is null or p_retention_years < 1 then
    raise exception 'retention years must be at least 1';
  end if;

  -- Refuse while anything is still in progress. The website checks this
  -- first with a friendly message; this is the safety net.
  if exists (
    select 1 from public.consultations
    where user_id = p_user_id
      and status in ('awaiting_identity', 'submitted', 'approved')
  ) or exists (
    select 1 from public.payment_attempts
    where user_id = p_user_id and status = 'duplicate'
  ) then
    raise exception 'account has consultations or payments in progress';
  end if;

  select jsonb_build_object(
    'first_name', p.first_name,
    'last_name', p.last_name,
    'dob', p.dob,
    'phone', p.phone,
    'email', u.email,
    'semble_patient_id', p.semble_patient_id
  )
  into v_snapshot
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = p_user_id;

  -- Never paid and never seen by a clinician: nothing to keep.
  with removed as (
    delete from public.consultations
    where user_id = p_user_id and status = 'awaiting_payment'
    returning 1
  )
  select count(*) into v_removed from removed;

  -- Payment attempts that never took money.
  delete from public.payment_attempts
  where user_id = p_user_id
    and status in ('pending', 'failed', 'cancelled');

  -- What Semble was sent is in Semble; drop our copy of it.
  update public.semble_syncs s
  set payload = null
  from public.consultations c
  where c.id = s.consultation_id and c.user_id = p_user_id;

  -- Lock away what has to be kept. Photo ID files are deleted by the
  -- website, so their list is emptied here.
  with retained as (
    update public.consultations
    set user_id = null,
        patient_snapshot = coalesce(v_snapshot, patient_snapshot),
        identity_documents = '[]'::jsonb,
        account_deleted_at = now(),
        retain_until = created_at + make_interval(years => p_retention_years),
        updated_at = now()
    where user_id = p_user_id
    returning retain_until
  )
  select count(*), max(retain_until) into v_retained, v_retain_until from retained;

  update public.orders set user_id = null where user_id = p_user_id;
  update public.payment_attempts set user_id = null where user_id = p_user_id;

  insert into public.account_deletions
    (user_id, retained_consultations, removed_consultations, retain_until)
  values (p_user_id, v_retained, v_removed, v_retain_until);

  return jsonb_build_object(
    'retained', v_retained,
    'removed', v_removed,
    'retain_until', v_retain_until
  );
end;
$$;

-- Only the website's server (secret key) may call it.
revoke all on function public.delete_patient_account(uuid, integer) from public, anon, authenticated;
grant execute on function public.delete_patient_account(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Delete retained records once their retention period ends.
--    Orders, payments and the Semble log go with them (on delete cascade).
--    To run it daily, enable pg_cron (Database -> Extensions) and run:
--      select cron.schedule('purge-expired-records', '15 3 * * *',
--        'select public.purge_expired_records()');
-- ---------------------------------------------------------------------------
create or replace function public.purge_expired_records()
returns integer
language sql
security definer
set search_path = ''
as $$
  with purged as (
    delete from public.consultations
    where retain_until is not null and retain_until < now()
    returning 1
  )
  select count(*)::integer from purged;
$$;

revoke all on function public.purge_expired_records() from public, anon, authenticated;
grant execute on function public.purge_expired_records() to service_role;

-- ---------------------------------------------------------------------------
-- 5. Profile photos: private bucket, shown through short-lived signed links
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists avatar_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  5242880, -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
