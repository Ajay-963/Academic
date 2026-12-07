-- ============================================
-- ACADEMIC - Student Educational Profile Expansion
-- Migration: 0003_student_educational_profile.sql
-- ============================================

-- 1. Add missing student educational profile columns idempotently
alter table public.profiles
  add column if not exists college_name text,
  add column if not exists current_year smallint,
  add column if not exists admission_year smallint,
  add column if not exists expected_graduation_year smallint;


-- 2. Add nullable-compatible academic validation constraints idempotently
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_current_year_valid'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_current_year_valid
      check (
        current_year is null
        or (current_year >= 1 and current_year <= 10)
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_admission_year_valid'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_admission_year_valid
      check (
        admission_year is null
        or (admission_year >= 1900 and admission_year <= 2100)
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_expected_graduation_year_valid'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_expected_graduation_year_valid
      check (
        expected_graduation_year is null
        or (
          expected_graduation_year >= 1900
          and expected_graduation_year <= 2100
        )
      );
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_academic_timeline_valid'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_academic_timeline_valid
      check (
        admission_year is null
        or expected_graduation_year is null
        or (
          expected_graduation_year > admission_year
          and (
            current_year is null
            or current_year <= expected_graduation_year - admission_year
          )
        )
      );
  end if;
end;
$$;


-- 3. Update signup profile trigger function to safely persist educational metadata
--    Preserves SECURITY DEFINER, search_path, full_name/name fallback, and NULL safety.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_year_raw text;
  v_admission_year_raw text;
  v_graduation_year_raw text;
  v_current_year smallint;
  v_admission_year smallint;
  v_expected_graduation_year smallint;
begin
  v_current_year_raw := nullif(trim(new.raw_user_meta_data ->> 'current_year'), '');
  v_admission_year_raw := nullif(trim(new.raw_user_meta_data ->> 'admission_year'), '');
  v_graduation_year_raw := nullif(trim(new.raw_user_meta_data ->> 'expected_graduation_year'), '');

  -- Validate length and numeric range before casting to SMALLINT to prevent overflow or check errors
  v_current_year := case
    when v_current_year_raw ~ '^\d{1,2}$'
      and v_current_year_raw::integer between 1 and 10
    then v_current_year_raw::smallint
    else null
  end;

  v_admission_year := case
    when v_admission_year_raw ~ '^\d{4}$'
      and v_admission_year_raw::integer between 1900 and 2100
    then v_admission_year_raw::smallint
    else null
  end;

  v_expected_graduation_year := case
    when v_graduation_year_raw ~ '^\d{4}$'
      and v_graduation_year_raw::integer between 1900 and 2100
    then v_graduation_year_raw::smallint
    else null
  end;

  if v_admission_year is not null and v_expected_graduation_year is not null then
    if v_expected_graduation_year <= v_admission_year then
      v_admission_year := null;
      v_expected_graduation_year := null;
      v_current_year := null;
    elsif v_current_year is not null
      and v_current_year > (v_expected_graduation_year - v_admission_year)
    then
      v_current_year := null;
    end if;
  end if;

  insert into public.profiles (
    id,
    full_name,
    college_name,
    department,
    program,
    current_year,
    admission_year,
    expected_graduation_year
  )
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name'
    ),
    nullif(trim(new.raw_user_meta_data ->> 'college_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'department'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'program'), ''),
    v_current_year,
    v_admission_year,
    v_expected_graduation_year
  );

  return new;
end;
$$;
