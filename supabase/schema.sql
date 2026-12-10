-- ============================================================================
-- KM100 Web-Based Diploma Student QR Attendance & Roll-Call System
-- App Slug: km100-student-qr
-- Organization: KM100 Skills & Training Center, Inc.
-- Database: Supabase (PostgreSQL + Row-Level Security)
-- ============================================================================
-- Run this script in the Supabase SQL Editor to provision tables, triggers,
-- helper functions, indexes, and Row-Level Security (RLS) policies.
-- ============================================================================

-- Enable pgcrypto for gen_random_uuid() if not already enabled
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. PROFILES TABLE (Authenticated Staff: Admin & Instructor)
-- Note: Diploma Students do NOT have login accounts; they only scan QR badges.
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'instructor' check (role in ('admin', 'instructor')),
  approval_status text not null default 'pending' check (
    approval_status in ('pending', 'approved', 'rejected')
  ),
  assigned_courses text[] not null default '{}'::text[],
  department text default 'Academic Operations',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe idempotent migrations if profiles table already existed
alter table public.profiles
  add column if not exists approval_status text not null default 'pending'
  check (approval_status in ('pending', 'approved', 'rejected'));

alter table public.profiles
  add column if not exists assigned_courses text[] not null default '{}'::text[];

comment on table public.profiles is
  'Staff profiles (admin / instructor) linked 1:1 with auth.users. Students do not log in.';

-- ----------------------------------------------------------------------------
-- 2. STUDENTS TABLE (3-Year Diploma Enrollees & QR Pass Registry)
-- ----------------------------------------------------------------------------
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique, -- Auto-generated e.g. KM100-STU-001
  qr_token text not null unique,     -- Unique cryptographic/UUID QR badge token
  full_name text not null,
  program_code text not null check (
    program_code in ('DROT', 'DCAT', 'DHT', 'DTT', 'DEET', 'DECET', 'DCET')
  ),
  year_level text not null check (
    year_level in ('1st Year', '2nd Year', '3rd Year')
  ),
  batch_section text not null,       -- e.g. 'Batch 2026-A', 'Section A'
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  photo_url text,                    -- Data URL or Supabase Storage public/signed URL
  email text,
  contact_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_students_program_year_batch
  on public.students (program_code, year_level, batch_section);
create index if not exists idx_students_status
  on public.students (status);
create index if not exists idx_students_qr_token
  on public.students (qr_token);

comment on table public.students is
  'Diploma student profiles and QR security badge tokens across the 7 KM100 diploma programs.';

-- ----------------------------------------------------------------------------
-- 3. CLASS SESSIONS TABLE (Started by Instructor or Admin for QR & Roll Call)
-- ----------------------------------------------------------------------------
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,        -- YYYY-MM-DD in Asia/Manila (UTC+8)
  program_code text not null check (
    program_code in ('DROT', 'DCAT', 'DHT', 'DTT', 'DEET', 'DECET', 'DCET')
  ),
  year_level text not null check (
    year_level in ('1st Year', '2nd Year', '3rd Year')
  ),
  batch_section text not null,
  subject_title text not null,
  start_time text,                   -- Optional HH:mm (24h Asia/Manila) for Late detection
  end_time text,                     -- Optional HH:mm (24h Asia/Manila)
  grace_minutes integer not null default 15 check (grace_minutes >= 0),
  duration_minutes integer not null default 120 check (duration_minutes > 0),
  instructor_id uuid references public.profiles(id) on delete set null,
  instructor_name text not null,
  status text not null default 'open' check (status in ('open', 'finalized')),
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_class_sessions_date
  on public.class_sessions (session_date desc);
create index if not exists idx_class_sessions_cohort
  on public.class_sessions (program_code, year_level, batch_section);

comment on table public.class_sessions is
  'Class attendance sessions bound to a Diploma Program, Year Level, and Batch/Section.';

