import React from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import type { Profile } from '../types.ts';

interface PendingAccessViewProps {
  profile: Profile | null;
  emailFallback?: string | null;
  statusMessage?: string | null;
  onSignOut: () => void;
}

export const PendingAccessView: React.FC<PendingAccessViewProps> = ({
  profile,
  emailFallback,
  statusMessage,
  onSignOut,
}) => {
  const email = profile?.email || emailFallback || 'Signed-in account';
  const statusLabel =
    profile?.status === 'suspended' ? 'Account Suspended' : 'Pending CEO Authorization';

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-lg border border-zinc-800 bg-[#111114] p-8 sm:p-10">
        <div className="flex items-center gap-3 text-[#D4AF37] mb-6">
          <ShieldAlert className="h-6 w-6 shrink-0" />
          <span className="text-xs font-medium tracking-wider">{statusLabel}</span>
        </div>

        <h1 className="font-display text-2xl font-semibold text-zinc-50">
          Executive Approval Required
        </h1>
        <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
          {statusMessage ||
            'Your authentication succeeded, but this email address has not yet been authorized for InnoWear IEMS operations.'}
        </p>

        <div className="mt-6 border border-zinc-800 bg-[#09090B] p-4 text-xs space-y-2">
          <div className="flex items-center justify-between gap-4">
            <span className="text-zinc-500">Account Email</span>
            <span className="font-mono-tabular text-zinc-200 truncate">{email}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-zinc-500">Assigned Role</span>
            <span className="text-zinc-200 capitalize">{profile?.role || 'viewer'}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-zinc-500">Access Status</span>
            <span className="text-amber-400 capitalize">{profile?.status || 'pending'}</span>
          </div>
        </div>

        <p className="mt-6 text-xs text-zinc-500 leading-relaxed">
          Contact the InnoWear CEO to authorize this email address under Access & Team, or promote
          the account via the database administration console.
        </p>

        <button
          type="button"
          onClick={onSignOut}
          className="mt-8 min-h-[44px] w-full flex items-center justify-center gap-2 border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 hover:border-[#D4AF37] hover:text-[#F3E5AB] transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
};
