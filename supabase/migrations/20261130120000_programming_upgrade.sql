-- Programming upgrade: in-person vs online clients, RPE, exercise pictures,
-- per-set logging for personal workouts, and saved client routines.
--
-- Safe to run more than once. Paste into the Supabase SQL editor, or run
-- `supabase db push`.

-- 1. Coaching type. In-person clients only see a programmed workout after the
--    trainer has completed it with them (a 'program' workout_submission exists).
alter table public.profiles
  add column if not exists coaching_type text not null default 'online';

alter table public.profiles
  drop constraint if exists profiles_coaching_type_check;

alter table public.profiles
  add constraint profiles_coaching_type_check
  check (coaching_type in ('online', 'in_person'));

-- 2. RPE + pictures on programmed exercises.
alter table public.client_plan_exercises
  add column if not exists rpe text,
  add column if not exists image_url text;

alter table public.exercise_library
  add column if not exists image_url text;

-- What the client (or trainer, in session) reported.
alter table public.workout_submission_exercises
  add column if not exists rpe text;

-- 3. Personal workouts: set-by-set logging like the session logger.
--    logged_sets: [{"weight": "135", "reps": "8", "rpe": "8", "done": true}, ...]
alter table public.personal_workout_exercises
  add column if not exists logged_sets jsonb not null default '[]'::jsonb,
  add column if not exists rpe text;

-- 4. Routines a client designs for themselves and can start again later.
create table if not exists public.client_workout_templates (
  id uuid primary key default gen_random_uuid(),
  client_user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  exercises jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists client_workout_templates_client_idx
  on public.client_workout_templates (client_user_id, updated_at desc);

alter table public.client_workout_templates enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'client_workout_templates'
      and policyname = 'Clients manage own routines'
  ) then
    create policy "Clients manage own routines"
      on public.client_workout_templates
      for all to authenticated
      using (client_user_id = auth.uid())
      with check (client_user_id = auth.uid());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'client_workout_templates'
      and policyname = 'Trainers read client routines'
  ) then
    create policy "Trainers read client routines"
      on public.client_workout_templates
      for select to authenticated
      using (public.is_trainer());
  end if;
end;
$$;

-- 5. Storage for custom exercise pictures (public read, trainer write).
insert into storage.buckets (id, name, public)
values ('exercise-images', 'exercise-images', true)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Trainers upload exercise images'
  ) then
    create policy "Trainers upload exercise images"
      on storage.objects
      for insert to authenticated
      with check (bucket_id = 'exercise-images' and public.is_trainer());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Trainers change exercise images'
  ) then
    create policy "Trainers change exercise images"
      on storage.objects
      for update to authenticated
      using (bucket_id = 'exercise-images' and public.is_trainer());
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Anyone reads exercise images'
  ) then
    create policy "Anyone reads exercise images"
      on storage.objects
      for select
      using (bucket_id = 'exercise-images');
  end if;
end;
$$;
