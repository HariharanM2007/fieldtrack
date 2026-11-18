-- Run this once in Supabase: SQL Editor > New query > paste > Run

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (length(btrim(username)) > 0),  -- UNIQUE on text is case sensitive: "Ravi" and "ravi" are different
  created_at timestamptz not null default now()
);

create table if not exists activity_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references users(id),
  username text not null,
  action text not null check (action in ('Start','Visit Complete','End session')),
  recorded_at timestamptz not null default now(),   -- trusted UTC server time
  device_time timestamptz not null default now(),   -- trusted UTC server time
  latitude double precision not null,
  longitude double precision not null,
  accuracy_m real,
  address text                                      -- reverse-geocoded location
);

alter table users enable row level security;
alter table activity_log enable row level security;

-- Make the project database's default display timezone IST.
-- This changes how timestamptz values are rendered; stored values remain exact instants.
alter database postgres set timezone to 'Asia/Kolkata';

-- Existing databases: ensure server timestamps are used consistently.
alter table activity_log alter column recorded_at set default now();
alter table activity_log alter column device_time set default now();
update activity_log set device_time = recorded_at where device_time is null;
alter table activity_log alter column device_time set not null;

-- Temporary open policies (no passwords yet). Tighten when real auth is added.
drop policy if exists "anon sign up" on users;
drop policy if exists "anon look up" on users;
drop policy if exists "anon log" on activity_log;
drop policy if exists "anon read log" on activity_log;
create policy "anon sign up"  on users        for insert to anon with check (true);
create policy "anon look up"  on users        for select to anon using (true);
create policy "anon log"      on activity_log for insert to anon with check (true);
create policy "anon read log" on activity_log for select to anon using (true);

-- Example queries
-- select * from activity_log order by recorded_at desc;
-- select username, action, recorded_at, address from activity_log where username = 'Ravi' order by recorded_at;
-- select username, count(*) as visits from activity_log where action = 'Visit Complete' group by username;
-- Indian time:
-- select username, action,
--        recorded_at at time zone 'Asia/Kolkata' as indian_recorded_time,
--        device_time at time zone 'Asia/Kolkata' as indian_device_time,
--        address
-- from activity_log order by recorded_at desc;

-- Added in review: speeds up "last action for this user" (runs on every login/app launch).
-- If you already ran the schema earlier, just run this one line in the SQL Editor:
create index if not exists activity_log_user_time_idx on activity_log (user_id, recorded_at desc);
