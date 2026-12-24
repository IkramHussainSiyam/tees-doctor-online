-- Decision emails: the patient is emailed (through Semble) when a clinician
-- approves or declines. Tracked per decision, so an approval later reversed
-- by a decline sends both emails, and nothing is sent twice.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run.

alter table public.consultations
  -- The decision ('approved' / 'declined') the patient was last told about.
  add column if not exists decision_notified_status text,
  add column if not exists decision_notified_at timestamptz,
  -- Why the last email failed; retried by the next Semble decision check.
  add column if not exists decision_notify_error text;
