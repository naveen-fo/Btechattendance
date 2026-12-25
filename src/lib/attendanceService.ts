import type {
  AcademicClass,
  AdminOverviewStats,
  AttendanceRecord,
  Branch,
  College,
  Holiday,
  Profile,
  Subject,
  TimetableSlot,
} from '../types/database.ts';
import { supabase } from './supabase.ts';

export class SchemaNotReadyError extends Error {
  constructor(message = 'Supabase database tables have not been created yet.') {
    super(message);
    this.name = 'SchemaNotReadyError';
  }
}

export class PermissionDeniedError extends Error {
  code: string;
  constructor(
    message = 'Database permission denied (42501). Ensure the authenticated role has table grants in Supabase.',
  ) {
    super(message);
    this.name = 'PermissionDeniedError';
    this.code = '42501';
  }
}

export function isSchemaMissingError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as { code?: string; message?: string; status?: number };
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    err.code === 'PGRST202' ||
    err.status === 404 ||
    Boolean(err.message?.includes('schema cache')) ||
    Boolean(err.message?.includes('does not exist'))
  );
}

function handleError(error: unknown, fallbackMessage: string): never {
  console.error('[CampusLedger DB Error]', fallbackMessage, error);
  if (isSchemaMissingError(error)) {
    throw new SchemaNotReadyError();
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const pgErr = error as { code?: string; message?: string; hint?: string };
    if (pgErr.code === '23505') {
      throw new Error('This record already exists. Duplicate entries are not allowed.');
    }
    if (pgErr.code === '23503') {
      throw new Error('Cannot complete action because related records depend on this item.');
    }
    if (pgErr.code === '42501') {
      throw new PermissionDeniedError(
        pgErr.message
          ? `Permission denied (${pgErr.code}): ${pgErr.message}`
          : 'Permission denied (42501). Your account does not have access for this action.',
      );
    }
    if (pgErr.message) {
      throw new Error(pgErr.message);
    }
  }
  if (error instanceof Error) {
    throw error;
  }
  throw new Error(fallbackMessage);
}

/**
 * Checks whether the core Supabase schema tables exist and are reachable.
 */
export async function checkSchemaReady(): Promise<boolean> {
  const { error } = await supabase.from('branches').select('id').limit(1);
  if (error) {
    console.warn('[CampusLedger] checkSchemaReady response:', {
      code: error.code,
      message: error.message,
    });
    if (isSchemaMissingError(error)) {
      return false;
    }
    // RLS/table-grant permission error (42501) when unauthenticated means table EXISTS
    if (error.code === '42501') {
      return true;
    }
    throw new Error(error.message || 'Could not reach Supabase database.');
  }
  return true;
}

// -----------------------------------------------------------------------------
// Auth & Profiles
// -----------------------------------------------------------------------------

const PROFILE_WITH_RELATIONS_SELECT = `
  *,
  branches:branch_id (id, code, name),
  academic_classes:class_id (
    *, colleges:college_id (name, is_official),
    branches:branch_id (id, code, name)
  )
`;

export async function getCurrentProfile(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_WITH_RELATIONS_SELECT)
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    console.warn('[CampusLedger] Profile relational query failed:', {
      code: error.code,
      message: error.message,
    });
    // Fallback to flat profile query if a related table join fails (e.g. missing branch/class join grant)
    if (error.code !== '42501' && !isSchemaMissingError(error)) {
      const flat = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (!flat.error) {
        return flat.data ? ({ ...(flat.data as Profile), branches: null, academic_classes: null }) : null;
      }
    }
    handleError(error, 'Failed to load profile.');
  }
  return (data as unknown as Profile) ?? null;
}

export async function ensureProfileForUser(params: {
  id: string;
  email: string;
  fullName: string;
  rollNumber?: string;
}): Promise<Profile> {
  console.info('[CampusLedger] Loading profile for user:', params.id);
  const existing = await getCurrentProfile(params.id);
  if (existing) {
    console.info('[CampusLedger] Profile loaded:', { id: existing.id, role: existing.role, class_id: existing.class_id });
    return existing;
  }

  console.info('[CampusLedger] Profile row missing, creating student profile...');
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      id: params.id,
      email: params.email.toLowerCase(),
      full_name: params.fullName.trim() || params.email.split('@')[0],
      roll_number: params.rollNumber?.trim() || null,
      role: 'student',
    })
    .select(PROFILE_WITH_RELATIONS_SELECT)
    .single();

  if (error) {
    // Handle race where auth trigger inserted the profile row milliseconds earlier
    if (error.code === '23505') {
      console.info('[CampusLedger] Profile already created concurrently; reloading...');
      const reloaded = await getCurrentProfile(params.id);
      if (reloaded) return reloaded;
    }
    handleError(error, 'Failed to initialize user profile.');
  }
  return data as unknown as Profile;
}

