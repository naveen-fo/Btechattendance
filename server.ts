import express, { type Request, type Response, type NextFunction } from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  buildMonthlyReport,
  calculateAttendanceSummary,
  getTodayInTimezone,
} from './src/shared/attendanceMath.ts';
import type {
  AcademicClass,
  AttendanceRecord,
  Holiday,
  Subject,
  TimetableSlot,
} from './src/types/database.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const DEFAULT_TIMEZONE = process.env.COLLEGE_TIMEZONE || process.env.VITE_COLLEGE_TIMEZONE || 'Asia/Kolkata';

interface AuthenticatedRequest extends Request {
  supabase?: SupabaseClient;
  userId?: string;
  userEmail?: string;
}

/**
 * Builds a per-request Supabase client scoped strictly to the caller's JWT.
 * Zero service_role key is used anywhere in this server.
 */
function createScopedSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

async function requireSupabaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    res.status(503).json({
      error: 'Supabase environment variables are not configured on the server.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: missing Bearer access token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: empty access token.' });
    return;
  }

  try {
    const client = createScopedSupabaseClient(token);
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ error: 'Unauthorized: invalid or expired session.' });
      return;
    }
    req.supabase = client;
    req.userId = data.user.id;
    req.userEmail = data.user.email ?? '';
    next();
  } catch (err) {
    console.error('Supabase token verification failed:', err);
    res.status(401).json({ error: 'Unauthorized: token verification failed.' });
  }
}

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const toggleAttendanceSchema = z.object({
  attendanceDate: isoDateSchema,
  timetableId: z.string().uuid(),
  status: z.enum(['present', 'absent']),
});

