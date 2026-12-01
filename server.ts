import express from 'express';
import fs from 'fs';
import http from 'http';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AuthRequest } from './src/middleware/auth.ts';
import {
  requireActiveMember,
  requireAuth,
  requireCrmRead,
  requireCrmWrite,
  requireCustomerCommsBroadcast,
  requireDashboardUnlocked,
  requireFinanceRead,
  requireFinanceWrite,
  requireManagerOrOwner,
  requireNonCashierStaff,
  requireNotificationsStaff,
  requireOrdersAccess,
  requireOrdersWrite,
  requireOwner,
  requireOwnerOrAuditorReadOnly,
  requirePosStaff,
  requireReportsRead,
  requireRoles,
  requireStockControllerOrAbove,
} from './src/middleware/auth.ts';
import {
  clearFailedAttemptsForProfile,
  ensureSecurityPolicy,
  getSecurityCenterOverview,
  handleSuspiciousActivityAttempt,
  lockAccountById,
  unlockAccountById,
  updateSecurityIncidentStatus,
  updateSecurityPolicy,
} from './src/db/security-repository.ts';
import { normalizeRole } from './src/lib/roles.ts';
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
  claimInitialAdminPassword,
  createPlanningItem,
  deletePlanningItem,
  deleteUserWebauthnCredential,
  ensureAndGetAdminProfile,
  ensureFoundationSeeded,
  getBusinessSettings,
  getDashboardLockRecord,
  getInitialCeoEmail,
  getOperatingScheduleStatus,
  getWebauthnCredentialById,
  isOwnerProfile,
  listAllProfilesForOwner,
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
  evaluateOperatingSchedule,
  FIXED_OPERATING_SCHEDULE,
} from './src/lib/operating-hours.ts';
import {
  getEnvAdminPasscode,
  getEnvManagementPasscode,
  hashDashboardPassword,
  initDurableLockSecret,
  issueAdminSessionToken,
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
  deletePushSubscriptionAsAdmin,
  deletePushSubscriptionByEndpoint,
  deletePushSubscriptionById,
  ensureNotificationsSchemaReady,
  getCustomerSubscriptionByKey,
  getNotificationManagementOverview,
  listNotificationsForCustomer,
  listNotificationsForUser,
  listUserPushSubscriptions,
  mapSubscriptionToSummary,
  markAllCustomerNotificationsAsRead,
  markAllNotificationsAsRead,
  markCustomerNotificationAsRead,
  markNotificationAsRead,
  unsubscribeCustomerByKey,
  updateCustomerSubscriptionPreferences,
  updatePushSubscriptionPreferences,
  upsertPushSubscription,
} from './src/db/notifications-repository.ts';
import {
  createAndBroadcastNotification,
  ensureVapidKeys,
  getVapidPublicKey,
  isFcmConfigured,
  registerCustomerSseClient,
  registerSseClient,
  sendTestPushToCustomers,
  sendTestPushToUser,
} from './src/lib/push-notifications.ts';
import {
  buildWhatsAppUrl,
} from './src/lib/whatsapp.ts';
import {
  confirmOnlineOrderPayment,
  createOnlineOrder,
  getOnlineOrderVerificationContext,
  getOrdersDeliveryDashboardData,
  getPaymentsDashboardData,
  getPublicOnlineOrder,
  initiateOnlineOrderPayment,
  listOnlineOrdersForStaff,
  updateOrderDeliveryStatus,
  verifyOnlineOrderPaymentByStaff,
  verifyPaymentWebhookSignature,
} from './src/db/online-orders.ts';
import {
  ensureSystemUpdatesReady,
  getSystemUpdatesStatus,
  publishSystemUpdate,
} from './src/db/system-updates.ts';
import {
  createCustomerProfile,
  createExpenseEntry,
  createSupplierRecord,
  deleteExpenseEntry,
  ensureEnterpriseModulesReady,
  getBusinessReportPayload,
  getCustomerPurchaseHistory,
  getLoyaltySummaryPayload,
  listCustomersWithStats,
  listExpensesPayload,
  listReturnsPayload,
  listSuppliersWithPurchases,
  lookupSaleReceipt,
  processReturnEntry,
  recordLoyaltyPointsTransaction,
  recordSupplierPurchase,
  settleSupplierPurchase,
  updateCustomerProfile,
} from './src/db/enterprise-modules.ts';
import {
  getPaymentGatewayStatus,
  verifyFlutterwaveWebhookHash,
  verifyLiveGatewayTransaction,
  verifyStripeWebhookSignature,
} from './src/lib/payment-gateway.ts';
import {
  extractCleanAiErrorMessage,
  isAgentAllowedForRole,
  listAgentsForRole,
  NtwAiConfigError,
  NTW_GEMINI_MODEL,
  runNtwAgentChat,
  runStorefrontSupportChat,
} from './src/lib/ntw-ai-agents.ts';
import type {
  EmployeeAssignableRole,
  ExpensePaymentMethod,
  NotificationAudienceType,
  NotificationCategoryType,
  NotificationChannel,
  NotificationPlatform,
  NotificationTargetPlatform,
  NtwAgentId,
  OnlinePaymentMethod,
  OnlinePaymentOption,
  ReportPeriod,
  ReturnType as SalesReturnType,
  SecurityIncidentStatus,
  UserRole,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

app.use(
  express.json({
    limit: '1mb',
    verify: (req: any, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'innowear-iems' });
});

app.get('/api/system/schedule', async (_req, res) => {
  try {
    const schedule = await getOperatingScheduleStatus();
    res.json(schedule);
  } catch (error: any) {
    console.error('Failed to read operating schedule:', error);
    res.status(500).json({ error: 'Unable to read operating hours schedule.' });
  }
});

const adminLoginFailures = new Map<string, { count: number; resetAt: number }>();

app.get('/api/auth/admin-status', async (_req, res) => {
  try {
    const envPasscode = getEnvAdminPasscode();
    const record = envPasscode ? null : await getDashboardLockRecord();
    res.json({
      passwordConfigured: Boolean(envPasscode || record),
      envManaged: Boolean(envPasscode),
    });
  } catch (error) {
    console.error('Failed to check admin auth status:', error);
    res.status(500).json({ error: 'Unable to check Admin authentication status.' });
  }
});

app.post('/api/auth/admin-claim', async (req, res) => {
  try {
    const ceoEmail = getInitialCeoEmail();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || email !== ceoEmail) {
      await recordAuditLog({
        actorUid: 'unauthenticated',
        actorEmail: email || 'unknown',
        action: 'ADMIN_SIGNIN_BLOCKED',
        target: ceoEmail,
        details: 'Blocked Admin password claim attempt from unauthorized email',
      });
      handleSuspiciousActivityAttempt({
        email: email || 'unknown',
        sourceIp: String(req.ip || 'unknown'),
        category: 'admin_probe',
        title: 'Blocked Admin Claim Attempt',
        details: `Unauthorized email (${email || 'unknown'}) attempted to claim primary CEO Admin access.`,
      }).catch(() => {});
      return res.status(403).json({
        error: 'Forbidden: Only the designated Admin email may claim Admin access.',
      });
    }

    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({
        error: 'Admin password must be between 6 and 128 characters.',
      });
    }

    const envPasscode = getEnvAdminPasscode();
    const existing = await getDashboardLockRecord();
    if (envPasscode || existing) {
      return res.status(409).json({
        error: 'Admin password has already been claimed. Sign in with your Admin credentials.',
      });
    }

    const adminProfile = await ensureAndGetAdminProfile(true);
    const hash = hashDashboardPassword(password);
    const claimResult = await claimInitialAdminPassword(adminProfile.uid, adminProfile.email, hash);
    if (!claimResult.claimed) {
      return res.status(409).json({
        error: 'Admin password has already been claimed. Sign in with your Admin credentials.',
      });
    }

    const adminSessionToken = issueAdminSessionToken(adminProfile.uid, adminProfile.email);
    res.status(201).json({
      adminSessionToken,
      profile: adminProfile,
    });
  } catch (error: any) {
    console.error('Admin claim failed:', error);
    res.status(500).json({ error: error?.message || 'Unable to claim Admin password.' });
  }
});

app.post('/api/auth/admin-login', async (req, res) => {
  try {
    const policy = await ensureSecurityPolicy();
    const clientIp = String(req.ip || 'unknown');
    const now = Date.now();
    const rateEntry = adminLoginFailures.get(clientIp);
    const lockWindowMinutes = Math.max(policy.lockoutDurationMinutes || 5, 5);
    if (rateEntry && rateEntry.resetAt > now && rateEntry.count >= policy.maxFailedAttempts) {
      return res.status(429).json({
        error: `Too many failed Admin login attempts. Please wait ${lockWindowMinutes} minutes and try again.`,
      });
    }

    const ceoEmail = getInitialCeoEmail();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || email !== ceoEmail) {
      await recordAuditLog({
        actorUid: 'unauthenticated',
        actorEmail: email || 'unknown',
        action: 'ADMIN_SIGNIN_BLOCKED',
        target: ceoEmail,
        details: 'Blocked non-Admin email attempting Admin password sign-in',
      });
      handleSuspiciousActivityAttempt({
        email: email || 'unknown',
        sourceIp: clientIp,
        category: 'admin_probe',
        title: 'Blocked Admin Login Attempt',
        details: `Unauthorized email (${email || 'unknown'}) tried to sign in to the Admin account.`,
      }).catch(() => {});
      return res.status(403).json({
        error: 'Only the designated Admin email can sign in to the Admin account.',
      });
    }

    if (!password) {
      return res.status(400).json({ error: 'Enter your Admin password.' });
    }

    const envPasscode = getEnvAdminPasscode();
    const record = envPasscode ? null : await getDashboardLockRecord();

    if (!envPasscode && !record) {
      return res.status(428).json({
        error: 'Admin password has not been claimed yet. Complete first-run setup below.',
        needsClaim: true,
      });
    }

    const valid = envPasscode
      ? verifyPlainPasscodeConstantTime(password, envPasscode)
      : verifyDashboardPasswordHash(password, record!.passwordHash);

    if (!valid) {
      const nextCount = rateEntry && rateEntry.resetAt > now ? rateEntry.count + 1 : 1;
      adminLoginFailures.set(clientIp, {
        count: nextCount,
        resetAt:
          rateEntry && rateEntry.resetAt > now
            ? rateEntry.resetAt
            : now + lockWindowMinutes * 60 * 1000,
      });
      await recordAuditLog({
        actorUid: 'unauthenticated',
        actorEmail: email,
        action: 'ADMIN_LOGIN_FAILED',
        target: ceoEmail,
        details: 'Incorrect password entered during Admin sign-in',
      });
      await handleSuspiciousActivityAttempt({
        email,
        sourceIp: clientIp,
        category: 'failed_login',
        title: 'Failed Admin Password Attempt',
        details: `Incorrect password entered for ${email} (${nextCount} failed attempt${nextCount === 1 ? '' : 's'} from ${clientIp}).`,
      }).catch(() => {});
      return res.status(401).json({ error: 'Incorrect Admin password. Access denied.' });
    }

    adminLoginFailures.delete(clientIp);
    const adminProfile = await ensureAndGetAdminProfile(true);
    await recordAuditLog({
      actorUid: adminProfile.uid,
      actorEmail: adminProfile.email,
      action: 'SESSION_SIGN_IN',
      target: 'auth',
      details: 'Verified Admin password sign-in (owner)',
    });

    const adminSessionToken = issueAdminSessionToken(adminProfile.uid, adminProfile.email);
    res.json({
      adminSessionToken,
      profile: adminProfile,
    });
  } catch (error: any) {
    console.error('Admin login failed:', error);
    res.status(500).json({ error: error?.message || 'Unable to verify Admin sign-in.' });
  }
});

