import React, { useEffect, useState } from 'react';
import {
  Clock,
  Lock,
  Shield,
  ShieldAlert,
  Trash2,
  Unlock,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AuditLog,
  AuthorizedEmail,
  EmployeeAssignableRole,
  Profile,
} from '../types.ts';
import {
  authorizeTeamEmail,
  deleteAuthorizedEmail,
  fetchAuditLogs,
  fetchTeamAccess,
  lockEmployeeAccount,
  unlockEmployeeAccount,
  updateTeamProfile,
} from '../lib/api.ts';
import {
  ASSIGNABLE_EMPLOYEE_ROLES,
  EMPLOYEE_ROLE_MATRIX,
  getRoleAccessSummary,
  getRoleDisplayLabel,
  normalizeRole,
} from '../lib/roles.ts';
import { EmployeeAttendanceTab } from './EmployeeAttendanceTab.tsx';
import { FirestoreErrorBoundary } from './FirestoreErrorBoundary.tsx';

interface AccessTeamViewProps {
  profile?: Profile;
  isOwner: boolean;
  isOnline: boolean;
  onDataChanged: () => void;
  onOpenSecurityCenter?: () => void;
}

type EmployeeTab = 'permissions' | 'attendance';

function toAssignableRole(role?: string | null): EmployeeAssignableRole {
  const norm = normalizeRole(role);
  if (
    norm === 'manager' ||
    norm === 'accountant' ||
    norm === 'cashier' ||
    norm === 'stock_controller' ||
    norm === 'customer_support' ||
    norm === 'auditor' ||
    norm === 'customer'
  ) {
    return norm;
  }
  return 'auditor';
}

