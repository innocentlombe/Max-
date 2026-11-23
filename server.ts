import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AuthRequest } from './src/middleware/auth.ts';
import {
  requireActiveMember,
  requireAuth,
  requireDashboardUnlocked,
  requireManagerOrOwner,
  requireOwner,
  requirePosStaff,
} from './src/middleware/auth.ts';
import {
  addVariantToProduct,
  adjustVariantStock,
  createProductWithVariants,
  deleteProductById,
  deleteSaleById,
  deleteVariantById,
  findLowStockVariantsByIds,
  getOperationalSummary,
  listProductsWithVariants,
  listRecentStockMovements,
  listSalesOrders,
  recordPosSale,
  updateProductImage,
} from './src/db/inventory-sales.ts';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
} from '@simplewebauthn/server';
import {
  authorizeStaffEmail,
  createPlanningItem,
  deletePlanningItem,
  deleteUserWebauthnCredential,
  getBusinessSettings,
  getDashboardLockRecord,
  getWebauthnCredentialById,
  listAuditLogs,
  listPlanningItems,
  listRoadmapStages,
  listTeamAccess,
  listUserWebauthnCredentials,
  recordAuditLog,
  removeAuthorizedEmail,
  saveDashboardLockHash,
  saveWebauthnCredential,
  togglePlanningItem,
  updateBusinessSettings,
  updateCeoImageUrl,
  updateProfileAccess,
  updateWebauthnCredentialCounter,
  type AuditLogQueryScope,
} from './src/db/repository.ts';
import {
  getEnvManagementPasscode,
  hashDashboardPassword,
  issueDashboardUnlockToken,
  verifyDashboardPasswordHash,
  verifyDashboardUnlockToken,
  verifyPlainPasscodeConstantTime,
} from './src/lib/dashboard-lock.ts';
import {
  consumeWebAuthnChallenge,
  issueWebAuthnChallenge,
  resolveWebAuthnContext,
} from './src/lib/webauthn.ts';
import {
  deletePushSubscriptionByEndpoint,
  deletePushSubscriptionById,
  listNotificationsForUser,
  listUserPushSubscriptions,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  updatePushSubscriptionPreferences,
  upsertPushSubscription,
} from './src/db/notifications-repository.ts';
import {
  createAndBroadcastNotification,
  getVapidPublicKey,
  registerSseClient,
  sendTestPushToUser,
} from './src/lib/push-notifications.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'innowear-iems' });
});

app.get('/api/auth/session', requireAuth, (req: AuthRequest, res) => {
  res.json({
    profile: req.profile,
    isOwner: req.profile?.role === 'owner' && req.profile?.status === 'active',
  });
});

app.get(
  '/api/dashboard-lock/status',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const [record, credentials] = await Promise.all([
        getDashboardLockRecord(),
        listUserWebauthnCredentials(req.user!.uid),
      ]);
      const envCode = getEnvManagementPasscode();
      res.json({
        configured: Boolean(record || envCode),
        envManaged: false,
        fingerprintEnrolled: credentials.length > 0,
      });
    } catch (error: any) {
      console.error('Failed to check dashboard lock status:', error);
      res.status(500).json({ error: error?.message || 'Unable to check lock status.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/setup',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const existing = await getDashboardLockRecord();
      if (existing) {
        return res.status(409).json({
          error: 'Dashboard lock password is already set. Use Change Password or Forgot Password.',
        });
      }

      const password = String(req.body?.password || '');
      if (password.length < 4 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      }

      const hash = hashDashboardPassword(password);
      await saveDashboardLockHash(req.user!.uid, req.profile!.email, hash, true);
      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.status(201).json({ configured: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to set dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to set dashboard lock password.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/verify',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const password = String(req.body?.password || '');
      if (!password) {
        return res.status(400).json({ error: 'Enter the dashboard lock password.' });
      }

      const record = await getDashboardLockRecord();
      let valid = false;

      if (record) {
        valid = verifyDashboardPasswordHash(password, record.passwordHash);
      } else {
        const envCode = getEnvManagementPasscode();
        if (!envCode) {
          return res.status(400).json({
            error: 'No dashboard lock password has been set yet.',
          });
        }
        valid = verifyPlainPasscodeConstantTime(password, envCode);
      }

      if (!valid) {
        await recordAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
          action: 'DASHBOARD_UNLOCK_FAILED',
          target: 'management_lock',
          details: 'Incorrect password entered for restricted dashboards',
        });
        createAndBroadcastNotification({
          category: 'security',
          severity: 'critical',
          title: 'Failed Dashboard Unlock Attempt',
          body: `${req.profile!.email} entered an incorrect management password.`,
          targetDepartment: 'audit-log',
          targetAudience: 'owner',
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
        }).catch(() => {});
        return res.status(401).json({ error: 'Incorrect password. Access denied.' });
      }

      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_UNLOCKED',
        target: 'management_lock',
        details: 'Unlocked restricted executive and management dashboards',
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.json({ unlocked: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to verify dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to verify password.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/change',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      if (newPassword.length < 4 || newPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be between 4 and 128 characters.' });
      }

      const existing = await getDashboardLockRecord();
      const envCode = existing ? null : getEnvManagementPasscode();

      if (existing) {
        if (!currentPassword || !verifyDashboardPasswordHash(currentPassword, existing.passwordHash)) {
          return res.status(401).json({ error: 'Current dashboard lock password is incorrect.' });
        }
      } else if (envCode) {
        if (!currentPassword || !verifyPlainPasscodeConstantTime(currentPassword, envCode)) {
          return res.status(401).json({ error: 'Current dashboard lock password is incorrect.' });
        }
      }

      const nextHash = hashDashboardPassword(newPassword);
      await saveDashboardLockHash(req.user!.uid, req.profile!.email, nextHash, !existing);
      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.json({ updated: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to change dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to update dashboard password.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/reset',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const newPassword = String(req.body?.newPassword || '');
      if (newPassword.length < 4 || newPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be between 4 and 128 characters.' });
      }

      const existing = await getDashboardLockRecord();
      const nextHash = hashDashboardPassword(newPassword);
      await saveDashboardLockHash(req.user!.uid, req.profile!.email, nextHash, !existing, {
        skipAuditLog: true,
      });

      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_LOCK_RESET_BY_ADMIN',
        target: 'management_lock',
        details: 'Admin set or reset the management dashboard lock password',
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.json({ reset: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to reset dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to reset dashboard password.' });
    }
  }
);

const resetRequestCooldowns = new Map<string, number>();

app.post(
  '/api/dashboard-lock/request-reset',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const now = Date.now();
      const lastRequestedAt = resetRequestCooldowns.get(uid) || 0;
      if (now - lastRequestedAt < 60_000) {
        return res.status(429).json({
          error: 'Reset notice already sent to the Admin. Please wait a minute before sending another.',
        });
      }

      const rawNote = String(req.body?.note || '').trim().slice(0, 120);
      resetRequestCooldowns.set(uid, now);

      await recordAuditLog({
        actorUid: uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_LOCK_RESET_REQUESTED',
        target: 'management_lock',
        details: rawNote
          ? `Staff (${req.profile!.role}) requested Admin password reset: ${rawNote}`
          : `Staff (${req.profile!.role}) requested Admin to reset the management password`,
      });

      createAndBroadcastNotification({
        category: 'security',
        severity: 'warning',
        title: 'Management Password Reset Requested',
        body: rawNote
          ? `${req.profile!.email} (${req.profile!.role}): ${rawNote}`
          : `${req.profile!.email} (${req.profile!.role}) requested a management password reset.`,
        targetDepartment: 'notifications',
        targetAudience: 'owner',
        actorUid: uid,
        actorEmail: req.profile!.email,
      }).catch(() => {});

      res.json({
        requested: true,
        message: 'Request sent to the Admin. Only the Admin can change or reset the password.',
      });
    } catch (error: any) {
      console.error('Failed to log password reset request:', error);
      res.status(500).json({ error: error?.message || 'Unable to send reset request.' });
    }
  }
);

function parseCredentialTransports(raw: string): AuthenticatorTransport[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuthenticatorTransport[]) : [];
  } catch {
    return [];
  }
}