app.get('/api/auth/session', requireAuth, async (req: AuthRequest, res) => {
  const isOwner = isOwnerProfile(req.profile);

  try {
    const operatingSchedule = await getOperatingScheduleStatus();
    res.json({
      profile: req.profile,
      isOwner,
      operatingSchedule,
    });
  } catch (error: any) {
    console.error('Failed to load session schedule:', error);
    res.json({
      profile: req.profile,
      isOwner,
      operatingSchedule: evaluateOperatingSchedule(null),
    });
  }
});

// User Foundation: signed-in user can read their own profile
app.get('/api/profiles/me', requireAuth, (req: AuthRequest, res) => {
  res.json({
    profile: req.profile,
    isOwner: isOwnerProfile(req.profile),
  });
});

// User Foundation: owner can view and manage all profiles
app.get(
  '/api/profiles',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (_req: AuthRequest, res) => {
    try {
      const profiles = await listAllProfilesForOwner();
      res.json({ profiles });
    } catch (error: any) {
      console.error('Failed to list profiles:', error);
      res.status(500).json({ error: error?.message || 'Unable to load user profiles.' });
    }
  }
);

app.get('/api/system/updates', requireAuth, requireActiveMember, async (req: AuthRequest, res) => {
  try {
    const isOwner = req.profile?.role === 'owner';
    const status = await getSystemUpdatesStatus(isOwner);
    res.json(status);
  } catch (error: any) {
    console.error('Failed to load system updates:', error);
    res.status(500).json({ error: error?.message || 'Unable to load system updates.' });
  }
});

app.post(
  '/api/system/updates/publish',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const versionTag = String(body.versionTag || '').trim();
      const title = String(body.title || '').trim();
      const releaseNotes = String(body.releaseNotes || '').trim();
      const isMandatory = Boolean(body.isMandatory);

      if (!versionTag || versionTag.length > 40) {
        return res.status(400).json({ error: 'Version tag is required (max 40 characters).' });
      }
      if (!title || title.length > 120) {
        return res.status(400).json({ error: 'Update title is required (max 120 characters).' });
      }

      const release = await publishSystemUpdate(req.user!.uid, req.profile!.email, {
        versionTag,
        title,
        releaseNotes: releaseNotes.slice(0, 1000),
        isMandatory,
      });

      res.status(201).json({ release });
    } catch (error: any) {
      console.error('Failed to publish system update:', error);
      res.status(500).json({ error: error?.message || 'Unable to publish system update.' });
    }
  }
);

