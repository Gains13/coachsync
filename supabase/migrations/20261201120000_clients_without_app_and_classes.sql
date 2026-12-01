-- 1) Clients without the app: people the trainer programs and tracks in
--    CoachSync who don't use the app (yet, or ever). They have a client
--    record but no usable login; the trainer can give them app access later.
-- 2) Classes: small group / bootcamp classes with a roster, programmed
--    sessions, and attendance.
--
-- Safe to run more than once. Needs public.is_trainer() from the
-- 20261024120000_training_sessions migration.

-- ---------- 1. Clients without the app ----------
alter table public.profiles
  add column if not exists app_access text not null default 'active';

alter table public.profiles
  drop constraint if exists profiles_app_access_check;

alter table public.profiles
  add constraint profiles_app_access_check
  check (app_access in ('active', 'none'));

-- ---------- 2. Classes ----------
create table if not exists public.class_groups (
  id uuid primary key default gen_random_uuid(),
  trainer_user_id uuid references auth.users (id) on delete set null default auth.uid(),
  name text not null,
  class_type text not null default 'small_group',
  -- Weekdays the class runs: 0 = Monday ... 6 = Sunday.
  days smallint[] not null default '{}',
  start_time text not null default '',
  location text not null default '',
  notes text not null default '',
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.class_groups
  drop constraint if exists class_groups_type_check;

alter table public.class_groups
  add constraint class_groups_type_check
  check (class_type in ('small_group', 'bootcamp', 'other'));

create table if not exists public.class_group_members (
  group_id uuid not null references public.class_groups (id) on delete cascade,
  client_user_id uuid not null references auth.users (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (group_id, client_user_id)
);

create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.class_groups (id) on delete cascade,
  session_date date not null,
  title text not null default '',
  focus text not null default '',
  notes text not null default '',
  -- The workout: [{ name, format, rounds, work, rest, minutes, notes,
  --                 exercises: [{ name, prescription, notes, easier, harder, imageUrl }] }]
  blocks jsonb not null default '[]'::jsonb,
  attendee_ids uuid[] not null default '{}',
  status text not null default 'planned',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.class_sessions
  drop constraint if exists class_sessions_status_check;

alter table public.class_sessions
  add constraint class_sessions_status_check
  check (status in ('planned', 'done'));

create index if not exists class_sessions_group_date_idx
  on public.class_sessions (group_id, session_date desc);

create index if not exists class_group_members_client_idx
  on public.class_group_members (client_user_id);

alter table public.class_groups enable row level security;
alter table public.class_group_members enable row level security;
alter table public.class_sessions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'class_groups'
      and policyname = 'Trainers manage classes'
  ) then
    create policy "Trainers manage classes"
      on public.class_groups for all to authenticated
      using (public.is_trainer()) with check (public.is_trainer());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'class_group_members'
      and policyname = 'Trainers manage class rosters'
  ) then
    create policy "Trainers manage class rosters"
      on public.class_group_members for all to authenticated
      using (public.is_trainer()) with check (public.is_trainer());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'class_sessions'
      and policyname = 'Trainers manage class sessions'
  ) then
    create policy "Trainers manage class sessions"
      on public.class_sessions for all to authenticated
      using (public.is_trainer()) with check (public.is_trainer());
  end if;
end;
$$;