-- ----------------------------------------------------------------------------
-- 4. SESSION ATTENDANCE TABLE (QR Scan-In + Instructor Roll-Call Records)
-- ----------------------------------------------------------------------------
create table if not exists public.session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null check (status in ('Present', 'Late', 'Absent', 'Excused')),
  scan_method text not null default 'roll_call' check (
    scan_method in ('qr', 'manual_code', 'roll_call')
  ),
  scanned_at timestamptz,            -- Recorded UTC timestamp, displayed in Asia/Manila
  remarks text not null default '',
  training_minutes integer not null default 0 check (training_minutes >= 0),
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create index if not exists idx_session_attendance_session
  on public.session_attendance (session_id);
create index if not exists idx_session_attendance_student
  on public.session_attendance (student_id);
create index if not exists idx_session_attendance_scanned_at
  on public.session_attendance (scanned_at desc);

comment on table public.session_attendance is
  'Per-student attendance records for each class_session. Cascade deletes when a student or session is removed.';

-- ----------------------------------------------------------------------------
-- UPDATED_AT TRIGGER HELPER
-- ----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at
  before update on public.students
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_class_sessions_updated_at on public.class_sessions;
create trigger trg_class_sessions_updated_at
  before update on public.class_sessions
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_session_attendance_updated_at on public.session_attendance;
create trigger trg_session_attendance_updated_at
  before update on public.session_attendance
  for each row execute function public.handle_updated_at();

create or replace function public.has_approved_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where role = 'admin'
      and approval_status = 'approved'
  );
$$;

grant execute on function public.has_approved_admin() to anon, authenticated;

-- ----------------------------------------------------------------------------
-- AUTO-CREATE PROFILE ON AUTH SIGNUP (Bootstrap-Safe Trigger)
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  requested_courses text[];
  allow_initial_admin boolean;
begin
  allow_initial_admin := not public.has_approved_admin();

  requested_role := case
    when (new.raw_user_meta_data ->> 'role') = 'admin' and allow_initial_admin then 'admin'
    else 'instructor'
  end;

  select coalesce(array_agg(elem::text), '{}'::text[])
  into requested_courses
  from jsonb_array_elements_text(
    case
      when jsonb_typeof(new.raw_user_meta_data -> 'assigned_courses') = 'array'
        then new.raw_user_meta_data -> 'assigned_courses'
      else '[]'::jsonb
    end
  ) as elem;

  insert into public.profiles (id, email, full_name, role, approval_status, assigned_courses)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, 'User'), '@', 1)),
    requested_role,
    case when requested_role = 'admin' then 'approved' else 'pending' end,
    requested_courses
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- RBAC HELPER FUNCTIONS FOR RLS POLICIES
-- ----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'admin', false);
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and (
        role = 'admin'
        or (role = 'instructor' and approval_status = 'approved')
      )
  );
$$;

-- ----------------------------------------------------------------------------
-- TABLE GRANTS FOR AUTHENTICATED ROLE (Required alongside RLS policies)
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.students to authenticated;
grant select, insert, update, delete on public.class_sessions to authenticated;
grant select, insert, update, delete on public.session_attendance to authenticated;

-- ----------------------------------------------------------------------------
-- ROW-LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.students enable row level security;
alter table public.class_sessions enable row level security;
alter table public.session_attendance enable row level security;

-- PROFILES POLICIES
-- Authenticated staff can read their own profile; admins can read/manage all profiles.
drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_update_self_or_admin" on public.profiles;
create policy "profiles_update_self_or_admin"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (
    -- Non-admins cannot escalate their own role or self-approve
    (
      id = auth.uid()
      and role = (select p.role from public.profiles p where p.id = auth.uid())
      and approval_status = (select p.approval_status from public.profiles p where p.id = auth.uid())
    )
    or public.is_admin()
  );