app.get(
  '/api/dashboard-lock/status',
  requireAuth,
  requireNonCashierStaff,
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
      const [existing, policy] = await Promise.all([
        getDashboardLockRecord(),
        ensureSecurityPolicy(),
      ]);
      if (existing) {
        return res.status(409).json({
          error: 'Dashboard lock password is already set. Use Change Password or Forgot Password.',
        });
      }

      const password = String(req.body?.password || '');
      const minLen = Math.max(policy.minPasscodeLength || 4, 4);
      if (password.length < minLen || password.length > 128) {
        return res.status(400).json({
          error: `Password must be between ${minLen} and 128 characters per system security policy.`,
        });
      }

      const hash = hashDashboardPassword(password);
      await saveDashboardLockHash(req.user!.uid, req.profile!.email, hash, true);
      const unlockToken = issueDashboardUnlockToken(req.user!.uid, policy.unlockSessionMinutes);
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
  requireNonCashierStaff,
  async (req: AuthRequest, res) => {
    try {
      const password = String(req.body?.password || '');
      if (!password) {
        return res.status(400).json({ error: 'Enter the dashboard lock password.' });
      }

      const [record, policy] = await Promise.all([
        getDashboardLockRecord(),
        ensureSecurityPolicy(),
      ]);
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

        const suspicion = await handleSuspiciousActivityAttempt({
          uid: req.user!.uid,
          email: req.profile!.email,
          sourceIp: String(req.ip || 'unknown'),
          category: 'failed_unlock',
          title: 'Failed Dashboard Unlock Attempt',
          details: `${req.profile!.email} entered an incorrect management passcode.`,
        });

        if (suspicion.autoLocked) {
          return res.status(423).json({
            error:
              'Account locked due to repeated failed unlock attempts. Contact the CEO to review and unlock your account.',
            status: 'locked',
            lockedUntil: suspicion.lockedUntil,
          });
        }

        return res.status(401).json({ error: 'Incorrect password. Access denied.' });
      }

      await clearFailedAttemptsForProfile(req.profile!.id);
      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_UNLOCKED',
        target: 'management_lock',
        details: 'Unlocked restricted executive and management dashboards',
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid, policy.unlockSessionMinutes);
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
      const policy = await ensureSecurityPolicy();
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      const minLen = Math.max(policy.minPasscodeLength || 4, 4);

      if (newPassword.length < minLen || newPassword.length > 128) {
        return res.status(400).json({
          error: `New password must be between ${minLen} and 128 characters per system security policy.`,
        });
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
      const unlockToken = issueDashboardUnlockToken(req.user!.uid, policy.unlockSessionMinutes);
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
      const policy = await ensureSecurityPolicy();
      const newPassword = String(req.body?.newPassword || '');
      const minLen = Math.max(policy.minPasscodeLength || 4, 4);
      if (newPassword.length < minLen || newPassword.length > 128) {
        return res.status(400).json({
          error: `New password must be between ${minLen} and 128 characters per system security policy.`,
        });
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

      const unlockToken = issueDashboardUnlockToken(req.user!.uid, policy.unlockSessionMinutes);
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
  requireNonCashierStaff,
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
  requireNonCashierStaff,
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
  requireNonCashierStaff,
  async (req: AuthRequest, res) => {
    try {
      const rawToken = req.headers['x-dashboard-unlock'];
      const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
      if (!verifyDashboardUnlockToken(token, req.user!.uid)) {
        return res.status(423).json({
          error: 'Unlock the management dashboard with the password first before registering a fingerprint.',
        });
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
  requireNonCashierStaff,
  async (req: AuthRequest, res) => {
    try {
      const rawToken = req.headers['x-dashboard-unlock'];
      const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
      if (!verifyDashboardUnlockToken(token, req.user!.uid)) {
        return res.status(423).json({
          error: 'Unlock the management dashboard with the password first before registering a fingerprint.',
        });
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
  requireNonCashierStaff,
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
  requireNonCashierStaff,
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
        await handleSuspiciousActivityAttempt({
          uid: req.user!.uid,
          email: req.profile!.email,
          sourceIp: String(req.ip || 'unknown'),
          category: 'failed_unlock',
          title: 'Unrecognized Fingerprint Credential',
          details: `${req.profile!.email} presented an unrecognized biometric credential.`,
        }).catch(() => {});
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
        await handleSuspiciousActivityAttempt({
          uid: req.user!.uid,
          email: req.profile!.email,
          sourceIp: String(req.ip || 'unknown'),
          category: 'failed_unlock',
          title: 'Failed Biometric Verification',
          details: `${req.profile!.email} failed biometric signature verification.`,
        }).catch(() => {});
        return res.status(401).json({ error: 'Fingerprint verification failed.' });
      }

      const policy = await ensureSecurityPolicy();
      await clearFailedAttemptsForProfile(req.profile!.id);
      await updateWebauthnCredentialCounter(stored.id, verification.authenticationInfo.newCounter);
      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_UNLOCKED_FINGERPRINT',
        target: 'management_lock',
        details: `Unlocked restricted dashboards with fingerprint (${stored.deviceName})`,
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid, policy.unlockSessionMinutes);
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
  requireNonCashierStaff,
  async (req: AuthRequest, res) => {
    try {
      const rawToken = req.headers['x-dashboard-unlock'];
      const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
      if (!verifyDashboardUnlockToken(token, req.user!.uid)) {
        return res.status(423).json({
          error: 'Unlock the dashboard before removing a fingerprint.',
        });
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
      const role = normalizeRole(req.profile?.role);
      if (role === 'cashier') {
        const settings = await getBusinessSettings();
        return res.json({
          profile: req.profile,
          businessSettings: {
            ...settings,
            ceoImageUrl: '',
          },
          roadmapStages: [],
          planningItems: [],
          summary: {
            activeStaffCount: 1,
            pendingRequestsCount: 0,
            completedStages: 0,
            totalStages: 0,
          },
          auditLogs: [],
          operatingSchedule: evaluateOperatingSchedule(settings),
        });
      }

      const [settings, stages, planning, operations] = await Promise.all([
        getBusinessSettings(),
        listRoadmapStages(),
        listPlanningItems(),
        getOperationalSummary(),
      ]);

      const isOwner = role === 'owner';
      const isAuditor = role === 'auditor';
      let teamCount = 1;
      let pendingCount = 0;
      let logs: Awaited<ReturnType<typeof listAuditLogs>> = [];

      if (isOwner || isAuditor) {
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
        operatingSchedule: evaluateOperatingSchedule(settings),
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

      const hasLockOverride =
        typeof body.operatingLockEnabled === 'boolean' &&
        body.operatingLockEnabled !== FIXED_OPERATING_SCHEDULE.lockEnabled;
      const hasOpenOverride =
        typeof body.operatingOpenTime === 'string' &&
        body.operatingOpenTime.trim() !== FIXED_OPERATING_SCHEDULE.openTime;
      const hasCloseOverride =
        typeof body.operatingCloseTime === 'string' &&
        body.operatingCloseTime.trim() !== FIXED_OPERATING_SCHEDULE.closeTime;
      const hasTimezoneOverride =
        typeof body.operatingTimezone === 'string' &&
        body.operatingTimezone.trim() !== FIXED_OPERATING_SCHEDULE.timezone;

      if (hasLockOverride || hasOpenOverride || hasCloseOverride || hasTimezoneOverride) {
        await recordAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
          action: 'SCHEDULE_RESCHEDULE_BLOCKED',
          target: 'operating_schedule',
          details: 'Blocked attempt to alter or disable the fixed 20:00 – 06:00 hrs operating lock',
        });
        return res.status(403).json({
          error:
            'Forbidden: The operating hours lock schedule (20:00 – 06:00 hrs, Africa/Lusaka) is permanently fixed and cannot be rescheduled by anyone.',
        });
      }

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

      res.json({
        businessSettings: updated,
        operatingSchedule: evaluateOperatingSchedule(updated),
      });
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

const ASSIGNABLE_ROLES: EmployeeAssignableRole[] = [
  'manager',
  'accountant',
  'cashier',
  'stock_controller',
  'customer_support',
  'auditor',
  'viewer',
  'customer',
];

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
      const assignedRole = String(body.assignedRole || '').trim().toLowerCase() as EmployeeAssignableRole;
      const notes = String(body.notes || '').trim();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid individual employee email address.' });
      }
      if (!displayName || displayName.length > 80) {
        return res.status(400).json({ error: 'Employee full name is required (max 80 characters).' });
      }
      if (!ASSIGNABLE_ROLES.includes(assignedRole)) {
        return res.status(400).json({
          error:
            'Role must be manager (General Manager), accountant, cashier (Salesperson), stock_controller (Storekeeper), customer_support, auditor, or customer.',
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
        title: 'New Employee Account Authorized',
        body: `${displayName} (${email}) assigned role: ${assignedRole.replace(/_/g, ' ')}.`,
        targetDepartment: 'employees',
        targetAudience: 'owner',
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      }).catch(() => {});

      res.status(201).json({ authorizedEmail: record });
    } catch (error: any) {
      console.error('Failed to authorize team email:', error);
      const status = String(error?.message || '').includes('primary Admin account') ? 403 : 500;
      res.status(status).json({ error: error?.message || 'Failed to authorize team email.' });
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
      const role = String(body.role || '').trim().toLowerCase() as EmployeeAssignableRole;
      const status = String(body.status || '').trim().toLowerCase();

      if (!ASSIGNABLE_ROLES.includes(role)) {
        return res.status(400).json({
          error:
            'Role must be manager, accountant, cashier, stock_controller, customer_support, auditor, or customer.',
        });
      }
      if (status !== 'active' && status !== 'locked' && status !== 'suspended') {
        return res.status(400).json({ error: 'Status must be active, locked, or suspended.' });
      }

      const updated = await updateProfileAccess(
        req.user!.uid,
        req.profile!.email,
        id,
        { role, status }
      );

      createAndBroadcastNotification({
        category: 'security',
        severity: status === 'locked' || status === 'suspended' ? 'warning' : 'info',
        title: status === 'locked' ? 'Employee Account Locked' : 'Employee Access Updated',
        body: `${updated.email} role set to ${role.replace(/_/g, ' ')} (${status}).`,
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

app.get(
  '/api/audit-logs',
  requireAuth,
  requireOwnerOrAuditorReadOnly,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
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
  }
);

// --- Security Controls: Policies, Account Locking & Incidents ---
app.get(
  '/api/security/overview',
  requireAuth,
  requireOwnerOrAuditorReadOnly,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const isReadOnly = normalizeRole(req.profile?.role) !== 'owner';
      const overview = await getSecurityCenterOverview(isReadOnly);
      res.json(overview);
    } catch (error: any) {
      console.error('Failed to load Security Center overview:', error);
      res.status(500).json({ error: error?.message || 'Unable to load Security Center.' });
    }
  }
);

app.patch(
  '/api/security/policies',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const policy = await updateSecurityPolicy(req.user!.uid, req.profile!.email, {
        autoLockEnabled: Boolean(body.autoLockEnabled),
        maxFailedAttempts: Number(body.maxFailedAttempts ?? 5),
        lockoutDurationMinutes: Number(body.lockoutDurationMinutes ?? 30),
        unlockSessionMinutes: Number(body.unlockSessionMinutes ?? 480),
        minPasscodeLength: Number(body.minPasscodeLength ?? 6),
        requireFingerprintForManagers: Boolean(body.requireFingerprintForManagers),
        lockOnPrivilegeEscalation: Boolean(body.lockOnPrivilegeEscalation),
        alertOnSuspiciousActivity: Boolean(body.alertOnSuspiciousActivity),
        enforceAfterHoursLock: Boolean(body.enforceAfterHoursLock),
      });
      res.json({ policy });
    } catch (error: any) {
      console.error('Failed to update security policies:', error);
      res.status(400).json({ error: error?.message || 'Unable to save security policies.' });
    }
  }
);

app.post(
  '/api/security/accounts/:id/lock',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid account identifier.' });
      }
      const reason = String(req.body?.reason || '').trim();
      const durationMinutes = Number(req.body?.durationMinutes || 0);
      const account = await lockAccountById(
        req.user!.uid,
        req.profile!.email,
        id,
        reason,
        Number.isFinite(durationMinutes) ? durationMinutes : 0
      );
      res.json({ account });
    } catch (error: any) {
      console.error('Failed to lock account:', error);
      res.status(400).json({ error: error?.message || 'Unable to lock employee account.' });
    }
  }
);

app.post(
  '/api/security/accounts/:id/unlock',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid account identifier.' });
      }
      const notes = String(req.body?.notes || '').trim();
      const account = await unlockAccountById(
        req.user!.uid,
        req.profile!.email,
        id,
        notes
      );
      res.json({ account });
    } catch (error: any) {
      console.error('Failed to unlock account:', error);
      res.status(400).json({ error: error?.message || 'Unable to unlock employee account.' });
    }
  }
);

app.patch(
  '/api/security/incidents/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid security incident identifier.' });
      }
      const rawStatus = String(req.body?.status || '').trim().toLowerCase();
      if (!['open', 'investigating', 'resolved', 'dismissed'].includes(rawStatus)) {
        return res.status(400).json({
          error: 'Incident status must be open, investigating, resolved, or dismissed.',
        });
      }
      const resolutionNotes = String(req.body?.resolutionNotes || '').trim();
      const incident = await updateSecurityIncidentStatus(
        req.user!.uid,
        req.profile!.email,
        id,
        rawStatus as SecurityIncidentStatus,
        resolutionNotes
      );
      res.json({ incident });
    } catch (error: any) {
      console.error('Failed to update security incident:', error);
      res.status(400).json({ error: error?.message || 'Unable to update security incident.' });
    }
  }
);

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
  requireStockControllerOrAbove,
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
      const allowedCategories = [
        'clothes',
        'mens_fashion',
        'womens_fashion',
        'shoes',
        'bags',
        'curtains_carpets',
      ] as const;
      if (!allowedCategories.includes(category as any)) {
        return res.status(400).json({
          error:
            'Category must be clothes, mens_fashion, womens_fashion, shoes, bags, or curtains_carpets.',
        });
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
        category: category as (typeof allowedCategories)[number],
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
  requireStockControllerOrAbove,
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
  requireStockControllerOrAbove,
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
  requireStockControllerOrAbove,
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
  requireStockControllerOrAbove,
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
  requireStockControllerOrAbove,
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
  requireStockControllerOrAbove,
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

app.get('/api/push/config', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
  try {
    const [vapidPublicKey, subs] = await Promise.all([
      getVapidPublicKey(),
      listUserPushSubscriptions(req.user!.uid),
    ]);
    res.json({
      vapidPublicKey,
      subscriptions: subs.map(mapSubscriptionToSummary),
    });
  } catch (error: any) {
    console.error('Failed to load push config:', error);
    res.status(500).json({ error: error?.message || 'Unable to load push configuration.' });
  }
});

app.post('/api/push/subscribe', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
  try {
    const sub = req.body?.subscription;
    const endpoint = String(sub?.endpoint || '').trim();
    const p256dh = String(sub?.keys?.p256dh || '').trim();
    const authKey = String(sub?.keys?.auth || '').trim();
    const deviceLabel = String(req.body?.deviceLabel || 'Browser Device').trim().slice(0, 80);
    const rawPlatform = String(req.body?.platform || 'website').trim().toLowerCase();
    const platform: NotificationPlatform =
      rawPlatform === 'android_app'
        ? 'android_app'
        : rawPlatform === 'android_pwa'
          ? 'android_pwa'
          : 'website';
    const nativeToken = String(req.body?.nativeToken || '').trim().slice(0, 512);
    const permissionStatus = String(req.body?.permissionStatus || 'granted').trim().toLowerCase();

    if (permissionStatus !== 'granted') {
      return res.status(400).json({ error: 'Browser or Android notification permission must be granted.' });
    }

    if (platform === 'android_app' && nativeToken) {
      const syntheticEndpoint = endpoint || `android-capacitor://staff/${req.user!.uid}/${nativeToken.slice(0, 24)}`;
      const saved = await upsertPushSubscription({
        userUid: req.user!.uid,
        userEmail: req.profile!.email,
        userRole: req.profile!.role,
        subscriberType: 'staff',
        platform: 'android_app',
        channel: 'android_capacitor',
        permissionStatus: 'granted',
        nativeToken,
        endpoint: syntheticEndpoint,
        p256dh: 'android-native',
        auth: 'android-native',
        deviceLabel: deviceLabel || 'Android App Terminal',
      });
      return res.status(201).json({ subscription: mapSubscriptionToSummary(saved) });
    }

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
      subscriberType: 'staff',
      platform,
      channel: 'web_push',
      permissionStatus: 'granted',
      endpoint,
      p256dh,
      auth: authKey,
      deviceLabel: deviceLabel || 'Browser Device',
    });

    res.status(201).json({
      subscription: mapSubscriptionToSummary(saved),
    });
  } catch (error: any) {
    console.error('Failed to save push subscription:', error);
    res.status(400).json({ error: error?.message || 'Failed to subscribe device for push notifications.' });
  }
});

