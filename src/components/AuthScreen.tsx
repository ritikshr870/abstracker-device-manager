import React from 'react';
import {
  Phone,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Sun,
  Moon,
  Cpu,
  CarFront,
  Store,
  FileSpreadsheet,
} from 'lucide-react';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type ConfirmationResult,
} from 'firebase/auth';
import {
  auth,
  FIREBASE_PROJECT_ID,
  formatFirebaseAuthError,
  type FormattedAuthError,
} from '../lib/firebase';

interface AuthScreenProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

const COUNTRY_CODES = [
  { code: '+91', label: 'India (+91)' },
  { code: '+1', label: 'US / Canada (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'Singapore (+65)' },
  { code: '+977', label: 'Nepal (+977)' },
  { code: '+880', label: 'Bangladesh (+880)' },
];

const FEATURES = [
  {
    icon: Cpu,
    title: 'Active & Inactive Device Monitoring',
    desc: 'Track SIM carrier health, activations, expiry alerts, and spare stock.',
  },
  {
    icon: CarFront,
    title: 'Customer & Vehicle Mapping',
    desc: 'Instant search across owner names, mobile numbers, vehicle plates, and IMEIs.',
  },
  {
    icon: Store,
    title: 'Dealer Network & Dues Ledger',
    desc: 'Group device volumes, billing plans, and due payments per field installer.',
  },
  {
    icon: FileSpreadsheet,
    title: 'Excel Sync & Instant Reports',
    desc: 'Match incoming spreadsheets by IMEI and export clean fleet reports in one click.',
  },
];

function buildE164Phone(countryCode: string, rawDigits: string): string {
  const digitsOnly = rawDigits.replace(/\D/g, '');
  if (!digitsOnly) return '';
  if (rawDigits.trim().startsWith('+')) {
    return `+${digitsOnly}`;
  }
  const cleanCountry = countryCode.replace(/\D/g, '');
  if (cleanCountry === '91') {
    if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
      return `+${digitsOnly}`;
    }
    const stripped = digitsOnly.replace(/^0+/, '');
    return `+91${stripped}`;
  }
  return `${countryCode}${digitsOnly.replace(/^0+/, '')}`;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ darkMode, onToggleDarkMode }) => {
  const [step, setStep] = React.useState<'phone' | 'otp'>('phone');
  const [countryCode, setCountryCode] = React.useState('+91');
  const [phoneInput, setPhoneInput] = React.useState('');
  const [sentPhone, setSentPhone] = React.useState('');
  const [otpDigits, setOtpDigits] = React.useState<string[]>(['', '', '', '', '', '']);
  const [confirmation, setConfirmation] = React.useState<ConfirmationResult | null>(null);

  const [sending, setSending] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [error, setError] = React.useState<FormattedAuthError | null>(null);
  const [infoMsg, setInfoMsg] = React.useState('');
  const [resendCooldown, setResendCooldown] = React.useState(0);

  const recaptchaHostRef = React.useRef<HTMLDivElement | null>(null);
  const verifierRef = React.useRef<RecaptchaVerifier | null>(null);
  const otpInputRefs = React.useRef<(HTMLInputElement | null)[]>([]);

  const clearVerifier = React.useCallback(() => {
    if (verifierRef.current) {
      try {
        verifierRef.current.clear();
      } catch {
        // Ignore clear errors if widget was already unmounted
      }
      verifierRef.current = null;
    }
    if (recaptchaHostRef.current) {
      recaptchaHostRef.current.innerHTML = '';
    }
  }, []);

  React.useEffect(() => {
    return () => clearVerifier();
  }, [clearVerifier]);

  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  React.useEffect(() => {
    if (step === 'otp') {
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 60);
    }
  }, [step]);

  const initFreshRecaptcha = React.useCallback((): RecaptchaVerifier => {
    clearVerifier();
    const host = recaptchaHostRef.current;
    if (!host) {
      throw new Error('Verification container is not mounted yet.');
    }
    const targetEl = document.createElement('div');
    host.appendChild(targetEl);
    const verifier = new RecaptchaVerifier(auth, targetEl, {
      size: 'invisible',
      'expired-callback': () => {
        setError({ message: 'Security check expired. Please request the code again.' });
      },
    });
    verifierRef.current = verifier;
    return verifier;
  }, [clearVerifier]);

  const sendOtpToPhone = async (e164: string) => {
    setError(null);
    setInfoMsg('');
    setSending(true);
    try {
      const verifier = initFreshRecaptcha();
      const result = await signInWithPhoneNumber(auth, e164, verifier);
      setConfirmation(result);
      setSentPhone(e164);
      setOtpDigits(['', '', '', '', '', '']);
      setStep('otp');
      setResendCooldown(30);
      setInfoMsg(`Verification code sent to ${e164}`);
    } catch (err) {
      clearVerifier();
      console.error('Firebase Phone Auth error:', err);
      setError(formatFirebaseAuthError(err));
    } finally {
      setSending(false);
    }
  };

  const handlePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = phoneInput.replace(/\D/g, '');
    if (digits.length < 7) {
      setError({ message: 'Enter a valid mobile number (at least 10 digits for India).' });
      return;
    }
    const e164 = buildE164Phone(countryCode, phoneInput);
    await sendOtpToPhone(e164);
  };

  const verifyCodeString = React.useCallback(
    async (code: string) => {
      if (!confirmation || verifying) return;
      if (!/^\d{6}$/.test(code)) {
        setError({ message: 'Please enter all 6 numeric digits from your SMS OTP.' });
        return;
      }
      setError(null);
      setVerifying(true);
      try {
        await confirmation.confirm(code);
        clearVerifier();
      } catch (err) {
        console.error('Firebase OTP verify error:', err);
        setError(formatFirebaseAuthError(err));
      } finally {
        setVerifying(false);
      }
    },
    [confirmation, verifying, clearVerifier]
  );

  const handleOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyCodeString(otpDigits.join(''));
  };

  const handleOtpChange = (idx: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...otpDigits];
      next[idx] = '';
      setOtpDigits(next);
      return;
    }

    // Handle SMS autofill or multi-digit paste cleanly across remaining boxes
    if (cleaned.length > 1) {
      const next = [...otpDigits];
      const chars = cleaned.slice(0, 6).split('');
      chars.forEach((ch, offset) => {
        if (idx + offset < 6) next[idx + offset] = ch;
      });
      setOtpDigits(next);
      const focusIdx = Math.min(5, idx + chars.length);
      otpInputRefs.current[focusIdx]?.focus();
      if (next.every((d) => /^\d$/.test(d))) {
        void verifyCodeString(next.join(''));
      }
      return;
    }

    const next = [...otpDigits];
    next[idx] = cleaned[0];
    setOtpDigits(next);
    if (idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    } else if (next.every((d) => /^\d$/.test(d))) {
      void verifyCodeString(next.join(''));
    }
  };

  const handleOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      const next = [...otpDigits];
      next[idx - 1] = '';
      setOtpDigits(next);
      otpInputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      otpInputRefs.current[idx - 1]?.focus();
    } else if (e.key === 'ArrowRight' && idx < 5) {
      otpInputRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i];
    }
    setOtpDigits(next);
    const focusIdx = Math.min(5, pasted.length - 1);
    otpInputRefs.current[focusIdx]?.focus();
    if (pasted.length === 6) {
      void verifyCodeString(pasted);
    }
  };

  const renderErrorAlert = (err: FormattedAuthError | null) => {
    if (!err) return null;
    return (
      <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
        <div className="flex items-start gap-2 font-semibold">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span>{err.message}</span>
            {err.rawDetail && (
              <div className="mt-1 font-mono-num text-[11px] font-normal opacity-90">
                {err.rawDetail}
                {err.code ? ` (${err.code})` : ''}
              </div>
            )}
          </div>
        </div>
        {err.isOperationNotAllowed && (
          <ul className="mt-2.5 list-disc space-y-1 border-t border-rose-200/70 pt-2 pl-5 text-[11px] font-normal dark:border-rose-800/70">
            <li>
              Confirm project <strong>{FIREBASE_PROJECT_ID}</strong> (not another project) has{' '}
              <strong>Authentication -&gt; Sign-in method -&gt; Phone</strong> saved as Enabled.
            </li>
            <li>
              Under <strong>Authentication -&gt; Settings -&gt; SMS region policy</strong>, make sure{' '}
              <strong>India (+91)</strong> is allowed.
            </li>
            <li>
              Real SMS requires Firebase <strong>Blaze billing</strong>, or add a free{' '}
              <strong>Test phone number</strong> under Phone settings.
            </li>
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="grid min-h-screen lg:grid-cols-12">
        {/* Left Brand Showcase Panel */}
        <aside className="relative flex flex-col justify-between overflow-hidden bg-[#0B0F19] px-6 py-8 text-white sm:px-10 lg:col-span-5 lg:py-12">
          {/* Subtle Radial Accents */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(225,29,72,0.18) 0%, transparent 70%)' }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full"
            style={{ background: 'radial-gradient(circle, rgba(14,165,233,0.14) 0%, transparent 70%)' }}
          />

          <div className="relative z-10">
            <div className="inline-flex items-center gap-3.5 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
              <img
                src="/abstracker-logo.jpg"
                alt="ABSTracker Logo"
                className="h-11 w-11 rounded-xl bg-white object-contain p-1"
              />
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white">ABSTracker Portal</h1>
                <p className="text-xs text-slate-400">GPS, Customer &amp; Dealer Operations</p>
              </div>
            </div>

            <div className="mt-10 max-w-md">
              <h2 className="text-2xl font-bold leading-snug tracking-tight text-white sm:text-3xl">
                Unified Fleet, Customer &amp; Dealer Management
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-400">
                Sign in with your mobile number to view live device status, manage vehicle customer
                details, track dealer accounts, and sync fleet spreadsheets.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="flex items-start gap-3.5 rounded-xl border border-white/10 bg-white/[0.04] p-3.5"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-white">{feat.title}</div>
                      <div className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{feat.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="relative z-10 mt-8 flex items-center gap-2 border-t border-white/10 pt-5 text-xs text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>Protected by Firebase Phone Number Verification</span>
          </div>
        </aside>

        {/* Right Phone OTP Login Card */}
        <main className="relative flex flex-col items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
          <button
            type="button"
            onClick={onToggleDarkMode}
            title="Toggle Dark Mode"
            className="absolute top-5 right-5 rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-2xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-slate-900">
            {/* Step Progress Indicator */}
            <div className="mb-6 flex items-center gap-2 text-xs font-semibold">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                  step === 'phone'
                    ? 'bg-slate-900 text-white dark:bg-rose-600'
                    : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                }`}
              >
                {step === 'otp' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span>1</span>}
                <span>Mobile Number</span>
              </span>
              <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${
                  step === 'otp'
                    ? 'bg-slate-900 text-white dark:bg-rose-600'
                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                }`}
              >
                <span>2</span>
                <span>Verify OTP</span>
              </span>
            </div>

            {step === 'phone' ? (
              <div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                  <Phone className="h-5 w-5" />
                </div>
                <h2 className="mt-4 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Sign in with Mobile OTP
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Enter your mobile number below to receive a 6-digit one-time password via SMS.
                </p>

                {renderErrorAlert(error)}

                <form onSubmit={handlePhoneSubmit} className="mt-5 space-y-4">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Mobile Number
                    </label>
                    <div className="flex gap-2">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        aria-label="Country dial code"
                        className="w-32 shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-rose-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        autoFocus
                        value={phoneInput}
                        onChange={(e) => {
                          setPhoneInput(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="98765 43210"
                        className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold tracking-wide text-slate-900 outline-none focus:border-rose-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-950"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-rose-600 dark:hover:bg-rose-700"
                  >
                    {sending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Sending Verification Code...</span>
                      </>
                    ) : (
                      <>
                        <span>Send OTP Code</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    clearVerifier();
                    setStep('phone');
                    setConfirmation(null);
                    setError(null);
                    setInfoMsg('');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Change Mobile Number</span>
                </button>

                <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Enter 6-Digit OTP
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  We sent a verification SMS to{' '}
                  <strong className="font-mono-num text-slate-900 dark:text-white">{sentPhone}</strong>
                </p>

                {infoMsg && !error && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {renderErrorAlert(error)}

                <form onSubmit={handleOtpSubmit} className="mt-5 space-y-5">
                  <div>
                    <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Verification Code
                    </label>
                    <div className="grid grid-cols-6 gap-2">
                      {otpDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            otpInputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                          maxLength={6}
                          value={digit}
                          onChange={(e) => handleOtpChange(idx, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          onPaste={handleOtpPaste}
                          aria-label={`OTP digit ${idx + 1}`}
                          className="font-mono-num h-13 w-full rounded-xl border border-slate-200 bg-slate-50 text-center text-lg font-bold text-slate-900 outline-none focus:border-rose-500 focus:bg-white focus:ring-2 focus:ring-rose-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-950"
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={verifying || otpDigits.some((d) => !d)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-55 dark:bg-rose-600 dark:hover:bg-rose-700"
                  >
                    {verifying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Verifying Code...</span>
                      </>
                    ) : (
                      <>
                        <span>Verify &amp; Open Portal</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-between pt-1 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Did not receive SMS?</span>
                    {resendCooldown > 0 ? (
                      <span className="font-mono-num font-semibold text-slate-500 dark:text-slate-400">
                        Resend in {resendCooldown}s
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => void sendOtpToPhone(sentPhone)}
                        className="inline-flex items-center gap-1.5 font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50 dark:text-rose-400"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${sending ? 'animate-spin' : ''}`} />
                        <span>Resend OTP</span>
                      </button>
                    )}
                  </div>
                </form>
              </div>
            )}

            {/* Dedicated reCAPTCHA mount element kept cleanly inside card */}
            <div ref={recaptchaHostRef} className="mt-4 flex justify-center" />
          </div>
        </main>
      </div>
    </div>
  );
};
