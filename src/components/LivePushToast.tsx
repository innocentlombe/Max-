import React from 'react';
import { AlertTriangle, BellRing, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import type { DepartmentId, PushNotificationItem } from '../types.ts';

interface LivePushToastProps {
  toasts: PushNotificationItem[];
  onDismiss: (id?: number) => void;
  onDismissAll: () => void;
  onOpen: (dept: DepartmentId, notificationId: number) => void;
}

export const LivePushToast: React.FC<LivePushToastProps> = ({
  toasts,
  onDismiss,
  onDismissAll,
  onOpen,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Live notifications"
      className="pointer-events-none fixed top-20 right-4 sm:right-6 z-50 flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm"
    >
      {toasts.length > 1 && (
        <div className="pointer-events-auto flex items-center justify-between px-3 py-1.5 border border-zinc-800 bg-[#0D0D10]/95 backdrop-blur text-[11px] text-zinc-400 shadow-lg">
          <span>{toasts.length} new notifications</span>
          <button
            type="button"
            onClick={onDismissAll}
            className="text-[#F3E5AB] hover:underline font-medium cursor-pointer"
          >
            Clear all
          </button>
        </div>
      )}

      {toasts.map((toast) => {
        const accentBorder =
          toast.severity === 'critical'
            ? 'border-red-500/60'
            : toast.severity === 'warning'
              ? 'border-amber-500/60'
              : toast.severity === 'success'
                ? 'border-emerald-500/60'
                : 'border-[#D4AF37]/60';

        const Icon =
          toast.severity === 'critical'
            ? ShieldAlert
            : toast.severity === 'warning'
              ? AlertTriangle
              : toast.severity === 'success'
                ? CheckCircle2
                : BellRing;

        const iconColor =
          toast.severity === 'critical'
            ? 'text-red-400'
            : toast.severity === 'warning'
              ? 'text-amber-400'
              : toast.severity === 'success'
                ? 'text-emerald-400'
                : 'text-[#D4AF37]';

        return (
          <div
            key={toast.id}
            role="status"
            aria-live={toast.severity === 'critical' ? 'assertive' : 'polite'}
            className={`pointer-events-auto animate-popup-in border ${accentBorder} bg-[#111114]/98 backdrop-blur-md p-4 shadow-2xl shadow-black/60`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <Icon className={`h-4 w-4 ${iconColor} shrink-0 mt-0.5`} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold text-[#F3E5AB] truncate">
                      {toast.title}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-zinc-200 leading-relaxed">
                    {toast.body}
                  </p>
                  <div className="mt-2.5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onOpen(
                          (toast.targetDepartment as DepartmentId) || 'notifications',
                          toast.id
                        );
                        onDismiss(toast.id);
                      }}
                      className="text-[11px] font-semibold text-[#D4AF37] hover:underline cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismiss(toast.id)}
                      className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      Dismiss
                    </button>
                    <span className="ml-auto text-[10px] font-mono-tabular text-zinc-500">
                      {new Date(toast.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
