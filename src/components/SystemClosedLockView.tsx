import React, { useEffect, useState } from 'react';
import { Clock, Lock, LogOut, RefreshCw, ShieldCheck, ShoppingBag } from 'lucide-react';
import type { OperatingScheduleStatus, Profile } from '../types.ts';
import {
  evaluateOperatingSchedule,
  formatMinutesCountdown,
} from '../lib/operating-hours.ts';
import { ThemeToggle } from './ThemeToggle.tsx';

interface SystemClosedLockViewProps {
  schedule: OperatingScheduleStatus;
  profile: Profile | null;
  emailFallback?: string | null;
  onOpenStorefront?: () => void;
  onRetryOpen: () => void;
  onSignOut: () => void;
}

const CLOSED_BACKDROP_SRC =
  '/src/assets/images/business_closed_black_gold_1795716595323.jpg';
const EMBLEM_SRC = '/innowear-emblem.jpg';

export const SystemClosedLockView: React.FC<SystemClosedLockViewProps> = ({
  schedule,
  profile,
  emailFallback,
  onOpenStorefront,
  onRetryOpen,
  onSignOut,
}) => {
  const [liveSchedule, setLiveSchedule] = useState<OperatingScheduleStatus>(schedule);
  const [backdropError, setBackdropError] = useState(false);
  const [emblemError, setEmblemError] = useState(false);

  useEffect(() => {
    setLiveSchedule(schedule);
  }, [schedule]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = evaluateOperatingSchedule();
      setLiveSchedule(next);
      if (!next.isClosedNow) {
        onRetryOpen();
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [onRetryOpen]);

  return (
    <div className="preserve-dark relative min-h-screen w-full overflow-hidden bg-[#09090B] text-zinc-100 flex flex-col justify-between p-4 sm:p-8">
      {/* Full-bleed Black & Gold Luxury Backdrop */}
      {!backdropError ? (
        <img
          src={CLOSED_BACKDROP_SRC}
          alt="InnoWear Fashion Collection black and gold evening atelier backdrop"
          referrerPolicy="no-referrer"
          onError={() => setBackdropError(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-50"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#17130A] via-[#09090B] to-[#1C1609]"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#09090B]/90 via-[#09090B]/70 to-[#09090B]/95"
      />

      {/* Minimal Top Utility Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-xs text-[#D4AF37]">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span className="font-mono-tabular tracking-[0.18em] uppercase whitespace-nowrap">
            {liveSchedule.closeTime} – {liveSchedule.openTime} hrs · {liveSchedule.timezone}
          </span>
        </div>
        <ThemeToggle variant="compact" />
      </header>

      {/* Center Luxury Black & Gold Closed Presentation */}
      <main className="relative z-10 mx-auto my-6 w-full max-w-2xl">
        <div className="border border-[#D4AF37]/45 bg-[#0B0B0E]/90 p-2 sm:p-3">
          <div className="border border-[#D4AF37]/20 bg-gradient-to-b from-[#12110E]/95 via-[#0B0B0D]/95 to-[#09090B]/98 px-6 py-8 sm:px-10 sm:py-10 text-center space-y-6">
            {/* Circular Gold Brand Emblem */}
            <div className="flex flex-col items-center">
              <div className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-full overflow-hidden border-2 border-[#D4AF37] bg-[#141417]">
                {!emblemError ? (
                  <img
                    src={EMBLEM_SRC}
                    alt="InnoWear Fashion Collection black and gold emblem"
                    referrerPolicy="no-referrer"
                    onError={() => setEmblemError(true)}
                    className="h-full w-full object-cover scale-[1.48]"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-display text-3xl font-bold tracking-wider text-[#D4AF37]">
                    IW
                  </div>
                )}
              </div>

              <div className="mt-5 space-y-1">
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-[0.22em] text-[#F3E5AB]">
                  INNOWEAR
                </h1>
                <p className="font-display text-xs sm:text-sm font-semibold tracking-[0.38em] text-[#D4AF37]">
                  FASHION COLLECTION
                </p>
                <p className="pt-1 text-[10px] sm:text-[11px] font-medium tracking-[0.22em] text-zinc-400">
                  INTEGRATED ENTERPRISE MANAGEMENT SYSTEM
                </p>
              </div>
            </div>

            {/* Ornamental Gold Rule & Business Closed Title */}
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-4">
                <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4AF37]/60 to-[#D4AF37]/80" />
                <span className="font-display text-xs sm:text-sm font-bold tracking-[0.28em] text-[#D4AF37] uppercase whitespace-nowrap">
                  BUSINESS CLOSED
                </span>
                <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D4AF37]/60 to-[#D4AF37]/80" />
              </div>

              <div className="space-y-2.5 pt-1">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50 [text-wrap:balance]">
                  Thank You for Today!
                </h2>
                <p className="mx-auto max-w-md text-sm sm:text-base text-zinc-300 leading-relaxed [text-wrap:balance]">
                  Today&apos;s business operations have officially come to an end.
                </p>
              </div>

              <div className="pt-1 space-y-1">
                <p className="font-display text-lg sm:text-xl font-semibold tracking-wide text-[#D4AF37]">
                  See You Tomorrow
                </p>
                <p className="text-sm sm:text-base italic text-[#F3E5AB]/90">
                  Together We Grow, Together We Shine.
                </p>
              </div>
            </div>

            {/* Live Schedule Telemetry */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-y border-[#D4AF37]/25 py-4 text-left text-xs">
              <div className="border border-zinc-800 bg-[#09090B]/90 px-3.5 py-2.5">
                <p className="text-zinc-400 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Current Time</span>
                </p>
                <p className="font-mono-tabular text-sm sm:text-base font-semibold text-zinc-100 mt-1">
                  {liveSchedule.currentLocalTime} hrs
                </p>
              </div>

              <div className="border border-zinc-800 bg-[#09090B]/90 px-3.5 py-2.5">
                <p className="text-zinc-400">Closing Window</p>
                <p className="font-mono-tabular text-sm sm:text-base font-semibold text-[#F3E5AB] mt-1">
                  {liveSchedule.closeTime} – {liveSchedule.openTime}
                </p>
              </div>

              <div className="border border-zinc-800 bg-[#09090B]/90 px-3.5 py-2.5">
                <p className="text-zinc-400">Reopens In</p>
                <p className="font-mono-tabular text-sm sm:text-base font-semibold text-emerald-400 mt-1">
                  {formatMinutesCountdown(liveSchedule.minutesUntilChange)}
                </p>
              </div>
            </div>

            {/* Session Context & Controls */}
            <div className="space-y-4">
              <div className="space-y-1 text-xs text-zinc-400">
                <div className="flex items-center justify-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#D4AF37]" />
                  <span>
                    Signed in as{' '}
                    <strong className="text-zinc-200">
                      {profile?.displayName || emailFallback || 'Staff Member'}
                    </strong>{' '}
                    · <span className="capitalize text-[#D4AF37]">{profile?.role || 'staff'}</span>{' '}
                    (Admin access only during closed hours)
                  </span>
                </div>
                <p className="text-[11px] text-emerald-400/90">
                  Online Storefront stays open 24/7 — Manager, Cashier, Viewer &amp; Customer can still buy even while the system is closed.
                </p>
              </div>

              {onOpenStorefront && (
                <button
                  type="button"
                  onClick={onOpenStorefront}
                  className="min-h-[46px] w-full inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>Shop &amp; Buy Online (Open 24/7)</span>
                </button>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={onRetryOpen}
                  className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 border border-[#D4AF37]/40 bg-[#09090B] px-4 py-2.5 text-xs font-medium text-zinc-100 hover:border-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Check Schedule Now</span>
                </button>

                <button
                  type="button"
                  onClick={onSignOut}
                  className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 border border-zinc-700 bg-[#141417] px-4 py-2.5 text-xs font-semibold text-zinc-100 hover:border-[#D4AF37]/60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#D4AF37]" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            {/* Official Closing Seal */}
            <div className="border-t border-[#D4AF37]/25 pt-5 space-y-1.5">
              <p className="font-mono-tabular text-[11px] sm:text-xs font-semibold tracking-[0.18em] text-[#D4AF37]">
                SYSTEM SECURED • DATA SAVED • SESSION CLOSED
              </p>
              <p className="text-xs text-zinc-400">
                © 2026 InnoWear Fashion Collection
              </p>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 mx-auto w-full max-w-4xl text-center text-[11px] text-zinc-500">
        Operations automatically resume at {liveSchedule.openTime} hrs ({liveSchedule.timezone}).
      </footer>
    </div>
  );
};
