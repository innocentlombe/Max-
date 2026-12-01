import React, { useEffect, useState } from 'react';
import { Clock, Eye, EyeOff, Lock, Mail, ShieldCheck, ShoppingBag } from 'lucide-react';
import {
  auth,
  getRedirectResult,
  googleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
} from '../lib/firebase.ts';
import {
  type AdminAuthResult,
  claimAdminPassword,
  fetchAdminAuthStatus,
  fetchPublicOperatingSchedule,
  loginAdminWithPassword,
} from '../lib/api.ts';
import { evaluateOperatingSchedule } from '../lib/operating-hours.ts';
import type { OperatingScheduleStatus } from '../types.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

const DESIGNATED_ADMIN_EMAIL = 'innowearfashioncollection.zy@gmail.com';

interface LoginViewProps {
  onOpenStorefront?: () => void;
  onAdminAuthenticated?: (res: AdminAuthResult) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onOpenStorefront,
  onAdminAuthenticated,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const [emblemError, setEmblemError] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{
    loaded: boolean;
    passwordConfigured: boolean;
    envManaged: boolean;
  }>({
    loaded: false,
    passwordConfigured: true,
    envManaged: false,
  });
  const [schedule, setSchedule] = useState<OperatingScheduleStatus>(() =>
    evaluateOperatingSchedule(null)
  );