app.get(
  '/api/dashboard-lock/webauthn/credentials',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const rows = await listUserWebauthnCredentials(req.user!.uid);
      res.json({
        credentials: rows.map((r) => ({
          id: r.id,
          credentialId: r.credentialId,
          deviceName: r.deviceName,
          createdAt: r.createdAt,
          lastUsedAt: r.lastUsedAt,
        })),
      });
    } catch (error: any) {
      console.error('Failed to list fingerprint credentials:', error);
      res.status(500).json({ error: error?.message || 'Unable to load fingerprints.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/webauthn/register/options',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const isOwner = req.profile?.role === 'owner';
      if (!isOwner) {
        const rawToken = req.headers['x-dashboard-unlock'];
        const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
        if (!verifyDashboardUnlockToken(token, req.user!.uid)) {
          return res.status(423).json({
            error: 'Unlock the management dashboard with the password first before registering a fingerprint.',
          });
        }
      }

      const { rpID, expectedOrigin } = resolveWebAuthnContext(req);
      const existing = await listUserWebauthnCredentials(req.user!.uid);

      const options = await generateRegistrationOptions({
        rpName: 'InnoWear IEMS',
        rpID,
        userName: req.profile!.email,
        userDisplayName: req.profile!.displayName || req.profile!.email,
        userID: new Uint8Array(Buffer.from(req.user!.uid, 'utf8')),
        attestationType: 'none',
        preferredAuthenticatorType: 'localDevice',
        excludeCredentials: existing.map((cred) => ({
          id: cred.credentialId,
          transports: parseCredentialTransports(cred.transports),
        })),
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          residentKey: 'preferred',
          userVerification: 'required',
        },
      });

      issueWebAuthnChallenge(req.user!.uid, 'register', options.challenge, rpID, expectedOrigin);
      res.json({ options });
    } catch (error: any) {
      console.error('Failed to start fingerprint registration:', error);
      res.status(400).json({ error: error?.message || 'Unable to start fingerprint setup.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/webauthn/register/verify',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const isOwner = req.profile?.role === 'owner';
      if (!isOwner) {
        const rawToken = req.headers['x-dashboard-unlock'];
        const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
        if (!verifyDashboardUnlockToken(token, req.user!.uid)) {
          return res.status(423).json({
            error: 'Unlock the management dashboard with the password first before registering a fingerprint.',
          });
        }
      }

      const challengeEntry = consumeWebAuthnChallenge(req.user!.uid, 'register');
      if (!challengeEntry) {
        return res.status(400).json({
          error: 'Fingerprint registration session expired. Please try again.',
        });
      }

      const response = req.body?.response;
      if (!response || typeof response !== 'object') {
        return res.status(400).json({ error: 'Missing fingerprint attestation payload.' });
      }

      const verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challengeEntry.challenge,
        expectedOrigin: challengeEntry.expectedOrigin,
        expectedRPID: challengeEntry.rpID,
        requireUserVerification: true,
      });

      if (!verification.verified || !verification.registrationInfo) {
        return res.status(400).json({ error: 'Fingerprint verification failed.' });
      }

      const { credential } = verification.registrationInfo;
      const deviceName = String(req.body?.deviceName || 'Device Fingerprint').trim().slice(0, 80);

      const saved = await saveWebauthnCredential({
        userUid: req.user!.uid,
        userEmail: req.profile!.email,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter,
        transports: credential.transports ?? [],
        deviceName: deviceName || 'Device Fingerprint',
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.status(201).json({ registered: true, credential: saved, unlockToken });
    } catch (error: any) {
      console.error('Failed to verify fingerprint registration:', error);
      res.status(400).json({ error: error?.message || 'Unable to register fingerprint.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/webauthn/auth/options',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const existing = await listUserWebauthnCredentials(req.user!.uid);
      if (existing.length === 0) {
        return res.status(404).json({
          error: 'No fingerprint is registered on this account yet.',
        });
      }

      const { rpID, expectedOrigin } = resolveWebAuthnContext(req);
      const options = await generateAuthenticationOptions({
        rpID,
        userVerification: 'required',
        allowCredentials: existing.map((cred) => ({
          id: cred.credentialId,
          transports: parseCredentialTransports(cred.transports),
        })),
      });

      issueWebAuthnChallenge(req.user!.uid, 'auth', options.challenge, rpID, expectedOrigin);
      res.json({ options });
    } catch (error: any) {
      console.error('Failed to create fingerprint unlock challenge:', error);
      res.status(400).json({ error: error?.message || 'Unable to start fingerprint unlock.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/webauthn/auth/verify',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const challengeEntry = consumeWebAuthnChallenge(req.user!.uid, 'auth');
      if (!challengeEntry) {
        return res.status(400).json({
          error: 'Fingerprint scan timed out. Tap Unlock with Fingerprint to try again.',
        });
      }

      const response = req.body?.response;
      const credentialId = String(response?.id || '');
      if (!response || !credentialId) {
        return res.status(400).json({ error: 'Invalid fingerprint assertion payload.' });
      }

      const stored = await getWebauthnCredentialById(req.user!.uid, credentialId);
      if (!stored) {
        await recordAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
          action: 'DASHBOARD_UNLOCK_FAILED',
          target: 'management_lock',
          details: 'Unrecognized fingerprint credential used on restricted dashboard',
        });
        return res.status(401).json({ error: 'Fingerprint not recognized for this account.' });
      }

      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challengeEntry.challenge,
        expectedOrigin: challengeEntry.expectedOrigin,
        expectedRPID: challengeEntry.rpID,
        credential: {
          id: stored.credentialId,
          publicKey: new Uint8Array(Buffer.from(stored.publicKey, 'base64url')),
          counter: stored.counter,
          transports: parseCredentialTransports(stored.transports),
        },
        requireUserVerification: true,
      });

      if (!verification.verified) {
        await recordAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
          action: 'DASHBOARD_UNLOCK_FAILED',
          target: 'management_lock',
          details: 'Fingerprint signature verification failed',
        });
        return res.status(401).json({ error: 'Fingerprint verification failed.' });
      }

      await updateWebauthnCredentialCounter(stored.id, verification.authenticationInfo.newCounter);
      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_UNLOCKED_FINGERPRINT',
        target: 'management_lock',
        details: `Unlocked restricted dashboards with fingerprint (${stored.deviceName})`,
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.json({ unlocked: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to verify fingerprint unlock:', error);
      res.status(401).json({ error: error?.message || 'Fingerprint verification failed.' });
    }
  }
);

app.delete(
  '/api/dashboard-lock/webauthn/credentials/:id',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const isOwner = req.profile?.role === 'owner';
      if (!isOwner) {
        const rawToken = req.headers['x-dashboard-unlock'];
        const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
        if (!verifyDashboardUnlockToken(token, req.user!.uid)) {
          return res.status(423).json({
            error: 'Unlock the dashboard before removing a fingerprint.',
          });
        }
      }

      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid fingerprint identifier.' });
      }

      const result = await deleteUserWebauthnCredential(req.user!.uid, req.profile!.email, id);
      res.json(result);
    } catch (error: any) {
      console.error('Failed to remove fingerprint credential:', error);
      res.status(400).json({ error: error?.message || 'Unable to remove fingerprint.' });
    }
  }
);

