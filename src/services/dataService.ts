import { DEFAULT_BATCH_SECTIONS, DEFAULT_SESSION_DURATION_MINUTES } from '../constants/programs';
import type {
  ApprovalStatus,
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
import type { DemoAccount } from './demoSeed';
import {
  loadDemoUser,
  loadLocalBatches,
  loadLocalSnapshot,
  loadRemovedBatches,
  resetLocalSnapshot,
  saveDemoUser,
  saveLocalSnapshot,
  saveRemovedBatches,
} from './localStore';
import {
  createEphemeralSupabaseClient,
  getSupabaseClient,
  isSupabaseConfigured,
} from './supabaseClient';

export interface AppDataBundle {
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  batches: string[];
  profiles: UserProfile[];
}

export interface InstructorRequestPayload {
  fullName: string;
  email: string;
  password: string;
  assignedCourses: ProgramCode[];
}

export interface InstructorRequestResult {
  profile: UserProfile | null;
  requiresEmailConfirmation: boolean;
}

export interface AdminAccountPayload {
  fullName: string;
  email: string;
  password: string;
}

export interface AdminCreationResult {
  profile: UserProfile | null;
  requiresEmailConfirmation: boolean;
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

function normalizeProfile(raw: Partial<UserProfile>): UserProfile {
  const role = raw.role === 'admin' ? 'admin' : 'instructor';
  const approval: ApprovalStatus =
    raw.approval_status === 'approved' || raw.approval_status === 'rejected'
      ? raw.approval_status
      : role === 'admin'
      ? 'approved'
      : 'pending';
  return {
    id: raw.id ?? '',
    email: raw.email ?? '',
    full_name: raw.full_name ?? 'Staff User',
    role,
    approval_status: approval,
    assigned_courses: Array.isArray(raw.assigned_courses) ? raw.assigned_courses : [],
    department: raw.department,
    created_at: raw.created_at,
  };
}

export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const localUser = loadDemoUser();
    if (!localUser) return null;
    const snap = await loadLocalSnapshot();
    const latest = snap.profiles.find((p) => p.id === localUser.id);
    if (!latest) {
      saveDemoUser(null);
      return null;
    }
    const { password: _pw, ...clean } = latest;
    saveDemoUser(clean);
    return normalizeProfile(clean);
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
    // Account was deleted from public.profiles (or has no active staff profile).
    // Sign out the orphaned Auth session instead of fabricating a pending profile.
    await supabase.auth.signOut().catch(() => undefined);
    return null;
  }

  return normalizeProfile(profile as Partial<UserProfile>);
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<UserProfile> {
  const cleanEmail = email.trim().toLowerCase();
  const supabase = getSupabaseClient();

  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const matched = snap.profiles.find(
      (acc) => acc.email.toLowerCase() === cleanEmail && acc.password === password
    );
    if (!matched) {
      throw new Error(
        'Invalid demo credentials. Use admin@km100.edu.ph / km100admin or instructor@km100.edu.ph / km100trainer.'
      );
    }
    const { password: _pw, ...profile } = matched;
    const normalized = normalizeProfile(profile);
    saveDemoUser(normalized);
    return normalized;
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
    throw new Error(
      'This account has been deleted or has no active staff profile. Please sign in with an active account.'
    );
  }
  return profile;
}

export async function requestInstructorAccount(
  payload: InstructorRequestPayload
): Promise<InstructorRequestResult> {
  const fullName = payload.fullName.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const password = payload.password;
  const assignedCourses = payload.assignedCourses;

  if (!fullName) throw new Error('Full name is required.');
  if (!cleanEmail) throw new Error('Email address is required.');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');
  if (assignedCourses.length === 0) {
    throw new Error('Select at least one assigned diploma program.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const exists = snap.profiles.some((p) => p.email.toLowerCase() === cleanEmail);
    if (exists) {
      throw new Error('An account with this email already exists.');
    }
    const nowIso = new Date().toISOString();
    const newAccount: DemoAccount = {
      id: makeUuid(),
      email: cleanEmail,
      password,
      full_name: fullName,
      role: 'instructor',
      approval_status: 'pending',
      assigned_courses: assignedCourses,
      department: 'Faculty Applicant',
      created_at: nowIso,
    };
    await saveLocalSnapshot({
      ...snap,
      profiles: [newAccount, ...snap.profiles],
    });
    const { password: _pw, ...profile } = newAccount;
    saveDemoUser(profile);
    return { profile, requiresEmailConfirmation: false };
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        full_name: fullName,
        role: 'instructor',
        approval_status: 'pending',
        assigned_courses: assignedCourses,
      },
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  if (!data.user) {
    throw new Error('Unable to create instructor account.');
  }

  if (!data.session) {
    return { profile: null, requiresEmailConfirmation: true };
  }

  // Ensure pending profile row exists when email confirmation is disabled
  const { error: upsertErr } = await supabase.from('profiles').upsert(
    {
      id: data.user.id,
      email: cleanEmail,
      full_name: fullName,
      role: 'instructor',
      approval_status: 'pending',
      assigned_courses: assignedCourses,
    },
    { onConflict: 'id' }
  );
  if (upsertErr) {
    throw new Error(upsertErr.message);
  }

  const profile = await getCurrentUserProfile();
  return { profile, requiresEmailConfirmation: false };
}

export async function signOutUser(): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    saveDemoUser(null);
    return;
  }
  await supabase.auth.signOut();
}

