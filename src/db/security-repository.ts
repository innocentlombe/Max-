import crypto from 'crypto';
import { asc, desc, eq, gte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  profiles,
  securityIncidents,
  securityPolicies,
  type Profile,
  type SecurityIncidentRow,
  type SecurityPolicyRow,
} from './schema.ts';
import { recordAuditLog } from './repository.ts';
import { createAndBroadcastNotification } from '../lib/push-notifications.ts';
import type {
  SecurityIncidentCategory,
  SecurityIncidentSeverity,
  SecurityIncidentStatus,
} from '../types.ts';

const DEFAULT_POLICY_KEY = 'default';

export async function ensureSecurityPolicy(): Promise<SecurityPolicyRow> {
  const existing = await db
    .select()
    .from(securityPolicies)
    .where(eq(securityPolicies.policyKey, DEFAULT_POLICY_KEY))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const inserted = await db
    .insert(securityPolicies)
    .values({
      policyKey: DEFAULT_POLICY_KEY,
      autoLockEnabled: true,
      maxFailedAttempts: 5,
      lockoutDurationMinutes: 30,
      unlockSessionMinutes: 480,
      minPasscodeLength: 6,
      requireFingerprintForManagers: false,
      lockOnPrivilegeEscalation: true,
      alertOnSuspiciousActivity: true,
      enforceAfterHoursLock: true,
      updatedByUid: 'system',
      updatedByEmail: 'system',
    })
    .onConflictDoNothing({ target: securityPolicies.policyKey })
    .returning();

  if (inserted.length > 0) {
    return inserted[0];
  }

  const reloaded = await db
    .select()
    .from(securityPolicies)
    .where(eq(securityPolicies.policyKey, DEFAULT_POLICY_KEY))
    .limit(1);

  return reloaded[0];
}

export interface UpdateSecurityPolicyInput {
  autoLockEnabled: boolean;
  maxFailedAttempts: number;
  lockoutDurationMinutes: number;
  unlockSessionMinutes: number;
  minPasscodeLength: number;
  requireFingerprintForManagers: boolean;
  lockOnPrivilegeEscalation: boolean;
  alertOnSuspiciousActivity: boolean;
  enforceAfterHoursLock: boolean;
}

export async function updateSecurityPolicy(
  actorUid: string,
  actorEmail: string,
  input: UpdateSecurityPolicyInput
): Promise<SecurityPolicyRow> {
  await ensureSecurityPolicy();
  const maxFailedAttempts = Math.min(Math.max(Math.trunc(input.maxFailedAttempts), 2), 20);
  const lockoutDurationMinutes = Math.min(
    Math.max(Math.trunc(input.lockoutDurationMinutes), 0),
    1440
  );
  const unlockSessionMinutes = Math.min(
    Math.max(Math.trunc(input.unlockSessionMinutes), 15),
    1440
  );
  const minPasscodeLength = Math.min(Math.max(Math.trunc(input.minPasscodeLength), 4), 32);

  const now = new Date();
  const updated = await db
    .update(securityPolicies)
    .set({
      autoLockEnabled: Boolean(input.autoLockEnabled),
      maxFailedAttempts,
      lockoutDurationMinutes,
      unlockSessionMinutes,
      minPasscodeLength,
      requireFingerprintForManagers: Boolean(input.requireFingerprintForManagers),
      lockOnPrivilegeEscalation: Boolean(input.lockOnPrivilegeEscalation),
      alertOnSuspiciousActivity: Boolean(input.alertOnSuspiciousActivity),
      enforceAfterHoursLock: Boolean(input.enforceAfterHoursLock),
      updatedByUid: actorUid,
      updatedByEmail: actorEmail,
      updatedAt: now,
    })
    .where(eq(securityPolicies.policyKey, DEFAULT_POLICY_KEY))
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'SECURITY_POLICY_UPDATED',
    target: 'security_policies',
    details: `Updated system security policies: autoLock=${Boolean(input.autoLockEnabled)}, maxFailed=${maxFailedAttempts}, lockoutMinutes=${lockoutDurationMinutes}, minPasscode=${minPasscodeLength}, unlockTTL=${unlockSessionMinutes}m`,
  });

  return updated[0];
}

