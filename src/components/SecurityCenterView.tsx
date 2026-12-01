import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import type {
  Profile,
  SecurityCenterOverviewPayload,
  SecurityIncidentRecord,
  SecurityIncidentSeverity,
  SecurityIncidentStatus,
  SecurityPolicyConfig,
} from '../types.ts';
import {
  fetchSecurityCenterOverview,
  lockEmployeeAccount,
  saveSecurityPolicies,
  unlockEmployeeAccount,
  updateSecurityIncident,
} from '../lib/api.ts';
import { getRoleAccessSummary, getRoleDisplayLabel } from '../lib/roles.ts';

interface SecurityCenterViewProps {
  isOwner: boolean;
  isOnline: boolean;
  onDataChanged?: () => void;
  onManageEmployees?: () => void;
}

type SecurityTab = 'incidents' | 'accounts' | 'policies';

function severityTone(severity: SecurityIncidentSeverity): string {
  switch (severity) {
    case 'critical':
      return 'border-red-500/40 bg-red-950/30 text-red-300';
    case 'high':
      return 'border-amber-500/40 bg-amber-950/30 text-amber-300';
    case 'medium':
      return 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F3E5AB]';
    case 'low':
    default:
      return 'border-zinc-700 bg-zinc-900 text-zinc-300';
  }
}

function statusTone(status: SecurityIncidentStatus): string {
  switch (status) {
    case 'open':
      return 'border-red-500/40 bg-red-950/30 text-red-300';
    case 'investigating':
      return 'border-amber-500/40 bg-amber-950/30 text-amber-300';
    case 'resolved':
      return 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300';
    case 'dismissed':
    default:
      return 'border-zinc-700 bg-zinc-900 text-zinc-400';
  }
}

function accountStatusTone(status: Profile['status']): string {
  switch (status) {
    case 'active':
      return 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300';
    case 'locked':
      return 'border-red-500/40 bg-red-950/30 text-red-300';
    case 'suspended':
      return 'border-amber-500/40 bg-amber-950/30 text-amber-300';
    case 'pending':
    default:
      return 'border-zinc-700 bg-zinc-900 text-zinc-300';
  }
}

