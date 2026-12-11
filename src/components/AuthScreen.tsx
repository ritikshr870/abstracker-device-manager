import React from 'react';
import {
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
} from 'lucide-react';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth, formatAuthError } from '../lib/firebase';

interface AuthScreenProps {
  externalError?: string;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ externalError }) => {
  const [mode, setMode] = React.useState<'login' | 'reset'>('login');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);

  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');
  const [infoMsg, setInfoMsg] = React.useState('');

  React.useEffect(() => {
    if (externalError) setError(externalError);
  }, [externalError]);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your registered email first.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setInfoMsg(`Password reset email sent to ${trimmedEmail}.`);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative flex min-h-[100dvh] w-full flex-col overflow-x-hidden bg-slate-950 bg-cover bg-center md:items-center md:justify-center md:p-8"
      style={{ backgroundImage: "url('/auth-bg.jpg')", colorScheme: 'light' }}
    >
      {/* Mobile Scenic Header showing Sunset Car cleanly above the rounded Login Sheet */}
      <div className="relative h-[34dvh] min-h-[210px] w-full shrink-0 overflow-hidden md:hidden">
        <img
          src="/auth-bg.jpg"
          alt=""
          className="h-full w-full object-cover object-[22%_78%]"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, rgba(15,23,42,0.12) 0%, rgba(15,23,42,0.08) 55%, rgba(15,23,42,0.45) 100%)',
          }}
        />
      </div>

      {/* Framed Split Card on Desktop / Rounded Elevated Bottom Sheet on Mobile */}
      <div className="relative z-10 -mt-7 flex w-full flex-1 flex-col overflow-hidden rounded-t-[30px] bg-white shadow-[0_-12px_40px_rgba(15,23,42,0.38)] md:mt-0 md:grid md:min-h-[550px] md:max-w-[940px] md:flex-none md:grid-cols-12 md:rounded-[28px] md:border-2 md:border-white/85 md:bg-transparent md:shadow-[0_30px_80px_rgba(0,0,0,0.48)]">
        {/* Form Panel */}
        <div className="flex flex-1 flex-col justify-between bg-white px-6 pt-6 pb-8 text-slate-900 sm:px-10 sm:py-9 md:col-span-6">
          {/* Enhanced Centered Brand Lockup */}
          <div className="flex flex-col items-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-sky-200/90 bg-white p-2.5 shadow-[0_8px_24px_rgba(2,132,199,0.16)] ring-4 ring-sky-50 md:h-28 md:w-28">
              <img
                src="/abstracker-logo.png"
                alt="ABSTracker"
                className="h-full w-full object-contain"
              />
            </div>
            <span className="mt-2 rounded-full bg-sky-50 px-3 py-0.5 text-[10px] font-bold tracking-[0.18em] text-sky-700 uppercase">
              ABSTracker Portal
            </span>
          </div>

          {/* Center Form Block */}
          <div className="mx-auto my-auto w-full max-w-[330px] pt-3 pb-2 sm:py-4">
            {mode === 'login' ? (
              <>
                <h1
                  className="select-none text-center text-[52px] leading-[1.04] sm:text-[66px]"
                  style={{
                    fontFamily: "'Yellowtail', 'Georgia', serif",
                    backgroundImage:
                      'linear-gradient(120deg, #0ea5e9 0%, #38bdf8 34%, #f97316 74%, #ea580c 100%)',
                    WebkitBackgroundClip: 'text',
                    color: 'transparent',
                    paddingRight: '8px',
                  }}
                >
                  Welcome
                </h1>
                <p className="mt-1.5 text-center text-xs font-medium text-slate-500">
                  Sign in to Fleet, SIM &amp; Team Portal
                </p>

                {error && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleLogin} className="mt-5 space-y-3.5">
                  <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 transition focus-within:border-sky-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/15">
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="Email address"
                      className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
                    />
                    {emailValid && (
                      <span
                        title="Valid email"
                        className="ml-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-400/70 text-emerald-500"
                      >
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 transition focus-within:border-sky-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-500/15">
                    <div className="text-[10px] font-medium leading-none text-slate-400">
                      Password
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="••••••••"
                        className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="p-0.5 text-slate-400 hover:text-slate-600"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setError('');
                          setInfoMsg('');
                        }}
                        className="shrink-0 text-xs font-semibold text-sky-600 hover:text-sky-700"
                      >
                        Forgot?
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] py-3 text-sm font-semibold text-white shadow-sm transition hover:from-[#0284c7] hover:to-[#0369a1] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <span>Log in</span>
                    )}
                  </button>
                </form>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfoMsg('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>

                <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                  Reset Password
                </h2>

                {infoMsg && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {error && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleResetPassword} className="mt-5 space-y-3.5">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-500 focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] py-3 text-sm font-semibold text-white hover:from-[#0284c7] hover:to-[#0369a1] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <span>Send Reset Link</span>
                    )}
                  </button>
                </form>
              </>
            )}
          </div>

          <div className="h-2" />
        </div>

        {/* Right Clean Transparent Window Over Backdrop (Desktop) */}
        <div
          className="hidden md:col-span-6 md:block"
          style={{
            background:
              'linear-gradient(to bottom, rgba(15,23,42,0.12) 0%, rgba(15,23,42,0.02) 45%, transparent 100%)',
          }}
        />
      </div>
    </div>
  );
};
