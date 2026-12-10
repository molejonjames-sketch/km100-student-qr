import { useMemo } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  Clock,
  GraduationCap,
  QrCode,
  Users,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP } from '../constants/programs';
import type { ClassSession, SessionAttendance, Student, UserProfile } from '../types';
import { computeTrainingSummaries } from '../utils/analytics';
import {
  formatManilaTime,
  formatSessionDateLabel,
  formatTrainingHours,
  getManilaDateString,
} from '../utils/time';

interface DashboardViewProps {
  user: UserProfile;
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  onNavigate: (tab: 'attendance' | 'students' | 'programs' | 'logs') => void;
  onOpenSession: (sessionId: string) => void;
}

export function DashboardView({
  user,
  students,
  sessions,
  attendance,
  onNavigate,
  onOpenSession,
}: DashboardViewProps) {
  const today = getManilaDateString();

  const todaySessions = useMemo(
    () => sessions.filter((s) => s.session_date === today),
    [sessions, today]
  );

  const recentScans = useMemo(() => {
    const studentMap = new Map(students.map((s) => [s.id, s]));
    const sessionMap = new Map(sessions.map((s) => [s.id, s]));
    return attendance
      .filter((a) => Boolean(a.scanned_at))
      .sort((a, b) => (b.scanned_at ?? '').localeCompare(a.scanned_at ?? ''))
      .slice(0, 6)
      .map((rec) => ({
        rec,
        student: studentMap.get(rec.student_id),
        session: sessionMap.get(rec.session_id),
      }))
      .filter((x) => x.student && x.session);
  }, [attendance, students, sessions]);

  const summaries = useMemo(
    () => computeTrainingSummaries(students, sessions, attendance),
    [students, sessions, attendance]
  );

  const totalWeekMinutes = useMemo(
    () => summaries.reduce((sum, item) => sum + item.weekMinutes, 0),
    [summaries]
  );

  const visiblePrograms = useMemo(() => {
    if (user.role === 'instructor' && user.assigned_courses.length > 0) {
      return DIPLOMA_PROGRAMS.filter((p) => user.assigned_courses.includes(p.code));
    }
    return DIPLOMA_PROGRAMS;
  }, [user]);

  return (
    <div className="space-y-4">
      {/* Compact Institutional Operations Header Strip */}
      <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] px-4 py-3.5 sm:px-5 sm:py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--km-text)]">
                {user.full_name}
              </h2>
              <span className="rounded border border-[var(--km-border)] bg-[var(--km-surface-muted)] px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-[var(--km-text-muted)]">
                {formatSessionDateLabel(today)}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--km-text-muted)] max-w-xl">
              {user.role === 'admin'
                ? 'Registrar & Admin Operations: 7 diploma programs, CR80 QR passes, live roll calls, and training hour reports.'
                : 'Class Instructor Terminal: start or select a class session, scan student QR badges, and finalize attendance.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {user.role !== 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>Start QR Scan &amp; Roll Call</span>
              </button>
            )}

            {user.role === 'admin' && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('students')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer transition-colors"
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>Student Directory</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('logs')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] hover:bg-slate-200 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-semibold text-[var(--km-text)] cursor-pointer transition-colors"
                >
                  <span>Attendance &amp; Hours</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Active / Today's Class Sessions */}
        <div className="lg:col-span-2 rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <CalendarCheck className="h-4 w-4 text-orange-600 dark:text-orange-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Today&apos;s Class Sessions
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(user.role === 'admin' ? 'logs' : 'attendance')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              <span>{user.role === 'admin' ? 'View Attendance & Hours' : 'Manage Sessions'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {todaySessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {user.role === 'admin'
                ? 'No class sessions started yet today.'
                : 'No class sessions started yet today. Click “Start QR Scan & Roll Call” to launch one.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {todaySessions.map((sess) => {
                const prog = PROGRAM_MAP[sess.program_code];
                const sessAtt = attendance.filter((a) => a.session_id === sess.id);
                const cohortCount = students.filter(
                  (s) =>
                    s.status === 'Active' &&
                    s.program_code === sess.program_code &&
                    s.year_level === sess.year_level &&
                    s.batch_section === sess.batch_section
                ).length;

                return (
                  <div
                    key={sess.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          title={prog?.name}
                          className="rounded border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[var(--km-text)]"
                        >
                          {sess.program_code}
                        </span>
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {sess.year_level} · {sess.batch_section}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            sess.status === 'open'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {sess.status === 'open' ? 'LIVE / OPEN' : 'FINALIZED'}
                        </span>
                      </div>
                      <h4 className="mt-1 text-sm font-bold text-slate-900 dark:text-white truncate">
                        {sess.subject_title}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Instructor: {sess.instructor_name}
                        {sess.start_time ? ` · Start: ${sess.start_time}` : ''} ·{' '}
                        {sessAtt.length}/{cohortCount} recorded
                      </p>
                    </div>

                    {user.role !== 'admin' ? (
                      <button
                        type="button"
                        onClick={() => onOpenSession(sess.id)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2e2e30] dark:bg-[var(--km-primary)] hover:bg-[#3b3b3d] dark:hover:bg-[var(--km-primary-hover)] px-3 py-2 text-xs font-semibold text-white shrink-0 cursor-pointer"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>{sess.status === 'open' ? 'Open Scanner' : 'View Roll Call'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onNavigate('logs')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
                      >
                        <span>View Logs</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Live Scan Feed */}
        <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Recent QR Check-Ins
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              className="text-xs font-semibold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          {recentScans.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              No QR check-ins recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {recentScans.map(({ rec, student, session }) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {student?.full_name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {student?.program_code} · {session?.subject_title}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        rec.status === 'Present'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {rec.status}
                    </span>
                    <p className="mt-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {formatManilaTime(rec.scanned_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Program Enrollment & Weekly Training Hours Summary */}
      <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-[var(--km-primary)]" />
            <h3 className="text-sm font-bold text-[var(--km-text)]">
              {user.role === 'instructor'
                ? 'Assigned Diploma Programs Overview'
                : '7 KM100 Diploma Programs Overview'}
            </h3>
          </div>
          <span className="text-xs text-[var(--km-text-muted)]">
            Weekly Logged Training:{' '}
            <strong className="text-[var(--km-text)] font-mono-tabular">
              {formatTrainingHours(totalWeekMinutes)}
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {visiblePrograms.map((prog) => {
            const count = students.filter(
              (s) => s.program_code === prog.code && s.status === 'Active'
            ).length;
            return (
              <div
                key={prog.code}
                className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface-muted)]/60 p-3"
              >
                <span className="inline-block rounded border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[var(--km-text)]">
                  {prog.code}
                </span>
                <p className="mt-2 text-lg font-bold font-mono-tabular text-[var(--km-text)]">
                  {count}
                </p>
                <p className="text-[10px] text-[var(--km-text-muted)] line-clamp-2 leading-tight">
                  {prog.name}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