export async function checkHasApprovedAdmin(): Promise<boolean> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    return snap.profiles.some(
      (p) => p.role === 'admin' && p.approval_status === 'approved'
    );
  }

  const { data, error } = await supabase.rpc('has_approved_admin');
  if (error) {
    // Safe fallback if RPC hasn't been deployed yet: assume an admin exists
    return true;
  }
  return Boolean(data);
}

export async function createInitialAdminAccount(
  payload: AdminAccountPayload
): Promise<AdminCreationResult> {
  const fullName = payload.fullName.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const password = payload.password;

  if (!fullName) throw new Error('Full name is required.');
  if (!cleanEmail) throw new Error('Email address is required.');
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');

  const alreadyHasAdmin = await checkHasApprovedAdmin();
  if (alreadyHasAdmin) {
    throw new Error(
      'An approved Admin account already exists. Please sign in or ask an Admin to create your account.'
    );
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const exists = snap.profiles.some((p) => p.email.toLowerCase() === cleanEmail);
    if (exists) {
      throw new Error('An account with this email already exists.');
    }
    const nowIso = new Date().toISOString();
    const newAdmin: DemoAccount = {
      id: makeUuid(),
      email: cleanEmail,
      password,
      full_name: fullName,
      role: 'admin',
      approval_status: 'approved',
      assigned_courses: [],
      department: 'Registrar & Admin',
      created_at: nowIso,
    };
    await saveLocalSnapshot({
      ...snap,
      profiles: [newAdmin, ...snap.profiles],
    });
    const { password: _pw, ...profile } = newAdmin;
    const normalized = normalizeProfile(profile);
    saveDemoUser(normalized);
    return { profile: normalized, requiresEmailConfirmation: false };
  }

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        full_name: fullName,
        role: 'admin',
        approval_status: 'approved',
      },
    },
  });

  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Unable to create initial admin account.');

  if (!data.session) {
    return { profile: null, requiresEmailConfirmation: true };
  }

  const { data: rpcProfile, error: rpcErr } = await supabase.rpc('create_initial_admin', {
    p_full_name: fullName,
    p_email: cleanEmail,
  });

  if (!rpcErr && rpcProfile) {
    return {
      profile: normalizeProfile(rpcProfile as Partial<UserProfile>),
      requiresEmailConfirmation: false,
    };
  }

  // Fallback if RPC isn't installed yet (RLS policy still enforces first-admin guard)
  const { error: upsertErr } = await supabase.from('profiles').upsert(
    {
      id: data.user.id,
      email: cleanEmail,
      full_name: fullName,
      role: 'admin',
      approval_status: 'approved',
      assigned_courses: [],
      department: 'Registrar & Admin',
    },
    { onConflict: 'id' }
  );
  if (upsertErr) throw new Error(upsertErr.message);

  const profile = await getCurrentUserProfile();
  return { profile, requiresEmailConfirmation: false };
}

