import React from 'react';
import { BellRing, X } from 'lucide-react';
import type { DepartmentId, PushNotificationItem } from '../types.ts';

interface LivePushToastProps {
  toast: PushNotificationItem | null;
  onDismiss: () => void;
  onOpen: (dept: DepartmentId) => void;
}

export const LivePushToast: React.FC<LivePushToastProps> = ({
  toast,
  onDismiss,
  onOpen,
}) => {
  if (!toast) return null;

  const accentBorder =
    toast.severity === 'critical'
      ? 'border-red-500/60'
      : toast.severity === 'warning'
        ? 'border-amber-500/60'
        : toast.severity === 'success'
          ? 'border-emerald-500/60'
          : 'border-[#D4AF37]/60';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm border ${accentBorder} bg-[#111114] p-4 shadow-2xl`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <BellRing className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F3E5AB] truncate">
              {toast.title}
            </p>
            <p className="mt-1 text-xs text-zinc-200">{toast.body}</p>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onOpen((toast.targetDepartment as DepartmentId) || 'notifications');
                  onDismiss();
                }}
                className="text-[11px] font-medium text-[#D4AF37] hover:underline cursor-pointer"
              >
                View Details
              </button>
              <span className="text-[10px] text-zinc-500">
                {new Date(toast.createdAt).toLocaleTimeString()}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
