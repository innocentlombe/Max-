import React, { useEffect, useState } from 'react';
import { Trash2, UserPlus, Shield } from 'lucide-react';
import type { AuditLog, AuthorizedEmail, Profile } from '../types.ts';
import {
  authorizeTeamEmail,
  deleteAuthorizedEmail,
  fetchAuditLogs,
  fetchTeamAccess,
  updateTeamProfile,
} from '../lib/api.ts';

interface AccessTeamViewProps {
  isOwner: boolean;
  isOnline: boolean;
  onDataChanged: () => void;
}

export const AccessTeamView: React.FC<AccessTeamViewProps> = ({
  isOwner,
  isOnline,
  onDataChanged,
}) => {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [authorizedEmails, setAuthorizedEmails] = useState<AuthorizedEmail[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<'manager' | 'cashier' | 'viewer'>('manager');
  const [newNotes, setNewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [pendingEdits, setPendingEdits] = useState<
    Record<number, { role: 'manager' | 'cashier' | 'viewer'; status: 'active' | 'suspended' }>
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadAll = async () => {
    if (!isOwner || !isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [accessData, logsData] = await Promise.all([
        fetchTeamAccess(),
        fetchAuditLogs(),
      ]);
      setProfiles(accessData.profiles);
      setAuthorizedEmails(accessData.authorizedEmails);
      setAuditLogs(logsData.auditLogs);

      const initialEdits: Record<
        number,
        { role: 'manager' | 'cashier' | 'viewer'; status: 'active' | 'suspended' }
      > = {};
      for (const p of accessData.profiles) {
        if (p.role !== 'owner') {
          initialEdits[p.id] = {
            role: (['manager', 'cashier', 'viewer'].includes(p.role)
              ? p.role
              : 'viewer') as 'manager' | 'cashier' | 'viewer',
            status: p.status === 'suspended' ? 'suspended' : 'active',
          };
        }
      }
      setPendingEdits(initialEdits);
    } catch (err: any) {
      setError(err?.message || 'Unable to load access control records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [isOwner, isOnline]);

  if (!isOwner) {
    return (
      <div className="border border-zinc-800 bg-[#111114] p-8 max-w-2xl">
        <div className="flex items-center gap-2.5 text-[#D4AF37] mb-3">
          <Shield className="h-5 w-5" />
          <span className="text-xs font-medium">Restricted Area</span>
        </div>
        <h1 className="font-display text-xl font-semibold text-zinc-50">
          CEO / Owner Authority Required
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          Only the verified InnoWear Owner account may pre-authorize team members, update role
          permissions, or review security audit logs.
        </p>
      </div>
    );
  }

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await authorizeTeamEmail({
        email: newEmail.trim(),
        displayName: newName.trim(),
        assignedRole: newRole,
        notes: newNotes.trim(),
      });
      setNewEmail('');
      setNewName('');
      setNewNotes('');
      setNotice('Team email authorized and recorded in PostgreSQL.');
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      setError(err?.message || 'Failed to authorize email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveProfile = async (profileId: number) => {
    if (!isOnline) return;
    const edit = pendingEdits[profileId];
    if (!edit) return;
    setSavingId(profileId);
    setError(null);
    setNotice(null);
    try {
      await updateTeamProfile(profileId, edit);
      setNotice('Member role and status updated.');
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      setError(err?.message || 'Failed to update member access.');
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveAuth = async (id: number) => {
    if (!isOnline) return;
    setError(null);
    setNotice(null);
    try {
      await deleteAuthorizedEmail(id);
      setNotice('Pre-authorized email removed.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to remove authorization.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-zinc-800 pb-5">
        <p className="text-xs text-[#D4AF37] font-medium mb-1">
          Employees · Staff and permissions
        </p>
        <h1 className="font-display text-2xl font-semibold text-zinc-50">
          Staff & Permissions Governance
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Authorize InnoWear staff emails, assign department roles, and review authentication audit
          activity. Owner promotion remains locked to the database console.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-red-500/40 bg-red-950/30 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {notice && (
        <div className="border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {!isOnline && (
        <div className="border border-amber-500/40 bg-amber-950/20 px-4 py-3 text-xs text-amber-200">
          Reconnect to the internet to load or modify live access control records.
        </div>
      )}

      {/* Pre-Authorize Staff Form */}
      <section className="border border-zinc-800 bg-[#111114] p-6">
        <div className="flex items-center gap-2 mb-4">
          <UserPlus className="h-4 w-4 text-[#D4AF37]" />
          <h2 className="font-display text-base font-semibold text-zinc-100">
            01. Pre-Authorize Staff Email
          </h2>
        </div>

        <form onSubmit={handleAuthorize} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Staff Email
            </label>
            <input
              type="email"
              required
              disabled={!isOnline}
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="manager@innowear.zm"
              className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Full Name
            </label>
            <input
              type="text"
              required
              disabled={!isOnline}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Mutale Banda"
              className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Role
            </label>
            <select
              disabled={!isOnline}
              value={newRole}
              onChange={(e) =>
                setNewRole(e.target.value as 'manager' | 'cashier' | 'viewer')
              }
              className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
            >
              <option value="manager">Manager</option>
              <option value="cashier">Cashier</option>
              <option value="viewer">Viewer</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={!isOnline || submitting}
              className="min-h-[42px] w-full bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Authorizing...' : 'Authorize Account'}
            </button>
          </div>
        </form>
      </section>

      {/* Registered User Profiles */}
      <section>
        <h2 className="font-display text-base font-semibold text-zinc-100 mb-3">
          02. Active & Pending Profiles
        </h2>
        <div className="border border-zinc-800 bg-[#111114] overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Member</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Last Sign-In</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-xs text-zinc-500">
                    Loading profiles...
                  </td>
                </tr>
              ) : profiles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-xs text-zinc-500">
                    No profiles recorded yet.
                  </td>
                </tr>
              ) : (
                profiles.map((p) => {
                  const isRowOwner = p.role === 'owner';
                  const edit = pendingEdits[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-[#16161B]/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-100">{p.displayName}</p>
                        <p className="text-xs text-zinc-500">{p.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        {isRowOwner ? (
                          <span className="text-xs font-medium text-[#D4AF37]">
                            Owner · CEO
                          </span>
                        ) : (
                          <select
                            disabled={!isOnline}
                            value={edit?.role || 'viewer'}
                            onChange={(e) =>
                              setPendingEdits((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...(prev[p.id] || { status: 'active', role: 'viewer' }),
                                  role: e.target.value as 'manager' | 'cashier' | 'viewer',
                                },
                              }))
                            }
                            className="border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                          >
                            <option value="manager">Manager</option>
                            <option value="cashier">Cashier</option>
                            <option value="viewer">Viewer</option>
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isRowOwner ? (
                          <span className="text-xs text-emerald-400">Active</span>
                        ) : (
                          <select
                            disabled={!isOnline}
                            value={edit?.status || 'active'}
                            onChange={(e) =>
                              setPendingEdits((prev) => ({
                                ...prev,
                                [p.id]: {
                                  ...(prev[p.id] || { status: 'active', role: 'viewer' }),
                                  status: e.target.value as 'active' | 'suspended',
                                },
                              }))
                            }
                            className="border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                          >
                            <option value="active">Active</option>
                            <option value="suspended">Suspended</option>
                          </select>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-tabular text-xs text-zinc-400 whitespace-nowrap">
                        {p.lastLoginAt
                          ? new Date(p.lastLoginAt).toLocaleString()
                          : 'Never'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isRowOwner ? (
                          <span className="text-xs text-zinc-600">DB Console Locked</span>
                        ) : (
                          <button
                            type="button"
                            disabled={!isOnline || savingId === p.id}
                            onClick={() => handleSaveProfile(p.id)}
                            className="border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-50 cursor-pointer"
                          >
                            {savingId === p.id ? 'Saving...' : 'Apply'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pre-Authorized Allowlist */}
      <section>
        <h2 className="font-display text-base font-semibold text-zinc-100 mb-3">
          03. Pre-Authorized Email Allowlist
        </h2>
        <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
          {authorizedEmails.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              No additional staff emails pre-authorized yet. Add a team member above when ready to
              onboard store managers or cashiers.
            </div>
          ) : (
            authorizedEmails.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3.5 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-100 truncate">
                    {item.displayName}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {item.email} · <span className="capitalize text-[#D4AF37]">{item.assignedRole}</span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isOnline}
                  onClick={() => handleRemoveAuth(item.id)}
                  aria-label={`Remove ${item.email}`}
                  className="p-2 text-zinc-400 hover:text-red-400 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Audit Log */}
      <section>
        <h2 className="font-display text-base font-semibold text-zinc-100 mb-3">
          04. Security & Configuration Audit Trail
        </h2>
        <div className="border border-zinc-800 bg-[#111114] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-zinc-500">
                    No audit entries recorded yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#16161B]/60">
                    <td className="px-4 py-3 font-mono-tabular text-zinc-400 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-200 whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="px-4 py-3 text-zinc-400 whitespace-nowrap">
                      {log.actorEmail}
                    </td>
                    <td className="px-4 py-3 text-zinc-300">{log.details}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
