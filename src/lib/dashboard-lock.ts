import crypto from 'crypto';

// Ephemeral in-memory HMAC key fallback when no server secret env var is set
const EPHEMERAL_LOCK_SECRET = crypto.randomBytes(32).toString('hex');

function getTokenSecret(): string {
  return (
    process.env.DASHBOARD_LOCK_TOKEN_SECRET ||
    process.env.SESSION_SECRET ||
    EPHEMERAL_LOCK_SECRET
  );
}

export function getEnvManagementPasscode(): string | null {
  const val = (process.env.MANAGEMENT_PASSCODE || '').trim();
  return val.length > 0 ? val : null;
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

export function issueDashboardUnlockToken(uid: string): string {
  const payload = {
    uid,
    exp: Date.now() + 8 * 60 * 60 * 1000,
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