app.get(
  '/api/dashboard',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const [settings, stages, planning, operations] = await Promise.all([
        getBusinessSettings(),
        listRoadmapStages(),
        listPlanningItems(),
        getOperationalSummary(),
      ]);

      const isOwner = req.profile?.role === 'owner';
      let teamCount = 1;
      let pendingCount = 0;
      let logs: Awaited<ReturnType<typeof listAuditLogs>> = [];

      if (isOwner) {
        const [access, recentLogs] = await Promise.all([
          listTeamAccess(),
          listAuditLogs(15),
        ]);
        teamCount = access.profiles.filter((p) => p.status === 'active').length;
        pendingCount = access.profiles.filter((p) => p.status === 'pending').length;
        logs = recentLogs;
      }

      res.json({
        profile: req.profile,
        businessSettings: settings,
        roadmapStages: stages,
        planningItems: planning,
        summary: {
          activeStaffCount: teamCount,
          pendingRequestsCount: pendingCount,
          completedStages: planning.filter((p) => p.isCompleted).length,
          totalStages: planning.length,
          ...operations,
        },
        auditLogs: logs,
      });
    } catch (error: any) {
      console.error('Failed to load dashboard:', error);
      res.status(500).json({ error: error?.message || 'Failed to load dashboard data.' });
    }
  }
);

