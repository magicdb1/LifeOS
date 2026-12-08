-- LifeOS sync table. Run once in Supabase: SQL Editor → New query → paste → Run.
-- One row per app record (habit, grade, log entry …), stored as JSON, last write wins.

create table if not exists public.records (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text    not null,
  id         text    not null,
  data       jsonb,
  deleted    boolean not null default false,
  updated_at bigint  not null,                       -- client change time (ms), decides conflicts
  server_ts  timestamptz not null default now(),     -- server time, used as pull cursor
  primary key (user_id, tbl, id)
);

create index if not exists records_pull_idx on public.records (user_id, server_ts);

-- Logged-in users may use the table (newer projects don't grant this automatically); RLS below limits it to own rows
grant select, insert, update, delete on public.records to authenticated;
revoke all on public.records from anon;
grant select, insert, update, delete on public.records to service_role;

-- Row Level Security: everyone sees and writes only their own rows
alter table public.records enable row level security;

drop policy if exists "own rows" on public.records;
create policy "own rows" on public.records
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Last write wins: ignore updates that are not newer; stamp server time on every accepted write
create or replace function public.records_lww()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null;
  end if;
  new.server_ts := now();
  return new;
end;
$$;

drop trigger if exists records_lww on public.records;
create trigger records_lww
  before insert or update on public.records
  for each row execute function public.records_lww();

-- Realtime: devices are told right away when another device uploads a change (RLS still applies,
-- every account only hears about its own rows). Safe to run again.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'records'
  ) then
    alter publication supabase_realtime add table public.records;
  end if;
end $$;
