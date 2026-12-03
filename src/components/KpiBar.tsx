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
      accent: 'text-blue-600 dark:text-blue-400',
      bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-100 dark:border-blue-900/50',
    },
    {
      label: 'Currently On-Site / In Class',
      value: kpis.currentlyOnSite,
      sub: `${kpis.openSessionsToday} active class session${kpis.openSessionsToday === 1 ? '' : 's'}`,
      icon: Radio,
      accent: 'text-indigo-600 dark:text-indigo-400',
      bg: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-900/50',
    },
    {
      label: 'Present Today',
      value: kpis.presentToday,
      sub: 'On-time QR / roll call',
      icon: CheckCircle2,
      accent: 'text-emerald-600 dark:text-emerald-400',
      bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-900/50',
    },
    {
      label: 'Late / Absent Today',
      value: `${kpis.lateToday} / ${kpis.absentToday}`,
      sub: `${kpis.excusedToday} excused today`,
      icon: AlertTriangle,
      accent: 'text-amber-600 dark:text-amber-400',
      bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-100 dark:border-amber-900/50',
    },
  ];

  return (
    <section aria-label="Real-Time Attendance KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {card.value}
                </p>
              </div>
              <div className={`rounded-lg border p-2 shrink-0 ${card.bg}`}>
                <Icon className={`h-4 w-4 ${card.accent}`} />
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {card.sub}
            </p>
          </div>
        );
      })}
    </section>
  );
}