app.patch(
  '/api/business-settings',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const businessName = String(body.businessName || '').trim();
      const legalName = String(body.legalName || '').trim();
      const tagline = String(body.tagline || '').trim();
      const currencyCode = String(body.currencyCode || 'ZMW').trim().toUpperCase();
      const currencySymbol = String(body.currencySymbol || 'K').trim();
      const taxRatePercent = 0;
      const fiscalYearStart = String(body.fiscalYearStart || 'January').trim();
      const headquarters = String(body.headquarters || '').trim();
      const phone = String(body.phone || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const receiptFooter = String(body.receiptFooter || '').trim();

      if (!businessName || businessName.length > 80) {
        return res.status(400).json({ error: 'Business name is required (max 80 characters).' });
      }
      if (!legalName || legalName.length > 120) {
        return res.status(400).json({ error: 'Legal entity name is required (max 120 characters).' });
      }
      if (!currencyCode || currencyCode.length > 6) {
        return res.status(400).json({ error: 'Valid currency code is required.' });
      }
      if (!currencySymbol || currencySymbol.length > 6) {
        return res.status(400).json({ error: 'Valid currency symbol is required.' });
      }
      if (!headquarters || headquarters.length > 120) {
        return res.status(400).json({ error: 'Headquarters location is required.' });
      }
      if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Valid contact email is required.' });
      }

      const updated = await updateBusinessSettings(
        req.user!.uid,
        req.profile!.email,
        {
          businessName,
          legalName,
          tagline: tagline.slice(0, 140),
          currencyCode,
          currencySymbol,
          taxRatePercent,
          fiscalYearStart: fiscalYearStart.slice(0, 24),
          headquarters,
          phone: phone.slice(0, 40),
          email,
          receiptFooter: receiptFooter.slice(0, 200),
        }
      );

      res.json({ businessSettings: updated });
    } catch (error: any) {
      console.error('Failed to update business settings:', error);
      res.status(500).json({ error: error?.message || 'Failed to update business settings.' });
    }
  }
);

app.patch(
  '/api/business-settings/ceo-image',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const ceoImageUrl = sanitizeProductImageUrl(req.body?.ceoImageUrl);
      const updated = await updateCeoImageUrl(
        req.user!.uid,
        req.profile!.email,
        ceoImageUrl
      );
      res.json({ businessSettings: updated });
    } catch (error: any) {
      console.error('Failed to update CEO picture:', error);
      res.status(400).json({ error: error?.message || 'Failed to update CEO picture.' });
    }
  }
);

app.delete(
  '/api/business-settings/ceo-image',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const updated = await updateCeoImageUrl(req.user!.uid, req.profile!.email, '');
      res.json({ businessSettings: updated });
    } catch (error: any) {
      console.error('Failed to remove CEO picture:', error);
      res.status(400).json({ error: error?.message || 'Failed to remove CEO picture.' });
    }
  }
);

app.get('/api/access', requireAuth, requireOwner, requireDashboardUnlocked, async (_req: AuthRequest, res) => {
  try {
    const data = await listTeamAccess();
    res.json(data);
  } catch (error: any) {
    console.error('Failed to load team access:', error);
    res.status(500).json({ error: error?.message || 'Failed to load team access.' });
  }
});

app.post(
  '/api/access/authorize',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const email = String(body.email || '').trim().toLowerCase();
      const displayName = String(body.displayName || '').trim();
      const assignedRole = String(body.assignedRole || '').trim().toLowerCase();
      const notes = String(body.notes || '').trim();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid team email address.' });
      }
      if (!displayName || displayName.length > 80) {
        return res.status(400).json({ error: 'Display name is required (max 80 characters).' });
      }
      if (assignedRole !== 'manager' && assignedRole !== 'cashier' && assignedRole !== 'viewer') {
        return res.status(400).json({
          error: 'Role must be manager, cashier, or viewer. Owner promotion is restricted to the database administration console.',
        });
      }

      const record = await authorizeStaffEmail(req.user!.uid, req.profile!.email, {
        email,
        displayName,
        assignedRole,
        notes: notes.slice(0, 200),
      });

      createAndBroadcastNotification({
        category: 'security',
        severity: 'info',
        title: 'New Team Member Authorized',
        body: `${displayName} (${email}) granted ${assignedRole} access.`,
        targetDepartment: 'employees',
        targetAudience: 'owner',
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      }).catch(() => {});

      res.status(201).json({ authorizedEmail: record });
    } catch (error: any) {
      console.error('Failed to authorize team email:', error);
      res.status(500).json({ error: error?.message || 'Failed to authorize team email.' });
    }
  }
);

app.patch(
  '/api/access/profiles/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid profile identifier.' });
      }

      const body = req.body ?? {};
      const role = String(body.role || '').trim().toLowerCase();
      const status = String(body.status || '').trim().toLowerCase();

      if (role !== 'manager' && role !== 'cashier' && role !== 'viewer') {
        return res.status(400).json({
          error: 'Role must be manager, cashier, or viewer. Owner accounts are managed via the database console.',
        });
      }
      if (status !== 'active' && status !== 'suspended') {
        return res.status(400).json({ error: 'Status must be active or suspended.' });
      }

      const updated = await updateProfileAccess(
        req.user!.uid,
        req.profile!.email,
        id,
        { role, status }
      );

      createAndBroadcastNotification({
        category: 'security',
        severity: status === 'suspended' ? 'warning' : 'info',
        title: 'Staff Access Updated',
        body: `${updated.email} role set to ${role} (${status}).`,
        targetDepartment: 'employees',
        targetAudience: 'owner',
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      }).catch(() => {});

      res.json({ profile: updated });
    } catch (error: any) {
      console.error('Failed to update profile access:', error);
      res.status(400).json({ error: error?.message || 'Failed to update profile access.' });
    }
  }
);

app.delete(
  '/api/access/authorized/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid authorization identifier.' });
      }

      const result = await removeAuthorizedEmail(
        req.user!.uid,
        req.profile!.email,
        id
      );

      res.json(result);
    } catch (error: any) {
      console.error('Failed to remove authorized email:', error);
      res.status(400).json({ error: error?.message || 'Failed to remove authorized email.' });
    }
  }
);

