import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  ensureAndGetAdminProfile,
  getDashboardLockRecord,
  getInitialCeoEmail,
  getOperatingScheduleStatus,
  getOrSyncProfile,
  isOwnerProfile,
} from '../db/repository.ts';
import {
  checkAndEnforceProfileLock,
  ensureSecurityPolicy,
  handleSuspiciousActivityAttempt,
} from '../db/security-repository.ts';
import {
  getEnvManagementPasscode,
  verifyAdminSessionToken,
  verifyDashboardUnlockToken,
} from '../lib/dashboard-lock.ts';
import { normalizeRole } from '../lib/roles.ts';
import type { Profile } from '../db/schema.ts';
import type { UserRole } from '../types.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: Profile;
}

const ALL_EMPLOYEE_ROLES: UserRole[] = [
  'owner',
  'manager',
  'accountant',
  'cashier',
  'stock_controller',
  'customer_support',
  'auditor',
];

async function blockIfSystemClosedForStaff(
  req: AuthRequest,
  res: Response
): Promise<boolean> {
  if (!req.profile || req.profile.role === 'owner' || req.profile.role === 'customer') {
    return false;
  }
  const [schedule, policy] = await Promise.all([
    getOperatingScheduleStatus(),
    ensureSecurityPolicy(),
  ]);
  if (policy.enforceAfterHoursLock && schedule.isClosedNow) {
    res.status(423).json({
      error: `System is locked for closing hours (${schedule.closeTime} – ${schedule.openTime} hrs). Only the Admin can access during closing time.`,
      systemLockedBySchedule: true,
      operatingSchedule: schedule,
    });
    return true;
  }
  return false;
}

async function blockIfAccountNotActive(
  req: AuthRequest,
  res: Response
): Promise<boolean> {
  if (!req.profile) {
    res.status(403).json({
      error: 'Access pending: Your account has not been authorized by the InnoWear CEO.',
      status: 'pending',
    });
    return true;
  }

  const lockState = await checkAndEnforceProfileLock(req.profile);
  if (lockState.locked) {
    res.status(423).json({
      error: lockState.reason,
      status: 'locked',
      lockedUntil: lockState.lockedUntil,
    });
    return true;
  }

  if (lockState.suspended || req.profile.status === 'suspended') {
    res.status(403).json({
      error: 'Account suspended: Access has been suspended by the InnoWear CEO.',
      status: 'suspended',
    });
    return true;
  }

  if (req.profile.status !== 'active') {
    res.status(403).json({
      error: 'Access pending: Your account has not been authorized by the InnoWear CEO.',
      status: req.profile.status || 'pending',
    });
    return true;
  }

  return false;
}

function recordUnauthorizedProbe(req: AuthRequest, requiredLabel: string) {
  if (!req.profile) return;
  const sourceIp = String(req.ip || 'unknown');
  handleSuspiciousActivityAttempt({
    uid: req.profile.uid,
    email: req.profile.email,
    sourceIp,
    category: 'unauthorized_access',
    title: `Restricted Access Attempt · ${req.method} ${req.path}`,
    details: `${req.profile.email} (${req.profile.role}) attempted restricted action requiring ${requiredLabel}.`,
  }).catch(() => {});
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const adminSession = verifyAdminSessionToken(token);
    if (adminSession) {
      const ceoEmail = getInitialCeoEmail();
      if (adminSession.email !== ceoEmail) {
        return res.status(403).json({ error: 'Forbidden: Invalid Admin session identity.' });
      }
      const adminProfile = await ensureAndGetAdminProfile(false);
      if (adminProfile.role !== 'owner' || adminProfile.status !== 'active') {
        return res.status(403).json({ error: 'Forbidden: Admin access is not active.' });
      }
      req.user = {
        uid: adminProfile.uid,
        email: adminProfile.email,
        email_verified: true,
      } as DecodedIdToken;
      req.profile = adminProfile;
      return next();
    }

    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    const synced = await getOrSyncProfile(decodedToken);
    if (synced.status === 'locked') {
      const lockState = await checkAndEnforceProfileLock(synced);
      if (!lockState.locked) {
        synced.status = 'active';
        synced.lockedReason = '';
        synced.lockedAt = null;
        synced.lockedUntil = null;
        synced.failedAttemptsCount = 0;
      }
    }
    req.profile = synced;
    next();
  } catch (error: any) {
    console.error('Error verifying Firebase ID token:', error);
    const msg = String(error?.message || '');
    if (msg.includes('Admin account')) {
      return res.status(403).json({ error: msg });
    }
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }
};

