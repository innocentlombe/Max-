import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import {
  auth,
  googleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
} from '../lib/firebase.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export const LoginView: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both your executive email address and password.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/password sign-in is not yet enabled in your Firebase Authentication console. Enable it in Firebase Console or use Google Sign-In below.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setError('Invalid email or password. Access is restricted to authorized InnoWear accounts.');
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
      if (err?.code !== 'auth/popup-closed-by-user') {
        setError(err?.message || 'Google sign-in failed. Please try again.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial & Brand Panel */}
      <section className="relative hidden lg:flex lg:col-span-7 flex-col justify-between overflow-hidden border-r border-zinc-800/80 bg-[#0D0D10]">
        {!imgError ? (
          <img
            src="/src/assets/images/innowear_atelier_hero_1795380545010.jpg"
            alt="InnoWear obsidian and gold tailored apparel studio"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#141418] via-[#09090B] to-[#1A160B]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-[#09090B]/35" />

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
        </div>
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

          <div className="mb-8">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-50">
              CEO & Staff Sign In
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Enter your authorized credentials to open the InnoWear control centre.
            </p>
          </div>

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
            <span>{googleLoading ? 'Connecting...' : 'Sign In with Google'}</span>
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

            {showForgotHelp && (
              <div className="border border-[#D4AF37]/40 bg-[#111114] px-4 py-3 text-xs text-zinc-300 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-[#F3E5AB]">Only Admin Can Change Password</p>
                <p>
                  Self-service password resets are disabled. Ask the InnoWear Admin (CEO / Owner)
                  to update your password, or use <strong>Sign In with Google</strong> above if
                  your email is authorized.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="min-h-[44px] w-full border border-zinc-700 bg-[#111114] px-4 py-2.5 text-sm font-medium text-zinc-100 hover:border-[#D4AF37]/60 hover:bg-[#16161B] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? 'Verifying Credentials...' : 'Sign In with Email'}
            </button>
          </form>

          <div className="mt-8 border-t border-zinc-800/80 pt-5 space-y-4">
            <div className="flex items-start gap-2.5 text-xs text-zinc-400">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#D4AF37] mt-0.5" />
              <p className="leading-relaxed">
                Public account registration is disabled. Owner and staff permissions are enforced by
                server-side role policies and cannot be self-assigned.
              </p>
            </div>
            <PWAInstallButton variant="full" />
          </div>
        </div>
      </main>
    </div>
  );
};