app.get('/api/audit-logs', requireAuth, requireOwner, requireDashboardUnlocked, async (req: AuthRequest, res) => {
  try {
    const rawScope = String(req.query?.scope || 'all').trim().toLowerCase();
    const scope: AuditLogQueryScope =
      rawScope === 'admin' || rawScope === 'settings' || rawScope === 'passcode'
        ? rawScope
        : 'all';
    const rawLimit = Number(req.query?.limit || 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 100;

    const logs = await listAuditLogs(limit, scope);
    res.json({ auditLogs: logs, readOnly: true, scope });
  } catch (error: any) {
    console.error('Failed to fetch audit logs:', error);
    res.status(500).json({ error: error?.message || 'Failed to fetch audit logs.' });
  }
});

app.patch(
  '/api/planning-tracker/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid planning item identifier.' });
      }
      if (typeof req.body?.isCompleted !== 'boolean') {
        return res.status(400).json({ error: 'isCompleted boolean value is required.' });
      }
      const updated = await togglePlanningItem(
        req.user!.uid,
        req.profile!.email,
        id,
        req.body.isCompleted
      );
      res.json({ planningItem: updated });
    } catch (error: any) {
      console.error('Failed to toggle planning item:', error);
      res.status(400).json({ error: error?.message || 'Failed to update planning tracker.' });
    }
  }
);

app.post(
  '/api/planning-tracker',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const subtitle = String(req.body?.subtitle || '').trim();
      const department = String(req.body?.department || 'overview').trim();
      if (!title || title.length > 100) {
        return res.status(400).json({ error: 'Milestone title is required (max 100 characters).' });
      }
      if (!subtitle || subtitle.length > 160) {
        return res.status(400).json({ error: 'Milestone summary is required (max 160 characters).' });
      }
      const created = await createPlanningItem(req.user!.uid, req.profile!.email, {
        title,
        subtitle,
        department,
      });
      res.status(201).json({ planningItem: created });
    } catch (error: any) {
      console.error('Failed to create planning item:', error);
      res.status(500).json({ error: error?.message || 'Failed to add planning milestone.' });
    }
  }
);

app.delete(
  '/api/planning-tracker/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid planning item identifier.' });
      }
      const result = await deletePlanningItem(req.user!.uid, req.profile!.email, id);
      res.json(result);
    } catch (error: any) {
      console.error('Failed to delete planning item:', error);
      res.status(400).json({ error: error?.message || 'Failed to delete feature milestone.' });
    }
  }
);

function sanitizeProductImageUrl(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    if (val.length > 450_000) {
      throw new Error('Product picture is too large. Choose a smaller image (under 300 KB).');
    }
    return val;
  }
  if (/^https:\/\/[^\s<>"']{4,500}$/i.test(val)) {
    return val;
  }
  throw new Error('Product picture must be a valid JPEG, PNG, or WebP image.');
}

app.get('/api/products', requireAuth, requireActiveMember, async (_req: AuthRequest, res) => {
  try {
    const [catalog, movements] = await Promise.all([
      listProductsWithVariants(),
      listRecentStockMovements(30),
    ]);
    res.json({ products: catalog, movements });
  } catch (error: any) {
    console.error('Failed to load inventory:', error);
    res.status(500).json({ error: error?.message || 'Failed to load products.' });
  }
});

app.post(
  '/api/products',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const sku = String(body.sku || '').trim().toUpperCase();
      const name = String(body.name || '').trim();
      const category = String(body.category || '').trim().toLowerCase();
      const costPriceZmw = Number(body.costPriceZmw || 0);
      const sellingPriceZmw = Number(body.sellingPriceZmw);
      const description = String(body.description || '').trim();
      const rawVariants = Array.isArray(body.variants) ? body.variants : [];

      if (!sku || sku.length > 40) {
        return res.status(400).json({ error: 'Product SKU is required (max 40 characters).' });
      }
      if (!name || name.length > 120) {
        return res.status(400).json({ error: 'Product name is required (max 120 characters).' });
      }
      if (category !== 'clothes' && category !== 'shoes' && category !== 'bags') {
        return res.status(400).json({ error: 'Category must be clothes, shoes, or bags.' });
      }
      if (!Number.isFinite(costPriceZmw) || costPriceZmw < 0) {
        return res.status(400).json({ error: 'Cost price must be 0 or greater.' });
      }
      if (!Number.isFinite(sellingPriceZmw) || sellingPriceZmw <= 0) {
        return res.status(400).json({ error: 'Selling price in ZMW must be greater than 0.' });
      }
      if (rawVariants.length === 0 || rawVariants.length > 30) {
        return res.status(400).json({ error: 'Add between 1 and 30 size/colour variants.' });
      }

      const variants = rawVariants.map((v: any) => {
        const size = String(v?.size || '').trim();
        const colour = String(v?.colour || '').trim();
        const stockQty = Number(v?.stockQty ?? 0);
        const reorderLevel = Number(v?.reorderLevel ?? 3);
        if (!size || size.length > 30) {
          throw new Error('Every variant must specify a valid size.');
        }
        if (!colour || colour.length > 40) {
          throw new Error('Every variant must specify a valid colour.');
        }
        if (!Number.isInteger(stockQty) || stockQty < 0) {
          throw new Error('Initial stock quantity must be a whole number (0 or greater).');
        }
        if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
          throw new Error('Reorder level must be 0 or greater.');
        }
        return { size, colour, stockQty, reorderLevel };
      });

      const imageUrl = sanitizeProductImageUrl(body.imageUrl);

      const created = await createProductWithVariants(req.user!.uid, req.profile!.email, {
        sku,
        name,
        category,
        costPriceZmw,
        sellingPriceZmw,
        description: description.slice(0, 300),
        imageUrl,
        variants,
      });

      res.status(201).json({ product: created });
    } catch (error: any) {
      console.error('Failed to create product:', error);
      res.status(400).json({ error: error?.message || 'Failed to add product.' });
    }
  }
);

