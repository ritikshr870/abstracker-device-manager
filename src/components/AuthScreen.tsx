import React from 'react';
import {
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  Menu,
} from 'lucide-react';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { auth, formatAuthError } from '../lib/firebase';

interface AuthScreenProps {
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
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
      setError('Enter both your email address and password.');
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
      setError('Enter your registered email address first.');
      return;
    }
    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setInfoMsg(`Password reset email sent to ${trimmedEmail}. Check your inbox.`);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-slate-950 bg-cover bg-center p-4 sm:p-8"
      style={{ backgroundImage: "url('/auth-bg.jpg')" }}
    >
      {/* Framed Split Glass Window Matching Reference Design */}
      <div className="relative z-10 grid w-full max-w-[920px] overflow-hidden rounded-[28px] border-2 border-white/80 shadow-[0_28px_75px_rgba(0,0,0,0.45)] md:min-h-[540px] md:grid-cols-12">
        {/* Left Clean White Panel */}
        <div className="flex flex-col justify-between bg-white px-7 py-8 text-slate-900 sm:px-10 sm:py-10 md:col-span-6">
          {/* Mobile scenic strip */}
          <div
            className="-mx-7 -mt-8 mb-6 h-24 bg-cover bg-center md:hidden"
            style={{ backgroundImage: "url('/auth-bg.jpg')" }}
          />

          {/* Brand Header */}
          <div className="flex items-center gap-2.5">
            <img
              src="/abstracker-logo.jpg"
              alt="ABSTracker Logo"
              className="h-8 w-8 rounded-lg border border-slate-200 object-contain p-0.5"
            />
            <span className="text-xs font-bold tracking-tight text-slate-800">
              ABSTracker Portal
            </span>
          </div>

          {/* Center Form Block */}
          <div className="mx-auto my-auto w-full max-w-[310px] py-6">
            {mode === 'login' ? (
              <>
                <h1
                  className="select-none text-center text-[64px] leading-[1.02] sm:text-[74px]"
                  style={{
                    fontFamily: "'Yellowtail', cursive",
                    backgroundImage:
                      'linear-gradient(120deg, #0ea5e9 0%, #38bdf8 34%, #f97316 74%, #ea580c 100%)',
                    WebkitBackgroundClip: 'text',
                    color: 'transparent',
                    paddingRight: '8px',
                  }}
                >
                  Welcome
                </h1>

                {error && (
                  <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleLogin} className="mt-6 space-y-3.5">
                  {/* Email Input matching reference pill + check icon */}
                  <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 focus-within:border-sky-500">
                    <input
                      type="email"
                      required
                      autoFocus
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="abstracker@gmail.com"
                      className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 outline-none"
                    />
                    {emailValid && (
                      <span
                        title="Valid email format"
                        className="ml-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-400/70 text-emerald-500"
                      >
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  {/* Password Input matching reference mini top label + inline Forgot? */}
                  <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 focus-within:border-sky-500">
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
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMode('reset');
                          setError('');
                          setInfoMsg('');
                        }}
                        className="shrink-0 text-xs font-semibold text-sky-500 hover:text-sky-600"
                      >
                        Forgot?
                      </button>
                    </div>
                  </div>

                  {/* Rounded Pill Log in CTA matching reference */}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] py-2.5 text-sm font-semibold text-white shadow-sm hover:from-[#0284c7] hover:to-[#0369a1] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Logging in...</span>
                      </>
                    ) : (
                      <span>Log in</span>
                    )}
                  </button>
                </form>

                {/* Minimal Authorized Footer (No Registration) */}
                <div className="mt-6 flex items-center gap-3">
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="text-[11px] font-medium text-slate-400">
                    authorized team only
                  </span>
                  <span className="h-px flex-1 bg-slate-200" />
                </div>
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
                  <span>Back to Log in</span>
                </button>

                <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
                  Reset Password
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Enter your portal email address to receive a password reset link.
                </p>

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
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="abstracker@gmail.com"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] py-2.5 text-sm font-semibold text-white hover:from-[#0284c7] hover:to-[#0369a1] disabled:opacity-60"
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

          <div className="text-center text-[11px] text-slate-400">
            Admin &amp; Staff Workspace · Contact Admin for new accounts
          </div>
        </div>

        {/* Right Transparent Showcase Window over Sunset Car Backdrop */}
        <div
          className="relative hidden flex-col justify-between bg-transparent p-6 text-white md:col-span-6 md:flex"
          style={{
            background:
              'linear-gradient(to bottom, rgba(15,23,42,0.45) 0%, rgba(15,23,42,0.05) 35%, transparent 100%)',
          }}
        >
          <div className="flex items-center justify-end gap-5 text-xs font-medium text-white/95">
            <span>Devices</span>
            <span>Customers</span>
            <span>Audit Logs</span>
            <Menu className="h-4 w-4 text-white/90" />
          </div>

          <div className="flex items-end justify-between text-[11px] text-white/85">
            <span className="rounded-full bg-slate-950/40 px-3 py-1 font-medium">
              Live Fleet &amp; Dealer Portal
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
