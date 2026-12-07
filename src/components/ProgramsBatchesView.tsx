import React, { useState } from 'react';
import { AlertTriangle, BookOpen, Check, Layers, Pencil, Plus, RotateCcw, Trash2, Users, X } from 'lucide-react';
import { DIPLOMA_PROGRAMS, YEAR_LEVELS } from '../constants/programs';
import type { Student } from '../types';

interface ProgramsBatchesViewProps {
  students: Student[];
  batches: string[];
  isAdmin: boolean;
  isDemoMode: boolean;
  onAddBatch: (batchName: string) => Promise<void>;
  onRenameBatch: (oldName: string, newName: string) => Promise<void>;
  onRemoveBatch: (batchName: string) => Promise<void>;
  onResetDemo?: () => Promise<void>;
}

export function ProgramsBatchesView({
  students,
  batches,
  isAdmin,
  isDemoMode,
  onAddBatch,
  onRenameBatch,
  onRemoveBatch,
  onResetDemo,
}: ProgramsBatchesViewProps) {
  const [newBatch, setNewBatch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingBatch, setEditingBatch] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [busyBatch, setBusyBatch] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBatch.trim()) return;
    setAdding(true);
    try {
      await onAddBatch(newBatch.trim());
      setNewBatch('');
    } finally {
      setAdding(false);
    }
  };

  const startEditing = (batch: string) => {
    setEditingBatch(batch);
    setEditValue(batch);
  };

  const cancelEditing = () => {
    setEditingBatch(null);
    setEditValue('');
  };

  const handleSaveRename = async (oldName: string) => {
    const clean = editValue.trim();
    if (!clean || clean === oldName) {
      cancelEditing();
      return;
    }
    setBusyBatch(oldName);
    try {
      await onRenameBatch(oldName, clean);
      cancelEditing();
    } finally {
      setBusyBatch(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setBusyBatch(target);
    try {
      await onRemoveBatch(target);
      if (editingBatch === target) cancelEditing();
      setDeleteTarget(null);
    } finally {
      setBusyBatch(null);
    }
  };

  const handleReset = async () => {
    if (!onResetDemo) return;
    setResetting(true);
    try {
      await onResetDemo();
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            3-Year Diploma Programs & Batch Cohorts
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            7 preloaded KM100 Skills & Training Center, Inc. diploma tracks across 1st–3rd Year
          </p>
        </div>

        {isAdmin && isDemoMode && onResetDemo && (
          <button
            type="button"
            disabled={resetting}
            onClick={() => void handleReset()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span>{resetting ? 'Resetting…' : 'Reset Demo Data'}</span>
          </button>
        )}
      </div>

      {/* 7 Preloaded Programs */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {DIPLOMA_PROGRAMS.map((prog) => {
          const enrolled = students.filter((s) => s.program_code === prog.code);
          const active = enrolled.filter((s) => s.status === 'Active').length;
          return (
            <div
              key={prog.code}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="rounded-lg px-2.5 py-1 text-xs font-bold text-white"
                    style={{ backgroundColor: prog.accentColor }}
                  >
                    {prog.code}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {prog.department} · {prog.years}-Yr Diploma
                  </span>
                </div>
                <h3 className="mt-2.5 text-sm font-bold text-slate-900 dark:text-white">
                  {prog.name}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {prog.description}
                </p>
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                  <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span>
                    {active} Active / {enrolled.length} Total
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                  {YEAR_LEVELS.map((y) => {
                    const c = enrolled.filter((s) => s.year_level === y).length;
                    return (
                      <span
                        key={y}
                        className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-medium"
                      >
                        {y[0]}Y:{c}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Batch / Section Management */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center gap-2 mb-3">
          <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Active Batches & Sections
          </h3>
        </div>

        <div className="flex flex-wrap gap-2">
          {batches.map((batch) => {
            const count = students.filter((s) => s.batch_section === batch).length;
            const isEditing = editingBatch === batch;
            const isBusy = busyBatch === batch;

            if (isEditing) {
              return (
                <form
                  key={batch}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveRename(batch);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-400 dark:border-blue-600 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                >
                  <input
                    type="text"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') cancelEditing();
                    }}
                    autoFocus
                    disabled={isBusy}
                    className="w-28 bg-transparent text-xs font-semibold text-slate-900 dark:text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isBusy || !editValue.trim()}
                    title="Save"
                    className="rounded-md p-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/60 disabled:opacity-50 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelEditing}
                    disabled={isBusy}
                    title="Cancel"
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={batch}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                <span>{batch}</span>
                <span className="rounded-full bg-white dark:bg-slate-900 px-2 py-0.5 text-[10px] text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                  {count} students
                </span>
                {isAdmin && (
                  <div className="ml-0.5 flex items-center gap-0.5 border-l border-slate-200 dark:border-slate-700 pl-1.5">
                    <button
                      type="button"
                      onClick={() => startEditing(batch)}
                      disabled={isBusy}
                      title={`Edit ${batch}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-blue-600 dark:hover:bg-slate-900 dark:hover:text-blue-400 disabled:opacity-50 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(batch)}
                      disabled={isBusy}
                      title={`Remove ${batch}`}
                      className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-rose-600 dark:hover:bg-slate-900 dark:hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isAdmin && (
          <form onSubmit={handleAddBatch} className="mt-4 flex flex-col sm:flex-row gap-2 max-w-md">
            <input
              type="text"
              value={newBatch}
              onChange={(e) => setNewBatch(e.target.value)}
              placeholder="Add batch/section (e.g., Section D)"
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={adding || !newBatch.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Batch</span>
            </button>
          </form>
        )}
      </div>

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Remove Batch or Section"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-amber-100 dark:bg-amber-950/60 p-2 text-amber-600 dark:text-amber-400 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Remove Batch / Section?
                </h3>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Are you sure you want to remove{' '}
                  <span className="font-bold text-slate-900 dark:text-white">
                    {deleteTarget}
                  </span>{' '}
                  from the active Batch / Section dropdowns?
                </p>
              </div>
            </div>

            {(() => {
              const assignedCount = students.filter(
                (s) => s.batch_section === deleteTarget
              ).length;
              if (assignedCount > 0) {
                return (
                  <div className="mt-3 rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                    <span className="font-semibold">Caution:</span> {assignedCount}{' '}
                    {assignedCount === 1 ? 'student is' : 'students are'} currently assigned to{' '}
                    <span className="font-semibold">{deleteTarget}</span>. Existing student records
                    will be kept, and you can re-add this section anytime.
                  </div>
                );
              }
              return null;
            })()}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busyBatch === deleteTarget}
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyBatch === deleteTarget}
                onClick={() => void handleConfirmRemove()}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {busyBatch === deleteTarget ? 'Removing…' : 'Remove Section'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