  useEffect(() => {
    let active = true;
    getRedirectResult(auth).catch((err: any) => {
      if (active && err?.message) {
        setError(err.message);
      }
    });
    fetchPublicOperatingSchedule()
      .then((res) => {
        if (active) setSchedule(res);
      })
      .catch(() => {});
    fetchAdminAuthStatus()
      .then((res) => {
        if (active) {
          setAdminStatus({
            loaded: true,
            passwordConfigured: res.passwordConfigured,
            envManaged: res.envManaged,
          });
        }
      })
      .catch(() => {
        if (active) {
          setAdminStatus((prev) => ({ ...prev, loaded: true }));
        }
      });

    const timer = window.setInterval(() => {
      setSchedule((prev) =>
        evaluateOperatingSchedule({
          operatingLockEnabled: prev.lockEnabled,
          operatingOpenTime: prev.openTime,
          operatingCloseTime: prev.closeTime,
          operatingTimezone: prev.timezone,
        })
      );
    }, 30000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const isDesignatedAdminEmail =
    email.trim().toLowerCase() === DESIGNATED_ADMIN_EMAIL;
  const isFirstRunClaim =
    isDesignatedAdminEmail && adminStatus.loaded && !adminStatus.passwordConfigured;

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    const normalizedEmail = trimmedEmail.toLowerCase();

    if (!trimmedEmail || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    setLoading(true);
    try {
      if (normalizedEmail === DESIGNATED_ADMIN_EMAIL) {
        if (isFirstRunClaim) {
          if (password.length < 6) {
            setError('Admin password must be at least 6 characters.');
            return;
          }
          if (password !== confirmPassword) {
            setError('Passwords do not match. Re-enter your Admin password to activate.');
            return;
          }
          const result = await claimAdminPassword(trimmedEmail, password);
          setAdminStatus({ loaded: true, passwordConfigured: true, envManaged: false });
          onAdminAuthenticated?.(result);
          return;
        }

        try {
          const result = await loginAdminWithPassword(trimmedEmail, password);
          onAdminAuthenticated?.(result);
          return;
        } catch (adminErr: any) {
          if (adminErr?.needsClaim) {
            setAdminStatus({ loaded: true, passwordConfigured: false, envManaged: false });
            setError('Admin password is not activated yet. Confirm your password below to activate Admin access.');
            return;
          }
          throw adminErr;
        }
      }

      if (schedule.isClosedNow) {
        setError(
          `System is locked (${schedule.closeTime} – ${schedule.openTime} hrs). Only the designated Admin (${DESIGNATED_ADMIN_EMAIL}) can sign in during closing hours.`
        );
        return;
      }

      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          `Password sign-in for non-Admin staff is disabled here. Only the designated Admin (${DESIGNATED_ADMIN_EMAIL}) can sign in with password, or authorized staff may use Google Sign-In during open hours.`
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError(
          `Invalid email or password. Admin access is restricted exclusively to ${DESIGNATED_ADMIN_EMAIL}.`
        );
      } else if (code === 'auth/too-many-requests') {
        setError('Too many sign-in attempts. Wait a moment and try again.');
      } else {
        setError(err?.message || 'Unable to sign in. Check your credentials and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      if (err?.code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleAuthProvider);
          return;
        } catch (redirectErr: any) {
          setError(redirectErr?.message || 'Google sign-in redirect failed. Please try again.');
        }
      } else if (err?.code !== 'auth/popup-closed-by-user') {
        setError(err?.message || 'Google sign-in failed. Please try again.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial & Brand Panel */}
      <section className="preserve-dark relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden border-r border-zinc-800/80 bg-[#0D0D10]">
        {!imgError ? (
          <img
            src={
              schedule.isClosedNow
                ? '/src/assets/images/business_closed_black_gold_1795716595323.jpg'
                : '/src/assets/images/innowear_atelier_hero_1795380545010.jpg'
            }
            alt={
              schedule.isClosedNow
                ? 'InnoWear Fashion Collection black and gold closed backdrop'
                : 'InnoWear obsidian and gold tailored apparel studio'
            }
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#141418] via-[#09090B] to-[#1A160B]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-[#09090B]/40" />

        {schedule.isClosedNow ? (
          <div className="relative z-10 flex h-full flex-col justify-between p-10 xl:p-14">
            <div className="flex items-center gap-4">
              <div className="h-16 w-16 shrink-0 rounded-full overflow-hidden border-2 border-[#D4AF37] bg-[#141417]">
                {!emblemError ? (
                  <img
                    src="/innowear-emblem.jpg"
                    alt="InnoWear Fashion Collection emblem"
                    referrerPolicy="no-referrer"
                    onError={() => setEmblemError(true)}
                    className="h-full w-full object-cover scale-[1.48]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-xl font-bold text-[#D4AF37]">
                    IW
                  </div>
                )}
              </div>
              <div>
                <p className="font-display text-2xl font-bold tracking-[0.2em] text-[#F3E5AB]">
                  INNOWEAR
                </p>
                <p className="font-display text-xs font-semibold tracking-[0.34em] text-[#D4AF37]">
                  FASHION COLLECTION
                </p>
                <p className="mt-1 text-[10px] tracking-[0.2em] text-zinc-400">
                  INTEGRATED ENTERPRISE MANAGEMENT SYSTEM
                </p>
              </div>
            </div>

            <div className="my-auto max-w-xl border border-[#D4AF37]/40 bg-[#0B0B0E]/85 p-8 space-y-5">
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-[#D4AF37]/60" />
                <span className="font-display text-xs font-bold tracking-[0.28em] text-[#D4AF37] uppercase whitespace-nowrap">
                  BUSINESS CLOSED
                </span>
                <div className="h-px flex-1 bg-[#D4AF37]/60" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-3xl xl:text-4xl font-semibold tracking-tight text-zinc-50 [text-wrap:balance]">
                  Thank You for Today!
                </h1>
                <p className="text-base text-zinc-300 leading-relaxed">
                  Today&apos;s business operations have officially come to an end.
                </p>
              </div>

              <div className="space-y-1 pt-1">
                <p className="font-display text-xl font-semibold text-[#D4AF37]">
                  See You Tomorrow
                </p>
                <p className="text-sm italic text-[#F3E5AB]/90">
                  Together We Grow, Together We Shine.
                </p>
              </div>

              <div className="border-t border-[#D4AF37]/25 pt-4 space-y-1">
                <p className="font-mono-tabular text-[11px] font-semibold tracking-[0.16em] text-[#D4AF37]">
                  SYSTEM SECURED • DATA SAVED • SESSION CLOSED
                </p>
                <p className="text-xs text-zinc-400">
                  © 2026 InnoWear Fashion Collection
                </p>
              </div>
            </div>

            <div className="border-t border-zinc-800/90 pt-5 flex items-center justify-between gap-4 text-xs text-zinc-400">
              <span>
                Closed Hours: {schedule.closeTime} – {schedule.openTime} hrs · Online Store Open 24/7
              </span>
              {onOpenStorefront ? (
                <button
                  type="button"
                  onClick={onOpenStorefront}
                  className="inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  <span>Buy Online Now (24/7)</span>
                </button>
              ) : (
                <span className="text-[#F3E5AB]">Admin access remains open on the right</span>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="relative z-10 p-10 xl:p-14">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center border border-[#D4AF37]/50 bg-[#111114]/90 text-[#D4AF37] font-display text-lg font-semibold">
                  IW
                </div>
                <div>
                  <p className="font-display text-lg font-semibold tracking-tight text-zinc-50">
                    InnoWear IEMS
                  </p>
                  <p className="text-xs text-zinc-400">
                    Integrated Enterprise Management System · Lusaka, Zambia
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 p-10 xl:p-14 max-w-2xl">
              <p className="text-xs font-medium tracking-wider text-[#D4AF37] mb-3">
                InnoWear IEMS · Live Control Centre
              </p>
              <h1 className="font-display text-3xl xl:text-4xl font-semibold tracking-tight text-zinc-50 leading-tight [text-wrap:balance]">
                Centralised operations and financial governance for InnoWear.
              </h1>
              <p className="mt-4 text-sm xl:text-base text-zinc-300 leading-relaxed max-w-xl">
                Protected sign-in, strict Owner role verification, ZMW currency configuration, and
                PostgreSQL business records designed across desktop, Android, and iPhone.
              </p>

              <div className="mt-8 grid grid-cols-3 gap-6 border-t border-zinc-800/90 pt-6 text-xs">
                <div>
                  <p className="text-zinc-400">Primary Currency</p>
                  <p className="mt-1 font-mono-tabular text-sm font-medium text-zinc-100">
                    ZMW (K) · Kwacha
                  </p>
                </div>
                <div>
                  <p className="text-zinc-400">Access Policy</p>
                  <p className="mt-1 text-sm font-medium text-zinc-100">
                    Owner Verified Only
                  </p>
                </div>
                <div>
                  <p className="text-zinc-400">Cloud Persistence</p>
                  <p className="mt-1 text-sm font-medium text-zinc-100">
                    PostgreSQL + Caching
                  </p>
                </div>
              </div>

              {onOpenStorefront && (
                <div className="mt-8 pt-6 border-t border-zinc-800/90 flex items-center justify-between gap-4">
                  <span className="text-xs text-zinc-400">
                    Public Online Storefront · Open 24/7
                  </span>
                  <button
                    type="button"
                    onClick={onOpenStorefront}
                    className="min-h-[40px] inline-flex items-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>InnoWear Fashion Collection</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Right Authentication Console */}
      <main className="lg:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 xl:px-16 bg-[#09090B]">
        <div className="mx-auto w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center border border-[#D4AF37]/50 bg-[#111114] text-[#D4AF37] font-display text-base font-semibold">
              IW
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-zinc-50">InnoWear IEMS</p>
              <p className="text-xs text-zinc-400">Executive Control Centre</p>
            </div>
          </div>

          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
                CEO & Staff Sign In
              </h2>
              <p className="mt-2 text-sm text-zinc-400">
                Enter your authorized credentials to open the InnoWear control centre.
              </p>
            </div>
            <ThemeToggle variant="compact" />
          </div>

          {schedule.isClosedNow && (
            <div className="preserve-dark relative mb-5 overflow-hidden border border-[#D4AF37]/45 bg-[#0B0B0E] p-5 text-center lg:hidden">
              {!imgError && (
                <img
                  src="/src/assets/images/business_closed_black_gold_1795716595323.jpg"
                  alt="InnoWear black and gold evening backdrop"
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-40"
                />
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#09090B]/85 via-[#09090B]/70 to-[#09090B]/95" />
              <div className="relative z-10 space-y-2.5">
                <div className="mx-auto h-14 w-14 rounded-full overflow-hidden border border-[#D4AF37] bg-[#141417]">
                  {!emblemError ? (
                    <img
                      src="/innowear-emblem.jpg"
                      alt="InnoWear Fashion Collection emblem"
                      referrerPolicy="no-referrer"
                      onError={() => setEmblemError(true)}
                      className="h-full w-full object-cover scale-[1.48]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-sm font-bold text-[#D4AF37]">
                      IW
                    </div>
                  )}
                </div>
                <div>
                  <p className="font-display text-lg font-bold tracking-[0.2em] text-[#F3E5AB]">
                    INNOWEAR
                  </p>
                  <p className="text-[10px] font-semibold tracking-[0.3em] text-[#D4AF37]">
                    FASHION COLLECTION
                  </p>
                  <p className="text-[9px] tracking-[0.16em] text-zinc-400">
                    INTEGRATED ENTERPRISE MANAGEMENT SYSTEM
                  </p>
                </div>
                <p className="border-y border-[#D4AF37]/30 py-1 text-[11px] font-bold tracking-[0.24em] text-[#D4AF37]">
                  BUSINESS CLOSED
                </p>
                <p className="font-display text-base font-semibold text-zinc-50">
                  Thank You for Today!
                </p>
                <p className="text-xs text-zinc-300">
                  Today&apos;s business operations have officially come to an end.
                </p>
                <p className="text-xs font-semibold text-[#D4AF37]">
                  See You Tomorrow · <span className="italic text-[#F3E5AB]">Together We Grow, Together We Shine.</span>
                </p>
                <p className="font-mono-tabular text-[9px] tracking-[0.14em] text-[#D4AF37]/90 pt-1">
                  SYSTEM SECURED • DATA SAVED • SESSION CLOSED
                </p>
                <p className="text-[10px] text-zinc-400">
                  © 2026 InnoWear Fashion Collection
                </p>
                {onOpenStorefront && (
                  <button
                    type="button"
                    onClick={onOpenStorefront}
                    className="mt-2 min-h-[40px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-3 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer"
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Buy Online Now (Open 24/7)</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {schedule.lockEnabled && (
            <div
              className={`mb-6 border px-3.5 py-2.5 flex items-start gap-2.5 text-xs ${
                schedule.isClosedNow
                  ? 'border-[#D4AF37]/50 bg-[#D4AF37]/10 text-[#F3E5AB]'
                  : 'border-zinc-800 bg-[#111114] text-zinc-300'
              }`}
            >
              {schedule.isClosedNow ? (
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#D4AF37] mt-0.5" />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0 text-emerald-400 mt-0.5" />
              )}
              <div className="leading-relaxed">
                {schedule.isClosedNow ? (
                  <>
                    <span className="font-semibold">
                      System Locked ({schedule.closeTime} – {schedule.openTime} hrs)
                    </span>
                    <span className="text-zinc-300">
                      {' '}
                      · Currently {schedule.currentLocalTime} hrs ({schedule.timezone}). Staff
                      access is paused until {schedule.openTime} hrs — Admin (Owner) can sign in
                      directly below.
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-medium text-emerald-400">System Open</span>
                    <span className="text-zinc-400">
                      {' '}
                      · Fixed hours {schedule.openTime} – {schedule.closeTime} hrs (
                      {schedule.currentLocalTime} {schedule.timezone}). Locks at{' '}
                      {schedule.closeTime} hrs.
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-6 border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading || googleLoading}
            className="min-h-[44px] w-full flex items-center justify-center gap-2.5 bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#09090B"
                d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
              />
              <path
                fill="#09090B"
                d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
              />
              <path
                fill="#09090B"
                d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.8z"
              />
              <path
                fill="#09090B"
                d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
              />
            </svg>
            <span>
              {googleLoading ? 'Connecting...' : 'One-Tap Sign In with Google (Admin & Staff)'}
            </span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-zinc-800" />
            <span className="text-xs text-zinc-500">or sign in with email</span>
            <div className="h-px flex-1 bg-zinc-800" />
          </div>

          <form onSubmit={handleEmailSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="email"
                className="block text-xs font-medium text-zinc-300 mb-2"
              >
                Authorized Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="min-h-[44px] w-full border border-zinc-800 bg-[#111114] pl-10 pr-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="password"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  className="text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="min-h-[44px] w-full border border-zinc-800 bg-[#111114] pl-10 pr-11 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-zinc-400 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#D4AF37]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isFirstRunClaim && (
              <div className="border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#F3E5AB] space-y-2">
                <p className="font-semibold">
                  First-Run Admin Activation ({DESIGNATED_ADMIN_EMAIL})
                </p>
                <p className="text-zinc-300 leading-relaxed">
                  Enter and confirm your Admin password once to permanently lock Admin access to
                  this account.
                </p>
                <div>
                  <label
                    htmlFor="confirm-admin-password"
                    className="block text-xs font-medium text-zinc-200 mb-1.5"
                  >
                    Confirm Admin Password
                  </label>
                  <input
                    id="confirm-admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter Admin password"
                    className="min-h-[44px] w-full border border-zinc-700 bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[#D4AF37] focus:outline-none transition-colors"
                  />
                </div>
              </div>
            )}

            {showForgotHelp && (
              <div className="border border-[#D4AF37]/40 bg-[#111114] px-4 py-3 text-xs text-zinc-300 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-[#F3E5AB]">Only Admin Can Change Password</p>
                <p>
                  Self-service password resets are disabled. Admin access belongs solely to{' '}
                  <strong className="text-zinc-100">{DESIGNATED_ADMIN_EMAIL}</strong>.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="min-h-[44px] w-full border border-zinc-700 bg-[#111114] px-4 py-2.5 text-sm font-medium text-zinc-100 hover:border-[#D4AF37]/60 hover:bg-[#16161B] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading
                ? 'Verifying Credentials...'
                : isFirstRunClaim
                  ? 'Set & Activate Admin Password'
                  : 'Sign In with Email'}
            </button>
          </form>

          <div className="mt-8 border-t border-zinc-800/80 pt-5 space-y-4">
            {onOpenStorefront && (
              <button
                type="button"
                onClick={onOpenStorefront}
                className="min-h-[44px] w-full flex items-center justify-center gap-2 border border-[#D4AF37]/60 bg-[#D4AF37]/12 px-4 py-2.5 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37] hover:text-[#09090B] transition-colors cursor-pointer"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>
                  {schedule.isClosedNow
                    ? 'InnoWear Fashion Collection · Buy Online (Open 24/7)'
                    : 'InnoWear Fashion Collection · Open Online Store'}
                </span>
              </button>
            )}
            <div className="flex items-start gap-2.5 text-xs text-zinc-400">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#D4AF37] mt-0.5" />
              <p className="leading-relaxed">
                Public registration is disabled. Operating hours (20:00 – 06:00 hrs) are
                permanently locked, and Admin access is strictly bound to{' '}
                <span className="text-zinc-200">{DESIGNATED_ADMIN_EMAIL}</span>.
              </p>
            </div>
            <PWAInstallButton variant="full" />
          </div>
        </div>
      </main>
    </div>
  );
};