app.patch('/api/push/subscriptions/:id', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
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

app.delete('/api/push/subscriptions/:id', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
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

app.post('/api/push/unsubscribe', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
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

app.get('/api/notifications', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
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

app.get('/api/notifications/stream', requireAuth, requireNotificationsStaff, (req: AuthRequest, res) => {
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

app.post('/api/notifications/read-all', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
  try {
    const markedCount = await markAllNotificationsAsRead(req.user!.uid, req.profile!.role);
    res.json({ markedCount });
  } catch (error: any) {
    console.error('Failed to mark all notifications read:', error);
    res.status(500).json({ error: error?.message || 'Unable to mark notifications read.' });
  }
});

app.post('/api/notifications/:id/read', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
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

app.post('/api/notifications/test', requireAuth, requireNotificationsStaff, async (req: AuthRequest, res) => {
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

app.get('/api/notifications/overview', requireAuth, requireNotificationsStaff, async (_req: AuthRequest, res) => {
  try {
    await getVapidPublicKey();
    const overview = await getNotificationManagementOverview({
      vapidConfigured: true,
      fcmConfigured: isFcmConfigured(),
    });
    res.json(overview);
  } catch (error: any) {
    console.error('Failed to load notification management overview:', error);
    res.status(500).json({ error: error?.message || 'Unable to load notification dashboard overview.' });
  }
});

app.delete(
  '/api/notifications/subscribers/:id',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid subscriber identifier.' });
      }
      const result = await deletePushSubscriptionAsAdmin(id);
      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'NOTIFICATION_SUBSCRIBER_REMOVED',
        target: String(id),
        details: `Removed notification subscriber "${result.deviceLabel}"`,
      });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error?.message || 'Unable to remove subscriber.' });
    }
  }
);

app.post(
  '/api/notifications/test-customers',
  requireAuth,
  requireCustomerCommsBroadcast,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const rawPlatform = String(req.body?.targetPlatform || 'all').trim().toLowerCase();
      const targetPlatform: NotificationTargetPlatform =
        rawPlatform === 'website' || rawPlatform === 'android' ? rawPlatform : 'all';
      const settings = await getBusinessSettings();
      const result = await sendTestPushToCustomers({
        uid: req.user!.uid,
        email: req.profile!.email,
        businessName: settings.businessName,
        targetPlatform,
      });
      res.json(result);
    } catch (error: any) {
      console.error('Failed to send customer test notification:', error);
      res.status(500).json({ error: error?.message || 'Failed to send customer test notification.' });
    }
  }
);

app.post(
  '/api/notifications/send',
  requireAuth,
  requireCustomerCommsBroadcast,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const body = String(req.body?.body || '').trim();
      const rawSeverity = String(req.body?.severity || 'info').trim().toLowerCase();
      const rawAudience = String(req.body?.targetAudience || 'all').trim().toLowerCase();
      const rawPlatform = String(req.body?.targetPlatform || 'all').trim().toLowerCase();
      const rawCategory = String(req.body?.category || 'announcement').trim().toLowerCase();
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

      const targetAudience: NotificationAudienceType =
        rawAudience === 'owner' && req.profile!.role === 'owner'
          ? 'owner'
          : rawAudience === 'management'
            ? 'management'
            : rawAudience === 'customers'
              ? 'customers'
              : rawAudience === 'everyone'
                ? 'everyone'
                : 'all';

      const targetPlatform: NotificationTargetPlatform =
        rawPlatform === 'website' || rawPlatform === 'android' ? rawPlatform : 'all';

      const allowedCategories: NotificationCategoryType[] = [
        'announcement',
        'promotion',
        'new_arrivals',
        'order_update',
        'sale',
        'low_stock',
        'security',
      ];
      const category: NotificationCategoryType = allowedCategories.includes(
        rawCategory as NotificationCategoryType
      )
        ? (rawCategory as NotificationCategoryType)
        : targetAudience === 'customers'
          ? 'promotion'
          : 'announcement';

      const allowedDepts = [
        'overview',
        'pos',
        'inventory',
        'payments',
        'store',
        'employees',
        'notifications',
        'audit-log',
        'settings',
      ];
      const targetDepartment =
        targetAudience === 'customers'
          ? 'store'
          : allowedDepts.includes(rawDept)
            ? rawDept
            : 'notifications';

      const result = await createAndBroadcastNotification({
        category,
        severity,
        title,
        body,
        targetDepartment,
        targetAudience,
        targetPlatform,
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      });

      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'PUSH_NOTIFICATION_BROADCAST',
        target: `${targetAudience}:${targetPlatform}`,
        details: `Sent ${category} notification "${title}" to ${targetAudience} (${targetPlatform})`,
      });

      res.status(201).json(result);
    } catch (error: any) {
      console.error('Failed to broadcast push notification:', error);
      res.status(500).json({ error: error?.message || 'Failed to send push broadcast.' });
    }
  }
);

// --- Customer Website & Android App Notification Endpoints (Require Explicit Permission + Internet) ---
app.get('/api/storefront/notifications/config', async (req, res) => {
  try {
    const customerKey = String(req.query?.customerKey || '').trim().slice(0, 120);
    const [vapidPublicKey, existing] = await Promise.all([
      getVapidPublicKey(),
      customerKey ? getCustomerSubscriptionByKey(customerKey) : Promise.resolve(null),
    ]);

    res.json({
      vapidPublicKey,
      internetRequired: true,
      permissionRequired: true,
      subscribed: Boolean(existing && existing.permissionStatus === 'granted'),
      subscription: existing ? mapSubscriptionToSummary(existing) : null,
      serverTime: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error('Failed to load storefront notification config:', error);
    res.status(500).json({ error: error?.message || 'Unable to load notification settings.' });
  }
});

async function handleCustomerSubscribeRequest(req: express.Request, res: express.Response) {
  try {
    const body = req.body ?? {};
    const customerKey = String(body.customerKey || '').trim().slice(0, 120);
    const permissionStatus = String(body.permissionStatus || '').trim().toLowerCase();
    const rawPlatform = String(body.platform || 'website').trim().toLowerCase();
    const platform: NotificationPlatform =
      rawPlatform === 'android_app'
        ? 'android_app'
        : rawPlatform === 'android_pwa'
          ? 'android_pwa'
          : 'website';
    const customerName = String(body.customerName || '').trim().slice(0, 80);
    const deviceLabel = String(
      body.deviceLabel ||
        (platform === 'android_app'
          ? 'Android App Customer'
          : platform === 'android_pwa'
            ? 'Android PWA Customer'
            : 'Website Browser Customer')
    )
      .trim()
      .slice(0, 80);
    const nativeToken = String(body.nativeToken || '').trim().slice(0, 512);
    const sub = body.subscription;

    if (!customerKey || customerKey.length < 8) {
      return res.status(400).json({ error: 'Valid customer subscriber key is required.' });
    }
    if (permissionStatus !== 'granted') {
      return res.status(403).json({
        error: 'Customer notification permission must be granted before connecting notifications.',
      });
    }

    const notifyOrders = typeof body.notifyOrders === 'boolean' ? body.notifyOrders : true;
    const notifyPromotions =
      typeof body.notifyPromotions === 'boolean' ? body.notifyPromotions : true;
    const notifyNewArrivals =
      typeof body.notifyNewArrivals === 'boolean' ? body.notifyNewArrivals : true;

    let endpoint = '';
    let p256dh = 'android-native';
    let authKey = 'android-native';
    let channel: NotificationChannel = 'web_push';

    const subEndpoint = String(sub?.endpoint || '').trim();
    const subP256dh = String(sub?.keys?.p256dh || '').trim();
    const subAuth = String(sub?.keys?.auth || '').trim();

    if (subEndpoint && subP256dh && subAuth) {
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(subEndpoint);
      } catch {
        return res.status(400).json({ error: 'Invalid Web Push subscription URL.' });
      }
      if (parsedUrl.protocol !== 'https:' || subEndpoint.length > 2000) {
        return res.status(400).json({ error: 'Push endpoint must use HTTPS.' });
      }
      endpoint = subEndpoint;
      p256dh = subP256dh;
      authKey = subAuth;
      channel = platform === 'android_app' && nativeToken ? 'android_fcm' : 'web_push';
    } else if (platform === 'android_app') {
      endpoint = `android-capacitor://customer/${customerKey}`;
      channel = nativeToken && !nativeToken.startsWith('capacitor-local-') ? 'android_fcm' : 'android_capacitor';
    } else {
      // Browser/PWA fallback with granted Notification.permission (e.g. live SSE + browser popups when PushManager blocked)
      endpoint = `https://innowear-sse.local/customer/${encodeURIComponent(customerKey)}`;
      channel = 'web_push';
    }

    const saved = await upsertPushSubscription({
      userUid: `customer:${customerKey}`,
      userEmail: customerName || `customer-${customerKey.slice(0, 8)}`,
      userRole: 'customer',
      subscriberType: 'customer',
      platform,
      channel,
      permissionStatus: 'granted',
      customerKey,
      customerName,
      nativeToken,
      endpoint,
      p256dh,
      auth: authKey,
      deviceLabel,
      notifyOrders,
      notifyPromotions,
      notifyNewArrivals,
    });

    res.status(201).json({
      subscribed: true,
      subscription: mapSubscriptionToSummary(saved),
    });
  } catch (error: any) {
    console.error('Failed to subscribe customer device:', error);
    res.status(400).json({ error: error?.message || 'Unable to enable customer notifications.' });
  }
}

app.post('/api/storefront/notifications/subscribe', handleCustomerSubscribeRequest);
app.post('/api/android/notifications/register', handleCustomerSubscribeRequest);

app.patch('/api/storefront/notifications/preferences', async (req, res) => {
  try {
    const customerKey = String(req.body?.customerKey || '').trim().slice(0, 120);
    if (!customerKey) {
      return res.status(400).json({ error: 'Customer key is required.' });
    }
    const updated = await updateCustomerSubscriptionPreferences(customerKey, {
      notifyOrders:
        typeof req.body?.notifyOrders === 'boolean' ? req.body.notifyOrders : undefined,
      notifyPromotions:
        typeof req.body?.notifyPromotions === 'boolean' ? req.body.notifyPromotions : undefined,
      notifyNewArrivals:
        typeof req.body?.notifyNewArrivals === 'boolean' ? req.body.notifyNewArrivals : undefined,
      customerName:
        typeof req.body?.customerName === 'string' ? req.body.customerName : undefined,
    });
    res.json({ subscription: mapSubscriptionToSummary(updated) });
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'Unable to update notification preferences.' });
  }
});