export async function createAdminAccountByAdmin(
  payload: AdminAccountPayload,
  actor: UserProfile
): Promise<AdminCreationResult> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can create Admin accounts.');
  }

  const fullName = payload.fullName.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const password = payload.password;

  if (!fullName) throw new Error('Full name is required.');
  if (!cleanEmail) throw new Error('Email address is required.');
  if (password.length < 6) {
    throw new Error('Temporary password must be at least 6 characters.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const exists = snap.profiles.some((p) => p.email.toLowerCase() === cleanEmail);
    if (exists) {
      throw new Error('An account with this email already exists.');
    }
    const nowIso = new Date().toISOString();
    const newAdmin: DemoAccount = {
      id: makeUuid(),
      email: cleanEmail,
      password,
      full_name: fullName,
      role: 'admin',
      approval_status: 'approved',
      assigned_courses: [],
      department: 'Registrar & Admin',
      created_at: nowIso,
    };
    await saveLocalSnapshot({
      ...snap,
      profiles: [newAdmin, ...snap.profiles],
    });
    const { password: _pw, ...profile } = newAdmin;
    return { profile: normalizeProfile(profile), requiresEmailConfirmation: false };
  }

  const ephemeral = createEphemeralSupabaseClient();
  if (!ephemeral) {
    throw new Error('Supabase client is not configured.');
  }

  const { data: signUpData, error: signUpErr } = await ephemeral.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: {
        full_name: fullName,
        role: 'admin',
        approval_status: 'approved',
      },
    },
  });

  if (signUpErr) {
    if (/already registered|already exists/i.test(signUpErr.message)) {
      const { data: promoted, error: promoteErr } = await supabase.rpc(
        'promote_existing_auth_user_to_admin',
        {
          p_email: cleanEmail,
          p_full_name: fullName,
        }
      );
      if (!promoteErr && promoted) {
        return {
          profile: normalizeProfile(promoted as Partial<UserProfile>),
          requiresEmailConfirmation: false,
        };
      }
      throw new Error(
        `This email (${cleanEmail}) already exists in Supabase Authentication → Users (even if deleted from profiles). Delete it from Authentication → Users in Supabase, or run the updated supabase/schema.sql to restore/promote it automatically.`
      );
    }
    throw new Error(signUpErr.message);
  }
  if (!signUpData.user) {
    throw new Error('Unable to create Supabase Auth user for this Admin account.');
  }

  // Upsert profile using the currently signed-in Admin's client so RLS allows role='admin'
  const { data: upserted, error: upsertErr } = await supabase
    .from('profiles')
    .upsert(
      {
        id: signUpData.user.id,
        email: cleanEmail,
        full_name: fullName,
        role: 'admin',
        approval_status: 'approved',
        assigned_courses: [],
        department: 'Registrar & Admin',
      },
      { onConflict: 'id' }
    )
    .select('*')
    .single();

  if (upsertErr) throw new Error(upsertErr.message);

  return {
    profile: normalizeProfile(upserted as Partial<UserProfile>),
    requiresEmailConfirmation: !signUpData.session,
  };
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    throw new Error('Please enter your email address.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    // Graceful local demo fallback — resolves cleanly so the UI can show confirmation.
    return;
  }

  const redirectTo =
    typeof window !== 'undefined' ? window.location.origin : undefined;

  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo,
  });
  if (error) {
    throw new Error(error.message);
  }
}

export async function updateUserPassword(
  newPassword: string,
  demoEmail?: string | null
): Promise<void> {
  if (newPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const targetEmail = (demoEmail ?? loadDemoUser()?.email ?? '').trim().toLowerCase();
    if (targetEmail) {
      const updatedProfiles = snap.profiles.map((p) =>
        p.email.toLowerCase() === targetEmail ? { ...p, password: newPassword } : p
      );
      await saveLocalSnapshot({ ...snap, profiles: updatedProfiles });
    }
    return;
  }

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(error.message);
  }
}

// ---------------------------------------------------------------------------
// DATA FETCHING & REALTIME
// ---------------------------------------------------------------------------

