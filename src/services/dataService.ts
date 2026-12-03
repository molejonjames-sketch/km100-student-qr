import { DEFAULT_BATCH_SECTIONS, DEFAULT_SESSION_DURATION_MINUTES } from '../constants/programs';
import type {
  AttendanceStatus,
  ClassSession,
  ProgramCode,
  ScanMethod,
  SessionAttendance,
  Student,
  StudentStatus,
  UserProfile,
  YearLevel,
} from '../types';
import { generateQrToken, generateStudentCode } from '../utils/qr';
import { computeSessionDurationMinutes } from '../utils/time';
import { DEMO_ACCOUNTS } from './demoSeed';
import {
  loadDemoUser,
  loadLocalSnapshot,
  resetLocalSnapshot,
  saveDemoUser,
  saveLocalSnapshot,
} from './localStore';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export interface AppDataBundle {
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  batches: string[];
}

export interface StudentPayload {
  full_name: string;
  program_code: ProgramCode;
  year_level: YearLevel;
  batch_section: string;
  status: StudentStatus;
  photo_url?: string | null;
  email?: string | null;
  contact_number?: string | null;
}

export interface SessionPayload {
  session_date: string;
  program_code: ProgramCode;
  year_level: YearLevel;
  batch_section: string;
  subject_title: string;
  start_time?: string | null;
  end_time?: string | null;
  grace_minutes: number;
  duration_minutes?: number;
  instructor_id?: string | null;
  instructor_name: string;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ---------------------------------------------------------------------------
// AUTHENTICATION
// ---------------------------------------------------------------------------

export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return loadDemoUser();
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const authUser = sessionData.session?.user;
  if (!authUser) return null;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  if (error || !profile) {
    const metaRole = authUser.user_metadata?.role === 'admin' ? 'admin' : 'instructor';
    return {
      id: authUser.id,
      email: authUser.email ?? '',
      full_name:
        (authUser.user_metadata?.full_name as string | undefined) ||
        authUser.email?.split('@')[0] ||
        'Staff User',
      role: metaRole,
    };
  }

  return profile as UserProfile;
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const matched = DEMO_ACCOUNTS.find(
      (acc) => acc.email.toLowerCase() === cleanEmail && acc.password === password
    );
    if (!matched) {
      throw new Error(
        'Invalid demo credentials. Use admin@km100.edu.ph / km100admin or instructor@km100.edu.ph / km100trainer.'
      );
    }
    const { password: _pw, ...profile } = matched;
    saveDemoUser(profile);
    return profile;
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });
  if (error || !data.user) {
    throw new Error(error?.message || 'Sign in failed');
  }

  const profile = await getCurrentUserProfile();
  if (!profile) {
    throw new Error('Authenticated user profile not found in public.profiles.');
  }
  return profile;
}

export async function signOutUser(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    saveDemoUser(null);
    return;
  }
  await supabase.auth.signOut();
}

// ---------------------------------------------------------------------------
// DATA FETCHING & REALTIME
// ---------------------------------------------------------------------------

export async function fetchAppData(): Promise<AppDataBundle> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return loadLocalSnapshot();
  }

  const [studentsRes, sessionsRes, attendanceRes] = await Promise.all([
    supabase.from('students').select('*').order('student_code', { ascending: true }),
    supabase
      .from('class_sessions')
      .select('*')
      .order('session_date', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('session_attendance')
      .select('*')
      .order('updated_at', { ascending: false }),
  ]);

  if (studentsRes.error) throw new Error(studentsRes.error.message);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (attendanceRes.error) throw new Error(attendanceRes.error.message);

  const students = (studentsRes.data ?? []) as Student[];
  const sessions = (sessionsRes.data ?? []) as ClassSession[];
  const attendance = (attendanceRes.data ?? []) as SessionAttendance[];

  const batchSet = new Set<string>(DEFAULT_BATCH_SECTIONS);
  for (const s of students) batchSet.add(s.batch_section);
  for (const sess of sessions) batchSet.add(sess.batch_section);

  return {
    students,
    sessions,
    attendance,
    batches: Array.from(batchSet),
  };
}

