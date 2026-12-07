-- LifeOS push reminders. Run once in Supabase: SQL Editor → New query → paste → Run.
-- One row per device that allows notifications, with that device's reminder times.

create table if not exists public.push_subscriptions (
  endpoint   text primary key,                -- the device's push address
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh     text not null,
  auth       text not null,
  tz         text not null default 'Europe/Zurich',
  habit_time text,                            -- 'HH:MM' or null = off
  exam_time  text,
  todo_time  text,
  last_sent  jsonb not null default '{}'::jsonb,  -- { habits: '2026-12-07', … } so each reminder goes out once a day
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select, insert, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;  -- for the reminders function
grant select on public.records to service_role;
revoke all on public.push_subscriptions from anon;

alter table public.push_subscriptions enable row level security;

drop policy if exists "own subscriptions" on public.push_subscriptions;
create policy "own subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- v2: weekly/monthly summary time (existing devices get 19:00)
alter table public.push_subscriptions add column if not exists review_time text default '19:00';