export async function fetchAppData(actor?: UserProfile | null): Promise<AppDataBundle> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const isInstructor = actor?.role === 'instructor';
    const visibleStudents = isInstructor
      ? snap.students.filter((s) => actor.assigned_courses.includes(s.program_code))
      : snap.students;
    const visibleSessions = isInstructor
      ? snap.sessions.filter(
          (s) =>
            s.instructor_id === actor.id ||
            (!s.instructor_id && actor.assigned_courses.includes(s.program_code))
        )
      : snap.sessions;
    const visibleSessionIds = new Set(visibleSessions.map((s) => s.id));
    const visibleAttendance = isInstructor
      ? snap.attendance.filter((a) => visibleSessionIds.has(a.session_id))
      : snap.attendance;

    const removedSet = new Set(await loadRemovedBatches());
    const batchSet = new Set<string>([
      ...DEFAULT_BATCH_SECTIONS,
      ...snap.batches,
    ]);
    for (const s of snap.students) batchSet.add(s.batch_section);
    for (const sess of snap.sessions) batchSet.add(sess.batch_section);

    return {
      students: visibleStudents,
      sessions: visibleSessions,
      attendance: visibleAttendance,
      batches: Array.from(batchSet).filter((b) => !removedSet.has(b)),
      profiles: snap.profiles.map(({ password: _pw, ...p }) => normalizeProfile(p)),
    };
  }

  const isInstructor = actor?.role === 'instructor';
  const assignedCourses = actor?.assigned_courses ?? [];

  const studentsQuery = supabase
    .from('students')
    .select('*')
    .order('student_code', { ascending: true });

  if (isInstructor) {
    if (assignedCourses.length === 0) {
      return {
        students: [],
        sessions: [],
        attendance: [],
        batches: [...DEFAULT_BATCH_SECTIONS],
        profiles: [],
      };
    }
    studentsQuery.in('program_code', assignedCourses);
  }

  const sessionsQuery = supabase
    .from('class_sessions')
    .select('*')
    .order('session_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (isInstructor) {
    sessionsQuery.eq('instructor_id', actor.id);
  }

  const [studentsRes, sessionsRes, attendanceRes, profilesRes] = await Promise.all([
    studentsQuery,
    sessionsQuery,
    supabase
      .from('session_attendance')
      .select('*')
      .order('updated_at', { ascending: false }),
    actor?.role === 'admin'
      ? supabase.from('profiles').select('*').order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (studentsRes.error) throw new Error(studentsRes.error.message);
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);
  if (attendanceRes.error) throw new Error(attendanceRes.error.message);

  const students = (studentsRes.data ?? []) as Student[];
  const sessions = (sessionsRes.data ?? []) as ClassSession[];
  const sessionIds = new Set(sessions.map((s) => s.id));
  const rawAttendance = (attendanceRes.data ?? []) as SessionAttendance[];
  const attendance = isInstructor
    ? rawAttendance.filter((a) => sessionIds.has(a.session_id))
    : rawAttendance;
  const profiles = ((profilesRes.data ?? []) as Partial<UserProfile>[]).map(normalizeProfile);

  const removedSet = new Set(await loadRemovedBatches());
  const batchSet = new Set<string>([
    ...DEFAULT_BATCH_SECTIONS,
    ...(await loadLocalBatches()),
  ]);
  for (const s of students) batchSet.add(s.batch_section);
  for (const sess of sessions) batchSet.add(sess.batch_section);

  return {
    students,
    sessions,
    attendance,
    batches: Array.from(batchSet).filter((b) => !removedSet.has(b)),
    profiles,
  };
}

export async function updateInstructorProfile(
  params: {
    targetId: string;
    approval_status?: ApprovalStatus;
    assigned_courses?: ProgramCode[];
  },
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can review instructor requests.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const nextProfiles = snap.profiles.map((p) => {
      if (p.id !== params.targetId) return p;
      return {
        ...p,
        approval_status: params.approval_status ?? p.approval_status,
        assigned_courses: params.assigned_courses ?? p.assigned_courses,
      };
    });
    await saveLocalSnapshot({ ...snap, profiles: nextProfiles });
    return;
  }

  const updates: Partial<Pick<UserProfile, 'approval_status' | 'assigned_courses'>> = {};
  if (params.approval_status !== undefined) updates.approval_status = params.approval_status;
  if (params.assigned_courses !== undefined) updates.assigned_courses = params.assigned_courses;

  const { error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', params.targetId);

  if (error) throw new Error(error.message);
}

export async function deleteInstructorAccount(
  targetId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can delete instructor accounts.');
  }
  if (targetId === actor.id) {
    throw new Error('You cannot delete your own currently signed-in account.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    await saveLocalSnapshot({
      ...snap,
      profiles: snap.profiles.filter((p) => p.id !== targetId),
    });
    return;
  }

  const { error: rpcError } = await supabase.rpc('delete_instructor_account', {
    target_user_id: targetId,
  });

  if (!rpcError) return;

  // Fallback if RPC function is not yet provisioned in SQL Editor
  if (rpcError.code === 'PGRST202' || rpcError.message.includes('delete_instructor_account')) {
    const { error: delErr } = await supabase
      .from('profiles')
      .delete()
      .eq('id', targetId)
      .eq('role', 'instructor');
    if (delErr) throw new Error(delErr.message);
    return;
  }

  throw new Error(rpcError.message);
}

