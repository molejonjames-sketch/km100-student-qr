import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  GraduationCap,
  Lock,
  Mail,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { DIPLOMA_PROGRAMS, INSTITUTION_NAME, SYSTEM_TITLE } from '../constants/programs';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { DEMO_ACCOUNTS } from '../services/demoSeed';
import type { ProgramCode } from '../types';

export function LoginView() {
  const { signIn, requestInstructor, isDemoMode } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [mode, setMode] = useState<'signin' | 'request'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState(isDemoMode ? DEMO_ACCOUNTS[0].email : '');
  const [password, setPassword] = useState(isDemoMode ? DEMO_ACCOUNTS[0].password : '');
  const [assignedCourses, setAssignedCourses] = useState<ProgramCode[]>(['DCET']);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (next: 'signin' | 'request') => {
    setMode(next);
    setError(null);
    setInfoMessage(null);
    if (next === 'request') {
      if (isDemoMode) {
        setEmail('');
        setPassword('');
      }
    } else if (isDemoMode) {
      setEmail(DEMO_ACCOUNTS[0].email);
      setPassword(DEMO_ACCOUNTS[0].password);
    }
  };

  const toggleCourse = (code: ProgramCode) => {
    setAssignedCourses((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        const res = await requestInstructor({
          fullName,
          email,
          password,
          assignedCourses,
        });
        if (res.requiresEmailConfirmation) {
          setInfoMessage(
            'Account request submitted! Please confirm your email address, then wait for an Admin / Registrar to approve your instructor access.'
          );
          setFullName('');
          setPassword('');
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete request');
    } finally {
      setSubmitting(false);
    }
  };

  const quickDemoLogin = async (role: 'admin' | 'instructor') => {
    const acc = DEMO_ACCOUNTS.find((a) => a.role === role);
    if (!acc) return;
    setMode('signin');
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await signIn(acc.email, acc.password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-slate-50 dark:bg-slate-950 px-4 py-8 transition-colors">
      <div className="absolute top-4 right-4">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle light or dark mode"
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-slate-600" />
          )}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
      </div>

      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 dark:bg-blue-600 text-white shadow-lg shadow-blue-600/20">
            <QrCode className="h-7 w-7" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-blue-400">
            {INSTITUTION_NAME}
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {SYSTEM_TITLE}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Authorized staff portal for Registrars, Admins, and Class Instructors
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl shadow-slate-200/60 dark:shadow-black/40">
          <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'signin'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('request')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'request'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Request Instructor Account</span>
            </button>
          </div>

          {isDemoMode && (
            <div className="mb-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-semibold">Local IndexedDB Demo Mode Active</p>
                  <p className="mt-0.5 text-amber-800/90 dark:text-amber-300/90">
                    Supabase environment variables are not configured. Data persists locally.
                  </p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-800 dark:text-emerald-300"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{infoMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'request' && (
              <div>
                <label
                  htmlFor="reg-fullname"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="reg-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Engr. Elena Reyes"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Staff Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@km100.edu.ph"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  required
                  minLength={mode === 'request' ? 6 : undefined}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'request' ? 'Min. 6 characters' : 'Enter your password'}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            {mode === 'request' && (
              <div>
                <p className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 mb-1.5">
                  Assigned / Primary Diploma Program(s)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {DIPLOMA_PROGRAMS.map((prog) => {
                    const selected = assignedCourses.includes(prog.code);
                    return (
                      <button
                        key={prog.code}
                        type="button"
                        onClick={() => toggleCourse(prog.code)}
                        title={prog.name}
                        className={`rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'border-blue-600 bg-blue-600 text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {prog.code}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Your account will remain pending until approved by an Admin / Registrar.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition-colors cursor-pointer"
            >
              {submitting
                ? mode === 'signin'
                  ? 'Signing in…'
                  : 'Submitting Request…'
                : mode === 'signin'
                ? 'Sign In to Workspace'
                : 'Submit Instructor Request'}
            </button>
          </form>

          {mode === 'signin' && isDemoMode && (
            <div className="mt-5 border-t border-slate-200 dark:border-slate-800 pt-4">
              <p className="mb-2.5 text-center text-xs font-medium text-slate-500 dark:text-slate-400">
                Quick Demo Role Access
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void quickDemoLogin('admin')}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>Admin / Registrar</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void quickDemoLogin('instructor')}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
                >
                  <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Class Instructor</span>
                </button>
              </div>
              <p className="mt-2.5 text-center text-[11px] text-slate-400 dark:text-slate-500">
                Admin: admin@km100.edu.ph / km100admin · Instructor: instructor@km100.edu.ph / km100trainer
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <GraduationCap className="h-4 w-4" />
          <span>Diploma students do not require login accounts — scan QR badges in class.</span>
        </div>
      </div>
    </div>
  );
}