const dayAbsentSchema = z.object({
  attendanceDate: isoDateSchema,
  status: z.enum(['present', 'absent']),
});

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Basic health endpoint (no secrets exposed)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      timezone: DEFAULT_TIMEZONE,
      today: getTodayInTimezone(DEFAULT_TIMEZONE),
      supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY),
    });
  });

  // Fetch authenticated student/admin profile
  app.get('/api/me', requireSupabaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { data, error } = await req.supabase!
        .from('profiles')
        .select('*, branches:branch_id (id, code, name), academic_classes:class_id (*)')
        .eq('id', req.userId!)
        .maybeSingle();

      if (error) {
        res.status(500).json({ error: 'Failed to fetch user profile.' });
        return;
      }
      res.json({ profile: data });
    } catch {
      res.status(500).json({ error: 'Unexpected error while loading profile.' });
    }
  });

  // Sync automatic present attendance for the signed-in student via RLS-protected RPC
  app.post('/api/attendance/sync', requireSupabaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { data, error } = await req.supabase!.rpc('sync_student_attendance');
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ inserted: Number(data ?? 0) });
    } catch {
      res.status(500).json({ error: 'Failed to sync attendance.' });
    }
  });

  // Toggle individual subject attendance for a date
  app.post('/api/attendance/toggle', requireSupabaseAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = toggleAttendanceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request payload.' });
      return;
    }

    try {
      const { data, error } = await req.supabase!.rpc('set_period_attendance', {
        p_attendance_date: parsed.data.attendanceDate,
        p_timetable_id: parsed.data.timetableId,
        p_status: parsed.data.status,
      });
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ record: data });
    } catch {
      res.status(500).json({ error: 'Failed to update attendance.' });
    }
  });

  // Day-wise absent / restore present for all scheduled periods on a date
  app.post('/api/attendance/day', requireSupabaseAuth, async (req: AuthenticatedRequest, res) => {
    const parsed = dayAbsentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid request payload.' });
      return;
    }

    try {
      const { data, error } = await req.supabase!.rpc('set_day_attendance', {
        p_attendance_date: parsed.data.attendanceDate,
        p_status: parsed.data.status,
      });
      if (error) {
        res.status(400).json({ error: error.message });
        return;
      }
      res.json({ updatedCount: Number(data ?? 0) });
    } catch {
      res.status(500).json({ error: 'Failed to update day-wise attendance.' });
    }
  });

  // Server-computed subject-wise & overall attendance summary (holiday-aware & timezone-aware)
  app.get('/api/attendance/summary', requireSupabaseAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const client = req.supabase!;
      const { data: profile, error: profErr } = await client
        .from('profiles')
        .select('id, class_id, academic_classes:class_id (*)')
        .eq('id', req.userId!)
        .single();

      if (profErr || !profile?.class_id) {
        res.status(400).json({ error: 'Academic class not selected for this student.' });
        return;
      }

      const cls = profile.academic_classes as unknown as AcademicClass;
      const todayStr = getTodayInTimezone(cls?.timezone || DEFAULT_TIMEZONE);

      const [subjectsRes, timetableRes, holidaysRes, recordsRes] = await Promise.all([
        client.from('subjects').select('*').eq('class_id', profile.class_id),
        client.from('timetable').select('*').eq('class_id', profile.class_id),
        client.from('holidays').select('*'),
        client.from('attendance').select('*').eq('student_id', req.userId!),
      ]);

      if (subjectsRes.error || timetableRes.error || holidaysRes.error || recordsRes.error) {
        res.status(500).json({ error: 'Failed to retrieve attendance records.' });
        return;
      }

      const summary = calculateAttendanceSummary({
        subjects: (subjectsRes.data ?? []) as Subject[],
        timetable: (timetableRes.data ?? []) as TimetableSlot[],
        holidays: (holidaysRes.data ?? []) as Holiday[],
        records: (recordsRes.data ?? []) as AttendanceRecord[],
        semesterStartDate: cls.semester_start_date,
        todayStr,
      });

      res.json({ today: todayStr, timezone: cls.timezone || DEFAULT_TIMEZONE, summary });
    } catch {
      res.status(500).json({ error: 'Failed to compute attendance summary.' });
    }
  });

  // Server-computed monthly report endpoint
  app.get('/api/attendance/monthly', requireSupabaseAuth, async (req: AuthenticatedRequest, res) => {
    const monthParam = String(req.query.month || '');
    if (!/^\d{4}-\d{2}$/.test(monthParam)) {
      res.status(400).json({ error: 'Query parameter "month" must be in YYYY-MM format.' });
      return;
    }

    const [yearNum, monthNum] = monthParam.split('-').map(Number);
    if (!yearNum || !monthNum || monthNum < 1 || monthNum > 12) {
      res.status(400).json({ error: 'Invalid month value.' });
      return;
    }

    try {
      const client = req.supabase!;
      const { data: profile, error: profErr } = await client
        .from('profiles')
        .select('id, class_id, academic_classes:class_id (*)')
        .eq('id', req.userId!)
        .single();

      if (profErr || !profile?.class_id) {
        res.status(400).json({ error: 'Academic class not selected for this student.' });
        return;
      }

      const cls = profile.academic_classes as unknown as AcademicClass;
      const todayStr = getTodayInTimezone(cls?.timezone || DEFAULT_TIMEZONE);

      const [subjectsRes, timetableRes, holidaysRes, recordsRes] = await Promise.all([
        client.from('subjects').select('*').eq('class_id', profile.class_id),
        client.from('timetable').select('*, subjects:subject_id (*)').eq('class_id', profile.class_id),
        client.from('holidays').select('*'),
        client.from('attendance').select('*').eq('student_id', req.userId!),
      ]);

      if (subjectsRes.error || timetableRes.error || holidaysRes.error || recordsRes.error) {
        res.status(500).json({ error: 'Failed to retrieve monthly attendance data.' });
        return;
      }

      const report = buildMonthlyReport({
        year: yearNum,
        monthIndex0: monthNum - 1,
        subjects: (subjectsRes.data ?? []) as Subject[],
        timetable: (timetableRes.data ?? []) as unknown as TimetableSlot[],
        holidays: (holidaysRes.data ?? []) as Holiday[],
        records: (recordsRes.data ?? []) as AttendanceRecord[],
        semesterStartDate: cls.semester_start_date,
        todayStr,
      });

      res.json({ month: monthParam, today: todayStr, report });
    } catch {
      res.status(500).json({ error: 'Failed to compute monthly attendance report.' });
    }
  });

  // Serve frontend (Vite dev middleware in dev, static dist in prod)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusLedger server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
