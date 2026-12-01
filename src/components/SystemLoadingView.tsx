import React, { useState } from 'react';

interface SystemLoadingViewProps {
  statusText?: string;
  subText?: string;
}

const EMBLEM_SRC = '/innowear-emblem.jpg';

export const SystemLoadingView: React.FC<SystemLoadingViewProps> = ({
  statusText = 'Loading InnoWear Fashion Collection...',
  subText = 'Securing workspace & live ZMW sync',
}) => {
  const [emblemError, setEmblemError] = useState(false);

  return (
    <div
      role="status"
      aria-live="polite"
      className="preserve-dark relative min-h-screen w-full overflow-hidden bg-[#09090B] text-zinc-100 flex flex-col justify-between p-6"
    >
      {/* Ambient Obsidian & Gold Radial Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_38%,rgba(212,175,55,0.14),rgba(9,9,11,0.96)_62%)]"
      />

      <div className="relative z-10 h-6" />

      <main className="relative z-10 mx-auto w-full max-w-md">
        <div className="border border-[#D4AF37]/40 bg-[#0D0D10]/95 p-2">
          <div className="border border-[#D4AF37]/20 bg-gradient-to-b from-[#13120E] via-[#0B0B0D] to-[#09090B] px-6 py-10 sm:px-9 text-center space-y-6">
            {/* Circular Gold Emblem */}
            <div className="flex flex-col items-center">
              <div className="relative h-24 w-24 rounded-full overflow-hidden border-2 border-[#D4AF37] bg-[#141417]">
                {!emblemError ? (
                  <img
                    src={EMBLEM_SRC}
                    alt="InnoWear Fashion Collection emblem"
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
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.24em] text-[#F3E5AB]">
                  INNOWEAR
                </h1>
                <p className="font-display text-[11px] sm:text-xs font-semibold tracking-[0.38em] text-[#D4AF37]">
                  FASHION COLLECTION
                </p>
                <p className="pt-1 text-[10px] font-medium tracking-[0.2em] text-zinc-400">
                  INTEGRATED ENTERPRISE MANAGEMENT SYSTEM
                </p>
              </div>
            </div>

            {/* Gold Progress Sweep */}
            <div className="space-y-3 pt-1">
              <div className="h-[3px] w-full overflow-hidden bg-zinc-800/90">
                <div className="h-full w-2/5 bg-gradient-to-r from-[#8A6D1C] via-[#F3E5AB] to-[#D4AF37] animate-load-sweep" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium tracking-wide text-[#F3E5AB]">
                  {statusText}
                </p>
                <p className="text-[11px] text-zinc-500">{subText}</p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 text-center text-[11px] tracking-wider text-zinc-500">
        © 2026 InnoWear Fashion Collection
      </footer>
    </div>
  );
};