export async function updateStudentAcademicSetup(params: {
  userId: string;
  fullName: string;
  rollNumber: string;
  branchId: string | null;
  classId: string;
}): Promise<Profile> {
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: params.fullName.trim(),
      roll_number: params.rollNumber.trim().toUpperCase() || null,
      branch_id: params.branchId,
      class_id: params.classId,
    })
    .eq('id', params.userId);

  if (error) {
    handleError(error, 'Failed to save your academic details.');
  }
  const updated = await getCurrentProfile(params.userId);
  if (!updated) throw new Error('Profile could not be reloaded.');
  return updated;
}

// -----------------------------------------------------------------------------
// Branches (Admin CRUD + Authenticated Read)
// -----------------------------------------------------------------------------

export async function listBranches(): Promise<Branch[]> {
  const { data, error } = await supabase.from('branches').select('*').order('code', { ascending: true });
  if (error) handleError(error, 'Failed to load branches.');
  return (data ?? []) as Branch[];
}

export async function createBranch(input: { code: string; name: string }): Promise<Branch> {
  const { data, error } = await supabase
    .from('branches')
    .insert({ code: input.code.trim().toUpperCase(), name: input.name.trim() })
    .select('*')
    .single();
  if (error) handleError(error, 'Failed to create branch.');
  return data as Branch;
}

export async function updateBranch(id: string, input: { code: string; name: string }): Promise<Branch> {
  const { data, error } = await supabase
    .from('branches')
    .update({ code: input.code.trim().toUpperCase(), name: input.name.trim() })
    .eq('id', id)
    .select('*')
    .single();
  if (error) handleError(error, 'Failed to update branch.');
  return data as Branch;
}

export async function deleteBranch(id: string): Promise<void> {
  const { error } = await supabase.from('branches').delete().eq('id', id);
  if (error) handleError(error, 'Failed to delete branch.');
}

export async function listColleges(): Promise<College[]> {
  const { data, error } = await supabase
    .from('colleges')
    .select('*')
    .order('is_official', { ascending: false })
    .order('name', { ascending: true });
  if (error) handleError(error, 'Failed to load colleges.');
  return (data ?? []) as College[];
}

// -----------------------------------------------------------------------------
// Academic Classes (Branch + Academic Year + Semester + Section)
// -----------------------------------------------------------------------------

export async function listAcademicClasses(): Promise<AcademicClass[]> {
  const { data, error } = await supabase
    .from('academic_classes')
    .select('*, colleges:college_id (name, is_official), branches:branch_id (id, code, name)')
    .order('academic_year', { ascending: false })
    .order('year_of_study', { ascending: true })
    .order('semester', { ascending: true })
    .order('section', { ascending: true });
  if (error) handleError(error, 'Failed to load academic classes.');
  return (data ?? []) as unknown as AcademicClass[];
}

export async function createAcademicClass(input: {
  college_id: string;
  branch_id: string;
  academic_year: string;
  year_of_study: number;
  semester: number;
  section: string;
  semester_start_date: string;
  timezone: string;
}): Promise<AcademicClass> {
  const { data, error } = await supabase
    .from('academic_classes')
    .insert({
      college_id: input.college_id,
      branch_id: input.branch_id,
      academic_year: input.academic_year.trim(),
      year_of_study: input.year_of_study,
      semester: input.semester,
      section: input.section.trim().toUpperCase(),
      semester_start_date: input.semester_start_date,
      timezone: input.timezone.trim() || 'Asia/Kolkata',
    })
    .select('*, colleges:college_id (name, is_official), branches:branch_id (id, code, name)')
    .single();
  if (error) handleError(error, 'Failed to create academic class.');
  return data as unknown as AcademicClass;
}

export async function updateAcademicClass(
  id: string,
  input: {
    college_id: string;
    branch_id: string;
    academic_year: string;
    year_of_study: number;
    semester: number;
    section: string;
    semester_start_date: string;
    timezone: string;
  },
): Promise<AcademicClass> {
  const { data, error } = await supabase
    .from('academic_classes')
    .update({
      college_id: input.college_id,
      branch_id: input.branch_id,
      academic_year: input.academic_year.trim(),
      year_of_study: input.year_of_study,
      semester: input.semester,
      section: input.section.trim().toUpperCase(),
      semester_start_date: input.semester_start_date,
      timezone: input.timezone.trim() || 'Asia/Kolkata',
    })
    .eq('id', id)
    .select('*, colleges:college_id (name, is_official), branches:branch_id (id, code, name)')
    .single();
  if (error) handleError(error, 'Failed to update academic class.');
  return data as unknown as AcademicClass;
}

