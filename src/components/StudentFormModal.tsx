import React, { useState } from 'react';
import { Camera, Upload, User, X } from 'lucide-react';
import { DIPLOMA_PROGRAMS, YEAR_LEVELS } from '../constants/programs';
import type { StudentPayload } from '../services/dataService';
import type { ProgramCode, Student, StudentStatus, YearLevel } from '../types';
import { compressPhotoFile } from '../utils/qr';

interface StudentFormModalProps {
  initialStudent?: Student | null;
  batches: string[];
  onSave: (payload: StudentPayload, existingId?: string) => Promise<void>;
  onClose: () => void;
}

export function StudentFormModal({
  initialStudent,
  batches,
  onSave,
  onClose,
}: StudentFormModalProps) {
  const [fullName, setFullName] = useState(initialStudent?.full_name ?? '');
  const [programCode, setProgramCode] = useState<ProgramCode>(
    initialStudent?.program_code ?? 'DCET'
  );
  const [yearLevel, setYearLevel] = useState<YearLevel>(
    initialStudent?.year_level ?? '1st Year'
  );
  const [batchSection, setBatchSection] = useState(
    initialStudent?.batch_section ?? batches[0] ?? 'Batch 2026-A'
  );
  const [customBatch, setCustomBatch] = useState('');
  const [status, setStatus] = useState<StudentStatus>(initialStudent?.status ?? 'Active');
  const [email, setEmail] = useState(initialStudent?.email ?? '');
  const [contactNumber, setContactNumber] = useState(initialStudent?.contact_number ?? '');
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialStudent?.photo_url ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressPhotoFile(file, 320);
      setPhotoUrl(compressed);
    } catch {
      setError('Could not process the selected photo. Please use PNG or JPG.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const resolvedBatch = batchSection === '__custom__' ? customBatch.trim() : batchSection.trim();
    if (!fullName.trim()) {
      setError('Full name is required.');
      return;
    }
    if (!resolvedBatch) {
      setError('Batch / Section is required.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          full_name: fullName.trim(),
          program_code: programCode,
          year_level: yearLevel,
          batch_section: resolvedBatch,
          status,
          photo_url: photoUrl,
          email: email.trim() || null,
          contact_number: contactNumber.trim() || null,
        },
        initialStudent?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save student');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={initialStudent ? 'Edit Student Profile' : 'Register Diploma Student'}
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4 sticky top-0 bg-white dark:bg-slate-900 z-10">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {initialStudent ? `Edit Student (${initialStudent.student_code})` : 'Register Diploma Student'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {initialStudent
                ? 'Update student profile, program cohort, or status.'
                : 'Auto-generates KM100-STU code and unique QR badge token.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close student form"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Photo upload */}
          <div className="flex items-center gap-4">
            <div className="h-20 w-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
              {photoUrl ? (
                <img src={photoUrl} alt="Student preview" className="h-full w-full object-cover" />
              ) : (
                <User className="h-8 w-8 text-slate-400" />
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                ID Pass Photo (Optional)
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload Photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer sm:hidden">
                  <Camera className="h-3.5 w-3.5" />
                  <span>Camera</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl(null)}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Juan Carlo Dela Cruz"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                3-Year Diploma Program *
              </label>
              <select
                value={programCode}
                onChange={(e) => setProgramCode(e.target.value as ProgramCode)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              >
                {DIPLOMA_PROGRAMS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Year Level *
              </label>
              <select
                value={yearLevel}
                onChange={(e) => setYearLevel(e.target.value as YearLevel)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              >
                {YEAR_LEVELS.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Batch / Section *
              </label>
              <select
                value={batches.includes(batchSection) ? batchSection : '__custom__'}
                onChange={(e) => setBatchSection(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              >
                {batches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value="__custom__">+ Custom Batch / Section…</option>
              </select>
              {(batchSection === '__custom__' || !batches.includes(batchSection)) && (
                <input
                  type="text"
                  value={batchSection === '__custom__' ? customBatch : batchSection}
                  onChange={(e) => {
                    setBatchSection('__custom__');
                    setCustomBatch(e.target.value);
                  }}
                  placeholder="e.g., Batch 2026-C"
                  className="mt-2 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Enrollment Status
              </label>
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                {(['Active', 'Inactive'] as StudentStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      status === st
                        ? st === 'Active'
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-rose-600 bg-rose-600 text-white'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Email (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@km100.edu.ph"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Contact Number (Optional)
              </label>
              <input
                type="text"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="0917-000-0000"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
            >
              {saving ? 'Saving…' : initialStudent ? 'Save Changes' : 'Register & Issue QR'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