drop policy if exists "profiles_admin_insert" on public.profiles;
drop policy if exists "profiles_insert_pending_or_admin" on public.profiles;
create policy "profiles_insert_pending_or_admin"
  on public.profiles for insert
  to authenticated
  with check (
    public.is_admin()
    or (id = auth.uid() and role = 'instructor' and approval_status = 'pending')
    or (
      id = auth.uid()
      and role = 'admin'
      and approval_status = 'approved'
      and not public.has_approved_admin()
    )
  );

-- Safe bootstrap RPC: allows the very first authenticated user to claim the
-- initial approved admin role ONLY when no approved admin exists yet.
create or replace function public.create_initial_admin(
  p_full_name text,
  p_email text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  result_row public.profiles;
begin
  if caller_id is null then
    raise exception 'Authentication required to bootstrap initial admin.';
  end if;

  if public.has_approved_admin() then
    raise exception 'An approved Admin account already exists. Ask an existing Admin to create additional Admin accounts.';
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    role,
    approval_status,
    assigned_courses,
    department
  )
  values (
    caller_id,
    coalesce(nullif(trim(p_email), ''), (select email from auth.users where id = caller_id), ''),
    coalesce(nullif(trim(p_full_name), ''), 'KM100 Registrar / Admin'),
    'admin',
    'approved',
    '{}'::text[],
    'Registrar & Admin'
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    role = 'admin',
    approval_status = 'approved',
    department = 'Registrar & Admin'
  returning * into result_row;

  return result_row;
end;
$$;

grant execute on function public.create_initial_admin(text, text) to authenticated;

drop policy if exists "profiles_admin_delete" on public.profiles;
create policy "profiles_admin_delete"
  on public.profiles for delete
  to authenticated
  using (public.is_admin());

-- RPC to permanently delete an instructor from auth.users (cascades to profiles)
create or replace function public.delete_instructor_account(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_admin() then
    raise exception 'Only Admin / Registrar accounts can delete instructor accounts.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'You cannot delete your own currently signed-in account.';
  end if;

  if not exists (
    select 1 from public.profiles where id = target_user_id and role = 'instructor'
  ) then
    raise exception 'Target instructor profile not found.';
  end if;

  delete from auth.users where id = target_user_id;
end;
$$;

grant execute on function public.delete_instructor_account(uuid) to authenticated;

-- Helper returning the earliest approved Admin (Primary / Super Admin)
create or replace function public.primary_admin_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.profiles
  where role = 'admin'
    and approval_status = 'approved'
  order by created_at asc, id asc
  limit 1;
$$;

grant execute on function public.primary_admin_id() to authenticated;

-- RPC to permanently delete another Admin from auth.users (cascades to profiles).
-- Restricted strictly to the first (Primary) Admin account.
create or replace function public.delete_admin_account(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  first_admin uuid := public.primary_admin_id();
begin
  if first_admin is null or auth.uid() <> first_admin then
    raise exception 'Only the Primary (first) Admin account can delete other Admin accounts.';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'You cannot delete your own Primary Admin account.';
  end if;

  if not exists (
    select 1 from public.profiles where id = target_user_id and role = 'admin'
  ) then
    raise exception 'Target Admin profile not found.';
  end if;

  delete from auth.users where id = target_user_id;
end;
$$;

grant execute on function public.delete_admin_account(uuid) to authenticated;

-- RPC allowing an existing Admin to restore/promote an already-registered
-- auth.users account (e.g., orphaned after manual profiles deletion) to Admin.
create or replace function public.promote_existing_auth_user_to_admin(
  p_email text,
  p_full_name text
)
returns public.profiles
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  target_uid uuid;
  clean_email text := lower(trim(coalesce(p_email, '')));
  result_row public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Only Admin / Registrar accounts can promote or create Admin accounts.';
  end if;

  select id into target_uid
  from auth.users
  where lower(email) = clean_email
  limit 1;

  if target_uid is null then
    raise exception 'No Auth user found for %.', clean_email;
  end if;

  insert into public.profiles (
    id,
    email,
    full_name,
    role,
    approval_status,
    assigned_courses,
    department
  )
  values (
    target_uid,
    clean_email,
    coalesce(nullif(trim(p_full_name), ''), split_part(clean_email, '@', 1)),
    'admin',
    'approved',
    '{}'::text[],
    'Registrar & Admin'
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    role = 'admin',
    approval_status = 'approved',
    department = 'Registrar & Admin'
  returning * into result_row;

  return result_row;
end;
$$;

grant execute on function public.promote_existing_auth_user_to_admin(text, text) to authenticated;

-- STUDENTS POLICIES
-- Admins can view/manage all students.
-- Approved instructors can view only students in their assigned_courses.
drop policy if exists "students_select_staff" on public.students;
create policy "students_select_staff"
  on public.students for select
  to authenticated
  using (
    public.is_admin()
    or (
      public.is_staff()
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and students.program_code = any(p.assigned_courses)
      )
    )
  );

drop policy if exists "students_insert_admin_only" on public.students;
create policy "students_insert_admin_only"
  on public.students for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "students_update_admin_only" on public.students;
create policy "students_update_admin_only"
  on public.students for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "students_delete_admin_only" on public.students;
create policy "students_delete_admin_only"
  on public.students for delete
  to authenticated
  using (public.is_admin());

-- CLASS SESSIONS POLICIES
-- Admins can view/manage all class sessions.
-- Approved instructors only view/manage their own class sessions (or unassigned ones).
drop policy if exists "class_sessions_select_staff" on public.class_sessions;
create policy "class_sessions_select_staff"
  on public.class_sessions for select
  to authenticated
  using (
    public.is_admin()
    or (public.is_staff() and (instructor_id = auth.uid() or instructor_id is null))
  );

drop policy if exists "class_sessions_insert_staff" on public.class_sessions;
create policy "class_sessions_insert_staff"
  on public.class_sessions for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists "class_sessions_update_staff" on public.class_sessions;
create policy "class_sessions_update_staff"
  on public.class_sessions for update
  to authenticated
  using (
    public.is_admin()
    or (public.is_staff() and (instructor_id = auth.uid() or instructor_id is null))
  )
  with check (
    public.is_admin()
    or (public.is_staff() and (instructor_id = auth.uid() or instructor_id is null))
  );

drop policy if exists "class_sessions_delete_admin_only" on public.class_sessions;
create policy "class_sessions_delete_admin_only"
  on public.class_sessions for delete
  to authenticated
  using (public.is_admin());

-- SESSION ATTENDANCE POLICIES
-- Admins can view/manage all attendance records.
-- Approved instructors can view/insert/update attendance only for their own sessions.
drop policy if exists "session_attendance_select_staff" on public.session_attendance;
create policy "session_attendance_select_staff"
  on public.session_attendance for select
  to authenticated
  using (
    public.is_admin()
    or (
      public.is_staff()
      and exists (
        select 1 from public.class_sessions cs
        where cs.id = session_attendance.session_id
          and (cs.instructor_id = auth.uid() or cs.instructor_id is null)
      )
    )
  );

drop policy if exists "session_attendance_insert_staff" on public.session_attendance;
create policy "session_attendance_insert_staff"
  on public.session_attendance for insert
  to authenticated
  with check (public.is_staff());

drop policy if exists "session_attendance_update_staff" on public.session_attendance;
create policy "session_attendance_update_staff"
  on public.session_attendance for update
  to authenticated
  using (public.is_staff())
  with check (public.is_staff());

drop policy if exists "session_attendance_delete_admin_only" on public.session_attendance;
create policy "session_attendance_delete_admin_only"
  on public.session_attendance for delete
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- REALTIME PUBLICATION (Optional for live KPI & roll-call sync)
-- ----------------------------------------------------------------------------
-- alter publication supabase_realtime add table public.students;
-- alter publication supabase_realtime add table public.class_sessions;
-- alter publication supabase_realtime add table public.session_attendance;
