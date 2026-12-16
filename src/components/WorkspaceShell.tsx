import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  ClipboardList,
  Database,
  LayoutDashboard,
  LogOut,
  Moon,
  QrCode,
  Radio,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { INSTITUTION_NAME } from '../constants/programs';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import {
  addBatchSection,
  createAdminAccountByAdmin,
  createClassSession,
  createStudent,
  deleteAdminAccount,
  deleteClassSession,
  deleteInstructorAccount,
  deleteStudentCascade,
  fetchAppData,
  finalizeOrReopenSession,
  regenerateStudentQrToken,
  removeBatchSection,
  renameBatchSection,
  resetDemoDatabase,
  subscribeToRealtimeUpdates,
  updateInstructorProfile,
  updateStudent,
  upsertAttendanceRecord,
  type AdminAccountPayload,
  type AdminCreationResult,
  type AppDataBundle,
  type SessionPayload,
  type StudentPayload,
} from '../services/dataService';
import type {
  ApprovalStatus,
  AttendanceStatus,
  ClassSession,
  ProgramCode,
  ScanMethod,
  Student,
  UserProfile,
} from '../types';
import { computeDashboardKPIs } from '../utils/analytics';
import { getManilaDateString } from '../utils/time';
import { DashboardView } from './DashboardView';
import { KpiBar, LiveStatusStrip } from './KpiBar';

const AttendanceLogsView = lazy(() =>
  import('./AttendanceLogsView').then((m) => ({ default: m.AttendanceLogsView }))
);
const AttendanceWorkflowView = lazy(() =>
  import('./AttendanceWorkflowView').then((m) => ({ default: m.AttendanceWorkflowView }))
);
const InstructorApprovalsView = lazy(() =>
  import('./InstructorApprovalsView').then((m) => ({ default: m.InstructorApprovalsView }))
);
const ProgramsBatchesView = lazy(() =>
  import('./ProgramsBatchesView').then((m) => ({ default: m.ProgramsBatchesView }))
);
const StudentDirectoryView = lazy(() =>
  import('./StudentDirectoryView').then((m) => ({ default: m.StudentDirectoryView }))
);

type TabKey = 'dashboard' | 'attendance' | 'students' | 'programs' | 'approvals' | 'logs';

interface WorkspaceShellProps {
  user: UserProfile;
}