export const SecurityCenterView: React.FC<SecurityCenterViewProps> = ({
  isOwner,
  isOnline,
  onDataChanged,
  onManageEmployees,
}) => {
  const [activeTab, setActiveTab] = useState<SecurityTab>('incidents');
  const [overview, setOverview] = useState<SecurityCenterOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<'all' | SecurityIncidentStatus>('all');
  const [severityFilter, setSeverityFilter] = useState<'all' | SecurityIncidentSeverity>('all');
  const [search, setSearch] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [updatingIncidentId, setUpdatingIncidentId] = useState<number | null>(null);

  const [lockTargetId, setLockTargetId] = useState<number | null>(null);
  const [lockReasonDraft, setLockReasonDraft] = useState('');
  const [lockDurationMinutes, setLockDurationMinutes] = useState<string>('60');
  const [accountBusyId, setAccountBusyId] = useState<number | null>(null);

  const [policyDraft, setPolicyDraft] = useState<SecurityPolicyConfig | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!isOnline) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSecurityCenterOverview();
      setOverview(data);
      setPolicyDraft(data.policy);
      setNoteDrafts((prev) => {
        const next = { ...prev };
        for (const inc of data.incidents) {
          if (next[inc.id] === undefined) {
            next[inc.id] = inc.resolutionNotes || '';
          }
        }
        return next;
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to load Security Center records.');
    } finally {
      setLoading(false);
    }
  }, [isOnline]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredIncidents = useMemo(() => {
    const items = overview?.incidents || [];
    const q = search.trim().toLowerCase();
    return items.filter((inc) => {
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (severityFilter !== 'all' && inc.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        inc.incidentRef.toLowerCase().includes(q) ||
        inc.title.toLowerCase().includes(q) ||
        inc.details.toLowerCase().includes(q) ||
        inc.targetEmail.toLowerCase().includes(q) ||
        inc.category.toLowerCase().includes(q) ||
        inc.sourceIp.toLowerCase().includes(q)
      );
    });
  }, [overview?.incidents, statusFilter, severityFilter, search]);

  const handleUpdateIncident = async (
    incident: SecurityIncidentRecord,
    nextStatus: SecurityIncidentStatus
  ) => {
    if (!isOwner || !isOnline) return;
    setUpdatingIncidentId(incident.id);
    setError(null);
    setNotice(null);
    try {
      await updateSecurityIncident(incident.id, {
        status: nextStatus,
        resolutionNotes: (noteDrafts[incident.id] ?? incident.resolutionNotes ?? '').trim(),
      });
      setNotice(`Incident ${incident.incidentRef} marked as ${nextStatus}.`);
      await loadOverview();
      onDataChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to update incident.');
    } finally {
      setUpdatingIncidentId(null);
    }
  };

  const handleLockAccount = async (profile: Profile) => {
    if (!isOwner || !isOnline) return;
    setAccountBusyId(profile.id);
    setError(null);
    setNotice(null);
    try {
      const parsedDuration = Number(lockDurationMinutes);
      await lockEmployeeAccount(profile.id, {
        reason:
          lockReasonDraft.trim() ||
          'Manually locked by CEO during security review.',
        durationMinutes:
          Number.isFinite(parsedDuration) && parsedDuration > 0 ? parsedDuration : null,
      });
      setLockTargetId(null);
      setLockReasonDraft('');
      setNotice(`Account ${profile.email} has been locked.`);
      await loadOverview();
      onDataChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to lock employee account.');
    } finally {
      setAccountBusyId(null);
    }
  };

  const handleQuickLockByEmail = async (email: string, incidentRef: string) => {
    if (!isOwner || !isOnline || !overview) return;
    const match = overview.accounts.find(
      (a) => a.email.toLowerCase() === email.toLowerCase() && a.role !== 'owner'
    );
    if (!match) {
      setError(`No non-owner staff profile matches ${email}.`);
      return;
    }
    setAccountBusyId(match.id);
    setError(null);
    setNotice(null);
    try {
      await lockEmployeeAccount(match.id, {
        reason: `Locked by CEO following incident ${incidentRef}.`,
        durationMinutes: overview.policy.lockoutDurationMinutes || 60,
      });
      setNotice(`Account ${match.email} locked from incident ${incidentRef}.`);
      await loadOverview();
      onDataChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to lock account.');
    } finally {
      setAccountBusyId(null);
    }
  };

  const handleUnlockAccount = async (profile: Profile) => {
    if (!isOwner || !isOnline) return;
    setAccountBusyId(profile.id);
    setError(null);
    setNotice(null);
    try {
      await unlockEmployeeAccount(profile.id, 'Unlocked by CEO in Security Center.');
      setNotice(`Account ${profile.email} unlocked and active.`);
      await loadOverview();
      onDataChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to unlock employee account.');
    } finally {
      setAccountBusyId(null);
    }
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !isOnline || !policyDraft) return;
    setSavingPolicy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saveSecurityPolicies({
        autoLockEnabled: policyDraft.autoLockEnabled,
        maxFailedAttempts: Number(policyDraft.maxFailedAttempts),
        lockoutDurationMinutes: Number(policyDraft.lockoutDurationMinutes),
        unlockSessionMinutes: Number(policyDraft.unlockSessionMinutes),
        minPasscodeLength: Number(policyDraft.minPasscodeLength),
        requireFingerprintForManagers: policyDraft.requireFingerprintForManagers,
        lockOnPrivilegeEscalation: policyDraft.lockOnPrivilegeEscalation,
        alertOnSuspiciousActivity: policyDraft.alertOnSuspiciousActivity,
        enforceAfterHoursLock: policyDraft.enforceAfterHoursLock,
      });
      setPolicyDraft(res.policy);
      setNotice('System security policies saved and enforced immediately.');
      await loadOverview();
      onDataChanged?.();
    } catch (err: any) {
      setError(err?.message || 'Unable to update security policies.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const stats = overview?.stats || {
    openIncidentsCount: 0,
    investigatingCount: 0,
    criticalOpenCount: 0,
    resolvedCount: 0,
    lockedAccountsCount: 0,
    suspendedAccountsCount: 0,
    activeEmployeesCount: 0,
    suspiciousLast24hCount: 0,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-zinc-800 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#D4AF37] mb-1">
            Security &amp; Governance · INNOWEAR FASHION COLLECTION IEM
          </p>
          <h1 className="font-display text-2xl font-semibold text-zinc-50">
            Security Center &amp; Incident Response
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Monitor suspicious login or privilege activity, lock compromised employee accounts,
            configure system security policies, and resolve security incidents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onManageEmployees && (
            <button
              type="button"
              onClick={onManageEmployees}
              className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-800 bg-[#111114] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-[#D4AF37]" />
              <span>Employee Roles</span>
            </button>
          )}
          <button
            type="button"
            disabled={!isOnline || loading}
            onClick={() => void loadOverview()}
            className="min-h-[40px] inline-flex items-center gap-2 border border-zinc-800 bg-[#111114] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:border-[#D4AF37]/60 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {!isOwner && (
        <div className="border border-zinc-800 bg-[#111114] px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-300">
          <Eye className="h-4 w-4 text-[#D4AF37] shrink-0" />
          <span>
            Auditor Read-Only Mode — You can inspect security incidents, locked accounts, and system
            policies. Policy updates and account lock/unlock actions require CEO authority.
          </span>
        </div>
      )}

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

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-zinc-800 bg-[#111114] divide-y sm:divide-y-0 sm:gap-px sm:bg-zinc-800">
        <div className="bg-[#111114] p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Open Incidents</p>
          <p
            className={`mt-2 font-mono-tabular text-2xl font-semibold ${
              stats.openIncidentsCount > 0 ? 'text-amber-400' : 'text-zinc-50'
            }`}
          >
            {stats.openIncidentsCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500 font-mono-tabular">
            {stats.suspiciousLast24hCount} events in last 24h
          </p>
        </div>

        <div className="bg-[#111114] p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Critical Alerts</p>
          <p
            className={`mt-2 font-mono-tabular text-2xl font-semibold ${
              stats.criticalOpenCount > 0 ? 'text-red-400' : 'text-emerald-400'
            }`}
          >
            {stats.criticalOpenCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Active high/critical incidents</p>
        </div>

        <div className="bg-[#111114] p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Locked Accounts</p>
          <p
            className={`mt-2 font-mono-tabular text-2xl font-semibold ${
              stats.lockedAccountsCount > 0 ? 'text-red-400' : 'text-zinc-50'
            }`}
          >
            {stats.lockedAccountsCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500 font-mono-tabular">
            {stats.suspendedAccountsCount} suspended manually
          </p>
        </div>

        <div className="bg-[#111114] p-5">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Active Employees</p>
          <p className="mt-2 font-mono-tabular text-2xl font-semibold text-[#D4AF37]">
            {stats.activeEmployeesCount}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Individual staff accounts</p>
        </div>
      </section>

      {/* Section Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-4">
        <button
          type="button"
          onClick={() => setActiveTab('incidents')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
            activeTab === 'incidents'
              ? 'bg-[#D4AF37]/15 text-[#F3E5AB] border-[#D4AF37]/50'
              : 'bg-[#111114] text-zinc-400 border-zinc-800 hover:text-zinc-100'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          <span>Security Incidents ({overview?.incidents.length ?? 0})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
            activeTab === 'accounts'
              ? 'bg-[#D4AF37]/15 text-[#F3E5AB] border-[#D4AF37]/50'
              : 'bg-[#111114] text-zinc-400 border-zinc-800 hover:text-zinc-100'
          }`}
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Account Lockouts ({overview?.accounts.length ?? 0})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('policies')}
          className={`min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
            activeTab === 'policies'
              ? 'bg-[#D4AF37]/15 text-[#F3E5AB] border-[#D4AF37]/50'
              : 'bg-[#111114] text-zinc-400 border-zinc-800 hover:text-zinc-100'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>Security Policies</span>
        </button>
      </div>

      {/* Tab 1: Incidents */}
      {activeTab === 'incidents' && (
        <section className="space-y-4">
          <div className="border border-zinc-800 bg-[#111114] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by ref, email, IP, or event detail..."
                className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] pl-8 pr-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | SecurityIncidentStatus)}
                className="min-h-[38px] border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="investigating">Investigating</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>

              <select
                value={severityFilter}
                onChange={(e) =>
                  setSeverityFilter(e.target.value as 'all' | SecurityIncidentSeverity)
                }
                className="min-h-[38px] border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="border border-zinc-800 bg-[#111114] p-8 text-center text-xs text-zinc-500">
              Loading security incidents...
            </div>
          ) : filteredIncidents.length === 0 ? (
            <div className="border border-zinc-800 bg-[#111114] p-8 text-center space-y-2">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 mx-auto" />
              <p className="text-sm font-medium text-zinc-200">No security incidents found</p>
              <p className="text-xs text-zinc-500">
                Suspicious login bursts, failed management passcode probes, and privilege violation
                attempts appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredIncidents.map((inc) => {
                const targetAccount = overview?.accounts.find(
                  (a) =>
                    a.email.toLowerCase() === inc.targetEmail.toLowerCase() &&
                    a.role !== 'owner'
                );
                const busy = updatingIncidentId === inc.id;

                return (
                  <div
                    key={inc.id}
                    className="border border-zinc-800 bg-[#111114] p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono-tabular font-semibold text-[#D4AF37]">
                            {inc.incidentRef}
                          </span>
                          <span
                            className={`px-2 py-0.5 border uppercase tracking-wider font-medium ${severityTone(
                              inc.severity
                            )}`}
                          >
                            {inc.severity}
                          </span>
                          <span
                            className={`px-2 py-0.5 border uppercase tracking-wider font-medium ${statusTone(
                              inc.status
                            )}`}
                          >
                            {inc.status}
                          </span>
                          {inc.autoLocked && (
                            <span className="px-2 py-0.5 border border-red-500/40 bg-red-950/40 text-red-200 font-medium">
                              Account Auto-Locked
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm sm:text-base font-semibold text-zinc-100">
                          {inc.title}
                        </h3>
                        <p className="text-xs text-zinc-300 leading-relaxed">{inc.details}</p>
                      </div>

                      <div className="text-xs text-zinc-400 font-mono-tabular shrink-0 space-y-0.5 sm:text-right">
                        <p>{new Date(inc.createdAt).toLocaleString()}</p>
                        {inc.targetEmail && <p className="text-zinc-300">{inc.targetEmail}</p>}
                        {inc.sourceIp && <p className="text-zinc-500">IP: {inc.sourceIp}</p>}
                      </div>
                    </div>

                    {isOwner ? (
                      <div className="pt-3 border-t border-zinc-800/80 flex flex-col lg:flex-row lg:items-center gap-3">
                        <input
                          type="text"
                          disabled={!isOnline || busy}
                          value={noteDrafts[inc.id] ?? inc.resolutionNotes ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [inc.id]: e.target.value,
                            }))
                          }
                          placeholder="Add investigation or resolution note..."
                          className="min-h-[38px] flex-1 border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                        />

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {inc.status !== 'investigating' && (
                            <button
                              type="button"
                              disabled={!isOnline || busy}
                              onClick={() => void handleUpdateIncident(inc, 'investigating')}
                              className="min-h-[36px] border border-amber-500/40 bg-amber-950/20 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-950/40 disabled:opacity-50 cursor-pointer"
                            >
                              Investigate
                            </button>
                          )}
                          {inc.status !== 'resolved' && (
                            <button
                              type="button"
                              disabled={!isOnline || busy}
                              onClick={() => void handleUpdateIncident(inc, 'resolved')}
                              className="min-h-[36px] border border-emerald-500/40 bg-emerald-950/20 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-950/40 disabled:opacity-50 cursor-pointer"
                            >
                              Resolve
                            </button>
                          )}
                          {inc.status !== 'dismissed' && (
                            <button
                              type="button"
                              disabled={!isOnline || busy}
                              onClick={() => void handleUpdateIncident(inc, 'dismissed')}
                              className="min-h-[36px] border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-zinc-100 disabled:opacity-50 cursor-pointer"
                            >
                              Dismiss
                            </button>
                          )}

                          {targetAccount && targetAccount.status !== 'locked' && (
                            <button
                              type="button"
                              disabled={!isOnline || accountBusyId === targetAccount.id}
                              onClick={() =>
                                void handleQuickLockByEmail(targetAccount.email, inc.incidentRef)
                              }
                              className="min-h-[36px] inline-flex items-center gap-1.5 border border-red-500/50 bg-red-950/30 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-950/50 disabled:opacity-50 cursor-pointer"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>Lock Account</span>
                            </button>
                          )}

                          {targetAccount && targetAccount.status === 'locked' && (
                            <button
                              type="button"
                              disabled={!isOnline || accountBusyId === targetAccount.id}
                              onClick={() => void handleUnlockAccount(targetAccount)}
                              className="min-h-[36px] inline-flex items-center gap-1.5 border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-medium text-[#F3E5AB] hover:bg-[#D4AF37]/20 disabled:opacity-50 cursor-pointer"
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              <span>Unlock Account</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      inc.resolutionNotes && (
                        <div className="pt-2 border-t border-zinc-800/80 text-xs text-zinc-400">
                          Resolution Note:{' '}
                          <span className="text-zinc-200">{inc.resolutionNotes}</span>
                        </div>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Account Lockout Controls */}
      {activeTab === 'accounts' && (
        <section className="border border-zinc-800 bg-[#111114] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">Employee Account</th>
                <th className="px-4 py-3 font-medium">Role Access</th>
                <th className="px-4 py-3 font-medium">Security State</th>
                <th className="px-4 py-3 font-medium">Failed Attempts</th>
                <th className="px-4 py-3 font-medium">Lock Details</th>
                <th className="px-4 py-3 font-medium text-right">CEO Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    Loading employee accounts...
                  </td>
                </tr>
              ) : !overview || overview.accounts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                    No employee accounts found.
                  </td>
                </tr>
              ) : (
                overview.accounts.map((acc) => {
                  const isRowOwner = acc.role === 'owner';
                  const isBusy = accountBusyId === acc.id;
                  const showLockForm = lockTargetId === acc.id;

                  return (
                    <React.Fragment key={acc.id}>
                      <tr className="hover:bg-[#16161B]/60">
                        <td className="px-4 py-3.5">
                          <p className="text-sm font-medium text-zinc-100">{acc.displayName}</p>
                          <p className="text-zinc-400">{acc.email}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-[#F3E5AB]">
                            {getRoleDisplayLabel(acc.role)}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {getRoleAccessSummary(acc.role)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 border uppercase tracking-wider font-medium ${accountStatusTone(
                              acc.status
                            )}`}
                          >
                            {acc.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono-tabular">
                          <span
                            className={
                              (acc.failedAttemptsCount || 0) > 0
                                ? 'text-amber-300 font-semibold'
                                : 'text-zinc-500'
                            }
                          >
                            {acc.failedAttemptsCount || 0}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 max-w-xs">
                          {acc.status === 'locked' ? (
                            <div className="space-y-0.5">
                              <p className="text-red-300">
                                {acc.lockedReason || 'Locked for suspicious activity'}
                              </p>
                              <p className="text-[11px] text-zinc-500 font-mono-tabular">
                                {acc.lockedUntil
                                  ? `Auto-unlock: ${new Date(acc.lockedUntil).toLocaleString()}`
                                  : 'Manual CEO unlock required'}
                              </p>
                            </div>
                          ) : (
                            <span className="text-zinc-500">
                              {acc.lastLoginAt
                                ? `Last login ${new Date(acc.lastLoginAt).toLocaleString()}`
                                : 'No active lock'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {isRowOwner ? (
                            <span className="text-zinc-600">Protected CEO</span>
                          ) : !isOwner ? (
                            <span className="text-zinc-600">Read-Only</span>
                          ) : acc.status === 'locked' ? (
                            <button
                              type="button"
                              disabled={!isOnline || isBusy}
                              onClick={() => void handleUnlockAccount(acc)}
                              className="inline-flex items-center gap-1.5 border border-emerald-500/50 bg-emerald-950/30 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-950/50 disabled:opacity-50 cursor-pointer"
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              <span>{isBusy ? 'Unlocking...' : 'Unlock Account'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={!isOnline || isBusy}
                              onClick={() => {
                                setLockTargetId(showLockForm ? null : acc.id);
                                setLockReasonDraft('');
                                setLockDurationMinutes(
                                  String(overview.policy.lockoutDurationMinutes || 60)
                                );
                              }}
                              className="inline-flex items-center gap-1.5 border border-red-500/40 bg-red-950/20 px-3 py-1.5 text-xs font-medium text-red-200 hover:bg-red-950/40 disabled:opacity-50 cursor-pointer"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>{showLockForm ? 'Cancel' : 'Lock Account'}</span>
                            </button>
                          )}
                        </td>
                      </tr>

                      {showLockForm && isOwner && !isRowOwner && (
                        <tr className="bg-[#09090B]">
                          <td colSpan={6} className="px-4 py-4">
                            <div className="flex flex-col md:flex-row md:items-end gap-3">
                              <div className="flex-1">
                                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                                  Lock Reason for {acc.displayName}
                                </label>
                                <input
                                  type="text"
                                  value={lockReasonDraft}
                                  onChange={(e) => setLockReasonDraft(e.target.value)}
                                  placeholder="e.g. Suspicious off-hours access attempts"
                                  className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none"
                                />
                              </div>
                              <div className="w-full md:w-48">
                                <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                                  Lockout Duration (mins, 0 = manual)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={43200}
                                  value={lockDurationMinutes}
                                  onChange={(e) => setLockDurationMinutes(e.target.value)}
                                  className="min-h-[38px] w-full border border-zinc-800 bg-[#111114] px-3 py-1.5 text-xs text-zinc-100 font-mono-tabular focus:border-[#D4AF37] focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                disabled={!isOnline || isBusy}
                                onClick={() => void handleLockAccount(acc)}
                                className="min-h-[38px] bg-red-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                              >
                                {isBusy ? 'Locking...' : 'Confirm Lock'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      )}

      {/* Tab 3: System Security Policies */}
      {activeTab === 'policies' && policyDraft && (
        <form onSubmit={handleSavePolicies} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Thresholds & Session Policy */}
            <div className="border border-zinc-800 bg-[#111114] p-6 space-y-5">
              <div className="flex items-center gap-2 border-b border-zinc-800 pb-3">
                <KeyRound className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="font-display text-base font-semibold text-zinc-100">
                  Authentication &amp; Lockout Thresholds
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Max Failed Attempts Before Auto-Lock
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={20}
                    disabled={!isOwner || !isOnline}
                    value={policyDraft.maxFailedAttempts}
                    onChange={(e) =>
                      setPolicyDraft((prev) =>
                        prev ? { ...prev, maxFailedAttempts: Number(e.target.value) } : prev
                      )
                    }
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm font-mono-tabular text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Auto-Lockout Duration (Minutes, 0 = manual)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10080}
                    disabled={!isOwner || !isOnline}
                    value={policyDraft.lockoutDurationMinutes}
                    onChange={(e) =>
                      setPolicyDraft((prev) =>
                        prev ? { ...prev, lockoutDurationMinutes: Number(e.target.value) } : prev
                      )
                    }
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm font-mono-tabular text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Dashboard Unlock Session TTL (Minutes)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={1440}
                    disabled={!isOwner || !isOnline}
                    value={policyDraft.unlockSessionMinutes}
                    onChange={(e) =>
                      setPolicyDraft((prev) =>
                        prev ? { ...prev, unlockSessionMinutes: Number(e.target.value) } : prev
                      )
                    }
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm font-mono-tabular text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Minimum Passcode Length (Characters)
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={32}
                    disabled={!isOwner || !isOnline}
                    value={policyDraft.minPasscodeLength}
                    onChange={(e) =>
                      setPolicyDraft((prev) =>
                        prev ? { ...prev, minPasscodeLength: Number(e.target.value) } : prev
                      )
                    }
                    className="min-h-[40px] w-full border border-zinc-800 bg-[#09090B] px-3 py-2 text-sm font-mono-tabular text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            {/* Automated Protection Rules */}
            <div className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
              <div className="flex items-center gap-2 border-b border-zinc-800 pb-3">
                <Shield className="h-4 w-4 text-[#D4AF37]" />
                <h2 className="font-display text-base font-semibold text-zinc-100">
                  Automated Protection &amp; Alerting Rules
                </h2>
              </div>

              {(
                [
                  {
                    key: 'autoLockEnabled',
                    title: 'Auto-Lock Accounts on Repeated Failures',
                    desc: 'Automatically lock employee accounts when failed login or passcode attempts reach the threshold.',
                  },
                  {
                    key: 'lockOnPrivilegeEscalation',
                    title: 'Lock on Unauthorized Privilege Probes',
                    desc: 'Flag and escalate repeated unauthorized endpoint access or role boundary violations.',
                  },
                  {
                    key: 'alertOnSuspiciousActivity',
                    title: 'Push Alerts to CEO on Security Incidents',
                    desc: 'Dispatch immediate dashboard and push notifications whenever an account is locked or probed.',
                  },
                  {
                    key: 'requireFingerprintForManagers',
                    title: 'Recommend Biometric Unlock for Managers',
                    desc: 'Require device passkey/fingerprint verification where supported for managerial operations.',
                  },
                  {
                    key: 'enforceAfterHoursLock',
                    title: 'Enforce After-Hours Staff Lockdown',
                    desc: 'Automatically restrict non-CEO employee access outside configured Lusaka trading hours.',
                  },
                ] as const
              ).map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex items-start justify-between gap-4 border border-zinc-800/80 bg-[#09090B] p-3.5 cursor-pointer"
                >
                  <div>
                    <p className="text-xs font-medium text-zinc-100">{toggle.title}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">{toggle.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!isOwner || !isOnline}
                    checked={Boolean(policyDraft[toggle.key])}
                    onChange={(e) =>
                      setPolicyDraft((prev) =>
                        prev ? { ...prev, [toggle.key]: e.target.checked } : prev
                      )
                    }
                    className="mt-1 h-4 w-4 accent-[#D4AF37]"
                  />
                </label>
              ))}
            </div>
          </div>

          {isOwner && (
            <div className="flex items-center justify-between gap-4 border border-zinc-800 bg-[#111114] px-5 py-4">
              <p className="text-xs text-zinc-400">
                {policyDraft.updatedAt
                  ? `Last updated ${new Date(policyDraft.updatedAt).toLocaleString()} by ${
                      policyDraft.updatedByEmail || 'CEO'
                    }`
                  : 'Default InnoWear enterprise security policy'}
              </p>
              <button
                type="submit"
                disabled={!isOnline || savingPolicy}
                className="min-h-[42px] inline-flex items-center gap-2 bg-[#D4AF37] px-5 py-2 text-xs font-semibold text-[#09090B] hover:bg-[#E5C158] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{savingPolicy ? 'Saving Policies...' : 'Save Security Policies'}</span>
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
};