app.patch(
  '/api/products/:id/image',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const imageUrl = sanitizeProductImageUrl(req.body?.imageUrl);
      const updated = await updateProductImage(
        req.user!.uid,
        req.profile!.email,
        productId,
        imageUrl
      );
      res.json({ product: updated });
    } catch (error: any) {
      console.error('Failed to update product picture:', error);
      res.status(400).json({ error: error?.message || 'Failed to update product picture.' });
    }
  }
);

app.delete(
  '/api/products/:id/image',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const updated = await updateProductImage(
        req.user!.uid,
        req.profile!.email,
        productId,
        ''
      );
      res.json({ deleted: true, product: updated });
    } catch (error: any) {
      console.error('Failed to delete product picture:', error);
      res.status(400).json({ error: error?.message || 'Failed to delete product picture.' });
    }
  }
);

app.delete(
  '/api/products/:id',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const result = await deleteProductById(req.user!.uid, req.profile!.email, productId);
      res.json(result);
    } catch (error: any) {
      console.error('Failed to delete product:', error);
      res.status(400).json({ error: error?.message || 'Failed to delete product.' });
    }
  }
);

app.delete(
  '/api/variants/:id',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const variantId = Number(req.params.id);
      if (!Number.isInteger(variantId) || variantId <= 0) {
        return res.status(400).json({ error: 'Invalid variant ID.' });
      }
      const result = await deleteVariantById(req.user!.uid, req.profile!.email, variantId);
      res.json(result);
    } catch (error: any) {
      console.error('Failed to delete variant:', error);
      res.status(400).json({ error: error?.message || 'Failed to delete variant.' });
    }
  }
);

app.post(
  '/api/products/:id/variants',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const size = String(req.body?.size || '').trim();
      const colour = String(req.body?.colour || '').trim();
      const stockQty = Number(req.body?.stockQty ?? 0);
      const reorderLevel = Number(req.body?.reorderLevel ?? 3);

      if (!size || size.length > 30) {
        return res.status(400).json({ error: 'Size is required.' });
      }
      if (!colour || colour.length > 40) {
        return res.status(400).json({ error: 'Colour is required.' });
      }
      if (!Number.isInteger(stockQty) || stockQty < 0) {
        return res.status(400).json({ error: 'Stock quantity must be 0 or greater.' });
      }

      const variant = await addVariantToProduct(req.user!.uid, req.profile!.email, productId, {
        size,
        colour,
        stockQty,
        reorderLevel: Number.isInteger(reorderLevel) && reorderLevel >= 0 ? reorderLevel : 3,
      });
      res.status(201).json({ variant });
    } catch (error: any) {
      console.error('Failed to add variant:', error);
      res.status(400).json({ error: error?.message || 'Failed to add variant.' });
    }
  }
);

app.patch(
  '/api/variants/:id/stock',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const variantId = Number(req.params.id);
      if (!Number.isInteger(variantId) || variantId <= 0) {
        return res.status(400).json({ error: 'Invalid variant ID.' });
      }
      const deltaQty = Number(req.body?.deltaQty);
      const reason = req.body?.reason === 'adjustment' ? 'adjustment' : 'restock';
      const reference = String(req.body?.reference || 'Manual Stock Update').trim().slice(0, 80);

      if (!Number.isInteger(deltaQty) || deltaQty === 0) {
        return res.status(400).json({ error: 'Stock change quantity must be a non-zero integer.' });
      }

      const variant = await adjustVariantStock(
        req.user!.uid,
        req.profile!.email,
        variantId,
        deltaQty,
        reason,
        reference
      );

      if (variant.stockQty <= variant.reorderLevel) {
        findLowStockVariantsByIds([variant.id])
          .then((lowItems) => {
            for (const item of lowItems) {
              createAndBroadcastNotification({
                category: 'low_stock',
                severity: item.stockQty === 0 ? 'critical' : 'warning',
                title:
                  item.stockQty === 0
                    ? `Out of Stock · ${item.productName}`
                    : `Low Stock · ${item.productName}`,
                body: `${item.size} / ${item.colour} (${item.sku}) has ${item.stockQty} left (reorder level: ${item.reorderLevel}).`,
                targetDepartment: 'inventory',
                targetAudience: 'management',
                actorUid: req.user!.uid,
                actorEmail: req.profile!.email,
              }).catch(() => {});
            }
          })
          .catch(() => {});
      }

      res.json({ variant });
    } catch (error: any) {
      console.error('Failed to adjust stock:', error);
      res.status(400).json({ error: error?.message || 'Failed to adjust stock.' });
    }
  }
);

app.get('/api/sales', requireAuth, requireActiveMember, async (_req: AuthRequest, res) => {
  try {
    const orders = await listSalesOrders(40);
    res.json({ sales: orders });
  } catch (error: any) {
    console.error('Failed to load sales:', error);
    res.status(500).json({ error: error?.message || 'Failed to load sales.' });
  }
});