app.post('/api/storefront/notifications/unsubscribe', async (req, res) => {
  try {
    const customerKey = String(req.body?.customerKey || '').trim().slice(0, 120);
    if (!customerKey) {
      return res.status(400).json({ error: 'Customer key is required.' });
    }
    const removed = await unsubscribeCustomerByKey(customerKey);
    res.json({ unsubscribed: true, removed });
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'Unable to disable notifications.' });
  }
});

app.get('/api/storefront/notifications', async (req, res) => {
  try {
    const customerKey = String(req.query?.customerKey || '').trim().slice(0, 120);
    const rawPlatform = String(req.query?.platform || 'website').trim().toLowerCase();
    const platform: NotificationPlatform =
      rawPlatform === 'android_app'
        ? 'android_app'
        : rawPlatform === 'android_pwa'
          ? 'android_pwa'
          : 'website';
    if (!customerKey) {
      return res.json({ notifications: [], unreadCount: 0, permissionRequired: true });
    }
    const data = await listNotificationsForCustomer(customerKey, platform, 40);
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ error: error?.message || 'Failed to load customer notifications.' });
  }
});

app.get('/api/storefront/notifications/stream', async (req, res) => {
  const customerKey = String(req.query?.customerKey || '').trim().slice(0, 120);
  const rawPlatform = String(req.query?.platform || 'website').trim().toLowerCase();
  const platform: NotificationPlatform =
    rawPlatform === 'android_app'
      ? 'android_app'
      : rawPlatform === 'android_pwa'
        ? 'android_pwa'
        : 'website';

  if (!customerKey) {
    return res.status(403).json({ error: 'Customer notification permission is required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const unregister = await registerCustomerSseClient(customerKey, platform, res);
  if (!unregister) {
    res.write(
      `event: error\ndata: ${JSON.stringify({ error: 'Customer permission not granted.' })}\n\n`
    );
    return res.end();
  }

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, platform })}\n\n`);
  req.on('close', () => {
    unregister();
  });
});

app.post('/api/storefront/notifications/read-all', async (req, res) => {
  try {
    const customerKey = String(req.body?.customerKey || '').trim().slice(0, 120);
    const rawPlatform = String(req.body?.platform || 'website').trim().toLowerCase();
    const platform: NotificationPlatform =
      rawPlatform === 'android_app'
        ? 'android_app'
        : rawPlatform === 'android_pwa'
          ? 'android_pwa'
          : 'website';
    if (!customerKey) {
      return res.status(400).json({ error: 'Customer key is required.' });
    }
    const markedCount = await markAllCustomerNotificationsAsRead(customerKey, platform);
    res.json({ markedCount });
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'Unable to mark notifications read.' });
  }
});

app.post('/api/storefront/notifications/:id/read', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const customerKey = String(req.body?.customerKey || '').trim().slice(0, 120);
    if (!Number.isInteger(id) || id <= 0 || !customerKey) {
      return res.status(400).json({ error: 'Valid notification ID and customer key required.' });
    }
    await markCustomerNotificationAsRead(customerKey, id);
    res.json({ read: true });
  } catch (error: any) {
    res.status(400).json({ error: error?.message || 'Unable to mark notification read.' });
  }
});

app.get('/api/storefront/catalog', async (_req, res) => {
  try {
    const [settings, catalog] = await Promise.all([
      getBusinessSettings(),
      listProductsWithVariants(),
    ]);

    res.json({
      business: {
        businessName: settings.businessName,
        tagline: settings.tagline,
        currencyCode: settings.currencyCode,
        currencySymbol: settings.currencySymbol,
        headquarters: settings.headquarters,
        phone: settings.phone,
        receiptFooter: settings.receiptFooter,
      },
      operatingSchedule: evaluateOperatingSchedule(settings),
      products: catalog.map((product) => ({
        id: product.id,
        sku: product.sku,
        name: product.name,
        category: product.category,
        sellingPriceZmw: product.sellingPriceZmw,
        description: product.description,
        imageUrl: product.imageUrl,
        totalStock: product.totalStock,
        variants: product.variants.map((v) => ({
          id: v.id,
          productId: v.productId,
          size: v.size,
          colour: v.colour,
          stockQty: v.stockQty,
        })),
      })),
    });
  } catch (error: any) {
    console.error('Failed to load public storefront catalog:', error);
    res.status(500).json({ error: error?.message || 'Unable to load online store catalog.' });
  }
});

function resolvePublicBaseUrl(req: express.Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  if (rawHost && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(rawHost)) {
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const isLocal = rawHost.startsWith('localhost') || rawHost.startsWith('127.0.0.1');
    const proto = rawProto === 'http' && isLocal ? 'http' : 'https';
    return `${proto}://${rawHost}`;
  }
  const envUrl = String(process.env.APP_URL || '').trim();
  if (/^https?:\/\/[^\s/]+/i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

app.post('/api/storefront/whatsapp-order', async (req, res) => {
  try {
    const body = req.body ?? {};
    const customerName = String(body.customerName || '').trim();
    const customerPhone = String(body.customerPhone || '').trim();
    const deliveryAddress = String(body.deliveryAddress || '').trim();
    const notes = String(body.notes || '').trim();
    const rawOption = String(body.paymentOption || 'whatsapp_link').trim().toLowerCase();
    const rawMethod = String(body.paymentMethod || 'airtel_money').trim().toLowerCase();
    const rawItems = Array.isArray(body.items) ? body.items : [];

    const paymentOption: OnlinePaymentOption =
      rawOption === 'website' ? 'website' : 'whatsapp_link';
    const paymentMethod: OnlinePaymentMethod =
      rawMethod === 'mtn_momo' || rawMethod === 'card' ? rawMethod : 'airtel_money';

    if (!customerName || customerName.length > 80) {
      return res.status(400).json({ error: 'Please enter your name (max 80 characters).' });
    }
    if (!deliveryAddress || deliveryAddress.length > 160) {
      return res.status(400).json({ error: 'Please enter your delivery area or pickup preference.' });
    }
    if (rawItems.length === 0 || rawItems.length > 40) {
      return res.status(400).json({ error: 'Select at least one item to place an order.' });
    }

    const items = rawItems.map((item: any) => ({
      variantId: Number(item?.variantId),
      quantity: Math.floor(Number(item?.quantity)),
    }));

    const customerNotificationKey = String(body.customerNotificationKey || '')
      .trim()
      .slice(0, 120);

    const result = await createOnlineOrder({
      baseUrl: resolvePublicBaseUrl(req),
      customerName,
      customerPhone: customerPhone.slice(0, 40),
      customerNotificationKey,
      deliveryAddress,
      notes: notes.slice(0, 200),
      paymentOption,
      paymentMethod,
      items,
    });

    res.status(201).json({
      orderRef: result.orderRef,
      totalZmw: result.totalZmw,
      paymentOption: result.paymentOption,
      paymentMethod: result.paymentMethod,
      paymentStatus: result.paymentStatus,
      paymentToken: result.paymentToken,
      paymentLink: result.paymentLink,
      whatsappUrl: result.whatsappUrl,
      customerWhatsappLinkUrl: result.customerWhatsappLinkUrl,
      messageText: result.messageText,
      whatsappNumber: result.whatsappNumber,
    });
  } catch (error: any) {
    console.error('Failed to process online storefront order:', error);
    const msg = error?.message || 'Unable to prepare online order.';
    const statusCode = /out of stock|only \d+ units|no longer available|invalid item/i.test(msg)
      ? 400
      : 500;
    res.status(statusCode).json({ error: msg });
  }
});

app.get('/api/storefront/payment-capabilities', async (req, res) => {
  try {
    const settings = await getBusinessSettings();
    res.json(getPaymentGatewayStatus(resolvePublicBaseUrl(req), settings.currencyCode));
  } catch (error: any) {
    console.error('Failed to check payment capabilities:', error);
    res.status(500).json({ error: error?.message || 'Unable to load payment capabilities.' });
  }
});

app.get('/api/storefront/orders/:orderRef', async (req, res) => {
  try {
    const orderRef = String(req.params.orderRef || '').trim();
    const token = String(req.query?.token || req.headers['x-order-token'] || '').trim();
    const transactionId =
      String(req.query?.transaction_id || req.query?.session_id || '').trim() || undefined;
    if (!orderRef || !token) {
      return res.status(400).json({ error: 'Order reference and payment token are required.' });
    }
    const order = await getPublicOnlineOrder(
      orderRef,
      token,
      resolvePublicBaseUrl(req),
      transactionId
    );
    res.json({ order });
  } catch (error: any) {
    const msg = error?.message || 'Unable to load order.';
    const statusCode = /invalid or expired/i.test(msg)
      ? 403
      : /not found/i.test(msg)
        ? 404
        : 400;
    res.status(statusCode).json({ error: msg });
  }
});

app.post('/api/storefront/orders/:orderRef/pay', async (req, res) => {
  try {
    const orderRef = String(req.params.orderRef || '').trim();
    const body = req.body ?? {};
    const token = String(body.token || req.headers['x-order-token'] || '').trim();
    const rawMethod = String(body.paymentMethod || '').trim().toLowerCase();

    if (!orderRef || !token) {
      return res.status(400).json({ error: 'Order reference and payment token are required.' });
    }
    if (rawMethod !== 'airtel_money' && rawMethod !== 'mtn_momo' && rawMethod !== 'card') {
      return res.status(400).json({ error: 'Select Airtel Money, MTN MoMo, or Card.' });
    }
    if (body.cardNumber || body.cvv || body.cvc) {
      return res.status(400).json({ error: 'Do not transmit full card numbers or security codes to the server.' });
    }

    const order = await initiateOnlineOrderPayment({
      baseUrl: resolvePublicBaseUrl(req),
      orderRef,
      token,
      paymentMethod: rawMethod,
      mobileNumber: typeof body.mobileNumber === 'string' ? body.mobileNumber : undefined,
      cardLast4: typeof body.cardLast4 === 'string' ? body.cardLast4 : undefined,
      cardHolderName: typeof body.cardHolderName === 'string' ? body.cardHolderName : undefined,
    });

    res.json({ order });
  } catch (error: any) {
    const msg = error?.message || 'Unable to process online payment.';
    const statusCode = /invalid or expired/i.test(msg)
      ? 403
      : /not found/i.test(msg)
        ? 404
        : 400;
    res.status(statusCode).json({ error: msg });
  }
});

app.post('/api/storefront/payments/webhook', async (req, res) => {
  try {
    const flwHash = String(req.headers['verif-hash'] || '').trim();
    const stripeSig = String(req.headers['stripe-signature'] || '').trim();

    if (flwHash) {
      if (!verifyFlutterwaveWebhookHash(flwHash)) {
        return res.status(401).json({ error: 'Invalid Flutterwave webhook signature.' });
      }
      const txRef = String(req.body?.data?.tx_ref || req.body?.txRef || '').trim();
      const txId = String(req.body?.data?.id || req.body?.id || '').trim();
      if (!txRef) {
        return res.status(400).json({ error: 'Missing tx_ref in Flutterwave webhook.' });
      }
      const ctx = await getOnlineOrderVerificationContext(txRef);
      if (!ctx) {
        return res.status(404).json({ error: 'Order not found for webhook reference.' });
      }
      const check = await verifyLiveGatewayTransaction({
        provider: 'flutterwave',
        orderRef: ctx.orderRef,
        currencyCode: ctx.currencyCode,
        expectedAmountZmw: ctx.totalZmw,
        transactionId: txId || undefined,
      });
      if (!check.verified) {
        return res.status(200).json({
          confirmed: false,
          orderRef: ctx.orderRef,
          reason: check.reason || 'Transaction not settled.',
        });
      }
      const updated = await confirmOnlineOrderPayment(
        ctx.orderRef,
        check.paymentReference,
        'flutterwave_webhook',
        check.payerAccount
      );
      return res.json({
        confirmed: true,
        orderRef: updated.orderRef,
        paymentStatus: updated.paymentStatus,
      });
    }

    if (stripeSig) {
      const rawBody = String((req as any).rawBody || '');
      if (!verifyStripeWebhookSignature(rawBody, stripeSig)) {
        return res.status(401).json({ error: 'Invalid Stripe webhook signature.' });
      }
      if (req.body?.type !== 'checkout.session.completed') {
        return res.json({ received: true, ignored: true });
      }
      const session = req.body?.data?.object || {};
      const orderRef = String(session.client_reference_id || '').trim();
      const sessionId = String(session.id || '').trim();
      if (!orderRef || !sessionId) {
        return res.status(400).json({ error: 'Missing order reference or session id.' });
      }
      const ctx = await getOnlineOrderVerificationContext(orderRef);
      if (!ctx) {
        return res.status(404).json({ error: 'Order not found for Stripe session.' });
      }
      const check = await verifyLiveGatewayTransaction({
        provider: 'stripe',
        orderRef: ctx.orderRef,
        currencyCode: ctx.currencyCode,
        expectedAmountZmw: ctx.totalZmw,
        transactionId: sessionId,
      });
      if (!check.verified) {
        return res.status(200).json({ confirmed: false, orderRef: ctx.orderRef });
      }
      const updated = await confirmOnlineOrderPayment(
        ctx.orderRef,
        check.paymentReference,
        'stripe_webhook',
        check.payerAccount
      );
      return res.json({
        confirmed: true,
        orderRef: updated.orderRef,
        paymentStatus: updated.paymentStatus,
      });
    }

    const signature = String(req.headers['x-payment-signature'] || '').trim();
    const rawPayload = String((req as any).rawBody || JSON.stringify(req.body ?? {}));
    const isValid = await verifyPaymentWebhookSignature(rawPayload, signature);
    if (!isValid) {
      return res.status(401).json({ error: 'Invalid payment webhook signature.' });
    }

    const orderRef = String(req.body?.orderRef || '').trim();
    const paymentReference = String(req.body?.paymentReference || '').trim();
    const status = String(req.body?.status || '').trim().toLowerCase();

    if (!orderRef || status !== 'paid') {
      return res.status(400).json({ error: 'Valid orderRef and paid status are required.' });
    }

    const updated = await confirmOnlineOrderPayment(orderRef, paymentReference, 'webhook');
    res.json({ confirmed: true, orderRef: updated.orderRef, paymentStatus: updated.paymentStatus });
  } catch (error: any) {
    console.error('Payment webhook processing error:', error);
    res.status(400).json({ error: error?.message || 'Webhook processing failed.' });
  }
});

app.get('/api/online-orders', requireAuth, requireOrdersAccess, async (req: AuthRequest, res) => {
  try {
    const rawLimit = Number(req.query?.limit || 40);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100) : 40;
    const orders = await listOnlineOrdersForStaff(resolvePublicBaseUrl(req), limit);
    res.json({ orders });
  } catch (error: any) {
    console.error('Failed to load online orders:', error);
    res.status(500).json({ error: error?.message || 'Unable to load online orders.' });
  }
});

app.get(
  '/api/payments/overview',
  requireAuth,
  requireFinanceRead,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const data = await getPaymentsDashboardData(resolvePublicBaseUrl(req));
      res.json(data);
    } catch (error: any) {
      console.error('Failed to load payments dashboard:', error);
      res.status(500).json({ error: error?.message || 'Unable to load payments reconciliation.' });
    }
  }
);