export async function deleteAdminAccount(
  targetId: string,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only the Primary (first) Admin account can delete Admin accounts.');
  }
  if (targetId === actor.id) {
    throw new Error('You cannot delete your own currently signed-in Admin account.');
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const admins = snap.profiles
      .filter((p) => p.role === 'admin' && p.approval_status === 'approved')
      .sort((a, b) => {
        const cmp = (a.created_at ?? '').localeCompare(b.created_at ?? '');
        return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
      });
    const primaryAdmin = admins[0];
    if (!primaryAdmin || primaryAdmin.id !== actor.id) {
      throw new Error('Only the Primary (first) Admin account can delete other Admin accounts.');
    }
    await saveLocalSnapshot({
      ...snap,
      profiles: snap.profiles.filter((p) => p.id !== targetId),
    });
    return;
  }

  const { error: rpcError } = await supabase.rpc('delete_admin_account', {
    target_user_id: targetId,
  });

  if (!rpcError) return;

  if (rpcError.code === 'PGRST202' || rpcError.message.includes('delete_admin_account')) {
    throw new Error(
      'Run the updated supabase/schema.sql in Supabase SQL Editor to enable Primary Admin deletion.'
    );
  }

  throw new Error(rpcError.message);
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
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'profiles' },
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

  const removed = await loadRemovedBatches();
  if (removed.includes(clean)) {
    await saveRemovedBatches(removed.filter((b) => b !== clean));
  }

  const snap = await loadLocalSnapshot();
  if (!snap.batches.includes(clean)) {
    const batches = [...snap.batches, clean];
    await saveLocalSnapshot({ ...snap, batches });
    return batches;
  }
  return snap.batches;
}

export async function renameBatchSection(
  oldName: string,
  newName: string,
  actor: UserProfile
): Promise<string[]> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can manage batches.');
  }
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) {
    const snap = await loadLocalSnapshot();
    return snap.batches;
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    const [studentsErr, sessionsErr] = await Promise.all([
      supabase
        .from('students')
        .update({ batch_section: cleanNew })
        .eq('batch_section', cleanOld)
        .then((r) => r.error),
      supabase
        .from('class_sessions')
        .update({ batch_section: cleanNew })
        .eq('batch_section', cleanOld)
        .then((r) => r.error),
    ]);
    if (studentsErr) throw new Error(studentsErr.message);
    if (sessionsErr) throw new Error(sessionsErr.message);
  }

  const removed = await loadRemovedBatches();
  const nextRemoved = removed.filter((b) => b !== cleanNew);
  if (!nextRemoved.includes(cleanOld)) {
    nextRemoved.push(cleanOld);
  }
  await saveRemovedBatches(nextRemoved);

  const snap = await loadLocalSnapshot();
  const replaced = snap.batches.map((b) => (b === cleanOld ? cleanNew : b));
  if (!replaced.includes(cleanNew)) replaced.push(cleanNew);
  const batches = Array.from(new Set(replaced));

  const students = snap.students.map((s) =>
    s.batch_section === cleanOld ? { ...s, batch_section: cleanNew } : s
  );
  const sessions = snap.sessions.map((sess) =>
    sess.batch_section === cleanOld ? { ...sess, batch_section: cleanNew } : sess
  );

  await saveLocalSnapshot({ ...snap, batches, students, sessions });
  return batches;
}