export function WorkspaceShell({ user }: WorkspaceShellProps) {
  const { signOut, isDemoMode, authNotice, clearAuthNotice } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isAdmin = user.role === 'admin';

  const [activeTab, setActiveTab] = useState<TabKey>(
    isAdmin ? 'dashboard' : 'attendance'
  );
  const [data, setData] = useState<AppDataBundle>({
    students: [],
    sessions: [],
    attendance: [],
    batches: [],
    profiles: [],
  });
  const [loadingData, setLoadingData] = useState(true);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [toastError, setToastError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const bundle = await fetchAppData(user);
      setData(bundle);
      const today = getManilaDateString();
      setSelectedSessionId((prev) =>
        prev && bundle.sessions.some((s) => s.id === prev)
          ? prev
          : bundle.sessions.find((s) => s.session_date === today)?.id ?? null
      );
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Failed to load workspace data');
    } finally {
      setLoadingData(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
    const unsubscribe = subscribeToRealtimeUpdates(() => {
      void loadData();
    });
    return () => unsubscribe();
  }, [loadData]);

  const kpis = useMemo(
    () => computeDashboardKPIs(data.students, data.sessions, data.attendance),
    [data.students, data.sessions, data.attendance]
  );

  const pendingInstructorCount = useMemo(
    () =>
      data.profiles.filter(
        (p) => p.role === 'instructor' && p.approval_status === 'pending'
      ).length,
    [data.profiles]
  );

  const navItems = useMemo(() => {
    const base: Array<{
      key: TabKey;
      label: string;
      shortLabel: string;
      icon: typeof LayoutDashboard;
      badge?: number;
    }> = [
      { key: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
      ...(!isAdmin
        ? [{ key: 'attendance' as TabKey, label: 'QR & Roll Call', shortLabel: 'Scan', icon: QrCode }]
        : []),
      { key: 'students', label: 'Students', shortLabel: 'Students', icon: Users },
      { key: 'logs', label: 'Attendance & Hours', shortLabel: 'Hours', icon: BarChart3 },
    ];
    if (isAdmin) {
      base.splice(2, 0, {
        key: 'programs',
        label: 'Programs & Batches',
        shortLabel: 'Programs',
        icon: BookOpen,
      });
      base.splice(3, 0, {
        key: 'approvals',
        label: 'Staff & Approvals',
        shortLabel: 'Staff',
        icon: UserCheck,
        badge: pendingInstructorCount,
      });
    }
    return base;
  }, [isAdmin, pendingInstructorCount]);

  const runAction = async (fn: () => Promise<void>) => {
    setToastError(null);
    try {
      await fn();
      await loadData();
    } catch (err) {
      setToastError(err instanceof Error ? err.message : 'Operation failed');
    }
  };

  const handleSaveStudent = async (payload: StudentPayload, existingId?: string) => {
    await runAction(async () => {
      if (existingId) {
        await updateStudent(existingId, payload, user);
      } else {
        await createStudent(payload, user);
      }
    });
  };

  const handleToggleStudentStatus = async (student: Student) => {
    await runAction(async () => {
      await updateStudent(
        student.id,
        { status: student.status === 'Active' ? 'Inactive' : 'Active' },
        user
      );
    });
  };

  const handleReissueToken = async (student: Student): Promise<Student> => {
    const updated = await regenerateStudentQrToken(student.id, user);
    await loadData();
    return updated;
  };

  const handleDeleteStudent = async (student: Student) => {
    await runAction(async () => {
      await deleteStudentCascade(student.id, user);
    });
  };

  const handleAddBatch = async (batchName: string) => {
    await runAction(async () => {
      await addBatchSection(batchName, user);
    });
  };

  const handleRenameBatch = async (oldName: string, newName: string) => {
    await runAction(async () => {
      await renameBatchSection(oldName, newName, user);
    });
  };

  const handleRemoveBatch = async (batchName: string) => {
    await runAction(async () => {
      await removeBatchSection(batchName, user);
    });
  };

  const handleResetDemo = async () => {
    await runAction(async () => {
      const fresh = await resetDemoDatabase(user);
      setData(fresh);
      setSelectedSessionId(fresh.sessions[0]?.id ?? null);
    });
  };

  const handleCreateSession = async (payload: SessionPayload): Promise<ClassSession> => {
    const created = await createClassSession(payload);
    await loadData();
    return created;
  };

  const handleRecordAttendance = async (params: {
    session: ClassSession;
    studentId: string;
    status: AttendanceStatus;
    scanMethod: ScanMethod;
    scannedAt?: string | null;
    remarks?: string;
  }) => {
    await runAction(async () => {
      await upsertAttendanceRecord({
        ...params,
        recordedBy: user.id,
      });
    });
  };

  const handleFinalizeOrReopen = async (
    session: ClassSession,
    action: 'finalized' | 'open',
    pendingIds: string[]
  ) => {
    await runAction(async () => {
      await finalizeOrReopenSession(session, action, user, pendingIds);
    });
  };

  const handleDeleteSession = async (sessionId: string) => {
    await runAction(async () => {
      await deleteClassSession(sessionId, user);
    });
  };

  const handleUpdateInstructor = async (params: {
    targetId: string;
    approval_status?: ApprovalStatus;
    assigned_courses?: ProgramCode[];
  }) => {
    await runAction(async () => {
      await updateInstructorProfile(params, user);
    });
  };

  const handleDeleteInstructor = async (instructor: UserProfile) => {
    await runAction(async () => {
      await deleteInstructorAccount(instructor.id, user);
    });
  };

  const handleDeleteAdmin = async (admin: UserProfile) => {
    await runAction(async () => {
      await deleteAdminAccount(admin.id, user);
    });
  };

  const handleCreateAdmin = async (
    payload: AdminAccountPayload
  ): Promise<AdminCreationResult> => {
    const res = await createAdminAccountByAdmin(payload, user);
    await loadData();
    return res;
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--km-bg)] text-[var(--km-text)] animate-workspace-enter pb-24 md:pb-0">
      {/* Sticky Top Header — Sign Out & Controls always visible on mobile and desktop */}
      <header className="sticky top-0 z-40 border-b border-[var(--km-border)] bg-[var(--km-surface)]">
        <div className="w-full px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/km100-logo.jpg"
              alt={INSTITUTION_NAME}
              width={36}
              height={36}
              decoding="async"
              fetchPriority="high"
              className="h-9 w-9 rounded-full object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-bold tracking-tight text-[var(--km-text)] truncate">
                  <span className="sm:hidden">KM100 QR</span>
                  <span className="hidden sm:inline">KM100 Student QR Attendance</span>
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold shrink-0 ${
                    isDemoMode
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  }`}
                >
                  {isDemoMode ? (
                    <>
                      <Database className="h-2.5 w-2.5" />
                      <span className="hidden sm:inline">Demo</span>
                    </>
                  ) : (
                    <>
                      <Radio className="h-2.5 w-2.5" />
                      <span className="hidden sm:inline">Live</span>
                    </>
                  )}
                </span>
              </div>
              <p className="hidden md:block text-[11px] text-[var(--km-text-muted)] truncate">
                {INSTITUTION_NAME}
              </p>
            </div>
          </div>

          {/* Right Controls: Role badge, Theme toggle, Sign Out (never clipped down to 375px) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`rounded border px-2 py-1 font-mono-tabular text-[10px] font-bold uppercase tracking-wide whitespace-nowrap ${
                isAdmin
                  ? 'border-orange-200 bg-orange-50 text-[#C2410C] dark:border-orange-900/60 dark:bg-orange-950/50 dark:text-orange-300'
                  : 'border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] text-[var(--km-text)]'
              }`}
            >
              {user.role}
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle Light/Dark Theme"
              title="Toggle Light/Dark Theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--km-border-strong)] bg-[var(--km-surface)] text-[var(--km-text)] hover:bg-[var(--km-surface-muted)] cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sign Out"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Body with Desktop Sidebar */}
      <div className="w-full flex-1 flex">
        {/* Desktop Sidebar (sticky below 56px header so it stays visible while scrolling) */}
        <aside className="hidden md:flex sticky top-14 h-[calc(100dvh-3.5rem)] self-start overflow-y-auto w-60 shrink-0 flex-col justify-between border-r border-[var(--km-border)] bg-[var(--km-surface)] p-3.5">
          <nav aria-label="Primary Sidebar Navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`w-full min-h-[42px] flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--km-primary)] text-white'
                      : 'text-[var(--km-text-muted)] hover:bg-[var(--km-surface-muted)] hover:text-[var(--km-text)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        active
                          ? 'bg-white text-orange-600'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-orange-600 dark:text-orange-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {user.full_name}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Workspace Main Pane */}
        <main className="flex-1 min-w-0 p-3.5 sm:p-5 lg:p-6 space-y-5">
          {authNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300"
            >
              <span>{authNotice}</span>
              <button
                type="button"
                onClick={clearAuthNotice}
                className="font-semibold underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {toastError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2"
            >
              <span>{toastError}</span>
              <button
                type="button"
                onClick={() => setToastError(null)}
                className="font-bold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Full Executive KPI Cards on Dashboard only; compact Live Status Strip on all other pages */}
          {activeTab === 'dashboard' ? <KpiBar kpis={kpis} /> : <LiveStatusStrip kpis={kpis} />}

          {loadingData ? (
            <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-8 text-center text-xs text-[var(--km-text-muted)]">
              Loading KM100 workspace…
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-8 text-center text-xs text-[var(--km-text-muted)]">
                  Loading view…
                </div>
              }
            >
              {activeTab === 'dashboard' && (
                <DashboardView
                  user={user}
                  students={data.students}
                  sessions={data.sessions}
                  attendance={data.attendance}
                  onNavigate={(tab) => setActiveTab(tab)}
                  onOpenSession={(sid) => {
                    setSelectedSessionId(sid);
                    setActiveTab('attendance');
                  }}
                />
              )}

              {activeTab === 'attendance' && !isAdmin && (
                <AttendanceWorkflowView
                  user={user}
                  students={data.students}
                  sessions={data.sessions}
                  attendance={data.attendance}
                  batches={data.batches}
                  selectedSessionId={selectedSessionId}
                  onSelectSession={setSelectedSessionId}
                  onCreateSession={handleCreateSession}
                  onRecordAttendance={handleRecordAttendance}
                  onFinalizeOrReopen={handleFinalizeOrReopen}
                  onDeleteSession={handleDeleteSession}
                />
              )}

              {activeTab === 'students' && (
                <StudentDirectoryView
                  students={data.students}
                  batches={data.batches}
                  isAdmin={isAdmin}
                  onSaveStudent={handleSaveStudent}
                  onToggleStatus={handleToggleStudentStatus}
                  onReissueToken={handleReissueToken}
                  onDeleteStudent={handleDeleteStudent}
                />
              )}

              {activeTab === 'programs' && isAdmin && (
                <ProgramsBatchesView
                  students={data.students}
                  batches={data.batches}
                  isAdmin={isAdmin}
                  isDemoMode={isDemoMode}
                  onAddBatch={handleAddBatch}
                  onRenameBatch={handleRenameBatch}
                  onRemoveBatch={handleRemoveBatch}
                  onResetDemo={handleResetDemo}
                />
              )}

              {activeTab === 'approvals' && isAdmin && (
                <InstructorApprovalsView
                  currentUser={user}
                  profiles={data.profiles}
                  onUpdateInstructor={handleUpdateInstructor}
                  onDeleteInstructor={handleDeleteInstructor}
                  onDeleteAdmin={handleDeleteAdmin}
                  onCreateAdmin={handleCreateAdmin}
                />
              )}

              {activeTab === 'logs' && (
                <AttendanceLogsView
                  user={user}
                  students={data.students}
                  sessions={data.sessions}
                  attendance={data.attendance}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar — Always visible & unclipped on mobile viewports */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--km-border)] bg-[var(--km-surface)] pb-[env(safe-area-inset-bottom)]"
      >
        <div
          className={`grid ${
            navItems.length === 6
              ? 'grid-cols-6'
              : navItems.length === 5
              ? 'grid-cols-5'
              : navItems.length === 4
              ? 'grid-cols-4'
              : 'grid-cols-3'
          } h-16 px-1`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute top-1.5 right-2 rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white leading-tight">
                    {item.badge}
                  </span>
                )}
                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
