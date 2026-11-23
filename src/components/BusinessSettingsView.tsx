import React, { useEffect, useState } from 'react';
import { Camera, Check, Copy, Globe, KeyRound, Lock, Trash2 } from 'lucide-react';
import type { BusinessSettings } from '../types.ts';
import {
  changeDashboardLock,
  deleteCeoPicture,
  formatZmw,
  resetDashboardLockAsAdmin,
  saveBusinessSettings,
  setDashboardUnlockToken,
  updateCeoPicture,
} from '../lib/api.ts';
import { compressImageFile, DEFAULT_CEO_IMAGE_PATH } from '../lib/image.ts';
import { FingerprintPanel } from './FingerprintPanel.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface BusinessSettingsViewProps {
  settings: BusinessSettings;
  isOwner: boolean;
  isOnline: boolean;
  onUpdated: (next: BusinessSettings) => void;
  onManageStaff?: () => void;
  onViewAuditLog?: () => void;
  onFingerprintChanged?: () => void;
}

const FISCAL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const BusinessSettingsView: React.FC<BusinessSettingsViewProps> = ({
  settings,
  isOwner,
  isOnline,
  onUpdated,
  onManageStaff,
  onViewAuditLog,
  onFingerprintChanged,
}) => {
  const [form, setForm] = useState({
    businessName: settings.businessName,
    legalName: settings.legalName,
    tagline: settings.tagline,
    currencyCode: settings.currencyCode,
    currencySymbol: settings.currencySymbol,
    taxRatePercent: 0,
    fiscalYearStart: settings.fiscalYearStart,
    headquarters: settings.headquarters,
    phone: settings.phone,
    email: settings.email,
    receiptFooter: settings.receiptFooter,
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Dashboard Lock Password Management
  const [currentLockPassword, setCurrentLockPassword] = useState('');
  const [newLockPassword, setNewLockPassword] = useState('');
  const [confirmLockPassword, setConfirmLockPassword] = useState('');
  const [savingLock, setSavingLock] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockSuccess, setLockSuccess] = useState<string | null>(null);
  const [resetWithoutCurrent, setResetWithoutCurrent] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [ceoPhotoBusy, setCeoPhotoBusy] = useState(false);
  const [ceoImgError, setCeoImgError] = useState(false);

  const appOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!appOrigin || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(appOrigin);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  useEffect(() => {
    setForm({
      businessName: settings.businessName,
      legalName: settings.legalName,
      tagline: settings.tagline,
      currencyCode: settings.currencyCode,
      currencySymbol: settings.currencySymbol,
      taxRatePercent: 0,
      fiscalYearStart: settings.fiscalYearStart,
      headquarters: settings.headquarters,
      phone: settings.phone,
      email: settings.email,
      receiptFooter: settings.receiptFooter,
    });
  }, [settings]);

  const canEdit = isOwner && isOnline;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setError(null);
    setSavedNotice(false);
    setSaving(true);
    try {
      const res = await saveBusinessSettings(form);
      onUpdated(res.businessSettings);
      setSavedNotice(true);
    } catch (err: any) {
      setError(err?.message || 'Failed to save business settings.');
    } finally {
      setSaving(false);
    }
  };

  const sampleTotal = 1250;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-xs text-[#D4AF37] font-medium mb-1">
            Settings · Business configuration
          </p>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Business Configuration & ZMW Currency
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Central enterprise identity and ZMW (K) formatting persisted in cloud PostgreSQL.
          </p>
        </div>
        {!isOwner && (
          <div className="inline-flex items-center gap-2 text-xs text-zinc-400 border border-zinc-800 bg-[#111114] px-3 py-2 shrink-0">
            <Lock className="h-3.5 w-3.5 text-[#D4AF37]" />
            Read-Only (Owner Required)
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200 flex items-center gap-2">
          <Check className="h-4 w-4 text-emerald-400" />
          Business configuration saved to cloud database.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Identity Section */}
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            01. Enterprise Identity
          </h2>

          {/* CEO Portrait Card */}
          <div className="border border-zinc-800/80 bg-[#09090B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="h-16 w-16 shrink-0 border border-[#D4AF37]/50 bg-[#111114] overflow-hidden flex items-center justify-center">
                {!ceoImgError ? (
                  <img
                    src={settings.ceoImageUrl || DEFAULT_CEO_IMAGE_PATH}
                    alt={`${settings.businessName} CEO portrait`}
                    referrerPolicy="no-referrer"
                    onError={() => setCeoImgError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-display text-base font-semibold text-[#D4AF37]">
                    {settings.businessName.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-zinc-200">
                  CEO Picture (Displayed on Front of Cashier)
                </p>
                <p className="text-[11px] text-zinc-500 mt-0.5">
                  Shown on the Cashier POS terminal and executive navigation.
                </p>
              </div>
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <label className="min-h-[36px] inline-flex items-center gap-1.5 border border-zinc-700 bg-[#111114] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] cursor-pointer whitespace-nowrap">
                  <Camera className="h-3.5 w-3.5" />
                  <span>{ceoPhotoBusy ? 'Saving...' : 'Upload CEO Photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={ceoPhotoBusy}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setError(null);
                      setSavedNotice(false);
                      setCeoPhotoBusy(true);
                      try {
                        const dataUrl = await compressImageFile(file, 480);
                        const res = await updateCeoPicture(dataUrl);
                        setCeoImgError(false);
                        onUpdated(res.businessSettings);
                        setSavedNotice(true);
                      } catch (err: any) {
                        setError(err?.message || 'Failed to upload CEO picture.');
                      } finally {
                        setCeoPhotoBusy(false);
                      }
                    }}
                    className="sr-only"
                  />
                </label>

                {settings.ceoImageUrl && (
                  <button
                    type="button"
                    disabled={ceoPhotoBusy}
                    onClick={async () => {
                      setError(null);
                      setSavedNotice(false);
                      setCeoPhotoBusy(true);
                      try {
                        const res = await deleteCeoPicture();
                        setCeoImgError(false);
                        onUpdated(res.businessSettings);
                        setSavedNotice(true);
                      } catch (err: any) {
                        setError(err?.message || 'Failed to remove custom CEO picture.');
                      } finally {
                        setCeoPhotoBusy(false);
                      }
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1.5 border border-red-500/50 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-900/50 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Custom</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Trading Name
              </label>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Legal Entity Name
              </label>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={form.legalName}
                onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Executive Tagline
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Headquarters
              </label>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={form.headquarters}
                onChange={(e) => setForm({ ...form, headquarters: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Fiscal Year Start
              </label>
              <select
                disabled={!canEdit}
                value={form.fiscalYearStart}
                onChange={(e) => setForm({ ...form, fiscalYearStart: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              >
                {FISCAL_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Currency Section */}
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-zinc-100">
              02. Currency Configuration
            </h2>
            <span className="text-xs font-mono-tabular text-[#D4AF37]">
              Preview: {formatZmw(sampleTotal, form.currencySymbol)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Currency Code
              </label>
              <input
                type="text"
                required
                maxLength={6}
                disabled={!canEdit}
                value={form.currencyCode}
                onChange={(e) =>
                  setForm({ ...form, currencyCode: e.target.value.toUpperCase() })
                }
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Currency Symbol
              </label>
              <input
                type="text"
                required
                maxLength={6}
                disabled={!canEdit}
                value={form.currencySymbol}
                onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>

          <div className="border-t border-zinc-800/80 pt-4 grid grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-zinc-500">Sample Garment Price</span>
              <p className="mt-1 font-mono-tabular text-sm text-zinc-200">
                {formatZmw(sampleTotal, form.currencySymbol)}
              </p>
            </div>
            <div>
              <span className="text-zinc-500">Receipt Total</span>
              <p className="mt-1 font-mono-tabular text-sm font-semibold text-[#D4AF37]">
                {formatZmw(sampleTotal, form.currencySymbol)}
              </p>
            </div>
          </div>
        </section>

        {/* Contact & Receipts */}
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
          <h2 className="font-display text-base font-semibold text-zinc-100">
            03. Official Contact & Receipt Footer
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Official Phone
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                Official Email
              </label>
              <input
                type="email"
                required
                disabled={!canEdit}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-2">
                POS Receipt Footer Message
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={form.receiptFooter}
                onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
                className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>
        </section>

        {isOwner && (
          <div className="flex items-center justify-between gap-4">
            <p className="text-xs text-zinc-500">
              {isOnline
                ? `Last updated ${new Date(settings.updatedAt).toLocaleString()}`
                : 'Offline mode: reconnect to save configuration changes.'}
            </p>
            <button
              type="submit"
              disabled={!canEdit || saving}
              className="min-h-[44px] bg-[#D4AF37] px-6 py-2.5 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Saving Changes...' : 'Save Business Settings'}
            </button>
          </div>
        )}
      </form>

      {isOwner && (
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#D4AF37]" />
              <h2 className="font-display text-base font-semibold text-zinc-100">
                04. Management Dashboard Lock Password
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
              {onViewAuditLog && (
                <button
                  type="button"
                  onClick={onViewAuditLog}
                  className="text-xs font-medium text-zinc-300 hover:text-[#F3E5AB] hover:underline cursor-pointer whitespace-nowrap"
                >
                  View Audit Log →
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setLockError(null);
                  setLockSuccess(null);
                  setCurrentLockPassword('');
                  setResetWithoutCurrent((prev) => !prev);
                }}
                className="text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer whitespace-nowrap"
              >
                {resetWithoutCurrent ? 'Use Current Password Instead' : 'Forgot Current Password?'}
              </button>
            </div>
          </div>
          <p className="text-xs text-zinc-400">
            Protects all dashboards except the Cashier POS terminal. Only the Admin (CEO / Owner)
            can change or reset this password.
          </p>

          <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!canEdit || savingLock) return;
                setLockError(null);
                setLockSuccess(null);
                if (newLockPassword.length < 4) {
                  setLockError('New password must be at least 4 characters.');
                  return;
                }
                if (newLockPassword !== confirmLockPassword) {
                  setLockError('New passwords do not match.');
                  return;
                }
                setSavingLock(true);
                try {
                  const res = resetWithoutCurrent
                    ? await resetDashboardLockAsAdmin(newLockPassword)
                    : await changeDashboardLock(currentLockPassword, newLockPassword);
                  setDashboardUnlockToken(res.unlockToken);
                  setCurrentLockPassword('');
                  setNewLockPassword('');
                  setConfirmLockPassword('');
                  setResetWithoutCurrent(false);
                  setLockSuccess('Dashboard lock password updated.');
                } catch (err: any) {
                  setLockError(err?.message || 'Unable to update lock password.');
                } finally {
                  setSavingLock(false);
                }
              }}
              className="space-y-4"
            >
              {lockError && (
                <div
                  role="alert"
                  className="border border-red-500/40 bg-red-950/30 px-4 py-2.5 text-xs text-red-200"
                >
                  {lockError}
                </div>
              )}
              {lockSuccess && (
                <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
                  {lockSuccess}
                </div>
              )}

              <div className={`grid grid-cols-1 ${resetWithoutCurrent ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-4`}>
                {!resetWithoutCurrent && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                      Current Password
                    </label>
                    <input
                      type="password"
                      required
                      disabled={!canEdit}
                      autoComplete="current-password"
                      value={currentLockPassword}
                      onChange={(e) => setCurrentLockPassword(e.target.value)}
                      className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    disabled={!canEdit}
                    autoComplete="new-password"
                    value={newLockPassword}
                    onChange={(e) => setNewLockPassword(e.target.value)}
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    disabled={!canEdit}
                    autoComplete="new-password"
                    value={confirmLockPassword}
                    onChange={(e) => setConfirmLockPassword(e.target.value)}
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!canEdit || savingLock}
                  className="min-h-[40px] border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-5 py-2 text-xs font-semibold text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
                >
                  {savingLock
                    ? 'Saving...'
                    : resetWithoutCurrent
                      ? 'Reset Lock Password (Admin)'
                      : 'Update Lock Password'}
                </button>
              </div>
            </form>

          <div className="border-t border-zinc-800/80 pt-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-zinc-100">
              Fingerprint & Biometric Unlock
            </h3>
            <FingerprintPanel
              isOnline={isOnline}
              onChanged={onFingerprintChanged}
            />
          </div>
        </section>
      )}

      {isOwner && (
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[#D4AF37]" />
              <h2 className="font-display text-base font-semibold text-zinc-100">
                05. Publish & Device Sharing
              </h2>
            </div>
            {onManageStaff && (
              <button
                type="button"
                onClick={onManageStaff}
                className="text-xs font-medium text-[#D4AF37] hover:underline self-start sm:self-auto cursor-pointer"
              >
                Authorize Staff Emails →
              </button>
            )}
          </div>

          <p className="text-xs text-zinc-400 leading-relaxed">
            Share the published app link below with authorized cashiers and managers for desktop,
            Android, or iPhone access.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              readOnly
              value={appOrigin}
              aria-label="Published application URL"
              className="min-h-[42px] flex-1 border border-zinc-800 bg-[#09090B] px-3.5 py-2 font-mono-tabular text-xs text-zinc-200 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCopyUrl}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] transition-colors whitespace-nowrap cursor-pointer"
            >
              {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedUrl ? 'Copied Link' : 'Copy App Link'}</span>
            </button>
            <PWAInstallButton variant="header" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-zinc-800/80 pt-4 text-xs">
            <div className="border border-zinc-800/80 bg-[#09090B] p-3">
              <p className="text-zinc-500">Cashier Terminal (POS)</p>
              <p className="mt-1 font-medium text-emerald-400">Open on Sign-In</p>
            </div>
            <div className="border border-zinc-800/80 bg-[#09090B] p-3">
              <p className="text-zinc-500">Management Lock</p>
              <p className="mt-1 font-medium text-[#D4AF37]">Active (12 Modules)</p>
            </div>
            <div className="border border-zinc-800/80 bg-[#09090B] p-3">
              <p className="text-zinc-500">Authentication</p>
              <p className="mt-1 font-medium text-zinc-100">Google & Email Ready</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
