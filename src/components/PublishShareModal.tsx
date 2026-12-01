import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  MessageCircle,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface PublishShareModalProps {
  isOpen: boolean;
  businessName: string;
  onClose: () => void;
  onOpenSettings?: () => void;
}

export const PublishShareModal: React.FC<PublishShareModalProps> = ({
  isOpen,
  businessName,
  onClose,
  onOpenSettings,
}) => {
  const [copiedKey, setCopiedKey] = useState<'app' | 'store' | 'sitemap' | null>(null);
  const [serverReady, setServerReady] = useState<boolean | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetch('/api/health', { cache: 'no-store' })
      .then((res) => {
        if (!cancelled) setServerReady(res.ok);
      })
      .catch(() => {
        if (!cancelled) setServerReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const storefrontUrl = origin ? `${origin}/store` : '/store';
  const sitemapUrl = origin ? `${origin}/sitemap.xml` : '/sitemap.xml';
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const shareText = `Shop ${businessName} Fashion Collection online 24/7 — clothes, shoes & bags in ZMW with instant Airtel Money, MTN MoMo & card checkout:`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${storefrontUrl}`)}`;
  const facebookShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(storefrontUrl)}`;
  const xShareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(storefrontUrl)}`;
  const linkedInShareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(storefrontUrl)}`;
  const googleSearchConsoleUrl = 'https://search.google.com/search-console/welcome';

  const copyLink = async (value: string, key: 'app' | 'store' | 'sitemap') => {
    if (!value || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleNativeShare = async (title: string, url: string) => {
    if (!canNativeShare || !url) return;
    try {
      await navigator.share({ title, text: shareText, url });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-share-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl border border-zinc-800 bg-[#111114] p-6 shadow-2xl space-y-5 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center border border-[#D4AF37]/50 bg-[#09090B] text-[#D4AF37]">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="publish-share-title"
                className="font-display text-lg font-semibold text-zinc-50"
              >
                Publish, Google SEO &amp; Platform Share
              </h2>
              <p className="text-xs text-zinc-400">
                Ready to publish — live server, online storefront, push notifications, and Android PWA verified.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish and share dialog"
            className="p-1.5 text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Ready Grid */}
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="border border-zinc-800 bg-[#09090B] px-3 py-2.5 flex items-center gap-2 text-zinc-200">
            <CheckCircle2
              className={`h-3.5 w-3.5 shrink-0 ${
                serverReady === false ? 'text-amber-400' : 'text-emerald-400'
              }`}
            />
            <span>
              {serverReady === false
                ? 'Server Reconnecting...'
                : 'Live Server & Database Ready'}
            </span>
          </div>
          <div className="border border-zinc-800 bg-[#09090B] px-3 py-2.5 flex items-center gap-2 text-zinc-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>24/7 Storefront &amp; Checkout</span>
          </div>
          <div className="border border-zinc-800 bg-[#09090B] px-3 py-2.5 flex items-center gap-2 text-zinc-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
            <span>Google Sitemap &amp; Social Cards</span>
          </div>
          <div className="border border-zinc-800 bg-[#09090B] px-3 py-2.5 flex items-center gap-2 text-zinc-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Android, iOS &amp; Desktop PWA</span>
          </div>
        </div>

        {/* Staff / Admin Link */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-zinc-300">
            1. Staff, Cashier POS &amp; Admin App Link
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={origin}
              aria-label="App link"
              className="min-h-[40px] flex-1 border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-200 focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyLink(origin, 'app')}
                className="min-h-[40px] inline-flex items-center gap-1.5 bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'app' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey === 'app' ? 'Copied' : 'Copy'}</span>
              </button>
              {canNativeShare && (
                <button
                  type="button"
                  onClick={() => handleNativeShare(`${businessName} IEMS`, origin)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-2 text-xs text-zinc-200 hover:border-[#D4AF37] cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Public Storefront Link */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-zinc-300">
            2. Public Customer Online Storefront Link (Google &amp; Social)
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={storefrontUrl}
              aria-label="Storefront link"
              className="min-h-[40px] flex-1 border border-zinc-800 bg-[#09090B] px-3 py-2 font-mono-tabular text-xs text-zinc-200 focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyLink(storefrontUrl, 'store')}
                className="min-h-[40px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-100 hover:border-[#D4AF37] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'store' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'store' ? 'Copied' : 'Copy'}</span>
              </button>
              <a
                href="/store"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs font-medium text-emerald-300 hover:border-emerald-400 whitespace-nowrap"
              >
                <span>Open</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Google Sitemap & Indexing */}
        <div className="space-y-2 border border-zinc-800 bg-[#09090B] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#F3E5AB]">
              <Search className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>3. Google Search Indexing (Sitemap XML)</span>
            </div>
            <a
              href={googleSearchConsoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D4AF37] hover:underline whitespace-nowrap"
            >
              <span>Google Search Console</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={sitemapUrl}
              aria-label="Google sitemap URL"
              className="min-h-[38px] flex-1 border border-zinc-800 bg-[#111114] px-3 py-1.5 font-mono-tabular text-xs text-zinc-300 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => copyLink(sitemapUrl, 'sitemap')}
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#111114] px-3 py-1.5 text-xs text-zinc-200 hover:border-[#D4AF37] cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'sitemap' ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copiedKey === 'sitemap' ? 'Copied' : 'Copy Sitemap'}</span>
            </button>
          </div>
        </div>

        {/* Multi-Platform Direct Share */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-300">
            4. Share Directly to Other Platforms
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 font-medium text-emerald-300 hover:border-emerald-400 whitespace-nowrap"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </a>
            <a
              href={facebookShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-2 font-medium text-zinc-200 hover:border-[#D4AF37] whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Facebook</span>
            </a>
            <a
              href={xShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-2 font-medium text-zinc-200 hover:border-[#D4AF37] whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>X / Twitter</span>
            </a>
            <a
              href={linkedInShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center justify-center gap-1.5 border border-zinc-700 bg-[#09090B] px-3 py-2 font-medium text-zinc-200 hover:border-[#D4AF37] whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>LinkedIn</span>
            </a>
          </div>
        </div>

        <div className="border-t border-zinc-800 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PWAInstallButton variant="header" />
            {onOpenSettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="min-h-[38px] border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-300 hover:border-[#D4AF37]/60 cursor-pointer"
              >
                All Publish Settings
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] border border-zinc-700 bg-[#09090B] px-4 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
