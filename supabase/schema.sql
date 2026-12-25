-- =============================================================================
-- CampusLedger: B.Tech Student Attendance Management System
-- Complete Supabase PostgreSQL Schema, Constraints, Triggers, RPCs & RLS
-- =============================================================================
-- Run this entire script ONCE inside Supabase Dashboard -> SQL Editor -> New Query.
-- It is safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- Initial Admin Email: naveendondla4@gmail.com
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. TABLES (7 Core Relational Tables)
-- -----------------------------------------------------------------------------

-- 1.1 Branches (CSE, AI&ML, ECE, EEE, Civil, Mechanical, etc.)
CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT branches_code_unique UNIQUE (code),
  CONSTRAINT branches_name_unique UNIQUE (name)
);

-- 1.2 Academic Classes (Branch + Academic Year + Semester + Section)
CREATE TABLE IF NOT EXISTS public.academic_classes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
  academic_year TEXT NOT NULL,            -- e.g. '2025-26' or '2nd Year'
  year_of_study SMALLINT NOT NULL CHECK (year_of_study BETWEEN 1 AND 4),
  semester SMALLINT NOT NULL CHECK (semester BETWEEN 1 AND 8),
  section TEXT NOT NULL,                  -- e.g. 'A', 'B', 'C'
  semester_start_date DATE NOT NULL DEFAULT (DATE_TRUNC('month', CURRENT_DATE)::date),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT academic_classes_unique UNIQUE (branch_id, academic_year, semester, section)
);

-- 1.3 User Profiles (linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  roll_number TEXT UNIQUE,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('admin', 'student')),
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  class_id UUID REFERENCES public.academic_classes(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 1.4 Subjects (assigned to a specific academic class = branch + year + sem + section)
CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.academic_classes(id) ON DELETE CASCADE,
  code TEXT NOT NULL,                     -- e.g. 'CS301'
  name TEXT NOT NULL,                     -- e.g. 'Data Structures & Algorithms'
  faculty_name TEXT,
  credits SMALLINT CHECK (credits IS NULL OR credits BETWEEN 1 AND 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT subjects_class_code_unique UNIQUE (class_id, code)
);

-- 1.5 Semester Timetable (Monday=1 ... Friday=5, Period >= 1)
CREATE TABLE IF NOT EXISTS public.timetable (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id UUID NOT NULL REFERENCES public.academic_classes(id) ON DELETE CASCADE,
  day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 5),
  period_number SMALLINT NOT NULL CHECK (period_number BETWEEN 1 AND 10),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT timetable_valid_time CHECK (end_time > start_time),
  CONSTRAINT timetable_unique_slot UNIQUE (class_id, day_of_week, period_number)
);

-- 1.6 Holidays (Institution-wide declared holidays)
CREATE TABLE IF NOT EXISTS public.holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE NOT NULL,
  name TEXT NOT NULL,
  reason TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT holidays_date_unique UNIQUE (holiday_date)
);

