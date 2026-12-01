import React, { useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import {
  auth,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from '../lib/firebase.ts';
import {
  changeDashboardLock,
  resetDashboardLockAsAdmin,
  setDashboardUnlockToken,
  setupDashboardLock,
} from '../lib/api.ts';
import { FingerprintPanel } from './FingerprintPanel.tsx';

interface ChangePasswordModalProps {
  isOpen: boolean;
  isOwner: boolean;
  isOnline: boolean;
  lockStatus: {
    loading: boolean;
    configured: boolean;
    envManaged: boolean;
    fingerprintEnrolled?: boolean;
  };
  onClose: () => void;
  onPasscodeUpdated: (configured: boolean) => void;
  onFingerprintChanged?: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  isOwner,
  isOnline,
  lockStatus,
  onClose,
  onPasscodeUpdated,
  onFingerprintChanged,
}) => {
  const currentUser = auth.currentUser;
  const hasEmailPasswordProvider = Boolean(
    currentUser?.providerData?.some((p) => p.providerId === 'password')
  );

  const [tab, setTab] = useState<'lock' | 'fingerprint' | 'account'>(
    isOwner ? 'lock' : 'fingerprint'
  );
  const [showPasswords, setShowPasswords] = useState(false);

  // Dashboard lock passcode state
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [forgotCurrent, setForgotCurrent] = useState(false);

  // Account login password state
  const [currentAccountPwd, setCurrentAccountPwd] = useState('');
  const [newAccountPwd, setNewAccountPwd] = useState('');
  const [confirmAccountPwd, setConfirmAccountPwd] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!isOpen) {
    return null;
  }

  const activeTab = isOwner ? tab : 'fingerprint';

  const resetFormState = () => {
    setError(null);
    setSuccess(null);
    setCurrentPasscode('');
    setNewPasscode('');
    setConfirmPasscode('');
    setCurrentAccountPwd('');
    setNewAccountPwd('');
    setConfirmAccountPwd('');
  };

  const handleClose = () => {
    resetFormState();
    setForgotCurrent(false);
    onClose();
  };

  const handleLockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || saving) return;
    setError(null);
    setSuccess(null);

    if (newPasscode.length < 4) {
      setError('Passcode must be at least 4 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setError('Passcodes do not match.');
      return;
    }

    setSaving(true);
    try {
      if (!lockStatus.configured) {
        const res = await setupDashboardLock(newPasscode);
        setDashboardUnlockToken(res.unlockToken);
        onPasscodeUpdated(true);
        setSuccess('Management passcode created and dashboards unlocked.');
      } else if (forgotCurrent) {
        const res = await resetDashboardLockAsAdmin(newPasscode);
        setDashboardUnlockToken(res.unlockToken);
        onPasscodeUpdated(true);
        setForgotCurrent(false);
        setSuccess('Management passcode reset by Admin.');
      } else {
        const res = await changeDashboardLock(currentPasscode, newPasscode);
        setDashboardUnlockToken(res.unlockToken);
        onPasscodeUpdated(true);
        setSuccess('Management passcode changed.');
      }
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
    } catch (err: any) {
      setError(err?.message || 'Unable to save passcode.');
    } finally {
      setSaving(false);
    }
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || saving || !currentUser || !currentUser.email) return;
    setError(null);
    setSuccess(null);

    if (newAccountPwd.length < 6) {
      setError('Account password must be at least 6 characters.');
      return;
    }
    if (newAccountPwd !== confirmAccountPwd) {
      setError('New passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      const credential = EmailAuthProvider.credential(currentUser.email, currentAccountPwd);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, newAccountPwd);
      setCurrentAccountPwd('');
      setNewAccountPwd('');
      setConfirmAccountPwd('');
      setSuccess('Your Admin sign-in password has been updated.');
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setError('Current sign-in password is incorrect.');
      } else if (code === 'auth/weak-password') {
        setError('Choose a stronger password (at least 6 characters).');
      } else {
        setError(err?.message || 'Unable to update sign-in password.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="change-password-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="w-full max-w-md border border-zinc-800 bg-[#111114] p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex items-start gap-2.5">
            <KeyRound className="h-5 w-5 text-[#D4AF37] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-medium text-[#D4AF37]">
                {isOwner ? 'Admin Security' : 'Personal Security'}
              </p>
              <h2
                id="change-password-modal-title"
                className="font-display text-lg font-semibold text-zinc-50"
              >
                {isOwner ? 'Password & Fingerprint' : 'Fingerprint Unlock Setup'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close security settings dialog"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {isOwner && (
          <div
            className={`grid ${hasEmailPasswordProvider ? 'grid-cols-3' : 'grid-cols-2'} border border-zinc-800 bg-[#09090B] p-1 text-xs`}
          >
            <button
              type="button"
              onClick={() => {
                setTab('lock');
                setError(null);
                setSuccess(null);
              }}
              className={`py-2 font-medium transition-colors cursor-pointer ${
                activeTab === 'lock'
                  ? 'bg-[#D4AF37] text-[#09090B]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Passcode
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('fingerprint');
                setError(null);
                setSuccess(null);
              }}
              className={`py-2 font-medium transition-colors cursor-pointer ${
                activeTab === 'fingerprint'
                  ? 'bg-[#D4AF37] text-[#09090B]'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Fingerprint
            </button>
            {hasEmailPasswordProvider && (
              <button
                type="button"
                onClick={() => {
                  setTab('account');
                  setError(null);
                  setSuccess(null);
                }}
                className={`py-2 font-medium transition-colors cursor-pointer ${
                  activeTab === 'account'
                    ? 'bg-[#D4AF37] text-[#09090B]'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                Sign-In
              </button>
            )}
          </div>
        )}

        {!isOnline && (
          <div className="border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200">
            Reconnect to the internet to save security changes.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {success && (
          <div className="border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
            <Check className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {activeTab === 'lock' && isOwner ? (
          <form onSubmit={handleLockSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                <span>
                  {!lockStatus.configured
                    ? 'Set the management passcode for all non-cashier dashboards.'
                    : 'Protects all dashboards except Cashier POS.'}
                </span>
                {lockStatus.configured && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSuccess(null);
                      setCurrentPasscode('');
                      setForgotCurrent((prev) => !prev);
                    }}
                    className="text-[#D4AF37] font-medium hover:underline shrink-0 cursor-pointer"
                  >
                    {forgotCurrent ? 'Use Current' : 'Forgot current?'}
                  </button>
                )}
              </div>

              {lockStatus.configured && !forgotCurrent && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Current Passcode
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    disabled={!isOnline}
                    autoComplete="current-password"
                    value={currentPasscode}
                    onChange={(e) => setCurrentPasscode(e.target.value)}
                    placeholder="Enter current passcode"
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-zinc-300">
                    New Passcode
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasswords((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    {showPasswords ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        <span>Show</span>
                      </>
                    )}
                  </button>
                </div>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={4}
                  disabled={!isOnline}
                  autoComplete="new-password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Confirm New Passcode
                </label>
                <input
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={4}
                  disabled={!isOnline}
                  autoComplete="new-password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter new passcode"
                  className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="submit"
                  disabled={!isOnline || saving}
                  className="min-h-[42px] flex-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
                >
                  {saving
                    ? 'Saving...'
                    : !lockStatus.configured
                      ? 'Set Passcode'
                      : forgotCurrent
                        ? 'Reset Passcode'
                        : 'Change Passcode'}
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="min-h-[42px] border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </form>
        ) : activeTab === 'fingerprint' ? (
          <div className="space-y-4">
            <FingerprintPanel
              isOnline={isOnline}
              onChanged={() => {
                onPasscodeUpdated(lockStatus.configured);
                onFingerprintChanged?.();
              }}
            />
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[40px] w-full border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleAccountSubmit} className="space-y-4">
            <p className="text-xs text-zinc-400">
              Update the Email/Password sign-in credentials for your Admin account (
              {currentUser?.email}).
            </p>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Current Sign-In Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                disabled={!isOnline}
                autoComplete="current-password"
                value={currentAccountPwd}
                onChange={(e) => setCurrentAccountPwd(e.target.value)}
                placeholder="Enter current password"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                New Sign-In Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={6}
                disabled={!isOnline}
                autoComplete="new-password"
                value={newAccountPwd}
                onChange={(e) => setNewAccountPwd(e.target.value)}
                placeholder="Minimum 6 characters"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Confirm New Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={6}
                disabled={!isOnline}
                autoComplete="new-password"
                value={confirmAccountPwd}
                onChange={(e) => setConfirmAccountPwd(e.target.value)}
                placeholder="Re-enter new password"
                className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="submit"
                disabled={!isOnline || saving}
                className="min-h-[42px] flex-1 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Updating...' : 'Update Sign-In Password'}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[42px] border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-300 hover:text-zinc-100 cursor-pointer"
              >
                Close
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
