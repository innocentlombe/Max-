import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getDashboardLockRecord, getOrSyncProfile } from '../db/repository.ts';
import {
  getEnvManagementPasscode,
  verifyDashboardUnlockToken,
} from '../lib/dashboard-lock.ts';
import type { Profile } from '../db/schema.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  profile?: Profile;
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
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    req.profile = await getOrSyncProfile(decodedToken);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }
};

export const requireActiveMember = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.profile || req.profile.status !== 'active') {
    return res.status(403).json({
      error: 'Access pending: Your account has not been authorized by the InnoWear CEO.',
      status: req.profile?.status || 'pending',
    });
  }
  next();
};

export const requireOwner = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.profile || req.profile.status !== 'active' || req.profile.role !== 'owner') {
    return res.status(403).json({
      error: 'Forbidden: Only the InnoWear CEO / Owner account may perform this action.',
    });
  }
  next();
};

export const requireManagerOrOwner = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (
    !req.profile ||
    req.profile.status !== 'active' ||
    (req.profile.role !== 'owner' && req.profile.role !== 'manager')
  ) {
    return res.status(403).json({
      error: 'Forbidden: Only the Owner or an authorized Manager may manage products and stock.',
    });
  }
  next();
};

export const requirePosStaff = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (
    !req.profile ||
    req.profile.status !== 'active' ||
    !['owner', 'manager', 'cashier'].includes(req.profile.role)
  ) {
    return res.status(403).json({
      error: 'Forbidden: Cashier, Manager, or Owner permission is required to record POS sales.',
    });
  }
  next();
};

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