export function subscribeToRealtimeUpdates(onChange: () => void): () => void {
  const supabase = getSupabaseClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel('km100-student-qr-sync')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'students' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'class_sessions' },
      () => onChange()
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'session_attendance' },
      () => onChange()
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ---------------------------------------------------------------------------
// STUDENT MUTATIONS (ADMIN ONLY)
// ---------------------------------------------------------------------------

export async function createStudent(
  payload: StudentPayload,
  actor: UserProfile
): Promise<Student> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can register students.');
  }
  const nowIso = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const newStudent: Student = {
      id: makeUuid(),
      student_code: generateStudentCode(snap.students),
      qr_token: generateQrToken(),
      full_name: payload.full_name.trim(),
      program_code: payload.program_code,
      year_level: payload.year_level,
      batch_section: payload.batch_section.trim(),
      status: payload.status,
      photo_url: payload.photo_url ?? null,
      email: payload.email?.trim() || null,
      contact_number: payload.contact_number?.trim() || null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    const batches = snap.batches.includes(newStudent.batch_section)
      ? snap.batches
      : [...snap.batches, newStudent.batch_section];
    await saveLocalSnapshot({
      ...snap,
      students: [...snap.students, newStudent],
      batches,
    });
    return newStudent;
  }

  const { data: existingCodes } = await supabase
    .from('students')
    .select('student_code');
  const nextCode = generateStudentCode((existingCodes ?? []) as Pick<Student, 'student_code'>[]);

  const { data, error } = await supabase
    .from('students')
    .insert({
      student_code: nextCode,
      qr_token: generateQrToken(),
      full_name: payload.full_name.trim(),
      program_code: payload.program_code,
      year_level: payload.year_level,
      batch_section: payload.batch_section.trim(),
      status: payload.status,
      photo_url: payload.photo_url ?? null,
      email: payload.email?.trim() || null,
      contact_number: payload.contact_number?.trim() || null,
    })
    .select('*')
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to register student');
  return data as Student;
}

export async function updateStudent(
  studentId: string,
  updates: Partial<StudentPayload>,
  actor: UserProfile
): Promise<Student> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can edit student profiles.');
  }
  const nowIso = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const snap = await loadLocalSnapshot();
    let updated: Student | null = null;
    const students = snap.students.map((s) => {
      if (s.id !== studentId) return s;
      updated = {
        ...s,
        ...updates,
        full_name: updates.full_name !== undefined ? updates.full_name.trim() : s.full_name,
        batch_section:
          updates.batch_section !== undefined ? updates.batch_section.trim() : s.batch_section,
        updated_at: nowIso,
      };
      return updated;
    });
    if (!updated) throw new Error('Student record not found');
    const batch = (updated as Student).batch_section;
    const batches = snap.batches.includes(batch) ? snap.batches : [...snap.batches, batch];
    await saveLocalSnapshot({ ...snap, students, batches });
    return updated;
  }

  const { data, error } = await supabase
    .from('students')
    .update(updates)
    .eq('id', studentId)
    .select('*')
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to update student');
  return data as Student;
}

export async function regenerateStudentQrToken(
  studentId: string,
  actor: UserProfile
): Promise<Student> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can reissue QR tokens.');
  }
  const newToken = generateQrToken();
  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    let updated: Student | null = null;
    const students = snap.students.map((s) => {
      if (s.id !== studentId) return s;
      updated = { ...s, qr_token: newToken, updated_at: new Date().toISOString() };
      return updated;
    });
    if (!updated) throw new Error('Student not found');
    await saveLocalSnapshot({ ...snap, students });
    return updated;
  }

  const { data, error } = await supabase
    .from('students')
    .update({ qr_token: newToken })
    .eq('id', studentId)
    .select('*')
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to reissue QR token');
  return data as Student;
}

