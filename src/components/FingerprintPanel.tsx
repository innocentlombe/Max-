import React, { useEffect, useState } from 'react';
import { Check, ExternalLink, Fingerprint, Trash2 } from 'lucide-react';
import type { WebauthnCredentialSummary } from '../types.ts';
import {
  checkBiometricSupport,
  deleteWebauthnCredential,
  fetchWebauthnCredentials,
  registerFingerprintPasskey,
  setDashboardUnlockToken,
} from '../lib/api.ts';

interface FingerprintPanelProps {
  isOnline: boolean;
  onChanged?: () => void;
}

export const FingerprintPanel: React.FC<FingerprintPanelProps> = ({
  isOnline,
  onChanged,
}) => {
  const [credentials, setCredentials] = useState<WebauthnCredentialSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deviceName, setDeviceName] = useState('');
  const [registering, setRegistering] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [iframeBlocked, setIframeBlocked] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [biometrics, setBiometrics] = useState({
    checked: false,
    supported: true,
    platformAvailable: true,
    inIframe: false,
  });

  const loadCredentials = async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    try {
      const res = await fetchWebauthnCredentials();
      setCredentials(res.credentials);
    } catch {
      // Ignore transient load error
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkBiometricSupport().then((info) => {
      setBiometrics({ checked: true, ...info });
    });
    loadCredentials();
  }, [isOnline]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || registering) return;
    setError(null);
    setSuccess(null);
    setIframeBlocked(false);
    setRegistering(true);
    try {
      const res = await registerFingerprintPasskey(deviceName.trim() || undefined);
      setDashboardUnlockToken(res.unlockToken);
      setCredentials((prev) => [res.credential, ...prev]);
      setDeviceName('');
      setSuccess('Fingerprint registered. You can now unlock protected dashboards with your sensor.');
      onChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to register fingerprint.');
      if (err?.isIframeBlocked) {
        setIframeBlocked(true);
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleRemove = async (id: number) => {
    if (!isOnline || removingId !== null) return;
    setError(null);
    setSuccess(null);
    setRemovingId(id);
    try {
      await deleteWebauthnCredential(id);
      setCredentials((prev) => prev.filter((item) => item.id !== id));
      setSuccess('Fingerprint removed from this account.');
      onChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to remove fingerprint.');
    } finally {
      setRemovingId(null);
    }
  };

  const appHref = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 text-xs text-zinc-400">
        <Fingerprint className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
        <p>
          Register your device fingerprint (Touch ID, Windows Hello, or Android Biometrics) to
          unlock protected dashboards without typing the management password.
        </p>
      </div>

      {biometrics.checked && !biometrics.supported && (
        <div className="border border-amber-500/40 bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-200">
          This browser does not support WebAuthn fingerprint authentication. Use Chrome, Safari,
          or Edge on a supported device.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200 space-y-2"
        >
          <p>{error}</p>
          {iframeBlocked && appHref && (
            <a
              href={appHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-[#F3E5AB] underline"
            >
              <span>Open App in New Browser Tab</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {success && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      <form onSubmit={handleRegister} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          maxLength={60}
          disabled={!isOnline || registering || (biometrics.checked && !biometrics.supported)}
          value={deviceName}
          onChange={(e) => setDeviceName(e.target.value)}
          placeholder="Device label (e.g. Store Laptop or Phone)"
          className="min-h-[40px] flex-1 border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!isOnline || registering || (biometrics.checked && !biometrics.supported)}
          className="min-h-[40px] inline-flex items-center justify-center gap-2 bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <Fingerprint className="h-4 w-4" />
          <span>{registering ? 'Scan Sensor...' : 'Add Fingerprint'}</span>
        </button>
      </form>

      <div className="border border-zinc-800 bg-[#09090B]">
        <div className="border-b border-zinc-800 px-3.5 py-2 flex items-center justify-between text-[11px] text-zinc-400">
          <span>Registered Fingerprints ({credentials.length})</span>
          <span>This Account</span>
        </div>
        {loading ? (
          <p className="px-3.5 py-3 text-xs text-zinc-500">Loading registered devices...</p>
        ) : credentials.length === 0 ? (
          <p className="px-3.5 py-3 text-xs text-zinc-500">
            No fingerprint registered yet. Click Add Fingerprint above to enroll this device.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-800/80">
            {credentials.map((cred) => (
              <li
                key={cred.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-zinc-200 truncate">{cred.deviceName}</p>
                  <p className="text-[11px] text-zinc-500">
                    Added {new Date(cred.createdAt).toLocaleDateString()}
                    {cred.lastUsedAt
                      ? ` · Last used ${new Date(cred.lastUsedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemove(cred.id)}
                  disabled={!isOnline || removingId === cred.id}
                  aria-label={`Remove ${cred.deviceName}`}
                  className="inline-flex items-center gap-1 border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-[11px] text-zinc-300 hover:border-red-500/50 hover:text-red-300 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{removingId === cred.id ? 'Removing...' : 'Remove'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