export const AccessTeamView: React.FC<AccessTeamViewProps> = ({
  profile,
  isOwner,
  isOnline,
  onDataChanged,
  onOpenSecurityCenter,
}) => {
  const [activeTab, setActiveTab] = useState<EmployeeTab>(() =>
    isOwner ? 'permissions' : 'attendance'
  );
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [authorizedEmails, setAuthorizedEmails] = useState<AuthorizedEmail[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<EmployeeAssignableRole>('manager');
  const [newNotes, setNewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [pendingEdits, setPendingEdits] = useState<
    Record<
      number,
      {
        role: EmployeeAssignableRole;
        status: 'active' | 'locked' | 'suspended';
      }
    >
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [lockBusyId, setLockBusyId] = useState<number | null>(null);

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
        {
          role: EmployeeAssignableRole;
          status: 'active' | 'locked' | 'suspended';
        }
      > = {};
      for (const p of accessData.profiles) {
        if (p.role !== 'owner') {
          initialEdits[p.id] = {
            role: toAssignableRole(p.role),
            status:
              p.status === 'locked'
                ? 'locked'
                : p.status === 'suspended'
                  ? 'suspended'
                  : 'active',
          };
        }
      }
      setPendingEdits(initialEdits);
    } catch (err: any) {
      setError(err?.message || 'Unable to load employee access control records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [isOwner, isOnline]);

  const renderHeaderAndTabs = () => (
    <div className="border-b border-zinc-800 pb-5 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#D4AF37] font-medium mb-1">
            Employees ·{' '}
            {activeTab === 'attendance'
              ? 'Attendance & shift clock'
              : 'Individual accounts & role access'}
          </p>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            {activeTab === 'attendance'
              ? 'Staff Attendance & Timestamps'
              : 'Employee Access Management'}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {activeTab === 'attendance'
              ? 'Clock in and out with server-verified Firestore timestamps and review shift records.'
              : 'Provision individual employee accounts, enforce the 7-role InnoWear permission matrix, and lock compromised accounts.'}
          </p>
        </div>

        {isOwner && onOpenSecurityCenter && (
          <button
            type="button"
            onClick={onOpenSecurityCenter}
            className="min-h-[40px] inline-flex items-center gap-2 border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer shrink-0"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>Open Security Center</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isOwner && (
          <button
            type="button"
            onClick={() => setActiveTab('permissions')}
            className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
              activeTab === 'permissions'
                ? 'bg-[#D4AF37]/15 text-[#F3E5AB] border-[#D4AF37]/50'
                : 'bg-[#111114] text-zinc-400 border-zinc-800 hover:text-zinc-100'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Employee Accounts &amp; Roles
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('attendance')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
            activeTab === 'attendance'
              ? 'bg-[#D4AF37]/15 text-[#F3E5AB] border-[#D4AF37]/50'
              : 'bg-[#111114] text-zinc-400 border-zinc-800 hover:text-zinc-100'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          Attendance
        </button>
      </div>
    </div>
  );

  if (activeTab === 'attendance' || !isOwner) {
    return (
      <div className="space-y-8">
        {renderHeaderAndTabs()}
        {activeTab === 'attendance' ? (
          <FirestoreErrorBoundary title="Attendance Data Error">
            <EmployeeAttendanceTab
              profile={profile}
              isOwner={isOwner}
              isOnline={isOnline}
            />
          </FirestoreErrorBoundary>
        ) : (
          <div className="border border-zinc-800 bg-[#111114] p-8 max-w-2xl">
            <div className="flex items-center gap-2.5 text-[#D4AF37] mb-3">
              <Shield className="h-5 w-5" />
              <span className="text-xs font-medium">Restricted Area</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-zinc-50">
              CEO Authority Required
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Only the verified InnoWear CEO account may provision individual employee accounts,
              assign role permissions, or lock/unlock staff access.
            </p>
          </div>
        )}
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
      setNotice(
        `Individual employee account authorized for ${getRoleDisplayLabel(newRole)}.`
      );
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      setError(err?.message || 'Failed to authorize employee account.');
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
      setNotice('Employee role and status updated.');
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      setError(err?.message || 'Failed to update employee access.');
    } finally {
      setSavingId(null);
    }
  };

  const handleQuickLockToggle = async (member: Profile) => {
    if (!isOnline) return;
    setLockBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      if (member.status === 'locked') {
        await unlockEmployeeAccount(member.id, 'Unlocked from Employee Access Management.');
        setNotice(`Unlocked ${member.email}.`);
      } else {
        await lockEmployeeAccount(member.id, {
          reason: 'Locked by CEO via Employee Access Management.',
          durationMinutes: 60,
        });
        setNotice(`Locked ${member.email} due to security hold.`);
      }
      await loadAll();
      onDataChanged();
    } catch (err: any) {
      setError(err?.message || 'Unable to change account lock status.');
    } finally {
      setLockBusyId(null);
    }
  };

  const handleRemoveAuth = async (id: number) => {
    if (!isOnline) return;
    setError(null);
    setNotice(null);
    try {
      await deleteAuthorizedEmail(id);
      setNotice('Pre-authorized employee invitation removed.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to remove authorization.');
    }
  };

  return (
    <div className="space-y-8">
      {renderHeaderAndTabs()}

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
          Reconnect to the internet to load or modify live employee access records.
        </div>
      )}

      {/* 7-Role Access Matrix Reference */}
      <section className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-zinc-100">
              Employee Role Access Matrix
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Every employee receives an individual account scoped to one of the 7 enterprise roles
              below.
            </p>
          </div>
          <span className="text-[11px] font-mono-tabular text-[#D4AF37]">
            7 Enterprise Roles · Zero Shared Logins
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {EMPLOYEE_ROLE_MATRIX.map((def) => (
            <div
              key={def.role}
              className="border border-zinc-800 bg-[#09090B] p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#F3E5AB]">{def.label}</p>
                {def.isReadOnly && (
                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 border border-zinc-700 text-zinc-300">
                    Read-Only
                  </span>
                )}
              </div>
              <p className="text-xs font-medium text-zinc-200">{def.accessSummary}</p>
              <p className="text-[11px] text-zinc-500 leading-relaxed">{def.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Pre-Authorize Individual Employee Account */}
      <section className="border border-zinc-800 bg-[#111114] p-6">
        <div className="flex items-center gap-2 mb-4">
          <UserPlus className="h-4 w-4 text-[#D4AF37]" />
          <h2 className="font-display text-base font-semibold text-zinc-100">
            01. Create Individual Employee Account
          </h2>
        </div>

        <form onSubmit={handleAuthorize} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Employee Email (Unique)
            </label>
            <input
              type="email"
              required
              disabled={!isOnline}
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="staff@innowear.zm"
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
              Role Access
            </label>
            <select
              disabled={!isOnline}
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as EmployeeAssignableRole)}
              className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
            >
              {ASSIGNABLE_EMPLOYEE_ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label} ({r.accessSummary})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-zinc-300 mb-2">
              Department / Note
            </label>
            <input
              type="text"
              disabled={!isOnline}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="e.g. Lusaka Branch"
              className="min-h-[42px] w-full border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-sm text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={!isOnline || submitting}
              className="min-h-[42px] w-full bg-[#D4AF37] px-4 py-2 text-sm font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Provisioning...' : 'Authorize Account'}
            </button>
          </div>
        </form>
      </section>

      {/* Registered Individual Employee Accounts */}
      <section>
        <h2 className="font-display text-base font-semibold text-zinc-100 mb-3">
          02. Individual Employee Accounts
        </h2>
        <div className="border border-zinc-800 bg-[#111114] overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Employee</th>
                <th className="px-4 py-3 font-medium">Role Access</th>
                <th className="px-4 py-3 font-medium">Account Status</th>
                <th className="px-4 py-3 font-medium">Security / Last Sign-In</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-xs text-zinc-500">
                    Loading employee accounts...
                  </td>
                </tr>
              ) : profiles.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-xs text-zinc-500">
                    No employee accounts recorded yet.
                  </td>
                </tr>
              ) : (
                profiles.map((p) => {
                  const isRowOwner = p.role === 'owner';
                  const edit = pendingEdits[p.id];
                  const isLocked = p.status === 'locked';
                  const isLockBusy = lockBusyId === p.id;
                  return (
                    <tr key={p.id} className="hover:bg-[#16161B]/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-100">{p.displayName}</p>
                        <p className="text-xs text-zinc-500">{p.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        {isRowOwner ? (
                          <div>
                            <span className="text-xs font-semibold text-[#D4AF37]">CEO</span>
                            <p className="text-[11px] text-zinc-500">Full system control</p>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <select
                              disabled={!isOnline}
                              value={edit?.role || 'auditor'}
                              onChange={(e) =>
                                setPendingEdits((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    ...(prev[p.id] || { status: 'active', role: 'auditor' }),
                                    role: e.target.value as EmployeeAssignableRole,
                                  },
                                }))
                              }
                              className="border border-zinc-800 bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                            >
                              {ASSIGNABLE_EMPLOYEE_ROLES.map((r) => (
                                <option key={r.value} value={r.value}>
                                  {r.label}
                                </option>
                              ))}
                            </select>
                            <p className="text-[11px] text-zinc-500">
                              {getRoleAccessSummary(edit?.role || p.role)}
                            </p>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isRowOwner ? (
                          <span className="text-xs text-emerald-400">Active</span>
                        ) : (
                          <div className="space-y-1">
                            <select
                              disabled={!isOnline}
                              value={edit?.status || 'active'}
                              onChange={(e) =>
                                setPendingEdits((prev) => ({
                                  ...prev,
                                  [p.id]: {
                                    ...(prev[p.id] || { status: 'active', role: 'auditor' }),
                                    status: e.target.value as 'active' | 'locked' | 'suspended',
                                  },
                                }))
                              }
                              className={`border px-2.5 py-1.5 text-xs focus:border-[#D4AF37] focus:outline-none ${
                                isLocked
                                  ? 'border-red-500/50 bg-red-950/30 text-red-200'
                                  : 'border-zinc-800 bg-[#09090B] text-zinc-100'
                              }`}
                            >
                              <option value="active">Active</option>
                              <option value="locked">Locked</option>
                              <option value="suspended">Suspended</option>
                            </select>
                            {isLocked && p.lockedReason && (
                              <p className="text-[11px] text-red-300 max-w-[200px] truncate">
                                {p.lockedReason}
                              </p>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-400 whitespace-nowrap">
                        <p className="font-mono-tabular">
                          {p.lastLoginAt
                            ? new Date(p.lastLoginAt).toLocaleString()
                            : 'Never signed in'}
                        </p>
                        {(p.failedAttemptsCount || 0) > 0 && (
                          <p className="text-[11px] text-amber-300 font-mono-tabular mt-0.5">
                            {p.failedAttemptsCount} failed attempt
                            {p.failedAttemptsCount === 1 ? '' : 's'}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isRowOwner ? (
                          <span className="text-xs text-zinc-600">DB Console Locked</span>
                        ) : (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!isOnline || isLockBusy}
                              onClick={() => void handleQuickLockToggle(p)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                                isLocked
                                  ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300 hover:bg-emerald-950/40'
                                  : 'border-red-500/40 bg-red-950/20 text-red-300 hover:bg-red-950/40'
                              }`}
                            >
                              {isLocked ? (
                                <>
                                  <Unlock className="h-3 w-3" />
                                  <span>{isLockBusy ? '...' : 'Unlock'}</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="h-3 w-3" />
                                  <span>{isLockBusy ? '...' : 'Lock'}</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={!isOnline || savingId === p.id}
                              onClick={() => void handleSaveProfile(p.id)}
                              className="border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#D4AF37] hover:text-[#F3E5AB] disabled:opacity-50 cursor-pointer"
                            >
                              {savingId === p.id ? 'Saving...' : 'Apply'}
                            </button>
                          </div>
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
          03. Pre-Authorized Employee Invitations
        </h2>
        <div className="border border-zinc-800 bg-[#111114] divide-y divide-zinc-800/80">
          {authorizedEmails.length === 0 ? (
            <div className="p-6 text-xs text-zinc-500">
              No pending employee invitations queued. Add an employee email above to pre-provision
              their individual role access.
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
                    {item.email} ·{' '}
                    <span className="text-[#D4AF37]">
                      {getRoleDisplayLabel(item.assignedRole)}
                    </span>{' '}
                    ({getRoleAccessSummary(item.assignedRole)})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!isOnline}
                  onClick={() => void handleRemoveAuth(item.id)}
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
          04. Security &amp; Access Audit Trail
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