export async function deleteStudentCascade(
  studentId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can delete students.');
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    await saveLocalSnapshot({
      ...snap,
      students: snap.students.filter((s) => s.id !== studentId),
      attendance: snap.attendance.filter((a) => a.student_id !== studentId),
    });
    return;
  }

  const { error } = await supabase.from('students').delete().eq('id', studentId);
  if (error) throw new Error(error.message);
}

export async function addBatchSection(
  batchName: string,
  actor: UserProfile
): Promise<string[]> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can manage batches.');
  }
  const clean = batchName.trim();
  if (!clean) return DEFAULT_BATCH_SECTIONS;

  const snap = await loadLocalSnapshot();
  if (!snap.batches.includes(clean)) {
    const batches = [...snap.batches, clean];
    await saveLocalSnapshot({ ...snap, batches });
    return batches;
  }
  return snap.batches;
}

// ---------------------------------------------------------------------------
// CLASS SESSION & ROLL CALL MUTATIONS (ADMIN + INSTRUCTOR)
// ---------------------------------------------------------------------------

export async function createClassSession(
  payload: SessionPayload
): Promise<ClassSession> {
  const nowIso = new Date().toISOString();
  const durationMinutes =
    payload.duration_minutes && payload.duration_minutes > 0
      ? payload.duration_minutes
      : computeSessionDurationMinutes(
          payload.start_time,
          payload.end_time,
          DEFAULT_SESSION_DURATION_MINUTES
        );

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const session: ClassSession = {
      id: makeUuid(),
      session_date: payload.session_date,
      program_code: payload.program_code,
      year_level: payload.year_level,
      batch_section: payload.batch_section,
      subject_title: payload.subject_title.trim(),
      start_time: payload.start_time || null,
      end_time: payload.end_time || null,
      grace_minutes: payload.grace_minutes,
      duration_minutes: durationMinutes,
      instructor_id: payload.instructor_id ?? null,
      instructor_name: payload.instructor_name.trim(),
      status: 'open',
      finalized_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    const batches = snap.batches.includes(session.batch_section)
      ? snap.batches
      : [...snap.batches, session.batch_section];
    await saveLocalSnapshot({
      ...snap,
      sessions: [session, ...snap.sessions],
      batches,
    });
    return session;
  }

  const { data, error } = await supabase
    .from('class_sessions')
    .insert({
      session_date: payload.session_date,
      program_code: payload.program_code,
      year_level: payload.year_level,
      batch_section: payload.batch_section,
      subject_title: payload.subject_title.trim(),
      start_time: payload.start_time || null,
      end_time: payload.end_time || null,
      grace_minutes: payload.grace_minutes,
      duration_minutes: durationMinutes,
      instructor_id: payload.instructor_id ?? null,
      instructor_name: payload.instructor_name.trim(),
      status: 'open',
    })
    .select('*')
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to start class session');
  return data as ClassSession;
}

export async function upsertAttendanceRecord(params: {
  session: ClassSession;
  studentId: string;
  status: AttendanceStatus;
  scanMethod: ScanMethod;
  scannedAt?: string | null;
  remarks?: string;
  recordedBy?: string | null;
}): Promise<SessionAttendance> {
  const { session, studentId, status, scanMethod, scannedAt, remarks = '', recordedBy } = params;
  const nowIso = new Date().toISOString();
  const earnedMinutes =
    status === 'Present' || status === 'Late' ? session.duration_minutes : 0;

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const existing = snap.attendance.find(
      (a) => a.session_id === session.id && a.student_id === studentId
    );

    if (existing) {
      const updated: SessionAttendance = {
        ...existing,
        status,
        scan_method: scanMethod,
        scanned_at: scannedAt !== undefined ? scannedAt : existing.scanned_at,
        remarks,
        training_minutes: earnedMinutes,
        recorded_by: recordedBy ?? existing.recorded_by,
        updated_at: nowIso,
      };
      await saveLocalSnapshot({
        ...snap,
        attendance: snap.attendance.map((a) => (a.id === existing.id ? updated : a)),
      });
      return updated;
    }

    const created: SessionAttendance = {
      id: makeUuid(),
      session_id: session.id,
      student_id: studentId,
      status,
      scan_method: scanMethod,
      scanned_at: scannedAt ?? null,
      remarks,
      training_minutes: earnedMinutes,
      recorded_by: recordedBy ?? null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    await saveLocalSnapshot({
      ...snap,
      attendance: [created, ...snap.attendance],
    });
    return created;
  }

  const { data, error } = await supabase
    .from('session_attendance')
    .upsert(
      {
        session_id: session.id,
        student_id: studentId,
        status,
        scan_method: scanMethod,
        scanned_at: scannedAt ?? null,
        remarks,
        training_minutes: earnedMinutes,
        recorded_by: recordedBy ?? null,
      },
      { onConflict: 'session_id,student_id' }
    )
    .select('*')
    .single();

  if (error || !data) throw new Error(error?.message || 'Failed to save attendance record');
  return data as SessionAttendance;
}

