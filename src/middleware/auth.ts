import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrSyncProfile } from '../db/repository.ts';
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
