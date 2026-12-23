-- =============================================================================
-- CampusLedger: Non-Destructive Permissions & Profile Sync Fix
-- =============================================================================
-- Safe to run on an existing database.
-- Does NOT drop tables, delete data, or reset any records.
-- Run inside Supabase Dashboard -> SQL Editor -> New Query if you see
-- "permission denied for table ..." (PostgreSQL error 42501).
-- =============================================================================

-- 1. Grant schema and table privileges to authenticated users.
--    Row Level Security (RLS) policies still strictly restrict which rows
--    each student or admin can read, insert, update, or delete.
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

-- 2. Grant execute permissions on all app RPC functions.
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.sync_student_attendance() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_period_attendance(DATE, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_day_attendance(DATE, TEXT) TO authenticated;

-- 3. Backfill profiles for any auth.users created before the trigger existed.
--    ON CONFLICT DO NOTHING ensures existing profiles are never overwritten.
INSERT INTO public.profiles (id, email, full_name, role)
SELECT
  u.id,
  lower(u.email),
  COALESCE(NULLIF(TRIM(u.raw_user_meta_data ->> 'full_name'), ''), split_part(u.email, '@', 1)),
  CASE WHEN lower(u.email) = 'naveendondla4@gmail.com' THEN 'admin' ELSE 'student' END
FROM auth.users u
WHERE u.email IS NOT NULL
ON CONFLICT (id) DO NOTHING;

-- 4. Reload PostgREST schema cache so new permissions take effect immediately.
NOTIFY pgrst, 'reload schema';