app.post(
  '/api/payments/verify/:orderRef',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const orderRef = String(req.params.orderRef || '').trim();
      if (!orderRef) {
        return res.status(400).json({ error: 'Order reference is required.' });
      }
      const manualConfirm = Boolean(req.body?.manualConfirm);
      const result = await verifyOnlineOrderPaymentByStaff(
        orderRef,
        req.user!.uid,
        req.profile!.email,
        manualConfirm
      );
      res.json(result);
    } catch (error: any) {
      console.error('Admin payment verification failed:', error);
      res.status(400).json({ error: error?.message || 'Unable to confirm payment.' });
    }
  }
);

// --- Orders & Delivery Management ---
app.get(
  '/api/orders-delivery',
  requireAuth,
  requireOrdersAccess,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const data = await getOrdersDeliveryDashboardData(resolvePublicBaseUrl(req));
      res.json(data);
    } catch (error: any) {
      console.error('Failed to load orders & delivery dashboard:', error);
      res.status(500).json({ error: error?.message || 'Unable to load orders & delivery data.' });
    }
  }
);

app.patch(
  '/api/orders-delivery/:orderRef/status',
  requireAuth,
  requireOrdersWrite,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const orderRef = String(req.params.orderRef || '').trim();
      if (!orderRef) {
        return res.status(400).json({ error: 'Order reference is required.' });
      }
      const body = req.body ?? {};
      const deliveryStatus = String(body.deliveryStatus || '').trim() as any;
      const order = await updateOrderDeliveryStatus({
        baseUrl: resolvePublicBaseUrl(req),
        orderRef,
        deliveryStatus,
        courierName: typeof body.courierName === 'string' ? body.courierName : undefined,
        trackingNumber: typeof body.trackingNumber === 'string' ? body.trackingNumber : undefined,
        deliveryNotes: typeof body.deliveryNotes === 'string' ? body.deliveryNotes : undefined,
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      });
      res.json({ order });
    } catch (error: any) {
      console.error('Failed to update order delivery status:', error);
      res.status(400).json({ error: error?.message || 'Unable to update delivery status.' });
    }
  }
);

const requireSuppliersRead = requireRoles(
  ['owner', 'manager', 'accountant', 'stock_controller', 'auditor'],
  'Storekeeper, Accountant, General Manager, Auditor, or CEO'
);

// --- Customers (Registration & Purchase History) ---
app.get(
  '/api/customers',
  requireAuth,
  requireCrmRead,
  requireDashboardUnlocked,
  async (_req: AuthRequest, res) => {
    try {
      const customersList = await listCustomersWithStats();
      res.json({ customers: customersList });
    } catch (error: any) {
      console.error('Failed to list customers:', error);
      res.status(500).json({ error: error?.message || 'Unable to load customers.' });
    }
  }
);

app.post(
  '/api/customers',
  requireAuth,
  requireCrmWrite,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const fullName = String(body.fullName || '').trim();
      if (fullName.length < 2 || fullName.length > 120) {
        return res.status(400).json({ error: 'Customer full name is required (2–120 chars).' });
      }
      const customer = await createCustomerProfile(req.user!.uid, req.profile!.email, {
        fullName,
        phone: String(body.phone || '').slice(0, 40),
        email: String(body.email || '').slice(0, 120),
        address: String(body.address || '').slice(0, 240),
        notes: String(body.notes || '').slice(0, 500),
        initialPoints: Number(body.initialPoints || 0),
      });
      res.status(201).json({ customer });
    } catch (error: any) {
      console.error('Failed to register customer:', error);
      res.status(400).json({ error: error?.message || 'Unable to register customer.' });
    }
  }
);

app.patch(
  '/api/customers/:id',
  requireAuth,
  requireCrmWrite,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }
      const body = req.body ?? {};
      const fullName = String(body.fullName || '').trim();
      if (fullName.length < 2 || fullName.length > 120) {
        return res.status(400).json({ error: 'Customer full name is required (2–120 chars).' });
      }
      const customer = await updateCustomerProfile(id, req.user!.uid, req.profile!.email, {
        fullName,
        phone: String(body.phone || '').slice(0, 40),
        email: String(body.email || '').slice(0, 120),
        address: String(body.address || '').slice(0, 240),
        notes: String(body.notes || '').slice(0, 500),
      });
      res.json({ customer });
    } catch (error: any) {
      console.error('Failed to update customer:', error);
      res.status(400).json({ error: error?.message || 'Unable to update customer.' });
    }
  }
);