-- 1.7 Attendance (Independent per student, per date, per timetable slot)
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  class_id UUID NOT NULL REFERENCES public.academic_classes(id) ON DELETE CASCADE,
  timetable_id UUID NOT NULL REFERENCES public.timetable(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'absent', 'holiday')),
  is_auto_generated BOOLEAN NOT NULL DEFAULT true,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT attendance_unique_entry UNIQUE (student_id, attendance_date, timetable_id)
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_academic_classes_branch ON public.academic_classes(branch_id);
CREATE INDEX IF NOT EXISTS idx_profiles_class ON public.profiles(class_id);
CREATE INDEX IF NOT EXISTS idx_subjects_class ON public.subjects(class_id);
CREATE INDEX IF NOT EXISTS idx_timetable_class_day ON public.timetable(class_id, day_of_week);
CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON public.attendance(student_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_subject ON public.attendance(student_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_holidays_date ON public.holidays(holiday_date);

-- -----------------------------------------------------------------------------
-- 2. HELPER & AUTH FUNCTIONS (SECURITY DEFINER to prevent RLS recursion)
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- Automatically keep updated_at fresh
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_holidays_updated_at ON public.holidays;
CREATE TRIGGER trg_holidays_updated_at
  BEFORE UPDATE ON public.holidays
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON public.attendance;
CREATE TRIGGER trg_attendance_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent students from escalating their own role via profile update
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: role cannot be changed by student';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_role_escalation();

-- Auto-create profile row on Supabase Auth signup
-- NOTE: Only naveendondla4@gmail.com receives initial 'admin' role automatically.
-- Everyone else is created as 'student'.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_full_name TEXT;
  v_roll_number TEXT;
BEGIN
  v_role := CASE
    WHEN lower(NEW.email) = 'naveendondla4@gmail.com' THEN 'admin'
    ELSE 'student'
  END;

  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    split_part(NEW.email, '@', 1)
  );

  v_roll_number := NULLIF(TRIM(NEW.raw_user_meta_data ->> 'roll_number'), '');

  INSERT INTO public.profiles (id, email, full_name, roll_number, role)
  VALUES (NEW.id, lower(NEW.email), v_full_name, v_roll_number, v_role)
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(profiles.full_name, ''), EXCLUDED.full_name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 3. HOLIDAY SYNC TRIGGERS
--    If a holiday is declared AFTER attendance was generated, immediately
--    mark those rows as status='holiday' and is_locked=true so calculations
--    exclude them and students cannot modify them.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_holiday_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.attendance
    SET status = 'holiday',
        is_locked = true,
        updated_at = now()
    WHERE attendance_date = NEW.holiday_date;
    RETURN NEW;

  ELSIF TG_OP = 'UPDATE' THEN
    -- Release old date if the holiday date was moved
    IF OLD.holiday_date IS DISTINCT FROM NEW.holiday_date THEN
      DELETE FROM public.attendance
      WHERE attendance_date = OLD.holiday_date
        AND status = 'holiday'
        AND is_locked = true;
    END IF;
    -- Lock new date
    UPDATE public.attendance
    SET status = 'holiday',
        is_locked = true,
        updated_at = now()
    WHERE attendance_date = NEW.holiday_date;
    RETURN NEW;

  ELSIF TG_OP = 'DELETE' THEN
    -- Unlock deleted holiday date (auto-sync will recreate PRESENT on next sync)
    DELETE FROM public.attendance
    WHERE attendance_date = OLD.holiday_date
      AND status = 'holiday'
      AND is_locked = true;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_holiday_after_change ON public.holidays;
CREATE TRIGGER trg_holiday_after_change
  AFTER INSERT OR UPDATE OR DELETE ON public.holidays
  FOR EACH ROW EXECUTE FUNCTION public.handle_holiday_change();

-- -----------------------------------------------------------------------------
-- 4. ATTENDANCE ENGINE RPC FUNCTIONS
--    Timezone-aware, holiday-safe, no future attendance, duplicate-proof
-- -----------------------------------------------------------------------------

-- 4.1 Generate default PRESENT attendance for the signed-in student
--     from class.semester_start_date through today (college timezone).
CREATE OR REPLACE FUNCTION public.sync_student_attendance()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_class_id UUID;
  v_start_date DATE;
  v_timezone TEXT;
  v_today DATE;
  v_inserted INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: sign in required';
  END IF;

  SELECT p.class_id, c.semester_start_date, COALESCE(NULLIF(c.timezone, ''), 'Asia/Kolkata')
  INTO v_class_id, v_start_date, v_timezone
  FROM public.profiles p
  JOIN public.academic_classes c ON c.id = p.class_id
  WHERE p.id = v_uid;

  IF v_class_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Resolve current date strictly in the college's configured timezone
  v_today := (now() AT TIME ZONE v_timezone)::date;

  -- Ensure any pre-existing records that fall on a declared holiday are locked
  UPDATE public.attendance a
  SET status = 'holiday',
      is_locked = true,
      updated_at = now()
  FROM public.holidays h
  WHERE a.student_id = v_uid
    AND a.attendance_date = h.holiday_date
    AND (a.status <> 'holiday' OR a.is_locked = false);

  -- Never generate attendance for future semesters
  IF v_start_date > v_today THEN
    RETURN 0;
  END IF;

  -- Insert default PRESENT rows for Mon-Fri scheduled periods not in holidays
  WITH date_series AS (
    SELECT d::date AS att_date,
           EXTRACT(ISODOW FROM d)::smallint AS iso_dow
    FROM generate_series(v_start_date, v_today, INTERVAL '1 day') AS d
    WHERE EXTRACT(ISODOW FROM d) BETWEEN 1 AND 5
      AND NOT EXISTS (
        SELECT 1 FROM public.holidays h WHERE h.holiday_date = d::date
      )
  )
  INSERT INTO public.attendance (
    student_id,
    class_id,
    timetable_id,
    subject_id,
    attendance_date,
    status,
    is_auto_generated,
    is_locked
  )
  SELECT
    v_uid,
    v_class_id,
    t.id,
    t.subject_id,
    ds.att_date,
    'present',
    true,
    false
  FROM date_series ds
  JOIN public.timetable t
    ON t.class_id = v_class_id
   AND t.day_of_week = ds.iso_dow
  ON CONFLICT (student_id, attendance_date, timetable_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- 4.2 Toggle a single scheduled subject period between PRESENT and ABSENT
CREATE OR REPLACE FUNCTION public.set_period_attendance(
  p_attendance_date DATE,
  p_timetable_id UUID,
  p_status TEXT
)
RETURNS public.attendance
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_class_id UUID;
  v_subject_id UUID;
  v_timezone TEXT;
  v_today DATE;
  v_start_date DATE;
  v_row public.attendance;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: sign in required';
  END IF;

  IF p_status NOT IN ('present', 'absent') THEN
    RAISE EXCEPTION 'Invalid status. Must be present or absent.';
  END IF;

  SELECT p.class_id, c.timezone, c.semester_start_date
  INTO v_class_id, v_timezone, v_start_date
  FROM public.profiles p
  JOIN public.academic_classes c ON c.id = p.class_id
  WHERE p.id = v_uid;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Please complete your academic class selection first.';
  END IF;

  v_today := (now() AT TIME ZONE COALESCE(NULLIF(v_timezone, ''), 'Asia/Kolkata'))::date;

  IF p_attendance_date > v_today THEN
    RAISE EXCEPTION 'Cannot mark attendance for a future date.';
  END IF;

  IF p_attendance_date < v_start_date THEN
    RAISE EXCEPTION 'Selected date is before the semester start date.';
  END IF;

  IF EXTRACT(ISODOW FROM p_attendance_date) NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Attendance cannot be marked on weekends.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.holidays WHERE holiday_date = p_attendance_date) THEN
    RAISE EXCEPTION 'This date is a declared holiday. Attendance is locked.';
  END IF;

  SELECT t.subject_id
  INTO v_subject_id
  FROM public.timetable t
  WHERE t.id = p_timetable_id
    AND t.class_id = v_class_id
    AND t.day_of_week = EXTRACT(ISODOW FROM p_attendance_date)::smallint;

  IF v_subject_id IS NULL THEN
    RAISE EXCEPTION 'Timetable slot does not match your class or selected weekday.';
  END IF;

  INSERT INTO public.attendance (
    student_id,
    class_id,
    timetable_id,
    subject_id,
    attendance_date,
    status,
    is_auto_generated,
    is_locked,
    marked_at
  )
  VALUES (
    v_uid,
    v_class_id,
    p_timetable_id,
    v_subject_id,
    p_attendance_date,
    p_status,
    false,
    false,
    now()
  )
  ON CONFLICT (student_id, attendance_date, timetable_id) DO UPDATE
    SET status = EXCLUDED.status,
        is_auto_generated = false,
        subject_id = EXCLUDED.subject_id,
        marked_at = now(),
        updated_at = now()
    WHERE public.attendance.is_locked = false
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Attendance record is locked for this date.';
  END IF;

  RETURN v_row;
END;
$$;

-- 4.3 Day-wise absent / restore present for ALL scheduled classes on a date
CREATE OR REPLACE FUNCTION public.set_day_attendance(
  p_attendance_date DATE,
  p_status TEXT
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_class_id UUID;
  v_timezone TEXT;
  v_today DATE;
  v_start_date DATE;
  v_iso_dow SMALLINT;
  v_count INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: sign in required';
  END IF;

  IF p_status NOT IN ('present', 'absent') THEN
    RAISE EXCEPTION 'Invalid status. Must be present or absent.';
  END IF;

  SELECT p.class_id, c.timezone, c.semester_start_date
  INTO v_class_id, v_timezone, v_start_date
  FROM public.profiles p
  JOIN public.academic_classes c ON c.id = p.class_id
  WHERE p.id = v_uid;

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Please complete your academic class selection first.';
  END IF;

  v_today := (now() AT TIME ZONE COALESCE(NULLIF(v_timezone, ''), 'Asia/Kolkata'))::date;

  IF p_attendance_date > v_today THEN
    RAISE EXCEPTION 'Cannot mark attendance for a future date.';
  END IF;

  IF p_attendance_date < v_start_date THEN
    RAISE EXCEPTION 'Selected date is before the semester start date.';
  END IF;

  v_iso_dow := EXTRACT(ISODOW FROM p_attendance_date)::smallint;
  IF v_iso_dow NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'Attendance cannot be marked on weekends.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.holidays WHERE holiday_date = p_attendance_date) THEN
    RAISE EXCEPTION 'This date is a declared holiday. Attendance is locked.';
  END IF;

  INSERT INTO public.attendance (
    student_id,
    class_id,
    timetable_id,
    subject_id,
    attendance_date,
    status,
    is_auto_generated,
    is_locked,
    marked_at
  )
  SELECT
    v_uid,
    v_class_id,
    t.id,
    t.subject_id,
    p_attendance_date,
    p_status,
    false,
    false,
    now()
  FROM public.timetable t
  WHERE t.class_id = v_class_id
    AND t.day_of_week = v_iso_dow
  ON CONFLICT (student_id, attendance_date, timetable_id) DO UPDATE
    SET status = EXCLUDED.status,
        is_auto_generated = false,
        subject_id = EXCLUDED.subject_id,
        marked_at = now(),
        updated_at = now()
    WHERE public.attendance.is_locked = false;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (RLS) POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.timetable ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

-- Branches
DROP POLICY IF EXISTS "branches_select_authenticated" ON public.branches;
CREATE POLICY "branches_select_authenticated" ON public.branches
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "branches_admin_write" ON public.branches;
CREATE POLICY "branches_admin_write" ON public.branches
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Academic Classes
DROP POLICY IF EXISTS "classes_select_authenticated" ON public.academic_classes;
CREATE POLICY "classes_select_authenticated" ON public.academic_classes
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "classes_admin_write" ON public.academic_classes;
CREATE POLICY "classes_admin_write" ON public.academic_classes
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Profiles
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_insert_self" ON public.profiles;
CREATE POLICY "profiles_insert_self" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND role = 'student'
  );

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

-- Subjects
DROP POLICY IF EXISTS "subjects_select_student_class_or_admin" ON public.subjects;
CREATE POLICY "subjects_select_student_class_or_admin" ON public.subjects
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.class_id = subjects.class_id
    )
  );

