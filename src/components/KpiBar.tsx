import { AlertTriangle, CheckCircle2, Radio, Users } from 'lucide-react';
import type { DashboardKPIs } from '../types';

interface KpiBarProps {
  kpis: DashboardKPIs;
}

export function KpiBar({ kpis }: KpiBarProps) {
  const cards = [
    {
      label: 'Enrolled Students',
      value: kpis.totalStudents,
      sub: `${kpis.activeStudents} active`,
      icon: Users,
      accent: 'text-[var(--km-primary)]',
      bg: 'bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-900/50',
    },
    {
      label: 'In Class Now',
      value: kpis.currentlyOnSite,
      sub: `${kpis.openSessionsToday} open ${kpis.openSessionsToday === 1 ? 'session' : 'sessions'}`,
      icon: Radio,
      accent: 'text-slate-700 dark:text-slate-200',
      bg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    },
    {
      label: 'Present',
      value: kpis.presentToday,
      sub: 'On time',
      icon: CheckCircle2,
      accent: 'text-emerald-700 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50',
    },
    {
      label: 'Late / Absent',
      value: `${kpis.lateToday} / ${kpis.absentToday}`,
      sub: `${kpis.excusedToday} excused`,
      icon: AlertTriangle,
      accent: 'text-amber-700 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50',
    },
  ];

  return (
    <section aria-label="Attendance KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] p-3.5 sm:p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-[var(--km-text-muted)] truncate">
                  {card.label}
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-bold tracking-tight font-mono-tabular text-[var(--km-text)]">
                  {card.value}
                </p>
              </div>
              <div className={`rounded-md border p-2 shrink-0 ${card.bg}`}>
                <Icon className={`h-4 w-4 ${card.accent}`} aria-hidden="true" />
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--km-text-muted)] tabular-nums truncate">
              {card.sub}
            </p>
          </div>
        );
      })}
    </section>
  );
}

/**
 * Compact single-line status strip for non-Dashboard views.
 */
export function LiveStatusStrip({ kpis }: KpiBarProps) {
  return (
    <div
      aria-label="Live Status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-[var(--km-border)] bg-[var(--km-surface)] px-3.5 py-2 text-xs"
    >
      <div className="inline-flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-[#EA580C]" aria-hidden="true" />
        <span className="text-[var(--km-text-muted)]">Enrolled</span>
        <span className="font-mono-tabular font-semibold text-[var(--km-text)]">
          {kpis.activeStudents}
          <span className="text-[var(--km-text-muted)] font-normal">/{kpis.totalStudents}</span>
        </span>
      </div>

      <span className="hidden sm:inline text-[var(--km-border-strong)]" aria-hidden="true">|</span>

      <div className="inline-flex items-center gap-1.5">
        <span className="text-[var(--km-text-muted)]">In Class</span>
        <span className="font-mono-tabular font-semibold text-[var(--km-text)]">
          {kpis.currentlyOnSite}
        </span>
        <span className="text-[11px] text-[var(--km-text-muted)] font-mono-tabular">
          ({kpis.openSessionsToday} open)
        </span>
      </div>

      <span className="hidden sm:inline text-[var(--km-border-strong)]" aria-hidden="true">|</span>

      <div className="inline-flex items-center gap-1.5">
        <span className="text-[var(--km-text-muted)]">Present</span>
        <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
          {kpis.presentToday}
        </span>
      </div>

      <span className="hidden sm:inline text-[var(--km-border-strong)]" aria-hidden="true">|</span>

      <div className="inline-flex items-center gap-1.5">
        <span className="text-[var(--km-text-muted)]">Late / Absent</span>
        <span className="font-mono-tabular font-semibold text-amber-700 dark:text-amber-400">
          {kpis.lateToday}
        </span>
        <span className="text-[var(--km-text-muted)]">/</span>
        <span className="font-mono-tabular font-semibold text-rose-700 dark:text-rose-400">
          {kpis.absentToday}
        </span>
      </div>
    </div>
  );
}