app.get(
  '/api/customers/:id/history',
  requireAuth,
  requireCrmRead,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }
      const detail = await getCustomerPurchaseHistory(id);
      res.json(detail);
    } catch (error: any) {
      console.error('Failed to load customer history:', error);
      res.status(404).json({ error: error?.message || 'Customer history not found.' });
    }
  }
);

// --- Suppliers & Purchases ---
app.get(
  '/api/suppliers',
  requireAuth,
  requireSuppliersRead,
  requireDashboardUnlocked,
  async (_req: AuthRequest, res) => {
    try {
      const payload = await listSuppliersWithPurchases();
      res.json(payload);
    } catch (error: any) {
      console.error('Failed to load suppliers:', error);
      res.status(500).json({ error: error?.message || 'Unable to load suppliers.' });
    }
  }
);

app.post(
  '/api/suppliers',
  requireAuth,
  requireStockControllerOrAbove,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const companyName = String(body.companyName || '').trim();
      if (companyName.length < 2 || companyName.length > 120) {
        return res.status(400).json({ error: 'Supplier company name is required.' });
      }
      const supplier = await createSupplierRecord(req.user!.uid, req.profile!.email, {
        companyName,
        contactName: String(body.contactName || '').slice(0, 120),
        phone: String(body.phone || '').slice(0, 40),
        email: String(body.email || '').slice(0, 120),
        category: String(body.category || 'Apparel & Fabrics').slice(0, 80),
        paymentTerms: String(body.paymentTerms || 'Net 14 Days').slice(0, 80),
        notes: String(body.notes || '').slice(0, 500),
      });
      res.status(201).json({ supplier });
    } catch (error: any) {
      console.error('Failed to add supplier:', error);
      res.status(400).json({ error: error?.message || 'Unable to add supplier.' });
    }
  }
);

app.post(
  '/api/suppliers/purchases',
  requireAuth,
  requireStockControllerOrAbove,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const supplierId = Number(body.supplierId);
      const itemSummary = String(body.itemSummary || '').trim();
      const amountZmw = Number(body.amountZmw);
      const paidZmw = Number(body.paidZmw || 0);
      if (!Number.isInteger(supplierId) || supplierId <= 0) {
        return res.status(400).json({ error: 'Select a valid supplier.' });
      }
      if (itemSummary.length < 2) {
        return res.status(400).json({ error: 'Purchase item summary is required.' });
      }
      if (!Number.isFinite(amountZmw) || amountZmw <= 0) {
        return res.status(400).json({ error: 'Purchase amount in ZMW must be positive.' });
      }
      const purchase = await recordSupplierPurchase(req.user!.uid, req.profile!.email, {
        supplierId,
        purchaseRef: String(body.purchaseRef || '').slice(0, 60),
        itemSummary: itemSummary.slice(0, 300),
        amountZmw,
        paidZmw: Number.isFinite(paidZmw) ? paidZmw : 0,
        purchaseDate: String(body.purchaseDate || '').slice(0, 20),
      });
      res.status(201).json({ purchase });
    } catch (error: any) {
      console.error('Failed to record supplier purchase:', error);
      res.status(400).json({ error: error?.message || 'Unable to record supplier purchase.' });
    }
  }
);

app.patch(
  '/api/suppliers/purchases/:id/pay',
  requireAuth,
  requireFinanceWrite,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const paymentAmountZmw = Number(req.body?.paymentAmountZmw);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid purchase ID.' });
      }
      if (!Number.isFinite(paymentAmountZmw) || paymentAmountZmw <= 0) {
        return res.status(400).json({ error: 'Payment amount must be greater than zero.' });
      }
      const purchase = await settleSupplierPurchase(
        id,
        paymentAmountZmw,
        req.user!.uid,
        req.profile!.email
      );
      res.json({ purchase });
    } catch (error: any) {
      console.error('Failed to settle supplier purchase:', error);
      res.status(400).json({ error: error?.message || 'Unable to record supplier payment.' });
    }
  }
);

// --- Expenses ---
app.get(
  '/api/expenses',
  requireAuth,
  requireFinanceRead,
  requireDashboardUnlocked,
  async (_req: AuthRequest, res) => {
    try {
      const payload = await listExpensesPayload();
      res.json(payload);
    } catch (error: any) {
      console.error('Failed to load expenses:', error);
      res.status(500).json({ error: error?.message || 'Unable to load expenses.' });
    }
  }
);

app.post(
  '/api/expenses',
  requireAuth,
  requireFinanceWrite,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const category = String(body.category || '').trim();
      const description = String(body.description || '').trim();
      const amountZmw = Number(body.amountZmw);
      const paymentMethod = String(body.paymentMethod || 'cash') as ExpensePaymentMethod;

      if (!category) {
        return res.status(400).json({ error: 'Expense category is required.' });
      }
      if (description.length < 2) {
        return res.status(400).json({ error: 'Expense description is required.' });
      }
      if (!['cash', 'airtel_money', 'mtn_momo', 'card', 'bank_transfer'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Invalid payment method.' });
      }

      const expense = await createExpenseEntry(req.user!.uid, req.profile!.email, {
        category: category.slice(0, 80),
        vendor: String(body.vendor || '').slice(0, 120),
        description: description.slice(0, 300),
        receiptRef: String(body.receiptRef || '').slice(0, 80),
        paymentMethod,
        amountZmw,
        expenseDate: String(body.expenseDate || '').slice(0, 20),
      });
      res.status(201).json({ expense });
    } catch (error: any) {
      console.error('Failed to record expense:', error);
      res.status(400).json({ error: error?.message || 'Unable to record expense.' });
    }
  }
);

app.delete(
  '/api/expenses/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid expense ID.' });
      }
      await deleteExpenseEntry(id, req.user!.uid, req.profile!.email);
      res.json({ deleted: true });
    } catch (error: any) {
      console.error('Failed to delete expense:', error);
      res.status(400).json({ error: error?.message || 'Unable to remove expense.' });
    }
  }
);

// --- Loyalty ---
app.get(
  '/api/loyalty',
  requireAuth,
  requireCrmRead,
  requireDashboardUnlocked,
  async (_req: AuthRequest, res) => {
    try {
      const payload = await getLoyaltySummaryPayload();
      res.json(payload);
    } catch (error: any) {
      console.error('Failed to load loyalty summary:', error);
      res.status(500).json({ error: error?.message || 'Unable to load loyalty program.' });
    }
  }
);

app.post(
  '/api/loyalty/transactions',
  requireAuth,
  requireCustomerCommsBroadcast,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const customerId = Number(body.customerId);
      const txType = String(body.txType || 'earn') as 'earn' | 'redeem' | 'adjust';
      const points = Number(body.points);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Select a valid customer.' });
      }
      if (!['earn', 'redeem', 'adjust'].includes(txType)) {
        return res.status(400).json({ error: 'Invalid loyalty transaction type.' });
      }
      const result = await recordLoyaltyPointsTransaction(
        req.user!.uid,
        req.profile!.email,
        {
          customerId,
          txType,
          points,
          amountZmw: Number(body.amountZmw || 0),
          reference: String(body.reference || '').slice(0, 80),
          notes: String(body.notes || '').slice(0, 300),
        }
      );
      res.status(201).json(result);
    } catch (error: any) {
      console.error('Failed to record loyalty transaction:', error);
      res.status(400).json({ error: error?.message || 'Unable to update loyalty points.' });
    }
  }
);

// --- Returns (Refunds & Exchanges) ---
app.get(
  '/api/returns',
  requireAuth,
  requireOrdersAccess,
  requireDashboardUnlocked,
  async (_req: AuthRequest, res) => {
    try {
      const payload = await listReturnsPayload();
      res.json(payload);
    } catch (error: any) {
      console.error('Failed to load returns:', error);
      res.status(500).json({ error: error?.message || 'Unable to load returns.' });
    }
  }
);

app.get(
  '/api/returns/lookup',
  requireAuth,
  requireOrdersAccess,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const receiptNumber = String(req.query.receipt || '').trim();
      if (!receiptNumber) {
        return res.status(400).json({ error: 'Receipt number is required.' });
      }
      const sale = await lookupSaleReceipt(receiptNumber);
      if (!sale) {
        return res.status(404).json({ error: `Receipt "${receiptNumber}" not found.` });
      }
      res.json({ sale });
    } catch (error: any) {
      console.error('Receipt lookup failed:', error);
      res.status(500).json({ error: error?.message || 'Unable to look up receipt.' });
    }
  }
);

app.post(
  '/api/returns',
  requireAuth,
  requireOrdersWrite,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const returnType = String(body.returnType || 'refund') as SalesReturnType;
      const itemSummary = String(body.itemSummary || '').trim();
      const reason = String(body.reason || '').trim();
      if (!['refund', 'exchange'].includes(returnType)) {
        return res.status(400).json({ error: 'Return type must be refund or exchange.' });
      }
      if (itemSummary.length < 2) {
        return res.status(400).json({ error: 'Item summary is required.' });
      }
      if (reason.length < 2) {
        return res.status(400).json({ error: 'Return reason is required.' });
      }
      const record = await processReturnEntry(req.user!.uid, req.profile!.email, {
        saleId: body.saleId ? Number(body.saleId) : null,
        receiptNumber: String(body.receiptNumber || '').slice(0, 60),
        customerName: String(body.customerName || 'Walk-in Customer').slice(0, 120),
        customerPhone: String(body.customerPhone || '').slice(0, 40),
        returnType,
        productId: body.productId ? Number(body.productId) : null,
        variantId: body.variantId ? Number(body.variantId) : null,
        itemSummary: itemSummary.slice(0, 240),
        quantity: Number(body.quantity || 1),
        refundAmountZmw: Number(body.refundAmountZmw || 0),
        restockItem: Boolean(body.restockItem),
        reason: reason.slice(0, 300),
        exchangeNotes: String(body.exchangeNotes || '').slice(0, 300),
      });
      res.status(201).json({ returnRecord: record });
    } catch (error: any) {
      console.error('Failed to process return:', error);
      res.status(400).json({ error: error?.message || 'Unable to process return.' });
    }
  }
);