DROP POLICY IF EXISTS "subjects_admin_write" ON public.subjects;
CREATE POLICY "subjects_admin_write" ON public.subjects
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Timetable (students strictly see only their own class timetable)
DROP POLICY IF EXISTS "timetable_select_student_class_or_admin" ON public.timetable;
CREATE POLICY "timetable_select_student_class_or_admin" ON public.timetable
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.class_id = timetable.class_id
    )
  );

DROP POLICY IF EXISTS "timetable_admin_write" ON public.timetable;
CREATE POLICY "timetable_admin_write" ON public.timetable
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Holidays
DROP POLICY IF EXISTS "holidays_select_authenticated" ON public.holidays;
CREATE POLICY "holidays_select_authenticated" ON public.holidays
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "holidays_admin_write" ON public.holidays;
CREATE POLICY "holidays_admin_write" ON public.holidays
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Attendance (strict student isolation + holiday/lock protection)
DROP POLICY IF EXISTS "attendance_select_own_or_admin" ON public.attendance;
CREATE POLICY "attendance_select_own_or_admin" ON public.attendance
  FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "attendance_insert_own" ON public.attendance;
CREATE POLICY "attendance_insert_own" ON public.attendance
  FOR INSERT TO authenticated
  WITH CHECK (
    student_id = auth.uid()
    AND is_locked = false
    AND status IN ('present', 'absent')
    AND NOT EXISTS (
      SELECT 1 FROM public.holidays h WHERE h.holiday_date = attendance.attendance_date
    )
  );