export async function deleteAcademicClass(id: string): Promise<void> {
  const { error } = await supabase.from('academic_classes').delete().eq('id', id);
  if (error) handleError(error, 'Failed to delete academic class.');
}

// -----------------------------------------------------------------------------
// Subjects
// -----------------------------------------------------------------------------

export async function listSubjects(classId?: string): Promise<Subject[]> {
  let query = supabase
    .from('subjects')
    .select(
      `
      *,
      academic_classes:class_id (
        *, colleges:college_id (name, is_official),
        branches:branch_id (id, code, name)
      )
    `,
    )
    .order('code', { ascending: true });

  if (classId) {
    query = query.eq('class_id', classId);
  }

  const { data, error } = await query;
  if (error) handleError(error, 'Failed to load subjects.');
  return (data ?? []) as unknown as Subject[];
}

export async function createSubject(input: {
  class_id: string;
  code: string;
  name: string;
  faculty_name?: string;
  credits?: number | null;
}): Promise<Subject> {
  const { data, error } = await supabase
    .from('subjects')
    .insert({
      class_id: input.class_id,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      faculty_name: input.faculty_name?.trim() || null,
      credits: input.credits ?? null,
    })
    .select(
      `
      *,
      academic_classes:class_id (
        *, colleges:college_id (name, is_official),
        branches:branch_id (id, code, name)
      )
    `,
    )
    .single();
  if (error) handleError(error, 'Failed to create subject.');
  return data as unknown as Subject;
}

export async function updateSubject(
  id: string,
  input: {
    class_id: string;
    code: string;
    name: string;
    faculty_name?: string;
    credits?: number | null;
  },
): Promise<Subject> {
  const { data, error } = await supabase
    .from('subjects')
    .update({
      class_id: input.class_id,
      code: input.code.trim().toUpperCase(),
      name: input.name.trim(),
      faculty_name: input.faculty_name?.trim() || null,
      credits: input.credits ?? null,
    })
    .eq('id', id)
    .select(
      `
      *,
      academic_classes:class_id (
        *, colleges:college_id (name, is_official),
        branches:branch_id (id, code, name)
      )
    `,
    )
    .single();
  if (error) handleError(error, 'Failed to update subject.');
  return data as unknown as Subject;
}

export async function deleteSubject(id: string): Promise<void> {
  const { error } = await supabase.from('subjects').delete().eq('id', id);
  if (error) handleError(error, 'Failed to delete subject.');
}

// -----------------------------------------------------------------------------
// Timetable (Mon–Fri × Period)
// -----------------------------------------------------------------------------

export async function listTimetable(classId: string): Promise<TimetableSlot[]> {
  const { data, error } = await supabase
    .from('timetable')
    .select('*, subjects:subject_id (id, code, name, faculty_name, credits)')
    .eq('class_id', classId)
    .order('day_of_week', { ascending: true })
    .order('period_number', { ascending: true });

  if (error) handleError(error, 'Failed to load timetable.');
  return (data ?? []) as unknown as TimetableSlot[];
}

export async function upsertTimetableSlot(input: {
  class_id: string;
  day_of_week: number;
  period_number: number;
  start_time: string;
  end_time: string;
  subject_id: string;
}): Promise<TimetableSlot> {
  const { data, error } = await supabase
    .from('timetable')
    .upsert(
      {
        class_id: input.class_id,
        day_of_week: input.day_of_week,
        period_number: input.period_number,
        start_time: input.start_time,
        end_time: input.end_time,
        subject_id: input.subject_id,
      },
      { onConflict: 'class_id,day_of_week,period_number' },
    )
    .select('*, subjects:subject_id (id, code, name, faculty_name, credits)')
    .single();
  if (error) handleError(error, 'Failed to save timetable slot.');
  return data as unknown as TimetableSlot;
}

export async function deleteTimetableSlot(id: string): Promise<void> {
  const { error } = await supabase.from('timetable').delete().eq('id', id);
  if (error) handleError(error, 'Failed to delete timetable slot.');
}

// -----------------------------------------------------------------------------
// Holidays
// -----------------------------------------------------------------------------

