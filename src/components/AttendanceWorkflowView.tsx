import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  Lock,
  Plus,
  QrCode,
  Trash2,
  Unlock,
  UserCheck,
} from 'lucide-react';
import {
  DEFAULT_GRACE_MINUTES,
  DIPLOMA_PROGRAMS,
  PROGRAM_MAP,
  YEAR_LEVELS,
} from '../constants/programs';
import type { SessionPayload } from '../services/dataService';
import type {
  AttendanceStatus,
  ClassSession,
  ProgramCode,
  ScanMethod,
  SessionAttendance,
  Student,
  UserProfile,
  YearLevel,
} from '../types';
import { playScanCue } from '../utils/audio';
import { exportSessionRollCallToXlsx } from '../utils/export';
import { resolveStudentFromScanValue } from '../utils/qr';
import {
  evaluateScanStatus,
  formatManilaDateTime,
  formatManilaTime,
  getManilaDateString,
} from '../utils/time';
import { QrScannerPanel, type ScanFeedback } from './QrScannerPanel';

interface AttendanceWorkflowViewProps {
  user: UserProfile;
  students: Student[];
  sessions: ClassSession[];
  attendance: SessionAttendance[];
  batches: string[];
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (payload: SessionPayload) => Promise<ClassSession>;
  onRecordAttendance: (params: {
    session: ClassSession;
    studentId: string;
    status: AttendanceStatus;
    scanMethod: ScanMethod;
    scannedAt?: string | null;
    remarks?: string;
  }) => Promise<void>;
  onFinalizeOrReopen: (
    session: ClassSession,
    action: 'finalized' | 'open',
    pendingStudentIdsToMarkAbsent: string[]
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

export function AttendanceWorkflowView({
  user,
  students,
  sessions,
  attendance,
  batches,
  selectedSessionId,
  onSelectSession,
  onCreateSession,
  onRecordAttendance,
  onFinalizeOrReopen,
  onDeleteSession,
}: AttendanceWorkflowViewProps) {
  const today = getManilaDateString();
  const [showNewSessionForm, setShowNewSessionForm] = useState(false);

  // Step 1 form state
  const availablePrograms = useMemo(() => {
    if (user.role === 'instructor' && user.assigned_courses.length > 0) {
      return DIPLOMA_PROGRAMS.filter((p) => user.assigned_courses.includes(p.code));
    }
    return DIPLOMA_PROGRAMS;
  }, [user]);

  const [sessionDate, setSessionDate] = useState(today);
  const [programCode, setProgramCode] = useState<ProgramCode>(
    availablePrograms[0]?.code ?? 'DCET'
  );
  const [yearLevel, setYearLevel] = useState<YearLevel>('1st Year');
  const [batchSection, setBatchSection] = useState(batches[0] ?? 'Section A');
  const [subjectTitle, setSubjectTitle] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('11:00');
  const [graceMinutes, setGraceMinutes] = useState(DEFAULT_GRACE_MINUTES);
  const [creating, setCreating] = useState(false);

  // Scanner & Roll Call UI state
  const [mobilePane, setMobilePane] = useState<'scanner' | 'rollcall'>('scanner');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [allowCrossCohort, setAllowCrossCohort] = useState(false);
  const [lastFeedback, setLastFeedback] = useState<ScanFeedback | null>(null);
  const [remarkDrafts, setRemarkDrafts] = useState<Record<string, string>>({});
  const [finalizing, setFinalizing] = useState(false);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) ?? sessions[0] ?? null,
    [sessions, selectedSessionId]
  );

  const sessionAttendance = useMemo(() => {
    if (!activeSession) return [];
    return attendance.filter((a) => a.session_id === activeSession.id);
  }, [attendance, activeSession]);

  const attendanceByStudent = useMemo(
    () => new Map(sessionAttendance.map((a) => [a.student_id, a])),
    [sessionAttendance]
  );

