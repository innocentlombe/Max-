import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { pushVapidConfig } from '../db/schema.ts';

// Ephemeral in-memory HMAC key fallback only before DB secret initializes
const EPHEMERAL_LOCK_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_HMAC_CONFIG_KEY = 'session_hmac_secret';
let durableDbSecret: string | null = null;

export async function initDurableLockSecret(): Promise<void> {
  if (
    (process.env.DASHBOARD_LOCK_TOKEN_SECRET || '').trim() ||
    (process.env.SESSION_SECRET || '').trim()
  ) {
    return;
  }
  if (durableDbSecret) return;

  try {
    const existing = await db
      .select()
      .from(pushVapidConfig)
      .where(eq(pushVapidConfig.configKey, SESSION_HMAC_CONFIG_KEY))
      .limit(1);

    if (existing.length > 0 && existing[0].privateKey) {
      durableDbSecret = existing[0].privateKey;
      return;
    }

    const generated = crypto.randomBytes(32).toString('hex');
    await db
      .insert(pushVapidConfig)
      .values({
        configKey: SESSION_HMAC_CONFIG_KEY,
        publicKey: 'session-hmac-v1',
        privateKey: generated,
        subject: 'session-signing',
      })
      .onConflictDoNothing({ target: pushVapidConfig.configKey });

    const reloaded = await db
      .select()
      .from(pushVapidConfig)
      .where(eq(pushVapidConfig.configKey, SESSION_HMAC_CONFIG_KEY))
      .limit(1);

    durableDbSecret = reloaded[0]?.privateKey || generated;
  } catch (err) {
    console.warn('Could not initialize durable session secret; using in-memory fallback:', err);
  }
}

function getTokenSecret(): string {
  return (
    (process.env.DASHBOARD_LOCK_TOKEN_SECRET || '').trim() ||
    (process.env.SESSION_SECRET || '').trim() ||
    durableDbSecret ||
    EPHEMERAL_LOCK_SECRET
  );
}

export function getEnvManagementPasscode(): string | null {
  const val = (process.env.MANAGEMENT_PASSCODE || '').trim();
  return val.length > 0 ? val : null;
}

export function getEnvAdminPasscode(): string | null {
  const adminVal = (process.env.ADMIN_PASSCODE || '').trim();
  return adminVal.length > 0 ? adminVal : null;
}

export function hashDashboardPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyDashboardPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyPlainPasscodeConstantTime(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input, 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export function issueDashboardUnlockToken(uid: string, ttlMinutes = 480): string {
  const safeMinutes = Math.min(Math.max(Math.trunc(ttlMinutes || 480), 15), 1440);
  const payload = {
    uid,
    exp: Date.now() + safeMinutes * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyDashboardUnlockToken(token: string | undefined, uid: string): boolean {
  if (!token) return false;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (payload.uid !== uid) return false;
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function issueAdminSessionToken(uid: string, email: string): string {
  const payload = {
    type: 'admin_session',
    uid,
    email: email.trim().toLowerCase(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | undefined
): { uid: string; email: string } | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      type?: string;
      uid?: string;
      email?: string;
      exp?: number;
    };
    if (payload.type !== 'admin_session') return null;
    if (!payload.uid || !payload.email) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    return { uid: payload.uid, email: payload.email.trim().toLowerCase() };
  } catch {
    return null;
  }
}