DROP POLICY IF EXISTS "attendance_update_own" ON public.attendance;
CREATE POLICY "attendance_update_own" ON public.attendance
  FOR UPDATE TO authenticated
  USING (
    (student_id = auth.uid() AND is_locked = false)
    OR public.is_admin()
  )
  WITH CHECK (
    (
      student_id = auth.uid()
      AND is_locked = false
      AND status IN ('present', 'absent')
      AND NOT EXISTS (
        SELECT 1 FROM public.holidays h WHERE h.holiday_date = attendance.attendance_date
      )
    )
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "attendance_admin_delete" ON public.attendance;
CREATE POLICY "attendance_admin_delete" ON public.attendance
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Explicit schema & table grants for authenticated users (RLS still enforces row isolation)
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.branches,
  public.academic_classes,
  public.profiles,
  public.subjects,
  public.timetable,
  public.holidays,
  public.attendance
TO authenticated;

-- Grant execute permissions on RPCs to authenticated users
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_student_attendance() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_period_attendance(DATE, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_day_attendance(DATE, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- -----------------------------------------------------------------------------
-- 6. SEED DEFAULT B.TECH BRANCHES (idempotent)
-- -----------------------------------------------------------------------------
INSERT INTO public.branches (code, name) VALUES
  ('CSE', 'Computer Science & Engineering'),
  ('AI&ML', 'Artificial Intelligence & Machine Learning'),
  ('ECE', 'Electronics & Communication Engineering'),
  ('EEE', 'Electrical & Electronics Engineering'),
  ('CIVIL', 'Civil Engineering'),
  ('MECH', 'Mechanical Engineering')
ON CONFLICT (code) DO NOTHING;

-- If naveendondla4@gmail.com already signed up before running this script, promote it:
UPDATE public.profiles
SET role = 'admin'
WHERE lower(email) = 'naveendondla4@gmail.com';

-- Students can delete their own account; profile and attendance rows cascade.
create or replace function public.delete_own_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') then
    raise exception 'Admin accounts cannot be deleted from the app';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
