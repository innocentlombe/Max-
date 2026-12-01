import React from 'react';
import { Lock, LogOut, ShieldAlert, ShoppingBag } from 'lucide-react';
import type { Profile } from '../types.ts';
import { getRoleDisplayLabel } from '../lib/roles.ts';

interface PendingAccessViewProps {
  profile: Profile | null;
  emailFallback?: string | null;
  statusMessage?: string | null;
  onOpenStorefront?: () => void;
  onSignOut: () => void;
}

export const PendingAccessView: React.FC<PendingAccessViewProps> = ({
  profile,
  emailFallback,
  statusMessage,
  onOpenStorefront,
  onSignOut,
}) => {
  const email = profile?.email || emailFallback || 'Signed-in account';
  const isLocked = profile?.status === 'locked';
  const isSuspended = profile?.status === 'suspended';

  const statusLabel = isLocked
    ? 'Account Locked · Security Hold'
    : isSuspended
      ? 'Account Suspended'
      : 'Pending CEO Authorization';

  const heading = isLocked
    ? 'Security Lock Active'
    : isSuspended
      ? 'Account Access Suspended'
      : 'Executive Approval Required';

  const defaultMessage = isLocked
    ? profile?.lockedReason ||
      'This employee account was automatically locked following suspicious authentication or access activity.'
    : isSuspended
      ? 'Your employee account has been suspended by the InnoWear CEO.'
      : 'Your authentication succeeded, but this email address has not yet been authorized for InnoWear IEMS staff operations.';

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-lg border border-zinc-800 bg-[#111114] p-8 sm:p-10">
        <div
          className={`flex items-center gap-3 mb-6 ${
            isLocked ? 'text-red-400' : 'text-[#D4AF37]'
          }`}
        >
          {isLocked ? (
            <Lock className="h-6 w-6 shrink-0" />
          ) : (
            <ShieldAlert className="h-6 w-6 shrink-0" />
          )}
          <span className="text-xs font-medium tracking-wider">{statusLabel}</span>
        </div>

        <h1 className="font-display text-2xl font-semibold text-zinc-50">{heading}</h1>
        <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
          {statusMessage || defaultMessage}
        </p>

        <div className="mt-6 border border-zinc-800 bg-[#09090B] p-4 text-xs space-y-2">
          <div className="flex items-center justify-between gap-4">
            <span className="text-zinc-500">Account Email</span>
            <span className="font-mono-tabular text-zinc-200 truncate">{email}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-zinc-500">Assigned Role</span>
            <span className="text-zinc-200">
              {getRoleDisplayLabel(profile?.role || 'auditor')}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-zinc-500">Access Status</span>
            <span
              className={`capitalize font-medium ${
                isLocked ? 'text-red-400' : 'text-amber-400'
              }`}
            >
              {profile?.status || 'pending'}
            </span>
          </div>
          {isLocked && profile?.lockedUntil && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-zinc-500">Scheduled Auto-Unlock</span>
              <span className="font-mono-tabular text-zinc-200">
                {new Date(profile.lockedUntil).toLocaleString()}
              </span>
            </div>
          )}
        </div>

        <p className="mt-6 text-xs text-zinc-500 leading-relaxed">
          {isLocked
            ? 'Contact the InnoWear CEO to review the security incident and unlock your employee account under Security Center. You can still browse the Online Storefront.'
            : 'Ask the InnoWear CEO to authorize this individual account under Employee Management (General Manager, Accountant, Salesperson, Storekeeper, Customer Support, or Auditor). You can still shop in the Online Storefront 24/7.'}
        </p>

        <div className="mt-8 space-y-3">
          {onOpenStorefront && (
            <button
              type="button"
              onClick={onOpenStorefront}
              className="min-h-[44px] w-full flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>Shop &amp; Buy Online (Open 24/7)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] w-full flex items-center justify-center gap-2 border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:border-[#D4AF37] hover:text-[#F3E5AB] transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
};
