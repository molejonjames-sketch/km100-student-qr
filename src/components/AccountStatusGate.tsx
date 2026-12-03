import { useState } from 'react';
import { Ban, Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { INSTITUTION_NAME, PROGRAM_MAP } from '../constants/programs';
import { useAuth } from '../contexts/AuthContext';
import type { UserProfile } from '../types';

interface AccountStatusGateProps {
  user: UserProfile;
}

export function AccountStatusGate({ user }: AccountStatusGateProps) {
  const { signOut, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);

  const isRejected = user.approval_status === 'rejected';

  const handleRefresh = async () => {
    setChecking(true);
    try {
      await refreshProfile();
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl text-center space-y-4">
        <div
          className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
            isRejected
              ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
              : 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
          }`}
        >
          {isRejected ? <Ban className="h-7 w-7" /> : <Clock className="h-7 w-7" />}
        </div>

        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
            {INSTITUTION_NAME}
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
            {isRejected ? 'Access Denied / Account Rejected' : 'Pending Admin Approval'}
          </h1>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {isRejected
              ? 'Your instructor account request was rejected or deactivated by the Registrar / Admin. Please contact the KM100 administration office if you believe this is an error.'
              : 'Your instructor account request has been received. An Admin / Registrar must review and approve your account before you can access the class QR scanner or roll-call workspace.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 text-left text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Applicant</span>
            <span className="font-semibold text-slate-900 dark:text-white">{user.full_name}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Email</span>
            <span className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
              {user.email}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400 shrink-0">Requested Programs</span>
            <div className="flex flex-wrap justify-end gap-1">
              {user.assigned_courses.length > 0 ? (
                user.assigned_courses.map((code) => (
                  <span
                    key={code}
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                    style={{ backgroundColor: PROGRAM_MAP[code]?.accentColor ?? '#2563eb' }}
                  >
                    {code}
                  </span>
                ))
              ) : (
                <span className="text-slate-500 dark:text-slate-400">None specified</span>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Status</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                isRejected
                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              }`}
            >
              <ShieldAlert className="h-3 w-3" />
              {user.approval_status}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          {!isRejected && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRefresh()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Checking…' : 'Check Approval Status'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
