import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Search,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP } from '../constants/programs';
import type { ApprovalStatus, ProgramCode, UserProfile } from '../types';
import { formatManilaDateTime } from '../utils/time';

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
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Instructor Approvals &amp; Course Assignments
            </h2>
            {pendingCount > 0 && (
              <span className="rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 px-2.5 py-0.5 text-xs font-bold">
                {pendingCount} Pending
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Review instructor account requests, approve or reject access, and adjust assigned diploma programs.
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 self-start">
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
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === key
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search instructor or program…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
          <UserCheck className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
            No instructor accounts match this filter
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            New requests submitted from the login screen will appear here for review.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((inst) => {
            const isBusy = busyId === inst.id;
            const statusBadge =
              inst.approval_status === 'approved'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : inst.approval_status === 'rejected'
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300';

            return (
              <div
                key={inst.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {inst.full_name}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadge}`}
                      >
                        {inst.approval_status === 'pending' && <Clock className="h-3 w-3" />}
                        {inst.approval_status}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                      {inst.email}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Requested: {formatManilaDateTime(inst.created_at)}
                    </p>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {inst.approval_status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusChange(inst.id, 'approved')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer"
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
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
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
                      onClick={() => setDeleteTarget(inst)}
                      title="Delete Instructor Account"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>

                {/* Assigned Diploma Programs */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    Assigned Diploma Programs (click to toggle):
                  </p>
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
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                            assigned
                              ? 'border-transparent text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                          style={
                            assigned
                              ? { backgroundColor: PROGRAM_MAP[prog.code]?.accentColor ?? '#2563eb' }
                              : undefined
                          }
                        >
                          {prog.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Instructor Account"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Delete Instructor Account?
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              You are about to permanently delete{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                {deleteTarget.full_name} ({deleteTarget.email})
              </span>
              . Their login access and instructor profile will be removed, while historical class session logs are preserved.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {deleting ? 'Deleting…' : 'Delete Account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