  // Roster = active students matching the session's Program + Year + Batch, plus anyone already recorded in this session
  const roster = useMemo(() => {
    if (!activeSession) return [];
    const cohortStudents = students.filter(
      (s) =>
        (s.status === 'Active' &&
          s.program_code === activeSession.program_code &&
          s.year_level === activeSession.year_level &&
          s.batch_section === activeSession.batch_section) ||
        attendanceByStudent.has(s.id)
    );
    return cohortStudents
      .sort((a, b) => a.student_code.localeCompare(b.student_code))
      .map((student) => ({
        student,
        record: attendanceByStudent.get(student.id),
      }));
  }, [activeSession, students, attendanceByStudent]);

  const counters = useMemo(() => {
    let scanned = 0;
    let present = 0;
    let late = 0;
    let absent = 0;
    let excused = 0;
    let pending = 0;

    for (const row of roster) {
      const rec = row.record;
      if (!rec) {
        pending += 1;
        continue;
      }
      if (rec.scan_method === 'qr' || rec.scan_method === 'manual_code') {
        scanned += 1;
      }
      if (rec.status === 'Present') present += 1;
      else if (rec.status === 'Late') late += 1;
      else if (rec.status === 'Absent') absent += 1;
      else if (rec.status === 'Excused') excused += 1;
    }

    return {
      total: roster.length,
      scanned,
      present,
      late,
      absent,
      excused,
      pending,
    };
  }, [roster]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectTitle.trim()) return;
    setCreating(true);
    try {
      const created = await onCreateSession({
        session_date: sessionDate,
        program_code: programCode,
        year_level: yearLevel,
        batch_section: batchSection,
        subject_title: subjectTitle.trim(),
        start_time: startTime || null,
        end_time: endTime || null,
        grace_minutes: graceMinutes,
        instructor_id: user.id,
        instructor_name: user.full_name,
      });
      onSelectSession(created.id);
      setSubjectTitle('');
      setShowNewSessionForm(false);
    } finally {
      setCreating(false);
    }
  };

  const handleScanValue = async (rawValue: string, method: ScanMethod) => {
    if (!activeSession) return;
    const now = new Date();
    const nowLabel = formatManilaTime(now);

    if (rawValue === '__UNREADABLE_QR_IMAGE__') {
      playScanCue('error', soundEnabled);
      setLastFeedback({
        type: 'error',
        title: 'No QR code detected in image',
        subtitle: 'Please upload a clearer photo or enter the student code manually.',
        timestamp: nowLabel,
      });
      return;
    }

    const student = resolveStudentFromScanValue(rawValue, students);
    if (!student) {
      playScanCue('error', soundEnabled);
      setLastFeedback({
        type: 'error',
        title: 'Unrecognized QR / Student Code',
        subtitle: `Value "${rawValue.slice(0, 32)}" does not match any registered KM100 student.`,
        timestamp: nowLabel,
      });
      return;
    }

    if (student.status !== 'Active') {
      playScanCue('error', soundEnabled);
      setLastFeedback({
        type: 'error',
        title: `Inactive Student (${student.student_code})`,
        subtitle: `${student.full_name} is marked Inactive. Contact the Registrar.`,
        timestamp: nowLabel,
      });
      return;
    }

    const sameCohort =
      student.program_code === activeSession.program_code &&
      student.year_level === activeSession.year_level &&
      student.batch_section === activeSession.batch_section;

    if (!sameCohort && !allowCrossCohort) {
      playScanCue('error', soundEnabled);
      setLastFeedback({
        type: 'error',
        title: `Cohort Mismatch: ${student.full_name}`,
        subtitle: `Enrolled in ${student.program_code} ${student.year_level} (${student.batch_section}), not this session. Enable "Allow Cross-Cohort" to accept.`,
        timestamp: nowLabel,
      });
      return;
    }

    const existing = attendanceByStudent.get(student.id);
    if (existing && (existing.scan_method === 'qr' || existing.scan_method === 'manual_code')) {
      playScanCue('duplicate', soundEnabled);
      setLastFeedback({
        type: 'duplicate',
        title: `Already Scanned: ${student.full_name}`,
        subtitle: `Checked in at ${formatManilaTime(existing.scanned_at)} as ${existing.status}. Anti-duplicate protection active.`,
        timestamp: nowLabel,
      });
      return;
    }

    const evaluatedStatus = evaluateScanStatus(
      activeSession.session_date,
      activeSession.start_time,
      activeSession.grace_minutes,
      now
    );

    await onRecordAttendance({
      session: activeSession,
      studentId: student.id,
      status: evaluatedStatus,
      scanMethod: method,
      scannedAt: now.toISOString(),
      remarks: existing?.remarks ?? (sameCohort ? '' : `Cross-cohort (${student.program_code})`),
    });

    playScanCue(evaluatedStatus === 'Late' ? 'late' : 'present', soundEnabled);
    setLastFeedback({
      type: evaluatedStatus === 'Late' ? 'late' : 'present',
      title: `${evaluatedStatus}: ${student.full_name} (${student.student_code})`,
      subtitle: `${student.program_code} · ${student.year_level} · ${student.batch_section} checked in via ${method === 'qr' ? 'QR Scan' : 'Manual Code'}.`,
      timestamp: nowLabel,
    });
  };

  const handleManualRollCallStatus = async (
    student: Student,
    nextStatus: AttendanceStatus
  ) => {
    if (!activeSession || activeSession.status === 'finalized') return;
    const existing = attendanceByStudent.get(student.id);
    const draftRemark = remarkDrafts[student.id] ?? existing?.remarks ?? '';
    await onRecordAttendance({
      session: activeSession,
      studentId: student.id,
      status: nextStatus,
      scanMethod: existing?.scan_method ?? 'roll_call',
      scannedAt:
        existing?.scanned_at ??
        (nextStatus === 'Present' || nextStatus === 'Late' ? new Date().toISOString() : null),
      remarks: draftRemark,
    });
  };

  const handleSaveRemark = async (student: Student) => {
    if (!activeSession || activeSession.status === 'finalized') return;
    const existing = attendanceByStudent.get(student.id);
    // No attendance record yet: keep the draft locally until a status is chosen,
    // otherwise merely typing a remark would wrongly mark the student Present.
    if (!existing) return;
    const nextRemark = remarkDrafts[student.id] ?? '';
    await onRecordAttendance({
      session: activeSession,
      studentId: student.id,
      status: existing.status,
      scanMethod: existing.scan_method,
      scannedAt: existing.scanned_at,
      remarks: nextRemark.trim(),
    });
  };

  const handleFinalizeSession = async (markPendingAbsent: boolean) => {
    if (!activeSession) return;
    setFinalizing(true);
    try {
      const pendingIds = markPendingAbsent
        ? roster.filter((r) => !r.record).map((r) => r.student.id)
        : [];
      await onFinalizeOrReopen(activeSession, 'finalized', pendingIds);
    } finally {
      setFinalizing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* SESSION SETUP BAR */}
      <section className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[var(--km-primary)] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-[var(--km-text)]">
              Class Session &amp; Cohort Selection
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowNewSessionForm((v) => !v)}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] px-3.5 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{showNewSessionForm ? 'Close Session Form' : 'New Class Session'}</span>
          </button>
        </div>

        {showNewSessionForm && (
          <form
            onSubmit={handleCreateSession}
            className="rounded-xl border border-orange-200 dark:border-orange-900/60 bg-orange-50/50 dark:bg-orange-950/20 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="sess-date" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Session Date
                </label>
                <input
                  id="sess-date"
                  type="date"
                  required
                  value={sessionDate}
                  onChange={(e) => setSessionDate(e.target.value)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                />
              </div>

              <div>
                <label htmlFor="sess-program" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Diploma Program
                </label>
                <select
                  id="sess-program"
                  value={programCode}
                  onChange={(e) => setProgramCode(e.target.value as ProgramCode)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                >
                  {availablePrograms.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sess-year" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Year Level
                </label>
                <select
                  id="sess-year"
                  value={yearLevel}
                  onChange={(e) => setYearLevel(e.target.value as YearLevel)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                >
                  {YEAR_LEVELS.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sess-batch" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Batch / Section
                </label>
                <select
                  id="sess-batch"
                  value={batchSection}
                  onChange={(e) => setBatchSection(e.target.value)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                >
                  {batches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label htmlFor="sess-subject" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Class / Subject Title *
                </label>
                <input
                  id="sess-subject"
                  type="text"
                  required
                  value={subjectTitle}
                  onChange={(e) => setSubjectTitle(e.target.value)}
                  placeholder="e.g., Microcontroller Interfacing Lab"
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)] placeholder-slate-500 dark:placeholder-slate-400"
                />
              </div>

              <div>
                <label htmlFor="sess-start" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Start Time (Late Check)
                </label>
                <input
                  id="sess-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                />
              </div>

              <div>
                <label htmlFor="sess-end" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  End Time
                </label>
                <input
                  id="sess-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                />
              </div>

              <div>
                <label htmlFor="sess-grace" className="block text-[11px] font-semibold text-[var(--km-text)] mb-1">
                  Grace Window (mins)
                </label>
                <input
                  id="sess-grace"
                  type="number"
                  min={0}
                  max={120}
                  value={graceMinutes}
                  onChange={(e) => setGraceMinutes(Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2.5 py-2 text-base sm:text-xs text-[var(--km-text)]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewSessionForm(false)}
                className="rounded-lg border border-[var(--km-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--km-text)] hover:bg-[var(--km-surface-muted)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                {creating ? 'Starting…' : 'Launch Class Session'}
              </button>
            </div>
          </form>
        )}

        {/* Session Picker */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="sess-active" className="block text-[11px] font-semibold text-[var(--km-text-muted)] mb-1">
              Active / Selected Class Session
            </label>
            <select
              id="sess-active"
              aria-label="Select active class session"
              value={activeSession?.id ?? ''}
              onChange={(e) => {
                setLastFeedback(null);
                onSelectSession(e.target.value);
              }}
              className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)]/60 px-3 py-2 text-base sm:text-xs font-semibold text-[var(--km-text)] focus:border-[var(--km-primary)] focus:outline-none"
            >
              {sessions.length === 0 ? (
                <option value="">No class sessions yet — click “New Class Session” above to start</option>
              ) : (
                sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    [{s.status === 'open' ? 'OPEN' : 'FINALIZED'}] {s.session_date} ·{' '}
                    {s.program_code} {s.year_level} ({s.batch_section}) — {s.subject_title}
                  </option>
                ))
              )}
            </select>
          </div>

          {activeSession && (
            <div className="flex flex-wrap items-center gap-2 pt-4 sm:pt-5">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowCrossCohort}
                  onChange={(e) => setAllowCrossCohort(e.target.checked)}
                  className="rounded text-orange-600 accent-orange-600"
                />
                <span>Allow Cross-Cohort</span>
              </label>

              {user.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => void onDeleteSession(activeSession.id)}
                  title="Delete Session (Admin only)"
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-2.5 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {activeSession && (
        <div className="space-y-4">
          {/* Mobile / Tablet Workbench Switcher (< xl) */}
          <div className="xl:hidden grid grid-cols-2 rounded-lg border border-[var(--km-border)] bg-[var(--km-surface-muted)] p-1">
            <button
              type="button"
              onClick={() => setMobilePane('scanner')}
              className={`min-h-[40px] rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mobilePane === 'scanner'
                  ? 'bg-[var(--km-surface)] text-[var(--km-text)] border border-[var(--km-border)]'
                  : 'text-[var(--km-text-muted)] border border-transparent'
              }`}
            >
              QR Scanner
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('rollcall')}
              className={`min-h-[40px] rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                mobilePane === 'rollcall'
                  ? 'bg-[var(--km-surface)] text-[var(--km-text)] border border-[var(--km-border)]'
                  : 'text-[var(--km-text-muted)] border border-transparent'
              }`}
            >
              Roll Call Roster ({counters.total})
            </button>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* LEFT PANE: STUDENT QR SCAN-IN */}
            <div
              className={`xl:col-span-5 space-y-3 ${
                mobilePane === 'scanner' ? 'block' : 'hidden xl:block'
              }`}
            >
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--km-text)]">
                  Student QR Scan-In
                </h3>
                {activeSession.start_time && (
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] text-[var(--km-text-muted)]">
                    <Clock className="h-3 w-3" />
                    Late after {activeSession.start_time} (+{activeSession.grace_minutes}m)
                  </span>
                )}
              </div>

              <QrScannerPanel
                disabled={activeSession.status === 'finalized'}
                soundEnabled={soundEnabled}
                onToggleSound={() => setSoundEnabled((s) => !s)}
                onScanValue={handleScanValue}
                lastFeedback={lastFeedback}
              />
            </div>

            {/* RIGHT PANE: INSTRUCTOR ROLL CALL REVIEW & FINALIZATION */}
            <div
              className={`xl:col-span-7 space-y-3 ${
                mobilePane === 'rollcall' ? 'block' : 'hidden xl:block'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--km-text)]">
                  Instructor Roll Call &amp; Finalization
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
                    activeSession.status === 'open'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {activeSession.status === 'open' ? (
                    <>
                      <Unlock className="h-3 w-3" /> OPEN SESSION
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3" /> FINALIZED{' '}
                      {activeSession.finalized_at
                        ? `(${formatManilaDateTime(activeSession.finalized_at)})`
                        : ''}
                    </>
                  )}
                </span>
              </div>

              <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-4 space-y-4">
                {/* Session Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--km-border)] pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        title={PROGRAM_MAP[activeSession.program_code]?.name}
                        className="rounded border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[var(--km-text)]"
                      >
                        {activeSession.program_code}
                      </span>
                      <span className="text-xs font-semibold text-[var(--km-text-muted)]">
                        {activeSession.year_level} · {activeSession.batch_section}
                      </span>
                    </div>
                    <h4 className="mt-1 text-sm font-bold text-[var(--km-text)]">
                      {activeSession.subject_title}
                    </h4>
                  </div>

                <button
                  type="button"
                  onClick={() => void exportSessionRollCallToXlsx(activeSession, roster)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-3 text-xs font-semibold text-[var(--km-text)] hover:bg-slate-200 dark:hover:bg-slate-700 self-start cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Export Roll Call (.xlsx)</span>
                </button>
              </div>

              {/* Live Summary Counters */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                {[
                  { label: 'Total', value: counters.total, cls: 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white' },
                  { label: 'Scanned', value: counters.scanned, cls: 'bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300' },
                  { label: 'Present', value: counters.present, cls: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300' },
                  { label: 'Late', value: counters.late, cls: 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300' },
                  { label: 'Absent', value: counters.absent, cls: 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300' },
                  { label: 'Excused', value: counters.excused, cls: 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300' },
                ].map((c) => (
                  <div key={c.label} className={`rounded-xl px-2 py-2 ${c.cls}`}>
                    <p className="text-base font-bold font-mono-tabular">{c.value}</p>
                    <p className="text-[10px] font-semibold uppercase tracking-wide opacity-80">
                      {c.label}
                    </p>
                  </div>
                ))}
              </div>

              {/* Dense Hairline-Divided Roll Call Roster */}
              {roster.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--km-border-strong)] p-6 text-center text-xs text-[var(--km-text-muted)]">
                  No active students enrolled in {activeSession.program_code}{' '}
                  {activeSession.year_level} ({activeSession.batch_section}).
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--km-border)] divide-y divide-[var(--km-border)] max-h-[520px] overflow-y-auto">
                  {roster.map(({ student, record }) => {
                    const isScanned =
                      record?.scan_method === 'qr' || record?.scan_method === 'manual_code';
                    const isLocked = activeSession.status === 'finalized';
                    const currentRemark = remarkDrafts[student.id] ?? record?.remarks ?? '';

                    return (
                      <div
                        key={student.id}
                        className="px-3 py-2.5 bg-[var(--km-surface)] hover:bg-[var(--km-surface-muted)]/40 transition-colors space-y-2"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-[var(--km-text)]">
                              {student.full_name}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[var(--km-text-muted)]">
                              {student.student_code}
                            </span>
                            {isScanned ? (
                              <span className="inline-flex items-center gap-1 rounded bg-orange-100 dark:bg-orange-950/60 px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-orange-800 dark:text-orange-300">
                                <UserCheck className="h-3 w-3" />
                                {formatManilaTime(record?.scanned_at)}
                              </span>
                            ) : record ? (
                              <span className="rounded bg-[var(--km-surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--km-text-muted)]">
                                Manual
                              </span>
                            ) : (
                              <span className="rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                Pending
                              </span>
                            )}
                          </div>

                          {/* Segmented Status Controls */}
                          <div
                            className="inline-grid grid-cols-4 rounded-md border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] p-0.5 shrink-0"
                            role="group"
                            aria-label={`Attendance status for ${student.full_name}`}
                          >
                            {(['Present', 'Late', 'Absent', 'Excused'] as AttendanceStatus[]).map(
                              (st) => {
                                const selected = record?.status === st;
                                const activeStyles =
                                  st === 'Present'
                                    ? 'bg-emerald-600 text-white'
                                    : st === 'Late'
                                    ? 'bg-amber-600 text-white'
                                    : st === 'Absent'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-slate-700 text-white dark:bg-slate-600';

                                return (
                                  <button
                                    key={st}
                                    type="button"
                                    disabled={isLocked}
                                    aria-pressed={selected}
                                    onClick={() => void handleManualRollCallStatus(student, st)}
                                    className={`min-h-[40px] sm:min-h-[28px] rounded px-2 text-[11px] font-semibold transition-colors ${
                                      selected
                                        ? activeStyles
                                        : 'text-[var(--km-text-muted)] hover:text-[var(--km-text)]'
                                    } disabled:opacity-60 cursor-pointer`}
                                  >
                                    {st}
                                  </button>
                                );
                              }
                            )}
                          </div>
                        </div>

                        {/* Inline Remark */}
                        <input
                          type="text"
                          aria-label={`Remark for ${student.full_name}`}
                          disabled={isLocked}
                          value={currentRemark}
                          onChange={(e) =>
                            setRemarkDrafts((prev) => ({
                              ...prev,
                              [student.id]: e.target.value,
                            }))
                          }
                          onBlur={() => void handleSaveRemark(student)}
                          placeholder="Remark (e.g., Forgot ID, Medical excuse)…"
                          className="w-full rounded-md border border-[var(--km-border)] bg-[var(--km-surface-muted)]/40 px-2.5 py-1 text-base sm:text-[11px] text-[var(--km-text)] placeholder-slate-500 dark:placeholder-slate-400 focus:border-[var(--km-primary)] focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Finalize / Reopen Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {counters.pending > 0
                    ? `${counters.pending} student${counters.pending === 1 ? '' : 's'} still Pending Roll Call.`
                    : 'All students on roster accounted for.'}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  {activeSession.status === 'open' ? (
                    <>
                      {counters.pending > 0 && (
                        <button
                          type="button"
                          disabled={finalizing}
                          onClick={() => void handleFinalizeSession(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-white shadow-sm cursor-pointer"
                        >
                          <ClipboardCheck className="h-4 w-4" />
                          <span>Finalize &amp; Mark Pending Absent</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={finalizing}
                        onClick={() => void handleFinalizeSession(false)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#2e2e30] dark:bg-[var(--km-primary)] hover:bg-[#3b3b3d] dark:hover:bg-[var(--km-primary-hover)] disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Finalize Session</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={finalizing}
                      onClick={() => void onFinalizeOrReopen(activeSession, 'open', [])}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                    >
                      <Unlock className="h-4 w-4" />
                      <span>Reopen Session for Edits</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
