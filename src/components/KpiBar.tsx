import { AlertTriangle, CheckCircle2, Radio, Users } from 'lucide-react';
import type { DashboardKPIs } from '../types';

interface KpiBarProps {
  kpis: DashboardKPIs;
}

export function KpiBar({ kpis }: KpiBarProps) {
  const cards = [
    {
      label: 'Active Diploma Students',
      value: kpis.activeStudents,
      sub: `${kpis.totalStudents} total enrolled`,
      icon: Users,
      accent: 'text-[#1E3A5F] dark:text-blue-400',
      bg: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700',
    },
    {
      label: 'Currently On-Site / In Class',
      value: kpis.currentlyOnSite,
      sub: `${kpis.openSessionsToday} active class session${kpis.openSessionsToday === 1 ? '' : 's'}`,
      icon: Radio,
      accent: 'text-sky-700 dark:text-sky-400',
      bg: 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-900/50',
    },
    {
      label: 'Present Today',
      value: kpis.presentToday,
      sub: 'On-time QR / roll call',
      icon: CheckCircle2,
      accent: 'text-emerald-700 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/50',
    },
    {
      label: 'Late / Absent Today',
      value: `${kpis.lateToday} / ${kpis.absentToday}`,
      sub: `${kpis.excusedToday} excused today`,
      icon: AlertTriangle,
      accent: 'text-amber-700 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/50',
    },
  ];

  return (
    <section aria-label="Real-Time Attendance KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-xl border border-[var(--km-border)] bg-[var(--km-surface)] p-3.5 sm:p-4"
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
              <div className={`rounded-lg border p-2 shrink-0 ${card.bg}`}>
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
