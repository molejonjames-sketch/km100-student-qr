import { Fragment, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Pencil,
  Search,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP } from '../constants/programs';
import type { ApprovalStatus, ProgramCode, UserProfile } from '../types';
import { formatManilaDateTime } from '../utils/time';
import { ModalDialog } from './ModalDialog';

interface InstructorApprovalsViewProps {
  profiles: UserProfile[];
  onUpdateInstructor: (params: {
    targetId: string;
    approval_status?: ApprovalStatus;
    assigned_courses?: ProgramCode[];
  }) => Promise<void>;
  onDeleteInstructor: (instructor: UserProfile) => Promise<void>;
}

export function InstructorApprovalsView({
  profiles,
  onUpdateInstructor,
  onDeleteInstructor,
}: InstructorApprovalsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ApprovalStatus>('all');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingCoursesId, setEditingCoursesId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

  const instructors = useMemo(
    () => profiles.filter((p) => p.role === 'instructor'),
    [profiles]
  );

  const pendingCount = useMemo(
    () => instructors.filter((p) => p.approval_status === 'pending').length,
    [instructors]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return instructors
      .filter((p) => {
        if (statusFilter !== 'all' && p.approval_status !== statusFilter) return false;
        if (q) {
          const match =
            p.full_name.toLowerCase().includes(q) ||
            p.email.toLowerCase().includes(q) ||
            p.assigned_courses.some((c) => c.toLowerCase().includes(q));
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const order: Record<ApprovalStatus, number> = {
          pending: 0,
          approved: 1,
          rejected: 2,
        };
        if (order[a.approval_status] !== order[b.approval_status]) {
          return order[a.approval_status] - order[b.approval_status];
        }
        return (b.created_at ?? '').localeCompare(a.created_at ?? '');
      });
  }, [instructors, statusFilter, search]);

  const handleStatusChange = async (targetId: string, approval_status: ApprovalStatus) => {
    setBusyId(targetId);
    try {
      await onUpdateInstructor({ targetId, approval_status });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCourse = async (instructor: UserProfile, code: ProgramCode) => {
    setBusyId(instructor.id);
    try {
      const next = instructor.assigned_courses.includes(code)
        ? instructor.assigned_courses.filter((c) => c !== code)
        : [...instructor.assigned_courses, code];
      await onUpdateInstructor({ targetId: instructor.id, assigned_courses: next });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteInstructor(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight text-[var(--km-text)]">
              Instructor Approvals &amp; Course Assignments
            </h2>
            {pendingCount > 0 && (
              <span className="rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 px-2 py-0.5 font-mono-tabular text-[11px] font-bold">
                {pendingCount} Pending
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--km-text-muted)]">
            Review instructor account requests, approve or reject access, and adjust assigned diploma programs.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-md border border-[var(--km-border)] bg-[var(--km-surface-muted)] p-0.5 self-start">
          {(
            [
              ['all', `All (${instructors.length})`],
              ['pending', `Pending (${pendingCount})`],
              ['approved', 'Approved'],
              ['rejected', 'Rejected'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === key
                  ? 'bg-[var(--km-surface)] text-[var(--km-text)] border border-[var(--km-border)]'
                  : 'text-[var(--km-text-muted)] hover:text-[var(--km-text)] border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--km-text-muted)]" />
          <input
            type="text"
            aria-label="Search instructor or program"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search instructor or program…"
            className="w-full rounded-lg border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)]/60 pl-9 pr-3 py-1.5 text-base sm:text-xs text-[var(--km-text)] placeholder-slate-500 dark:placeholder-slate-400 focus:border-[var(--km-primary)] focus:outline-none"
          />
        </div>
      </div>

      {/* Approval Queue Table */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--km-border-strong)] bg-[var(--km-surface)] p-10 text-center">
          <UserCheck className="mx-auto h-7 w-7 text-[var(--km-text-muted)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--km-text)]">
            No instructor accounts match this filter
          </p>
          <p className="mt-1 text-xs text-[var(--km-text-muted)]">
            New requests submitted from the login screen will appear here for review.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--km-border)] bg-[var(--km-surface-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--km-text-muted)]">
                  <th className="px-4 py-2.5">Applicant</th>
                  <th className="px-3 py-2.5">Diploma Courses</th>
                  <th className="px-3 py-2.5">Requested</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--km-border)]">
                {filtered.map((inst) => {
                  const isBusy = busyId === inst.id;
                  const isEditingCourses = editingCoursesId === inst.id;
                  const statusBadge =
                    inst.approval_status === 'approved'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : inst.approval_status === 'rejected'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';

                  return (
                    <Fragment key={inst.id}>
                      <tr className="hover:bg-[var(--km-surface-muted)]/50 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[var(--km-text)]">{inst.full_name}</p>
                          <p className="font-mono-tabular text-[11px] text-[var(--km-text-muted)]">
                            {inst.email}
                          </p>
                        </td>

                        <td className="px-3 py-3">
                          <div className="flex flex-wrap items-center gap-1">
                            {inst.assigned_courses.length > 0 ? (
                              inst.assigned_courses.map((code) => (
                                <span
                                  key={code}
                                  title={PROGRAM_MAP[code]?.name}
                                  className="rounded border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-1.5 py-0.5 font-mono-tabular text-[10px] font-bold text-[var(--km-text)]"
                                >
                                  {code}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-[var(--km-text-muted)]">None</span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap font-mono-tabular text-[11px] text-[var(--km-text-muted)]">
                          {formatManilaDateTime(inst.created_at)}
                        </td>

                        <td className="px-3 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${statusBadge}`}
                          >
                            {inst.approval_status === 'pending' && <Clock className="h-3 w-3" />}
                            {inst.approval_status}
                          </span>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {inst.approval_status !== 'approved' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleStatusChange(inst.id, 'approved')}
                                className="inline-flex h-8 items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-2.5 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Approve</span>
                              </button>
                            )}

                            {inst.approval_status !== 'rejected' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleStatusChange(inst.id, 'rejected')}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 px-2.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                <span>
                                  {inst.approval_status === 'approved' ? 'Deactivate' : 'Reject'}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                setEditingCoursesId(isEditingCourses ? null : inst.id)
                              }
                              className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold cursor-pointer ${
                                isEditingCourses
                                  ? 'border-[var(--km-primary)] bg-orange-50 dark:bg-orange-950/40 text-[var(--km-primary)]'
                                  : 'border-[var(--km-border-strong)] bg-[var(--km-surface)] text-[var(--km-text)] hover:bg-[var(--km-surface-muted)]'
                              }`}
                            >
                              {isEditingCourses ? (
                                <X className="h-3.5 w-3.5" />
                              ) : (
                                <Pencil className="h-3.5 w-3.5" />
                              )}
                              <span>{isEditingCourses ? 'Done' : 'Edit Courses'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setDeleteTarget(inst)}
                              aria-label={`Delete ${inst.full_name}`}
                              title="Delete Instructor Account"
                              className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isEditingCourses && (
                        <tr className="bg-[var(--km-surface-muted)]/60">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[var(--km-text-muted)]">
                                Toggle assigned 3-year diploma courses for {inst.full_name}:
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                {DIPLOMA_PROGRAMS.map((prog) => {
                                  const assigned = inst.assigned_courses.includes(prog.code);
                                  return (
                                    <button
                                      key={prog.code}
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleToggleCourse(inst, prog.code)}
                                      title={prog.name}
                                      className={`rounded-md border px-2.5 py-1 font-mono-tabular text-[11px] font-bold transition-colors cursor-pointer ${
                                        assigned
                                          ? 'border-[var(--km-primary)] bg-[var(--km-primary)] text-white'
                                          : 'border-[var(--km-border-strong)] bg-[var(--km-surface)] text-[var(--km-text-muted)] hover:border-[var(--km-primary)] hover:text-[var(--km-text)]'
                                      }`}
                                    >
                                      {prog.code}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ModalDialog
          ariaLabel="Confirm Delete Instructor Account"
          onClose={() => setDeleteTarget(null)}
          disabled={deleting}
          className="p-5"
        >
            <h3 className="text-base font-bold text-[var(--km-text)]">
              Delete Instructor Account?
            </h3>
            <p className="mt-2 text-xs text-[var(--km-text-muted)] leading-relaxed">
              You are about to permanently delete{' '}
              <span className="font-bold text-[var(--km-text)]">
                {deleteTarget.full_name} ({deleteTarget.email})
              </span>
              . Their login access and instructor profile will be removed, while historical class
              session logs are preserved.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[var(--km-border-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--km-text)] hover:bg-[var(--km-surface-muted)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Delete Account'}
              </button>
            </div>
        </ModalDialog>
      )}
    </div>
  );
}
