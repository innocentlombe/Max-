import React, { useState } from 'react';
import { Download, ExternalLink, Monitor, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'header' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
      return;
    }
    setShowGuide(true);
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          variant === 'full'
            ? 'min-h-[42px] w-full flex items-center justify-center gap-2 border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-4 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer'
            : 'min-h-[38px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap cursor-pointer'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{isInstallable ? 'Install App' : 'Download App'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md border border-zinc-800 bg-[#111114] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
              <div>
                <p className="text-xs font-medium text-[#D4AF37]">InnoWear IEMS App</p>
                <h3
                  id="pwa-install-title"
                  className="font-display text-lg font-semibold text-zinc-50 mt-0.5"
                >
                  Download & Install on Your Device
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="border border-[#D4AF37]/40 bg-[#09090B] p-4 space-y-2.5 text-xs">
                <p className="text-zinc-300 leading-relaxed">
                  You are currently viewing inside an embedded preview. Open the standalone app tab
                  to trigger one-click browser installation:
                </p>
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open App in New Tab to Install</span>
                </a>
              </div>
            )}

            <div className="space-y-3 text-xs">
              {isIOS ? (
                <div className="border border-[#D4AF37]/50 bg-[#09090B] p-4 space-y-2">
                  <div className="flex items-center gap-2 font-medium text-[#F3E5AB]">
                    <Share className="h-4 w-4 text-[#D4AF37]" />
                    <span>iPhone / iPad (Safari)</span>
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-zinc-300 leading-relaxed">
                    <li>Tap the <strong>Share</strong> icon in the Safari toolbar.</li>
                    <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                    <li>Tap <strong>Add</strong> to launch InnoWear IEMS like a native app.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="border border-zinc-800 bg-[#09090B] p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 font-medium text-zinc-100">
                      <Monitor className="h-4 w-4 text-[#D4AF37]" />
                      <span>Computer (Chrome / Edge)</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed">
                      Click the <strong>Install</strong> icon on the right side of your browser
                      address bar (or Browser Menu → <strong>Install InnoWear IEMS</strong>).
                    </p>
                  </div>

                  <div className="border border-zinc-800 bg-[#09090B] p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 font-medium text-zinc-100">
                      <Smartphone className="h-4 w-4 text-[#D4AF37]" />
                      <span>Android (Chrome)</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed">
                      Tap the <strong>⋮</strong> menu in Chrome and select{' '}
                      <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                    </p>
                  </div>

                  <div className="border border-zinc-800 bg-[#09090B] p-3.5 space-y-1.5">
                    <div className="flex items-center gap-2 font-medium text-zinc-100">
                      <Share className="h-4 w-4 text-[#D4AF37]" />
                      <span>iPhone / iPad (Safari)</span>
                    </div>
                    <p className="text-zinc-400 leading-relaxed">
                      Tap <strong>Share</strong> in Safari, then choose{' '}
                      <strong>Add to Home Screen</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="min-h-[42px] w-full border border-zinc-700 bg-[#09090B] px-4 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