export async function listHolidays(): Promise<Holiday[]> {
  const { data, error } = await supabase
    .from('holidays')
    .select('*')
    .order('holiday_date', { ascending: false });
  if (error) handleError(error, 'Failed to load holidays.');
  return (data ?? []) as Holiday[];
}

export async function createHoliday(input: {
  holiday_date: string;
  name: string;
  reason?: string;
  created_by: string;
}): Promise<Holiday> {
  const { data, error } = await supabase
    .from('holidays')
    .insert({
      holiday_date: input.holiday_date,
      name: input.name.trim(),
      reason: input.reason?.trim() || null,
      created_by: input.created_by,
    })
    .select('*')
    .single();
  if (error) handleError(error, 'Failed to add holiday.');
  return data as Holiday;
}

export async function updateHoliday(
  id: string,
  input: {
    holiday_date: string;
    name: string;
    reason?: string;
  },
): Promise<Holiday> {
  const { data, error } = await supabase
    .from('holidays')
    .update({
      holiday_date: input.holiday_date,
      name: input.name.trim(),
      reason: input.reason?.trim() || null,
    })
    .eq('id', id)
    .select('*')
    .single();
  if (error) handleError(error, 'Failed to update holiday.');
  return data as Holiday;
}

export async function deleteHoliday(id: string): Promise<void> {
  const { error } = await supabase.from('holidays').delete().eq('id', id);
  if (error) handleError(error, 'Failed to delete holiday.');
}

// -----------------------------------------------------------------------------
// Attendance Engine (Automatic Sync, Single Period Toggle, Day-wise Absent)
// -----------------------------------------------------------------------------

export async function syncStudentAttendance(): Promise<number> {
  const { data, error } = await supabase.rpc('sync_student_attendance');
  if (error) handleError(error, 'Failed to sync automatic attendance.');
  return Number(data ?? 0);
}

export async function listStudentAttendance(studentId: string): Promise<AttendanceRecord[]> {
  const { data, error } = await supabase
    .from('attendance')
    .select('*')
    .eq('student_id', studentId)
    .order('attendance_date', { ascending: false });
  if (error) handleError(error, 'Failed to load attendance records.');
  return (data ?? []) as AttendanceRecord[];
}

export async function setPeriodAttendance(params: {
  attendanceDate: string;
  timetableId: string;
  status: 'present' | 'absent';
}): Promise<AttendanceRecord> {
  const { data, error } = await supabase.rpc('set_period_attendance', {
    p_attendance_date: params.attendanceDate,
    p_timetable_id: params.timetableId,
    p_status: params.status,
  });
  if (error) handleError(error, 'Failed to update subject attendance.');
  return data as AttendanceRecord;
}

export async function setDayAttendance(params: {
  attendanceDate: string;
  status: 'present' | 'absent';
}): Promise<number> {
  const { data, error } = await supabase.rpc('set_day_attendance', {
    p_attendance_date: params.attendanceDate,
    p_status: params.status,
  });
  if (error) handleError(error, 'Failed to update day-wise attendance.');
  return Number(data ?? 0);
}

// -----------------------------------------------------------------------------
// Admin Overview Stats
// -----------------------------------------------------------------------------

export async function getAdminOverviewStats(): Promise<AdminOverviewStats> {
  const [branches, classes, subjects, timetable, holidays, students] = await Promise.all([
    supabase.from('branches').select('id', { count: 'exact', head: true }),
    supabase.from('academic_classes').select('id', { count: 'exact', head: true }),
    supabase.from('subjects').select('id', { count: 'exact', head: true }),
    supabase.from('timetable').select('id', { count: 'exact', head: true }),
    supabase.from('holidays').select('id', { count: 'exact', head: true }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
  ]);

  for (const res of [branches, classes, subjects, timetable, holidays, students]) {
    if (res.error) handleError(res.error, 'Failed to load dashboard overview.');
  }

  return {
    branchesCount: branches.count ?? 0,
    classesCount: classes.count ?? 0,
    subjectsCount: subjects.count ?? 0,
    timetableSlotsCount: timetable.count ?? 0,
    holidaysCount: holidays.count ?? 0,
    studentsCount: students.count ?? 0,
  };
}

export async function listStudentsForAdmin(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      `
      *,
      branches:branch_id (id, code, name),
      academic_classes:class_id (
        *, colleges:college_id (name, is_official),
        branches:branch_id (id, code, name)
      )
    `,
    )
    .eq('role', 'student')
    .order('created_at', { ascending: false });

  if (error) handleError(error, 'Failed to load students.');
  return (data ?? []) as unknown as Profile[];
}
