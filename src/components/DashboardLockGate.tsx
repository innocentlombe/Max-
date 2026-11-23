import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import {
  setDashboardUnlockToken,
  setupDashboardLock,
  verifyDashboardLock,
} from '../lib/api.ts';

interface DashboardLockGateProps {
  moduleLabel: string;
  moduleSubtitle: string;
  isOwner: boolean;
  isOnline: boolean;
  lockStatus: {
    loading: boolean;
    configured: boolean;
    envManaged: boolean;
  };
  onUnlocked: (configured: boolean) => void;
  onReturnToCashier: () => void;
}

export const DashboardLockGate: React.FC<DashboardLockGateProps> = ({
  moduleLabel,
  moduleSubtitle,
  isOwner,
  isOnline,
  lockStatus,
  onUnlocked,
  onReturnToCashier,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || submitting) return;
    setError(null);

    if (!password) {
      setError('Enter the dashboard lock password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await verifyDashboardLock(password);
      setDashboardUnlockToken(res.unlockToken);
      setPassword('');
      onUnlocked(true);
    } catch (err: any) {
      setError(err?.message || 'Incorrect password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !isOnline || submitting) return;
    setError(null);

    if (password.length < 4) {
      setError('Password must be at least 4 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await setupDashboardLock(password);
      setDashboardUnlockToken(res.unlockToken);
      setPassword('');
      setConfirmPassword('');
      onUnlocked(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to set dashboard lock password.');
    } finally {
      setSubmitting(false);
    }
  };

  if (lockStatus.loading) {
    return (
      <div className="max-w-md mx-auto mt-10 border border-zinc-800 bg-[#111114] p-6 space-y-3">
        <div className="flex items-center gap-2.5 text-zinc-200">
          <Lock className="h-4 w-4 text-[#D4AF37]" />
          <p className="text-sm font-medium">Checking dashboard lock status...</p>
        </div>
        <div className="h-1 w-full bg-zinc-800 overflow-hidden">
          <div className="h-full w-1/2 bg-[#D4AF37]" />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto mt-6 sm:mt-12 border border-zinc-800 bg-[#111114] p-6 sm:p-8 space-y-6">
      <div className="space-y-2 border-b border-zinc-800 pb-5">
        <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-medium">
          <Lock className="h-3.5 w-3.5" />
          <span>Protected Dashboard</span>
        </div>
        <h1 className="font-display text-xl sm:text-2xl font-semibold text-zinc-50">
          {moduleLabel}
        </h1>
        <p className="text-xs text-zinc-400">
          {moduleSubtitle}. Only the Cashier POS terminal is open without a lock password.
        </p>
      </div>

      {!isOnline ? (
        <div className="space-y-4">
          <div className="border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs text-amber-200">
            Offline mode active. Reconnect to verify your password and unlock {moduleLabel}.
          </div>
          <button
            type="button"
            onClick={onReturnToCashier}
            className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Return to Cashier POS</span>
          </button>
        </div>
      ) : !lockStatus.configured ? (
        isOwner ? (
          <form onSubmit={handleSetup} className="space-y-4">
            <div className="border border-[#D4AF37]/30 bg-[#09090B] px-3.5 py-3 text-xs text-zinc-300 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <span>
                First-time setup: Create a management password to protect all dashboards except
                the Cashier POS terminal.
              </span>
            </div>

            {error && (
              <div
                role="alert"
                className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="setup-lock-password"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                New Management Password
              </label>
              <div className="relative">
                <input
                  id="setup-lock-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] pl-3.5 pr-10 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-lock-confirm"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Confirm Password
              </label>
              <input
                id="setup-lock-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] flex-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving Password...' : 'Set Password & Unlock'}
              </button>
              <button
                type="button"
                onClick={onReturnToCashier}
                className="min-h-[42px] border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
              >
                Cashier POS
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="border border-zinc-800 bg-[#09090B] px-4 py-3 text-xs text-zinc-300 leading-relaxed">
              The CEO / Owner has not set the management lock password yet. Only the Cashier POS
              dashboard is accessible.
            </div>
            <button
              type="button"
              onClick={onReturnToCashier}
              className="min-h-[42px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return to Cashier POS</span>
            </button>
          </div>
        )
      ) : (
        <form onSubmit={handleVerify} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="unlock-dashboard-password"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Management Lock Password
            </label>
            <div className="relative">
              <input
                id="unlock-dashboard-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password to unlock"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] pl-3.5 pr-10 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] flex-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Verifying...' : 'Unlock Dashboards'}
            </button>
            <button
              type="button"
              onClick={onReturnToCashier}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Cashier POS</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