function buildIncidentRef(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SEC-${datePart}-${randPart}`;
}

export async function recordSecurityIncident(params: {
  severity: SecurityIncidentSeverity;
  category: SecurityIncidentCategory;
  targetUid?: string;
  targetEmail?: string;
  sourceIp?: string;
  title: string;
  details: string;
  autoLocked?: boolean;
}): Promise<SecurityIncidentRow> {
  const policy = await ensureSecurityPolicy();
  const inserted = await db
    .insert(securityIncidents)
    .values({
      incidentRef: buildIncidentRef(),
      severity: params.severity,
      category: params.category,
      status: 'open',
      targetUid: (params.targetUid || '').slice(0, 128),
      targetEmail: (params.targetEmail || '').trim().toLowerCase().slice(0, 160),
      sourceIp: (params.sourceIp || '').slice(0, 80),
      title: params.title.slice(0, 140),
      details: params.details.slice(0, 600),
      autoLocked: Boolean(params.autoLocked),
    })
    .returning();

  const row = inserted[0];

  if (
    policy.alertOnSuspiciousActivity &&
    (params.severity === 'high' || params.severity === 'critical')
  ) {
    createAndBroadcastNotification({
      category: 'security',
      severity: params.severity === 'critical' ? 'critical' : 'warning',
      title: row.title,
      body: row.details,
      targetDepartment: 'security',
      targetAudience: 'owner',
      actorUid: params.targetUid || 'security-monitor',
      actorEmail: params.targetEmail || 'security@innowear',
    }).catch(() => {});
  }

  return row;
}

export async function checkAndEnforceProfileLock(profile: Profile): Promise<{
  locked: boolean;
  suspended: boolean;
  reason: string;
  lockedUntil: string | null;
}> {
  if (profile.role === 'owner') {
    return { locked: false, suspended: false, reason: '', lockedUntil: null };
  }

  if (profile.status === 'suspended') {
    return {
      locked: false,
      suspended: true,
      reason: profile.lockedReason || 'Account access has been suspended by the CEO.',
      lockedUntil: null,
    };
  }

  if (profile.status !== 'locked') {
    return { locked: false, suspended: false, reason: '', lockedUntil: null };
  }

  const now = Date.now();
  if (profile.lockedUntil) {
    const unlockAt = new Date(profile.lockedUntil).getTime();
    if (Number.isFinite(unlockAt) && unlockAt <= now) {
      await db
        .update(profiles)
        .set({
          status: 'active',
          failedAttemptsCount: 0,
          lockedReason: '',
          lockedAt: null,
          lockedUntil: null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, profile.id));

      await recordAuditLog({
        actorUid: profile.uid,
        actorEmail: profile.email,
        action: 'ACCOUNT_LOCK_EXPIRED',
        target: profile.email,
        details: 'Temporary suspicious-activity account lock expired and account returned to active',
      });

      return { locked: false, suspended: false, reason: '', lockedUntil: null };
    }
  }

  return {
    locked: true,
    suspended: false,
    reason:
      profile.lockedReason ||
      'Account locked due to suspicious activity. Contact the CEO to review and unlock.',
    lockedUntil: profile.lockedUntil ? new Date(profile.lockedUntil).toISOString() : null,
  };
}

export async function handleSuspiciousActivityAttempt(params: {
  uid?: string;
  email?: string;
  sourceIp?: string;
  category: SecurityIncidentCategory;
  title: string;
  details: string;
}): Promise<{
  autoLocked: boolean;
  failedAttemptsCount: number;
  lockedUntil: string | null;
  incident: SecurityIncidentRow;
}> {
  const policy = await ensureSecurityPolicy();
  const normalizedEmail = (params.email || '').trim().toLowerCase();

  let targetProfile: Profile | null = null;
  if (params.uid && params.uid !== 'unauthenticated') {
    const byUid = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, params.uid))
      .limit(1);
    targetProfile = byUid[0] || null;
  }
  if (!targetProfile && normalizedEmail) {
    const byEmail = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);
    targetProfile = byEmail[0] || null;
  }

  if (!targetProfile || targetProfile.role === 'owner') {
    const severity: SecurityIncidentSeverity =
      params.category === 'admin_probe' || params.category === 'failed_login'
        ? 'critical'
        : 'high';
    const incident = await recordSecurityIncident({
      severity,
      category: params.category,
      targetUid: params.uid || targetProfile?.uid || '',
      targetEmail: normalizedEmail || targetProfile?.email || '',
      sourceIp: params.sourceIp,
      title: params.title,
      details: params.details,
      autoLocked: false,
    });
    return {
      autoLocked: false,
      failedAttemptsCount: 0,
      lockedUntil: null,
      incident,
    };
  }

  const now = new Date();
  const windowResetMs = 30 * 60 * 1000;
  const lastFailedMs = targetProfile.lastFailedAt
    ? new Date(targetProfile.lastFailedAt).getTime()
    : 0;
  const baseCount =
    lastFailedMs > 0 && now.getTime() - lastFailedMs <= windowResetMs
      ? Number(targetProfile.failedAttemptsCount || 0)
      : 0;
  const nextCount = baseCount + 1;

  const isPrivilegeEscalationTrigger =
    params.category === 'unauthorized_access' &&
    policy.lockOnPrivilegeEscalation &&
    nextCount >= Math.min(policy.maxFailedAttempts, 3);
  const isThresholdTrigger = nextCount >= policy.maxFailedAttempts;
  const shouldAutoLock =
    policy.autoLockEnabled && (isThresholdTrigger || isPrivilegeEscalationTrigger);

  const lockedUntilDate =
    shouldAutoLock && policy.lockoutDurationMinutes > 0
      ? new Date(now.getTime() + policy.lockoutDurationMinutes * 60 * 1000)
      : null;

  const lockReason = shouldAutoLock
    ? `Auto-locked after ${nextCount} suspicious ${params.category.replace(/_/g, ' ')} events (${params.title})`
    : targetProfile.lockedReason;

  await db
    .update(profiles)
    .set({
      failedAttemptsCount: nextCount,
      lastFailedAt: now,
      status: shouldAutoLock ? 'locked' : targetProfile.status,
      lockedReason: shouldAutoLock ? lockReason : targetProfile.lockedReason,
      lockedAt: shouldAutoLock ? now : targetProfile.lockedAt,
      lockedUntil: shouldAutoLock ? lockedUntilDate : targetProfile.lockedUntil,
      updatedAt: now,
    })
    .where(eq(profiles.id, targetProfile.id));

  const incident = await recordSecurityIncident({
    severity: shouldAutoLock ? 'critical' : nextCount >= 3 ? 'high' : 'medium',
    category: shouldAutoLock ? 'account_locked' : params.category,
    targetUid: targetProfile.uid,
    targetEmail: targetProfile.email,
    sourceIp: params.sourceIp,
    title: shouldAutoLock ? `Account Auto-Locked · ${targetProfile.email}` : params.title,
    details: shouldAutoLock
      ? `${params.details} (${nextCount} suspicious events; auto-locked${
          lockedUntilDate
            ? ` for ${policy.lockoutDurationMinutes}m`
            : ' pending manual CEO unlock'
        }).`
      : `${params.details} (Attempt ${nextCount} of ${policy.maxFailedAttempts}).`,
    autoLocked: shouldAutoLock,
  });

  if (shouldAutoLock) {
    await recordAuditLog({
      actorUid: targetProfile.uid,
      actorEmail: targetProfile.email,
      action: 'ACCOUNT_AUTO_LOCKED',
      target: targetProfile.email,
      details: lockReason,
    });
  }

  return {
    autoLocked: shouldAutoLock,
    failedAttemptsCount: nextCount,
    lockedUntil: lockedUntilDate ? lockedUntilDate.toISOString() : null,
    incident,
  };
}

export async function clearFailedAttemptsForProfile(profileId: number): Promise<void> {
  await db
    .update(profiles)
    .set({
      failedAttemptsCount: 0,
      lastFailedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, profileId));
}

export async function lockAccountById(
  actorUid: string,
  actorEmail: string,
  targetProfileId: number,
  reason: string,
  durationMinutes = 0
): Promise<Profile> {
  const existing = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, targetProfileId))
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Employee account not found.');
  }
  const target = existing[0];
  if (target.role === 'owner') {
    throw new Error('The primary CEO / Owner account cannot be locked from this panel.');
  }

  const now = new Date();
  const cleanReason =
    reason.trim().slice(0, 240) || 'Manually locked by CEO during security review.';
  const safeDuration = Math.min(Math.max(Math.trunc(durationMinutes || 0), 0), 43200);
  const lockedUntil =
    safeDuration > 0 ? new Date(now.getTime() + safeDuration * 60 * 1000) : null;

  const updated = await db
    .update(profiles)
    .set({
      status: 'locked',
      lockedReason: cleanReason,
      lockedAt: now,
      lockedUntil,
      updatedAt: now,
    })
    .where(eq(profiles.id, targetProfileId))
    .returning();

  await recordSecurityIncident({
    severity: 'high',
    category: 'account_locked',
    targetUid: target.uid,
    targetEmail: target.email,
    title: `Account Manually Locked · ${target.email}`,
    details: `${actorEmail} locked ${target.displayName} (${target.email}): ${cleanReason}`,
    autoLocked: false,
  });

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'ACCOUNT_LOCKED_BY_CEO',
    target: target.email,
    details: `${cleanReason}${safeDuration > 0 ? ` (${safeDuration} mins)` : ' (Manual unlock required)'}`,
  });

  return updated[0];
}

export async function unlockAccountById(
  actorUid: string,
  actorEmail: string,
  targetProfileId: number,
  notes = ''
): Promise<Profile> {
  const existing = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, targetProfileId))
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Employee account not found.');
  }
  const target = existing[0];
  if (target.role === 'owner') {
    throw new Error('Owner account does not require manual unlock.');
  }

  const now = new Date();
  const updated = await db
    .update(profiles)
    .set({
      status: 'active',
      failedAttemptsCount: 0,
      lastFailedAt: null,
      lockedReason: '',
      lockedAt: null,
      lockedUntil: null,
      updatedAt: now,
    })
    .where(eq(profiles.id, targetProfileId))
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'ACCOUNT_UNLOCKED_BY_CEO',
    target: target.email,
    details: notes.trim()
      ? `Unlocked ${target.email}: ${notes.trim().slice(0, 200)}`
      : `Unlocked ${target.email} and reset failed attempt counter`,
  });

  return updated[0];
}

export async function updateSecurityIncidentStatus(
  actorUid: string,
  actorEmail: string,
  incidentId: number,
  status: SecurityIncidentStatus,
  resolutionNotes: string
): Promise<SecurityIncidentRow> {
  const existing = await db
    .select()
    .from(securityIncidents)
    .where(eq(securityIncidents.id, incidentId))
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Security incident not found.');
  }

  const now = new Date();
  const isFinal = status === 'resolved' || status === 'dismissed';
  const cleanNotes = resolutionNotes.trim().slice(0, 400);

  const updated = await db
    .update(securityIncidents)
    .set({
      status,
      resolutionNotes: cleanNotes || existing[0].resolutionNotes,
      resolvedByUid: isFinal ? actorUid : existing[0].resolvedByUid,
      resolvedByEmail: isFinal ? actorEmail : existing[0].resolvedByEmail,
      resolvedAt: isFinal ? now : null,
      updatedAt: now,
    })
    .where(eq(securityIncidents.id, incidentId))
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'SECURITY_INCIDENT_UPDATED',
    target: existing[0].incidentRef,
    details: `Marked ${existing[0].incidentRef} as ${status}${cleanNotes ? `: ${cleanNotes}` : ''}`,
  });

  return updated[0];
}

export async function getSecurityCenterOverview(readOnly: boolean) {
  const [policy, incidents, accounts] = await Promise.all([
    ensureSecurityPolicy(),
    db
      .select()
      .from(securityIncidents)
      .orderBy(desc(securityIncidents.createdAt), desc(securityIncidents.id))
      .limit(120),
    db.select().from(profiles).orderBy(asc(profiles.createdAt)),
  ]);

  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  const suspiciousLast24hCount = incidents.filter(
    (inc) => new Date(inc.createdAt).getTime() >= cutoff24h
  ).length;

  return {
    policy,
    incidents,
    accounts,
    readOnly,
    stats: {
      openIncidentsCount: incidents.filter((i) => i.status === 'open').length,
      investigatingCount: incidents.filter((i) => i.status === 'investigating').length,
      criticalOpenCount: incidents.filter(
        (i) => (i.status === 'open' || i.status === 'investigating') && i.severity === 'critical'
      ).length,
      resolvedCount: incidents.filter(
        (i) => i.status === 'resolved' || i.status === 'dismissed'
      ).length,
      lockedAccountsCount: accounts.filter((a) => a.status === 'locked').length,
      suspendedAccountsCount: accounts.filter((a) => a.status === 'suspended').length,
      activeEmployeesCount: accounts.filter(
        (a) => a.status === 'active' && a.role !== 'customer'
      ).length,
      suspiciousLast24hCount,
    },
  };
}

export async function countRecentSuspiciousIncidentsLast24h(): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const rows = await db
    .select({ id: securityIncidents.id })
    .from(securityIncidents)
    .where(gte(securityIncidents.createdAt, since));
  return rows.length;
}