// --- Reports (Daily, Weekly, Monthly) ---
app.get(
  '/api/reports/summary',
  requireAuth,
  requireReportsRead,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const rawPeriod = String(req.query.period || 'daily').toLowerCase();
      const period: ReportPeriod =
        rawPeriod === 'weekly' || rawPeriod === 'monthly' ? rawPeriod : 'daily';
      const report = await getBusinessReportPayload(period);
      res.json(report);
    } catch (error: any) {
      console.error('Failed to generate report:', error);
      res.status(500).json({ error: error?.message || 'Unable to generate business report.' });
    }
  }
);

function injectDynamicSeoHtml(html: string, req: express.Request): string {
  const baseUrl = resolvePublicBaseUrl(req);
  const reqPath = (req.path || '/').toLowerCase();
  const isStore = reqPath === '/store' || reqPath.startsWith('/store/');
  const isPay = reqPath.startsWith('/pay/');
  const canonicalPath = isStore ? '/store' : isPay ? req.path : '/';
  const canonicalUrl = `${baseUrl}${canonicalPath}`;
  const imageUrl = `${baseUrl}/innowear-emblem.jpg`;

  const title = isStore
    ? 'InnoWear Fashion Collection — Shop Online 24/7'
    : isPay
      ? 'InnoWear Secure Order Checkout'
      : 'InnoWear IEMS — Fashion Store & Control Centre';
  const description = isStore
    ? 'Shop InnoWear Fashion Collection clothes, shoes, and bags online 24/7 in ZMW with Airtel Money, MTN MoMo, card, and WhatsApp checkout.'
    : isPay
      ? 'Complete your InnoWear Fashion Collection online order securely with Airtel Money, MTN MoMo, or card.'
      : 'Shop InnoWear Fashion Collection online 24/7 or manage ZMW POS sales, inventory, and mobile money payments across desktop and mobile.';
  const robots = isPay
    ? 'noindex, nofollow'
    : 'index, follow, max-image-preview:large, max-snippet:-1';

  const jsonLd = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ClothingStore',
        name: 'InnoWear Fashion Collection',
        url: `${baseUrl}/store`,
        image: imageUrl,
        logo: imageUrl,
        description:
          'Shop InnoWear Fashion Collection clothes, shoes, and bags online 24/7 in Lusaka, Zambia.',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Lusaka',
          addressCountry: 'ZM',
        },
        currenciesAccepted: 'ZMW',
        paymentAccepted: 'Cash, Airtel Money, MTN MoMo, Card',
      },
      {
        '@type': 'WebApplication',
        name: 'InnoWear IEMS',
        url: baseUrl,
        image: imageUrl,
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'All',
        description,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'ZMW',
        },
      },
    ],
  });

  return html
    .replace('<!-- INNOWEAR_CANONICAL -->', `<link rel="canonical" href="${canonicalUrl}" />`)
    .replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`)
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/>/i, `<meta name="description" content="${description}" />`)
    .replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/>/i, `<meta name="robots" content="${robots}" />`)
    .replace(/<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/i, `<meta property="og:url" content="${canonicalUrl}" />`)
    .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/i, `<meta property="og:title" content="${title}" />`)
    .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/i, `<meta property="og:description" content="${description}" />`)
    .replace(/<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/i, `<meta property="og:image" content="${imageUrl}" />`)
    .replace(/<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/>/i, `<meta name="twitter:title" content="${title}" />`)
    .replace(/<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/>/i, `<meta name="twitter:description" content="${description}" />`)
    .replace(/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/>/i, `<meta name="twitter:image" content="${imageUrl}" />`)
    .replace(
      /<script id="innowear-jsonld" type="application\/ld\+json">[\s\S]*?<\/script>/i,
      `<script id="innowear-jsonld" type="application/ld+json">${jsonLd}</script>`
    );
}

app.get('/robots.txt', (req, res) => {
  const baseUrl = resolvePublicBaseUrl(req);
  res
    .status(200)
    .type('text/plain; charset=utf-8')
    .send(
      [
        'User-agent: *',
        'Allow: /',
        'Allow: /store',
        'Disallow: /api/',
        'Disallow: /pay/',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = resolvePublicBaseUrl(req);
  const today = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${baseUrl}/store</loc>
    <lastmod>${today}</lastmod>
    <changefreq>hourly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
  res.status(200).type('application/xml; charset=utf-8').send(xml);
});

// --- NTW AI Chat Assistant Endpoints (Server-side Gemini 4 Hydrogen) ---
app.get(
  '/api/ai/agents',
  requireAuth,
  requireActiveMember,
  (req: AuthRequest, res) => {
    const role = req.profile!.role as UserRole;
    res.json({
      model: NTW_GEMINI_MODEL,
      agents: listAgentsForRole(role),
    });
  }
);

app.post(
  '/api/ai/chat',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const agentId = String(req.body?.agentId || '').trim() as NtwAgentId;
      const message = String(req.body?.message || '').trim();
      const extraContext =
        typeof req.body?.extraContext === 'string' ? req.body.extraContext : undefined;
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const actorRole = req.profile!.role as UserRole;

      if (!message || message.length > 4000) {
        return res.status(400).json({
          error: 'Message is required and must be under 4,000 characters.',
        });
      }

      if (!isAgentAllowedForRole(agentId, actorRole)) {
        return res.status(403).json({
          error: `Your role (${actorRole}) does not have access to this NTW AI agent.`,
        });
      }

      // Non-cashier modules require unlocked management session for sensitive agents
      const sensitiveAgents: NtwAgentId[] = [
        'ceo_assistant',
        'financial_analysis',
        'customer_reminder',
        'marketing',
      ];
      if (sensitiveAgents.includes(agentId) && actorRole !== 'cashier') {
        const rawToken = req.headers['x-dashboard-unlock'];
        const unlockToken = Array.isArray(rawToken) ? rawToken[0] : rawToken;
        if (!verifyDashboardUnlockToken(unlockToken, req.user!.uid)) {
          return res.status(423).json({
            error: 'Dashboard locked: Unlock the management dashboard to consult this NTW AI agent.',
            locked: true,
          });
        }
      }

      const result = await runNtwAgentChat({
        agentId,
        message,
        history: rawHistory,
        extraContext,
        actorName: req.profile!.displayName || req.profile!.email,
        actorRole,
        baseUrl: resolvePublicBaseUrl(req),
      });

      res.json(result);
    } catch (error: any) {
      console.error('NTW AI chat error:', error);
      const status =
        error instanceof NtwAiConfigError
          ? error.statusCode
          : Number(error?.status) >= 400 && Number(error?.status) < 600
            ? Number(error.status)
            : 500;
      res.status(status).json({
        error: extractCleanAiErrorMessage(error),
      });
    }
  }
);

app.post(
  '/api/ai/execute-notification-draft',
  requireAuth,
  requireCustomerCommsBroadcast,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const body = String(req.body?.body || '').trim();
      const rawCategory = String(req.body?.category || 'promotion').trim().toLowerCase();
      const rawSeverity = String(req.body?.severity || 'info').trim().toLowerCase();
      const rawAudience = String(req.body?.targetAudience || 'customers').trim().toLowerCase();
      const rawPlatform = String(req.body?.targetPlatform || 'all').trim().toLowerCase();

      if (!title || title.length > 90) {
        return res.status(400).json({ error: 'Notification title is required (max 90 chars).' });
      }
      if (!body || body.length > 240) {
        return res.status(400).json({ error: 'Notification body is required (max 240 chars).' });
      }

      const category: NotificationCategoryType = (
        ['promotion', 'new_arrivals', 'order_update', 'announcement'].includes(rawCategory)
          ? rawCategory
          : 'promotion'
      ) as NotificationCategoryType;
      const severity = (
        ['info', 'success', 'warning', 'critical'].includes(rawSeverity) ? rawSeverity : 'info'
      ) as 'info' | 'success' | 'warning' | 'critical';
      const targetAudience: NotificationAudienceType = (
        ['customers', 'everyone', 'all', 'management'].includes(rawAudience)
          ? rawAudience
          : 'customers'
      ) as NotificationAudienceType;
      const targetPlatform: NotificationTargetPlatform =
        rawPlatform === 'website' || rawPlatform === 'android' ? rawPlatform : 'all';

      const result = await createAndBroadcastNotification({
        category,
        severity,
        title,
        body,
        targetDepartment: targetAudience === 'customers' ? 'store' : 'notifications',
        targetAudience,
        targetPlatform,
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
      });

      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'NTW_AI_NOTIFICATION_SENT',
        target: `${targetAudience}:${targetPlatform}`,
        details: `Sent NTW AI drafted notification "${title}" (${category}) to ${targetAudience}`,
      });

      res.status(201).json(result);
    } catch (error: any) {
      console.error('Failed to send NTW AI notification draft:', error);
      res.status(500).json({
        error: error?.message || 'Unable to send NTW AI notification draft.',
      });
    }
  }
);

app.post('/api/storefront/ai/chat', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
    if (!message || message.length > 2000) {
      return res.status(400).json({
        error: 'Please enter a message under 2,000 characters.',
      });
    }

    const result = await runStorefrontSupportChat({
      message,
      history: rawHistory,
      baseUrl: resolvePublicBaseUrl(req),
    });

    res.json(result);
  } catch (error: any) {
    console.error('Storefront NTW support chat error:', error);
    const status =
      error instanceof NtwAiConfigError
        ? error.statusCode
        : Number(error?.status) >= 400 && Number(error?.status) < 600
          ? Number(error.status)
          : 500;
    res.status(status).json({
      error: extractCleanAiErrorMessage(error),
    });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  await Promise.allSettled([
    ensureNotificationsSchemaReady(),
    ensureFoundationSeeded(),
    ensureSecurityPolicy(),
    ensureSystemUpdatesReady(),
    ensureEnterpriseModulesReady(),
    initDurableLockSecret(),
    ensureVapidKeys(),
  ]);

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    if (vite.config.server.hmr === false || process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result?.code) return next();
          const patched = result.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR disabled: WebSocket connection skipped */'
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;'
            );
          res.status(200).setHeader('Content-Type', 'application/javascript');
          res.send(patched);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '30d',
        index: false,
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('sw-push.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    const indexHtmlPath = path.join(distDir, 'index.html');
    let cachedIndexHtml: string | null = null;
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      try {
        if (!cachedIndexHtml) {
          cachedIndexHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
        }
        res.status(200).type('text/html; charset=utf-8').send(injectDynamicSeoHtml(cachedIndexHtml, req));
      } catch {
        res.sendFile(indexHtmlPath);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`InnoWear IEMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
