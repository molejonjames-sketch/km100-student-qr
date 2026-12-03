import React, { useState } from 'react';
import { BookOpen, Layers, Plus, RotateCcw, Users } from 'lucide-react';
import { DIPLOMA_PROGRAMS, YEAR_LEVELS } from '../constants/programs';
import type { Student } from '../types';

interface ProgramsBatchesViewProps {
  students: Student[];
  batches: string[];
  isAdmin: boolean;
  isDemoMode: boolean;
  onAddBatch: (batchName: string) => Promise<void>;
  onResetDemo?: () => Promise<void>;
}

export function ProgramsBatchesView({
  students,
  batches,
  isAdmin,
  isDemoMode,
  onAddBatch,
  onResetDemo,
}: ProgramsBatchesViewProps) {
  const [newBatch, setNewBatch] = useState('');
  const [adding, setAdding] = useState(false);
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
              placeholder="Add batch/section (e.g., Batch 2026-C)"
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
    </div>
  );
}
