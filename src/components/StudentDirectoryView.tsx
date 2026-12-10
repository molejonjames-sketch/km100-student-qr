import { useMemo, useState } from 'react';
import {
  CreditCard,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  QrCode,
  Search,
  Trash2,
  User,
  UserCheck,
  UserX,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, PROGRAM_MAP, YEAR_LEVELS } from '../constants/programs';
import type { StudentPayload } from '../services/dataService';
import type { ProgramCode, Student, StudentStatus, YearLevel } from '../types';
import { exportStudentsToXlsx } from '../utils/export';
import { downloadBrandedQrPng } from '../utils/qr';
import { Cr80PassModal } from './Cr80PassModal';
import { StudentFormModal } from './StudentFormModal';

interface StudentDirectoryViewProps {
  students: Student[];
  batches: string[];
  isAdmin: boolean;
  onSaveStudent: (payload: StudentPayload, existingId?: string) => Promise<void>;
  onToggleStatus: (student: Student) => Promise<void>;
  onReissueToken: (student: Student) => Promise<Student>;
  onDeleteStudent: (student: Student) => Promise<void>;
}

export function StudentDirectoryView({
  students,
  batches,
  isAdmin,
  onSaveStudent,
  onToggleStatus,
  onReissueToken,
  onDeleteStudent,
}: StudentDirectoryViewProps) {
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState<ProgramCode | 'ALL'>('ALL');
  const [yearFilter, setYearFilter] = useState<YearLevel | 'ALL'>('ALL');
  const [batchFilter, setBatchFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StudentStatus | 'ALL'>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [passStudent, setPassStudent] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (programFilter !== 'ALL' && s.program_code !== programFilter) return false;
      if (yearFilter !== 'ALL' && s.year_level !== yearFilter) return false;
      if (batchFilter !== 'ALL' && s.batch_section !== batchFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (q) {
        const match =
          s.full_name.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q) ||
          s.qr_token.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [students, search, programFilter, yearFilter, batchFilter, statusFilter]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteStudent(deleteTarget);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Diploma Student Directory & QR Badges
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing {filtered.length} of {students.length} enrolled diploma students across 7 programs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportStudentsToXlsx(filtered)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Export Roster (.xlsx)</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingStudent(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--km-primary)] hover:bg-[var(--km-primary-hover)] px-3.5 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Register Student</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, KM100-STU code, or token…"
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-orange-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by Diploma Program"
          value={programFilter}
          onChange={(e) => setProgramFilter(e.target.value as ProgramCode | 'ALL')}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All 7 Programs</option>
          {DIPLOMA_PROGRAMS.map((p) => (
            <option key={p.code} value={p.code}>
              {p.code} — {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Year Level"
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value as YearLevel | 'ALL')}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Year Levels</option>
          {YEAR_LEVELS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Batch or Section"
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Batches / Sections</option>
          {batches.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Enrollment Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StudentStatus | 'ALL')}
          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs text-slate-800 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
        >
          <option value="ALL">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      {/* Registrar Table */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--km-border-strong)] bg-[var(--km-surface)] p-10 text-center">
          <QrCode className="mx-auto h-7 w-7 text-[var(--km-text-muted)]" />
          <p className="mt-2 text-sm font-semibold text-[var(--km-text)]">
            No diploma students match your filters
          </p>
          <p className="mt-1 text-xs text-[var(--km-text-muted)]">
            Try clearing search filters or register a new student.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--km-border)] bg-[var(--km-surface-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--km-text-muted)]">
                  <th className="px-4 py-2.5">Student</th>
                  <th className="px-3 py-2.5">Student ID</th>
                  <th className="px-3 py-2.5">Program</th>
                  <th className="px-3 py-2.5">Year &amp; Section</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--km-border)]">
                {filtered.map((student) => {
                  const prog = PROGRAM_MAP[student.program_code];
                  return (
                    <tr
                      key={student.id}
                      className="hover:bg-[var(--km-surface-muted)]/60 transition-colors"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-[180px]">
                          <div className="h-8 w-8 rounded-md border border-[var(--km-border)] bg-[var(--km-surface-muted)] overflow-hidden shrink-0 flex items-center justify-center">
                            {student.photo_url ? (
                              <img
                                src={student.photo_url}
                                alt={student.full_name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <User className="h-4 w-4 text-[var(--km-text-muted)]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--km-text)] truncate">
                              {student.full_name}
                            </p>
                            {student.email && (
                              <p className="text-[11px] text-[var(--km-text-muted)] truncate">
                                {student.email}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="font-mono-tabular font-semibold text-[var(--km-primary)]">
                          {student.student_code}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          title={prog?.name}
                          className="inline-block rounded border border-[var(--km-border-strong)] bg-[var(--km-surface-muted)] px-1.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[var(--km-text)]"
                        >
                          {student.program_code}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap text-[var(--km-text-muted)]">
                        <span className="font-medium text-[var(--km-text)]">
                          {student.year_level}
                        </span>
                        <span className="mx-1.5 text-[var(--km-border-strong)]">·</span>
                        <span>{student.batch_section}</span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                            student.status === 'Active'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {student.status}
                        </span>
                      </td>

                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setPassStudent(student)}
                            title="View / Print CR80 ID Pass"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2 text-[11px] font-semibold text-[var(--km-text)] hover:bg-[var(--km-surface-muted)] cursor-pointer"
                          >
                            <CreditCard className="h-3.5 w-3.5 text-[var(--km-primary)]" />
                            <span className="hidden sm:inline">CR80 Pass</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void downloadBrandedQrPng(student)}
                            title="Download 1000x1000 QR PNG"
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--km-border-strong)] bg-[var(--km-surface)] px-2 text-[11px] font-semibold text-[var(--km-text)] hover:bg-[var(--km-surface-muted)] cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span className="hidden md:inline">QR PNG</span>
                          </button>

                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => void onToggleStatus(student)}
                                title={student.status === 'Active' ? 'Mark Inactive' : 'Mark Active'}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--km-text-muted)] hover:bg-[var(--km-surface-muted)] cursor-pointer"
                              >
                                {student.status === 'Active' ? (
                                  <UserX className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                ) : (
                                  <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStudent(student);
                                  setFormOpen(true);
                                }}
                                title="Edit Student"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--km-text-muted)] hover:bg-[var(--km-surface-muted)] hover:text-[var(--km-primary)] cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(student)}
                                title="Delete Student"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--km-text-muted)] hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {formOpen && (
        <StudentFormModal
          initialStudent={editingStudent}
          batches={batches}
          onSave={onSaveStudent}
          onClose={() => {
            setFormOpen(false);
            setEditingStudent(null);
          }}
        />
      )}

      {passStudent && (
        <Cr80PassModal
          student={students.find((s) => s.id === passStudent.id) ?? passStudent}
          canReissue={isAdmin}
          onReissueToken={async (st) => {
            const updated = await onReissueToken(st);
            setPassStudent(updated);
          }}
          onClose={() => setPassStudent(null)}
        />
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Cascading Student Deletion"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--km-border-strong)] bg-[var(--km-surface)] p-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Delete Student & Attendance History?
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              You are about to permanently delete{' '}
              <span className="font-bold text-slate-900 dark:text-white">
                {deleteTarget.full_name} ({deleteTarget.student_code})
              </span>
              . This will cascade and remove all attendance records linked to this student.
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
                {deleting ? 'Deleting…' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