export async function removeBatchSection(
  batchName: string,
  actor: UserProfile
): Promise<string[]> {
  if (actor.role !== 'admin') {
    throw new Error('Only Admin / Registrar accounts can manage batches.');
  }
  const clean = batchName.trim();
  const snap = await loadLocalSnapshot();
  if (!clean) return snap.batches;

  const removed = await loadRemovedBatches();
  if (!removed.includes(clean)) {
    await saveRemovedBatches([...removed, clean]);
  }

  const batches = snap.batches.filter((b) => b !== clean);
  await saveLocalSnapshot({ ...snap, batches });
  return batches;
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

// ---------------------------------------------------------------------------
// DRILL-DOWN QUERIES (TODAY'S SCHEDULE & FULL SEMESTER AGGREGATION)
// ---------------------------------------------------------------------------

export interface StudentTodayClassItem {
  session: ClassSession;
  record: SessionAttendance | null;
}

export async function fetchStudentTodaySchedule(
  student: Student,
  dateYmd: string
): Promise<StudentTodayClassItem[]> {
  const supabase = getSupabaseClient();

  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const studentAtt = snap.attendance.filter((a) => a.student_id === student.id);
    const attBySession = new Map(studentAtt.map((a) => [a.session_id, a]));
    const todaySessions = snap.sessions
      .filter(
        (s) =>
          s.session_date === dateYmd &&
          ((s.program_code === student.program_code &&
            s.year_level === student.year_level &&
            s.batch_section === student.batch_section) ||
            attBySession.has(s.id))
      )
      .sort((a, b) =>
        (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') ||
        a.created_at.localeCompare(b.created_at)
      );

    return todaySessions.map((session) => ({
      session,
      record: attBySession.get(session.id) ?? null,
    }));
  }

  const [cohortSessionsRes, studentAttRes] = await Promise.all([
    supabase
      .from('class_sessions')
      .select('*')
      .eq('session_date', dateYmd)
      .eq('program_code', student.program_code)
      .eq('year_level', student.year_level)
      .eq('batch_section', student.batch_section)
      .order('start_time', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: true }),
    supabase
      .from('session_attendance')
      .select('*')
      .eq('student_id', student.id),
  ]);

  if (cohortSessionsRes.error) throw new Error(cohortSessionsRes.error.message);
  if (studentAttRes.error) throw new Error(studentAttRes.error.message);

  const cohortSessions = (cohortSessionsRes.data ?? []) as ClassSession[];
  const allStudentAtt = (studentAttRes.data ?? []) as SessionAttendance[];
  const attBySession = new Map(allStudentAtt.map((a) => [a.session_id, a]));

  // Also include any cross-cohort session today where this student was scanned
  const cohortIds = new Set(cohortSessions.map((s) => s.id));
  const extraSessionIds = allStudentAtt
    .map((a) => a.session_id)
    .filter((id) => !cohortIds.has(id));

  let extraTodaySessions: ClassSession[] = [];
  if (extraSessionIds.length > 0) {
    const extraRes = await supabase
      .from('class_sessions')
      .select('*')
      .in('id', extraSessionIds)
      .eq('session_date', dateYmd);
    if (!extraRes.error && extraRes.data) {
      extraTodaySessions = extraRes.data as ClassSession[];
    }
  }

  const merged = [...cohortSessions, ...extraTodaySessions].sort(
    (a, b) =>
      (a.start_time ?? '99:99').localeCompare(b.start_time ?? '99:99') ||
      a.created_at.localeCompare(b.created_at)
  );

  return merged.map((session) => ({
    session,
    record: attBySession.get(session.id) ?? null,
  }));
}

export async function fetchSemesterAttendanceData(params: {
  startDate: string;
  endDate: string;
  programFilter?: ProgramCode | 'ALL';
  studentId?: string | 'ALL';
}): Promise<{ sessions: ClassSession[]; attendance: SessionAttendance[] }> {
  const supabase = getSupabaseClient();

  if (!supabase) {
    const snap = await loadLocalSnapshot();
    const sessions = snap.sessions.filter((s) => {
      if (s.session_date < params.startDate || s.session_date > params.endDate) return false;
      if (params.programFilter && params.programFilter !== 'ALL' && s.program_code !== params.programFilter) {
        return false;
      }
      return true;
    });
    const sessionIds = new Set(sessions.map((s) => s.id));
    const attendance = snap.attendance.filter((a) => {
      if (!sessionIds.has(a.session_id)) return false;
      if (params.studentId && params.studentId !== 'ALL' && a.student_id !== params.studentId) {
        return false;
      }
      return true;
    });
    return { sessions, attendance };
  }

  let sessionsQuery = supabase
    .from('class_sessions')
    .select('*')
    .gte('session_date', params.startDate)
    .lte('session_date', params.endDate)
    .order('session_date', { ascending: false })
    .order('start_time', { ascending: true, nullsFirst: false });

  if (params.programFilter && params.programFilter !== 'ALL') {
    sessionsQuery = sessionsQuery.eq('program_code', params.programFilter);
  }

  const sessionsRes = await sessionsQuery;
  if (sessionsRes.error) throw new Error(sessionsRes.error.message);

  const sessions = (sessionsRes.data ?? []) as ClassSession[];
  if (sessions.length === 0) {
    return { sessions: [], attendance: [] };
  }

  const sessionIds = sessions.map((s) => s.id);
  let attQuery = supabase
    .from('session_attendance')
    .select('*')
    .in('session_id', sessionIds);

  if (params.studentId && params.studentId !== 'ALL') {
    attQuery = attQuery.eq('student_id', params.studentId);
  }

  const attRes = await attQuery;
  if (attRes.error) throw new Error(attRes.error.message);

  return {
    sessions,
    attendance: (attRes.data ?? []) as SessionAttendance[],
  };
}