app.post('/api/sales', requireAuth, requirePosStaff, async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const customerName = String(body.customerName || 'Walk-in Customer').trim().slice(0, 100);
    const customerPhone = String(body.customerPhone || '').trim().slice(0, 40);
    const paymentMethod = String(body.paymentMethod || 'cash').trim().toLowerCase();
    const discountZmw = Number(body.discountZmw || 0);
    const amountTenderedZmw = Number(body.amountTenderedZmw || 0);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!['cash', 'airtel_money', 'mtn_momo', 'card'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Unsupported payment method.' });
    }
    if (!Number.isFinite(discountZmw) || discountZmw < 0) {
      return res.status(400).json({ error: 'Discount cannot be negative.' });
    }
    if (!Number.isFinite(amountTenderedZmw) || amountTenderedZmw < 0) {
      return res.status(400).json({ error: 'Amount tendered cannot be negative.' });
    }
    if (rawItems.length === 0 || rawItems.length > 50) {
      return res.status(400).json({ error: 'Add at least one item to complete a sale.' });
    }

    const items = rawItems.map((i: any) => {
      const variantId = Number(i?.variantId);
      const quantity = Number(i?.quantity);
      if (!Number.isInteger(variantId) || variantId <= 0) {
        throw new Error('Invalid product variant selected.');
      }
      if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 500) {
        throw new Error('Quantity must be a positive whole number.');
      }
      return { variantId, quantity };
    });

    const sale = await recordPosSale(req.user!.uid, req.profile!.email, {
      customerName: customerName || 'Walk-in Customer',
      customerPhone,
      paymentMethod: paymentMethod as 'cash' | 'airtel_money' | 'mtn_momo' | 'card',
      discountZmw,
      amountTenderedZmw,
      items,
    });

    getBusinessSettings()
      .then(async (settings) => {
        const paymentLabel =
          sale.paymentMethod === 'airtel_money'
            ? 'Airtel Money'
            : sale.paymentMethod === 'mtn_momo'
              ? 'MTN MoMo'
              : sale.paymentMethod === 'card'
                ? 'Card'
                : 'Cash';

        await createAndBroadcastNotification({
          category: 'sale',
          severity: 'success',
          title: `POS Sale · ${sale.receiptNumber}`,
          body: `${settings.currencySymbol} ${sale.totalZmw.toFixed(2)} (${paymentLabel}) — ${sale.customerName}`,
          targetDepartment: 'pos',
          targetAudience: 'management',
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
        });

        const lowItems = await findLowStockVariantsByIds(
          sale.items.map((item) => item.variantId)
        );
        for (const low of lowItems) {
          await createAndBroadcastNotification({
            category: 'low_stock',
            severity: low.stockQty === 0 ? 'critical' : 'warning',
            title:
              low.stockQty === 0
                ? `Out of Stock · ${low.productName}`
                : `Low Stock · ${low.productName}`,
            body: `${low.size} / ${low.colour} (${low.sku}) has ${low.stockQty} left (reorder level: ${low.reorderLevel}).`,
            targetDepartment: 'inventory',
            targetAudience: 'management',
            actorUid: req.user!.uid,
            actorEmail: req.profile!.email,
          });
        }
      })
      .catch(() => {});

    res.status(201).json({ sale });
  } catch (error: any) {
    console.error('Failed to record sale:', error);
    res.status(400).json({ error: error?.message || 'Failed to record purchase.' });
  }
});

app.delete(
  '/api/sales/:id',
  requireAuth,
  requireManagerOrOwner,
  async (req: AuthRequest, res) => {
    try {
      const saleId = Number(req.params.id);
      if (!Number.isInteger(saleId) || saleId <= 0) {
        return res.status(400).json({ error: 'Invalid receipt ID.' });
      }
      const result = await deleteSaleById(req.user!.uid, req.profile!.email, saleId);

      createAndBroadcastNotification({
        category: 'sale',
        severity: 'warning',
        title: `Receipt Deleted · ${result.receiptNumber}`,
        body: `Voided by ${req.profile!.email}. Sold stock quantities restored to inventory.`,
        targetDepartment: 'pos',
        targetAudience: 'management',
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      }).catch(() => {});

      res.json(result);
    } catch (error: any) {
      console.error('Failed to delete receipt:', error);
      res.status(400).json({ error: error?.message || 'Failed to delete receipt.' });
    }
  }
);

app.get('/api/push/config', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const [vapidPublicKey, subs] = await Promise.all([
      getVapidPublicKey(),
      listUserPushSubscriptions(req.user!.uid),
    ]);
    res.json({
      vapidPublicKey,
      subscriptions: subs.map((s) => ({
        id: s.id,
        endpoint: s.endpoint,
        deviceLabel: s.deviceLabel,
        notifySales: s.notifySales,
        notifyLowStock: s.notifyLowStock,
        notifySecurity: s.notifySecurity,
        notifyCustom: s.notifyCustom,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
    });
  } catch (error: any) {
    console.error('Failed to load push config:', error);
    res.status(500).json({ error: error?.message || 'Unable to load push configuration.' });
  }
});

app.post('/api/push/subscribe', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const sub = req.body?.subscription;
    const endpoint = String(sub?.endpoint || '').trim();
    const p256dh = String(sub?.keys?.p256dh || '').trim();
    const authKey = String(sub?.keys?.auth || '').trim();
    const deviceLabel = String(req.body?.deviceLabel || 'Browser Device').trim().slice(0, 80);

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(endpoint);
    } catch {
      return res.status(400).json({ error: 'Invalid push subscription endpoint URL.' });
    }
    if (parsedUrl.protocol !== 'https:' || endpoint.length > 2000) {
      return res.status(400).json({ error: 'Push subscription endpoint must use HTTPS.' });
    }
    if (!p256dh || p256dh.length > 512 || !authKey || authKey.length > 256) {
      return res.status(400).json({ error: 'Invalid Web Push encryption keys.' });
    }

    const saved = await upsertPushSubscription({
      userUid: req.user!.uid,
      userEmail: req.profile!.email,
      userRole: req.profile!.role,
      endpoint,
      p256dh,
      auth: authKey,
      deviceLabel: deviceLabel || 'Browser Device',
    });

    res.status(201).json({
      subscription: {
        id: saved.id,
        endpoint: saved.endpoint,
        deviceLabel: saved.deviceLabel,
        notifySales: saved.notifySales,
        notifyLowStock: saved.notifyLowStock,
        notifySecurity: saved.notifySecurity,
        notifyCustom: saved.notifyCustom,
        createdAt: saved.createdAt,
        updatedAt: saved.updatedAt,
      },
    });
  } catch (error: any) {
    console.error('Failed to save push subscription:', error);
    res.status(400).json({ error: error?.message || 'Failed to subscribe device for push notifications.' });
  }
});

