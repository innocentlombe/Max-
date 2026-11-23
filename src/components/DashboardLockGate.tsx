import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  changeDashboardLock,
  checkBiometricSupport,
  registerFingerprintPasskey,
  requestDashboardLockReset,
  resetDashboardLockAsAdmin,
  setDashboardUnlockToken,
  setupDashboardLock,
  unlockWithFingerprint,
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
    fingerprintEnrolled?: boolean;
  };
  onUnlocked: (configured: boolean) => void;
  onFingerprintEnrolled?: () => void;
  onReturnToCashier: () => void;
}

export const DashboardLockGate: React.FC<DashboardLockGateProps> = ({
  moduleLabel,
  moduleSubtitle,
  isOwner,
  isOnline,
  lockStatus,
  onUnlocked,
  onFingerprintEnrolled,
  onReturnToCashier,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fingerprintBusy, setFingerprintBusy] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(true);
  const [iframeBlocked, setIframeBlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [forgotMode, setForgotMode] = useState(false);
  const [changeMode, setChangeMode] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [resetNote, setResetNote] = useState('');
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  useEffect(() => {
    checkBiometricSupport().then((info) => {
      setBiometricSupported(info.supported);
    });
  }, []);

  const handleFingerprintUnlock = async () => {
    if (!isOnline || fingerprintBusy || submitting) return;
    setError(null);
    setIframeBlocked(false);
    setFingerprintBusy(true);
    try {
      const res = await unlockWithFingerprint();
      setDashboardUnlockToken(res.unlockToken);
      onUnlocked(true);
    } catch (err: any) {
      setError(err?.message || 'Fingerprint verification failed.');
      if (err?.isIframeBlocked) {
        setIframeBlocked(true);
      }
    } finally {
      setFingerprintBusy(false);
    }
  };

  const handleAdminRegisterFingerprint = async () => {
    if (!isOwner || !isOnline || fingerprintBusy || submitting) return;
    setError(null);
    setIframeBlocked(false);
    setFingerprintBusy(true);
    try {
      const res = await registerFingerprintPasskey('Admin Device');
      setDashboardUnlockToken(res.unlockToken);
      onFingerprintEnrolled?.();
      onUnlocked(lockStatus.configured);
    } catch (err: any) {
      setError(err?.message || 'Unable to register fingerprint.');
      if (err?.isIframeBlocked) {
        setIframeBlocked(true);
      }
    } finally {
      setFingerprintBusy(false);
    }
  };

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

  const handleAdminReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !isOnline || submitting) return;
    setError(null);

    if (password.length < 4) {
      setError('New password must be at least 4 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetDashboardLockAsAdmin(password);
      setDashboardUnlockToken(res.unlockToken);
      setPassword('');
      setConfirmPassword('');
      setForgotMode(false);
      onUnlocked(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to reset dashboard lock password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || submitting) return;
    setError(null);
    setResetNotice(null);
    setSubmitting(true);
    try {
      const res = await requestDashboardLockReset(resetNote.trim());
      setResetNote('');
      setResetNotice(res.message);
    } catch (err: any) {
      setError(err?.message || 'Unable to notify Admin right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !isOnline || submitting) return;
    setError(null);

    if (password.length < 4) {
      setError('New password must be at least 4 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await changeDashboardLock(currentPassword, password);
      setDashboardUnlockToken(res.unlockToken);
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      setChangeMode(false);
      onUnlocked(true);
    } catch (err: any) {
      setError(err?.message || 'Unable to change dashboard lock password.');
    } finally {
      setSubmitting(false);
    }
  };

  const openForgotMode = () => {
    setError(null);
    setResetNotice(null);
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setChangeMode(false);
    setForgotMode(true);
  };

  const openChangeMode = () => {
    setError(null);
    setResetNotice(null);
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setForgotMode(false);
    setChangeMode(true);
  };

  const exitForgotMode = () => {
    setError(null);
    setResetNotice(null);
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setForgotMode(false);
    setChangeMode(false);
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
              The Admin (CEO / Owner) has not set the management lock password yet. Only the
              Cashier POS dashboard is accessible.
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
      ) : forgotMode ? (
        isOwner ? (
          <form onSubmit={handleAdminReset} className="space-y-4">
            <div className="border border-[#D4AF37]/30 bg-[#09090B] px-3.5 py-3 text-xs text-zinc-300 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <span>
                Admin Password Setup & Recovery: Verified Owner account confirmed. Set your own
                management password below.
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
                htmlFor="admin-reset-password"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                New Management Password
              </label>
              <div className="relative">
                <input
                  id="admin-reset-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoFocus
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
                htmlFor="admin-reset-confirm"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Confirm New Password
              </label>
              <input
                id="admin-reset-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] flex-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save Password & Unlock'}
              </button>
              <button
                type="button"
                onClick={exitForgotMode}
                className="min-h-[42px] border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
              >
                Back
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="border border-amber-500/40 bg-amber-950/20 px-4 py-3.5 text-xs text-amber-100 flex items-start gap-2.5 leading-relaxed">
              <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-200">Only Admin Can Change Password</p>
                <p className="mt-1 text-zinc-300">
                  Staff accounts cannot reset or change the management lock password. Ask the
                  InnoWear Admin (CEO / Owner) to change it or unlock this screen.
                </p>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
              >
                {error}
              </div>
            )}

            {resetNotice ? (
              <div className="border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-3 text-xs text-emerald-200 flex items-start gap-2">
                <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{resetNotice}</span>
              </div>
            ) : (
              <form onSubmit={handleRequestReset} className="space-y-3">
                <div>
                  <label
                    htmlFor="reset-request-note"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Note for Admin (optional)
                  </label>
                  <input
                    id="reset-request-note"
                    type="text"
                    maxLength={120}
                    value={resetNote}
                    onChange={(e) => setResetNote(e.target.value)}
                    placeholder="e.g. Need access for stock check"
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[40px] w-full border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Sending Notice...' : 'Notify Admin for Password Reset'}
                </button>
              </form>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={exitForgotMode}
                className="min-h-[40px] flex-1 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
              >
                Back to Unlock
              </button>
              <button
                type="button"
                onClick={onReturnToCashier}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Cashier POS</span>
              </button>
            </div>
          </div>
        )
      ) : changeMode && isOwner ? (
          <form onSubmit={handleAdminChange} className="space-y-4">
            <div className="border border-[#D4AF37]/30 bg-[#09090B] px-3.5 py-3 text-xs text-zinc-300 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <span>
                Admin Password Change: Enter your current passcode and choose a new passcode.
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
                htmlFor="gate-change-current"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Current Management Password
              </label>
              <input
                id="gate-change-current"
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="gate-change-new"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                New Management Password
              </label>
              <div className="relative">
                <input
                  id="gate-change-new"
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
                htmlFor="gate-change-confirm"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Confirm New Password
              </label>
              <input
                id="gate-change-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={4}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] flex-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Changing...' : 'Change Password & Unlock'}
              </button>
              <button
                type="button"
                onClick={exitForgotMode}
                className="min-h-[42px] border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
              >
                Back
              </button>
            </div>
          </form>
      ) : (
        <form onSubmit={handleVerify} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200 space-y-2"
            >
              <p>{error}</p>
              {iframeBlocked && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#F3E5AB] underline"
                >
                  <span>Open App in New Browser Tab</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {lockStatus.fingerprintEnrolled && biometricSupported && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleFingerprintUnlock}
                disabled={fingerprintBusy || submitting}
                className="min-h-[46px] w-full inline-flex items-center justify-center gap-2.5 border border-[#D4AF37]/70 bg-[#D4AF37]/12 px-4 py-2.5 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
              >
                <Fingerprint className="h-4 w-4 text-[#D4AF37]" />
                <span>
                  {fingerprintBusy ? 'Scanning Fingerprint...' : 'Unlock with Fingerprint'}
                </span>
              </button>
              <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                <span className="h-px flex-1 bg-zinc-800" />
                <span>or enter password</span>
                <span className="h-px flex-1 bg-zinc-800" />
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="unlock-dashboard-password"
                className="block text-xs font-medium text-zinc-300"
              >
                Management Lock Password
              </label>
              <div className="flex items-center gap-3">
                {isOwner && (
                  <button
                    type="button"
                    onClick={openChangeMode}
                    className="text-xs font-medium text-zinc-300 hover:text-[#F3E5AB] hover:underline cursor-pointer"
                  >
                    Change password
                  </button>
                )}
                <button
                  type="button"
                  onClick={openForgotMode}
                  className="text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
            </div>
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
              disabled={submitting || fingerprintBusy}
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

          {isOwner && (
            <div className="border-t border-zinc-800/80 pt-4 space-y-2">
              {biometricSupported && !lockStatus.fingerprintEnrolled && (
                <button
                  type="button"
                  onClick={handleAdminRegisterFingerprint}
                  disabled={fingerprintBusy || submitting}
                  className="min-h-[40px] w-full inline-flex items-center justify-center gap-2 border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-semibold text-zinc-100 hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer"
                >
                  <Fingerprint className="h-4 w-4 text-[#D4AF37]" />
                  <span>
                    {fingerprintBusy
                      ? 'Scanning Fingerprint...'
                      : 'Register Fingerprint (Admin)'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={openForgotMode}
                className="min-h-[38px] w-full border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 cursor-pointer"
              >
                Admin: Set or Reset Your Own Password
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
