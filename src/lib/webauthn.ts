import type { Request } from 'express';

interface ChallengeEntry {
  challenge: string;
  rpID: string;
  expectedOrigin: string;
  expiresAt: number;
}

const CHALLENGE_TTL_MS = 2 * 60 * 1000;
const challengeStore = new Map<string, ChallengeEntry>();

function pruneExpiredChallenges(): void {
  const now = Date.now();
  for (const [key, entry] of challengeStore.entries()) {
    if (entry.expiresAt <= now) {
      challengeStore.delete(key);
    }
  }
}

export function resolveWebAuthnContext(req: Request): {
  rpID: string;
  expectedOrigin: string;
} {
  const rawHostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const host = rawHostHeader.split(',')[0].trim();
  const rawOrigin = String(req.headers.origin || '').trim();

  let expectedOrigin = '';

  if (rawOrigin) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(rawOrigin);
    } catch {
      throw new Error('Invalid request origin for fingerprint authentication.');
    }

    const isLocal =
      parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1';
    if (parsedOrigin.protocol !== 'https:' && !isLocal) {
      throw new Error('Fingerprint authentication requires a secure HTTPS connection.');
    }
    if (host && parsedOrigin.host !== host) {
      throw new Error('Request origin host does not match server host.');
    }
    expectedOrigin = parsedOrigin.origin;
  } else {
    if (!host) {
      throw new Error('Unable to determine server host for fingerprint authentication.');
    }
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https');
    const proto = rawProto.split(',')[0].trim() || 'https';
    expectedOrigin = `${proto}://${host}`;
  }

  const rpID = new URL(expectedOrigin).hostname;
  return { rpID, expectedOrigin };
}

export function issueWebAuthnChallenge(
  userUid: string,
  purpose: 'register' | 'auth',
  challenge: string,
  rpID: string,
  expectedOrigin: string
): void {
  pruneExpiredChallenges();
  challengeStore.set(`${userUid}:${purpose}`, {
    challenge,
    rpID,
    expectedOrigin,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
  });
}

export function consumeWebAuthnChallenge(
  userUid: string,
  purpose: 'register' | 'auth'
): ChallengeEntry | null {
  pruneExpiredChallenges();
  const key = `${userUid}:${purpose}`;
  const entry = challengeStore.get(key) || null;
  challengeStore.delete(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    return null;
  }
  return entry;
}
