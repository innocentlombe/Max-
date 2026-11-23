import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, CheckCheck, ExternalLink, X } from 'lucide-react';
import type { DepartmentId, PushNotificationItem } from '../types.ts';

interface NotificationBellPopoverProps {
  isOnline: boolean;
  supported: boolean;
  inIframe: boolean;
  isCurrentDeviceSubscribed: boolean;
  unreadCount: number;
  notifications: PushNotificationItem[];
  subscribing: boolean;
  sendingTest: boolean;
  error: string | null;
  notice: string | null;
  onEnablePush: () => Promise<boolean>;
  onSendTest: () => Promise<void>;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onOpenCenter: (dept?: DepartmentId) => void;
}

export const NotificationBellPopover: React.FC<NotificationBellPopoverProps> = ({
  isOnline,
  supported,
  inIframe,
  isCurrentDeviceSubscribed,
  unreadCount,
  notifications,
  subscribing,
  sendingTest,
  error,
  notice,
  onEnablePush,
  onSendTest,
  onMarkRead,
  onMarkAllRead,
  onOpenCenter,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative min-h-[38px] min-w-[38px] inline-flex items-center justify-center border border-zinc-800 bg-[#111114] px-2.5 text-zinc-200 hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
      >
        <Bell className={`h-4 w-4 ${unreadCount > 0 ? 'text-[#D4AF37]' : 'text-zinc-300'}`} />
        {unreadCount > 0 && (
          <span className="ml-1.5 font-mono-tabular text-[11px] font-semibold text-[#D4AF37]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-full sm:mt-2 z-50 w-[calc(100vw-1.5rem)] sm:w-96 border border-zinc-800 bg-[#111114] shadow-2xl">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
            <div>
              <p className="font-display text-sm font-semibold text-zinc-100">
                Push Notifications
              </p>
              <p className="text-[11px] text-zinc-500">
                {isCurrentDeviceSubscribed
                  ? 'Device push active'
                  : 'Real-time in-app feed active'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="text-[11px] text-[#F3E5AB] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCheck className="h-3 w-3" />
                  <span>Read all</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications panel"
                className="p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Quick Device Enable / Test Controls */}
          <div className="px-4 py-2.5 border-b border-zinc-800/80 bg-[#09090B] flex flex-wrap items-center justify-between gap-2">
            {!isCurrentDeviceSubscribed && supported ? (
              <button
                type="button"
                onClick={onEnablePush}
                disabled={!isOnline || subscribing}
                className="inline-flex items-center gap-1.5 bg-[#D4AF37] px-3 py-1.5 text-[11px] font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 cursor-pointer"
              >
                <BellRing className="h-3 w-3" />
                <span>{subscribing ? 'Enabling...' : 'Enable Device Push'}</span>
              </button>
            ) : (
              <span className="text-[11px] text-emerald-400">
                {isCurrentDeviceSubscribed
                  ? 'Subscribed on this device'
                  : 'Browser Push unavailable'}
              </span>
            )}

            <button
              type="button"
              onClick={onSendTest}
              disabled={!isOnline || sendingTest}
              className="border border-zinc-700 bg-[#111114] px-2.5 py-1.5 text-[11px] text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
            >
              {sendingTest ? 'Sending...' : 'Test Push'}
            </button>
          </div>

          {error && (
            <div className="px-4 py-2 bg-red-950/30 border-b border-red-500/30 text-[11px] text-red-200 space-y-1">
              <p>{error}</p>
              {inIframe && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#F3E5AB] underline"
                >
                  <span>Open in New Tab</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}

          {notice && (
            <div className="px-4 py-2 bg-emerald-950/30 border-b border-emerald-500/30 text-[11px] text-emerald-200">
              {notice}
            </div>
          )}

          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-800/80">
            {notifications.length === 0 ? (
              <div className="p-5 text-xs text-zinc-500 text-center">
                No alerts yet.
              </div>
            ) : (
              notifications.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    if (!item.isRead) onMarkRead(item.id);
                    if (item.targetDepartment) {
                      onOpenCenter(item.targetDepartment as DepartmentId);
                      setOpen(false);
                    }
                  }}
                  className={`px-4 py-3 hover:bg-zinc-900/70 transition-colors cursor-pointer ${
                    item.isRead ? 'opacity-70' : 'bg-[#D4AF37]/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#F3E5AB] truncate">
                      {item.title}
                    </p>
                    {!item.isRead && (
                      <span className="h-1.5 w-1.5 bg-[#D4AF37] shrink-0" />
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-300 line-clamp-2">{item.body}</p>
                  <p className="mt-1 text-[10px] text-zinc-500">
                    {new Date(item.createdAt).toLocaleTimeString()}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 border-t border-zinc-800 bg-[#09090B]">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenCenter('notifications');
              }}
              className="w-full py-1.5 text-center text-xs font-medium text-[#F3E5AB] hover:underline cursor-pointer"
            >
              Open Full Notification Center
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