app.patch('/api/push/subscriptions/:id', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid subscription identifier.' });
    }

    const updated = await updatePushSubscriptionPreferences(req.user!.uid, id, {
      notifySales: typeof req.body?.notifySales === 'boolean' ? req.body.notifySales : undefined,
      notifyLowStock:
        typeof req.body?.notifyLowStock === 'boolean' ? req.body.notifyLowStock : undefined,
      notifySecurity:
        typeof req.body?.notifySecurity === 'boolean' ? req.body.notifySecurity : undefined,
      notifyCustom:
        typeof req.body?.notifyCustom === 'boolean' ? req.body.notifyCustom : undefined,
    });

    res.json({
      subscription: {
        id: updated.id,
        endpoint: updated.endpoint,
        deviceLabel: updated.deviceLabel,
        notifySales: updated.notifySales,
        notifyLowStock: updated.notifyLowStock,
        notifySecurity: updated.notifySecurity,
        notifyCustom: updated.notifyCustom,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (error: any) {
    console.error('Failed to update push preferences:', error);
    res.status(400).json({ error: error?.message || 'Unable to update push preferences.' });
  }
});

app.delete('/api/push/subscriptions/:id', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid subscription identifier.' });
    }
    const result = await deletePushSubscriptionById(req.user!.uid, id);
    res.json(result);
  } catch (error: any) {
    console.error('Failed to remove push subscription:', error);
    res.status(400).json({ error: error?.message || 'Unable to remove push device.' });
  }
});

app.post('/api/push/unsubscribe', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const endpoint = String(req.body?.endpoint || '').trim();
    if (!endpoint) {
      return res.status(400).json({ error: 'Endpoint is required to unsubscribe.' });
    }
    await deletePushSubscriptionByEndpoint(endpoint, req.user!.uid);
    res.json({ unsubscribed: true });
  } catch (error: any) {
    console.error('Failed to unsubscribe push device:', error);
    res.status(400).json({ error: error?.message || 'Unable to unsubscribe device.' });
  }
});

app.get('/api/notifications', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const rawLimit = Number(req.query?.limit || 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 50;
    const data = await listNotificationsForUser(req.user!.uid, req.profile!.role, limit);
    res.json(data);
  } catch (error: any) {
    console.error('Failed to load notifications:', error);
    res.status(500).json({ error: error?.message || 'Failed to load notifications.' });
  }
});

app.get('/api/notifications/stream', requireAuth, requireActiveMember, (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  const unregister = registerSseClient(req.user!.uid, req.profile!.role, res);

  req.on('close', () => {
    unregister();
  });
});

app.post('/api/notifications/read-all', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const markedCount = await markAllNotificationsAsRead(req.user!.uid, req.profile!.role);
    res.json({ markedCount });
  } catch (error: any) {
    console.error('Failed to mark all notifications read:', error);
    res.status(500).json({ error: error?.message || 'Unable to mark notifications read.' });
  }
});

app.post('/api/notifications/:id/read', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid notification ID.' });
    }
    await markNotificationAsRead(req.user!.uid, req.profile!.role, id);
    res.json({ read: true });
  } catch (error: any) {
    console.error('Failed to mark notification read:', error);
    res.status(400).json({ error: error?.message || 'Unable to mark notification read.' });
  }
});

app.post('/api/notifications/test', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const settings = await getBusinessSettings();
    const result = await sendTestPushToUser({
      uid: req.user!.uid,
      email: req.profile!.email,
      role: req.profile!.role,
      businessName: settings.businessName,
    });
    res.json(result);
  } catch (error: any) {
    console.error('Failed to send test push notification:', error);
    res.status(500).json({ error: error?.message || 'Failed to send test push notification.' });
  }
});

app.post(
  '/api/notifications/send',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const body = String(req.body?.body || '').trim();
      const rawSeverity = String(req.body?.severity || 'info').trim().toLowerCase();
      const rawAudience = String(req.body?.targetAudience || 'all').trim().toLowerCase();
      const rawDept = String(req.body?.targetDepartment || 'notifications').trim().toLowerCase();

      if (!title || title.length > 90) {
        return res.status(400).json({ error: 'Notification title is required (max 90 characters).' });
      }
      if (!body || body.length > 240) {
        return res.status(400).json({ error: 'Notification message is required (max 240 characters).' });
      }

      const severity = ['info', 'success', 'warning', 'critical'].includes(rawSeverity)
        ? (rawSeverity as 'info' | 'success' | 'warning' | 'critical')
        : 'info';

      const targetAudience =
        rawAudience === 'owner' && req.profile!.role === 'owner'
          ? 'owner'
          : rawAudience === 'management'
            ? 'management'
            : 'all';

      const allowedDepts = [
        'overview',
        'pos',
        'inventory',
        'employees',
        'notifications',
        'audit-log',
        'settings',
      ];
      const targetDepartment = allowedDepts.includes(rawDept) ? rawDept : 'notifications';

      const result = await createAndBroadcastNotification({
        category: 'announcement',
        severity,
        title,
        body,
        targetDepartment,
        targetAudience,
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      });

      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'PUSH_NOTIFICATION_BROADCAST',
        target: targetAudience,
        details: `Sent push broadcast "${title}" to ${targetAudience}`,
      });

      res.status(201).json(result);
    } catch (error: any) {
      console.error('Failed to broadcast push notification:', error);
      res.status(500).json({ error: error?.message || 'Failed to send push broadcast.' });
    }
  }
);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InnoWear IEMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