export async function finalizeOrReopenSession(
  session: ClassSession,
  action: 'finalized' | 'open',
  actor: UserProfile,
  pendingStudentIdsToMarkAbsent: string[] = []
): Promise<void> {
  const nowIso = new Date().toISOString();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const snap = await loadLocalSnapshot();
    let nextAttendance = [...snap.attendance];

    if (action === 'finalized' && pendingStudentIdsToMarkAbsent.length > 0) {
      for (const sid of pendingStudentIdsToMarkAbsent) {
        const exists = nextAttendance.some(
          (a) => a.session_id === session.id && a.student_id === sid
        );
        if (!exists) {
          nextAttendance.push({
            id: makeUuid(),
            session_id: session.id,
            student_id: sid,
            status: 'Absent',
            scan_method: 'roll_call',
            scanned_at: null,
            remarks: 'Marked absent upon session finalization',
            training_minutes: 0,
            recorded_by: actor.id,
            created_at: nowIso,
            updated_at: nowIso,
          });
        }
      }
    }

    const nextSessions = snap.sessions.map((s) =>
      s.id === session.id
        ? {
            ...s,
            status: action,
            finalized_at: action === 'finalized' ? nowIso : null,
            updated_at: nowIso,
          }
        : s
    );

    await saveLocalSnapshot({
      ...snap,
      sessions: nextSessions,
      attendance: nextAttendance,
    });
    return;
  }

  if (action === 'finalized' && pendingStudentIdsToMarkAbsent.length > 0) {
    const rows = pendingStudentIdsToMarkAbsent.map((sid) => ({
      session_id: session.id,
      student_id: sid,
      status: 'Absent' as const,
      scan_method: 'roll_call' as const,
      scanned_at: null,
      remarks: 'Marked absent upon session finalization',
      training_minutes: 0,
      recorded_by: actor.id,
    }));
    const { error: attErr } = await supabase
      .from('session_attendance')
      .upsert(rows, { onConflict: 'session_id,student_id' });
    if (attErr) throw new Error(attErr.message);
  }

  const { error } = await supabase
    .from('class_sessions')
    .update({
      status: action,
      finalized_at: action === 'finalized' ? nowIso : null,
    })
    .eq('id', session.id);

  if (error) throw new Error(error.message);
}

export async function deleteClassSession(
  sessionId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can delete class sessions.');
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    await saveLocalSnapshot({
      ...snap,
      sessions: snap.sessions.filter((s) => s.id !== sessionId),
      attendance: snap.attendance.filter((a) => a.session_id !== sessionId),
    });
    return;
  }

  const { error } = await supabase.from('class_sessions').delete().eq('id', sessionId);
  if (error) throw new Error(error.message);
}

export async function resetDemoDatabase(actor: UserProfile): Promise<AppDataBundle> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can reset demo data.');
  }
  if (isSupabaseConfigured) {
    throw new Error('Demo reset is disabled when connected to live Supabase.');
  }
  return resetLocalSnapshot();
}