export const requireActiveMember = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (await blockIfAccountNotActive(req, res)) return;
    if (await blockIfSystemClosedForStaff(req, res)) return;
  } catch (error) {
    console.error('Failed to verify account status / schedule:', error);
    return res.status(500).json({ error: 'Unable to verify account status and schedule.' });
  }
  next();
};

export function requireRoles(allowedRoles: UserRole[], requiredLabel: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (await blockIfAccountNotActive(req, res)) return;
      const role = normalizeRole(req.profile?.role);
      if (!allowedRoles.includes(role)) {
        recordUnauthorizedProbe(req, requiredLabel);
        return res.status(403).json({
          error: `Forbidden: ${requiredLabel} permission is required for this action.`,
        });
      }
      if (await blockIfSystemClosedForStaff(req, res)) return;
      next();
    } catch (error) {
      console.error('Failed role authorization check:', error);
      return res.status(500).json({ error: 'Unable to verify role permissions.' });
    }
  };
}

export const requireOwner = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!isOwnerProfile(req.profile)) {
    recordUnauthorizedProbe(req, 'CEO / Owner');
    return res.status(403).json({
      error: 'Forbidden: Only the InnoWear CEO / Owner account may perform this action.',
    });
  }
  next();
};

export const requireOwnerOrAuditorReadOnly = requireRoles(
  ['owner', 'auditor'],
  'CEO or Auditor (read-only)'
);

export const requireManagerOrOwner = requireRoles(
  ['owner', 'manager'],
  'CEO or General Manager'
);

export const requireStockControllerOrAbove = requireRoles(
  ['owner', 'manager', 'stock_controller'],
  'Storekeeper, General Manager, or CEO'
);

export const requireFinanceRead = requireRoles(
  ['owner', 'manager', 'accountant', 'auditor'],
  'Accountant, General Manager, Auditor, or CEO'
);

export const requireFinanceWrite = requireRoles(
  ['owner', 'manager', 'accountant'],
  'Accountant, General Manager, or CEO'
);

export const requireReportsRead = requireRoles(
  ['owner', 'manager', 'accountant', 'auditor'],
  'Reports Read Access (CEO, General Manager, Accountant, or Auditor)'
);

export const requirePosStaff = requireRoles(
  ['owner', 'manager', 'cashier'],
  'Salesperson, General Manager, or CEO'
);

export const requireOrdersAccess = requireRoles(
  ['owner', 'manager', 'cashier', 'stock_controller', 'customer_support', 'auditor'],
  'Salesperson, Storekeeper, Customer Support, General Manager, or CEO'
);

export const requireOrdersWrite = requireRoles(
  ['owner', 'manager', 'cashier', 'stock_controller', 'customer_support'],
  'Salesperson, Storekeeper, Customer Support, General Manager, or CEO'
);

export const requireCrmRead = requireRoles(
  ['owner', 'manager', 'cashier', 'customer_support', 'auditor'],
  'Customer Management Read Access'
);

export const requireCrmWrite = requireRoles(
  ['owner', 'manager', 'cashier', 'customer_support'],
  'Salesperson, Customer Support, General Manager, or CEO'
);

export const requireNotificationsStaff = requireRoles(
  ['owner', 'manager', 'stock_controller', 'customer_support'],
  'Customer Support, Storekeeper, General Manager, or CEO'
);

export const requireCustomerCommsBroadcast = requireRoles(
  ['owner', 'manager', 'customer_support'],
  'Customer Support, General Manager, or CEO'
);

export const requireNonCashierStaff = requireRoles(
  ALL_EMPLOYEE_ROLES,
  'Employee Staff'
);

export const requireDashboardUnlocked = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized: Missing authentication.' });
  }

  try {
    const record = await getDashboardLockRecord();
    const envCode = record ? null : getEnvManagementPasscode();
    const configured = Boolean(record || envCode);

    if (!configured) {
      return res.status(423).json({
        error: 'Dashboard locked: Set the management password first to access this module.',
        locked: true,
        configured: false,
      });
    }

    const rawToken = req.headers['x-dashboard-unlock'];
    const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;
    if (!verifyDashboardUnlockToken(token, req.user.uid)) {
      return res.status(423).json({
        error: 'Dashboard locked: Enter the management password to unlock this module.',
        locked: true,
        configured: true,
      });
    }

    next();
  } catch (error) {
    console.error('Error checking dashboard lock state:', error);
    return res.status(500).json({ error: 'Unable to verify dashboard lock state.' });
  }
};
