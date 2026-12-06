-- ============================================
-- ABSENT - Profile Fields & Timetable Entries
-- Migration: 0002_profile_fields_and_timetable.sql
-- ============================================

-- Add academic profile fields used by /profile
alter table public.profiles
  add column if not exists program text,
  add column if not exists department text;


-- Update signup profile trigger function to persist optional metadata
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    full_name,
    department,
    program
  )
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    nullif(
      trim(new.raw_user_meta_data ->> 'department'),
      ''
    ),
    nullif(
      trim(new.raw_user_meta_data ->> 'program'),
      ''
    )
  );

  return new;
end;
$$;


-- ============================================
-- TIMETABLE ENTRIES
-- ============================================

create table if not exists public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  semester_id uuid not null references public.semesters(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,

  day_of_week smallint not null,
  start_time time without time zone not null,
  end_time time without time zone not null,
  venue text,
  notes text,

  created_at timestamptz not null default now(),

  constraint timetable_entries_day_of_week_check
    check (day_of_week >= 1 and day_of_week <= 7),

  constraint timetable_valid_time
    check (end_time > start_time)
);


-- ============================================
-- INDEXES
-- ============================================

create index if not exists timetable_entries_user_id_idx
on public.timetable_entries(user_id);

create index if not exists timetable_entries_semester_id_idx
on public.timetable_entries(semester_id);

create index if not exists timetable_entries_course_id_idx
on public.timetable_entries(course_id);


-- ============================================
-- ROW LEVEL SECURITY
-- ============================================

alter table public.timetable_entries enable row level security;

drop policy if exists "Users can view their own timetable" on public.timetable_entries;
create policy "Users can view their own timetable"
on public.timetable_entries
for select
to authenticated
using (user_id = auth.uid());

drop policy if exists "Users can insert their own timetable" on public.timetable_entries;
create policy "Users can insert their own timetable"
on public.timetable_entries
for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.semesters
    where semesters.id = timetable_entries.semester_id
      and semesters.user_id = auth.uid()
  )
  and exists (
    select 1
    from public.courses
    where courses.id = timetable_entries.course_id
      and courses.user_id = auth.uid()
      and courses.semester_id = timetable_entries.semester_id
  )
);

drop policy if exists "Users can update their own timetable" on public.timetable_entries;
create policy "Users can update their own timetable"
on public.timetable_entries
for update
to authenticated
using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.semesters
    where semesters.id = timetable_entries.semester_id
      and semesters.user_id = auth.uid()
  )
  and exists (
    select 1
    from public.courses
    where courses.id = timetable_entries.course_id
      and courses.user_id = auth.uid()
      and courses.semester_id = timetable_entries.semester_id
  )
);

drop policy if exists "Users can delete their own timetable" on public.timetable_entries;
create policy "Users can delete their own timetable"
on public.timetable_entries
for delete
to authenticated
using (user_id = auth.uid());


-- ============================================
-- PARENT OWNERSHIP CHECKS FOR COURSES & ABSENCES
-- Aligns RLS with live database policies
-- ============================================

drop policy if exists "Users can create their own courses" on public.courses;
create policy "Users can create their own courses"
on public.courses
for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.semesters
    where semesters.id = courses.semester_id
      and semesters.user_id = auth.uid()
  )
);

drop policy if exists "Users can update their own courses" on public.courses;
create policy "Users can update their own courses"
on public.courses
for update
to authenticated
using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.semesters
    where semesters.id = courses.semester_id
      and semesters.user_id = auth.uid()
  )
);

drop policy if exists "Users can create their own absences" on public.absences;
create policy "Users can create their own absences"
on public.absences
for insert
to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.courses
    where courses.id = absences.course_id
      and courses.user_id = auth.uid()
  )
);

drop policy if exists "Users can update their own absences" on public.absences;
create policy "Users can update their own absences"
on public.absences
for update
to authenticated
using (user_id = auth.uid())
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.courses
    where courses.id = absences.course_id
      and courses.user_id = auth.uid()
  )
);
