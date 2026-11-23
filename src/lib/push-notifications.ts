import type { Response } from 'express';
import webpush from 'web-push';
import {
  deletePushSubscriptionByEndpoint,
  getAllowedAudiencesForRole,
  getOrCreateVapidConfigRecord,
  insertNotificationRecord,
  listAllPushSubscriptions,
  listUserPushSubscriptions,
  saveVapidConfigRecord,
  type NotificationAudience,
  type NotificationCategory,
  type NotificationSeverity,
} from '../db/notifications-repository.ts';
import type { NotificationItem, PushSubscriptionRecord } from '../db/schema.ts';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

interface SseClient {
  id: string;
  uid: string;
  role: string;
  res: Response;
}

let cachedVapidKeys: VapidKeys | null = null;
const sseClients = new Set<SseClient>();

function resolveVapidSubject(): string {
  const raw = (
    process.env.VAPID_SUBJECT ||
    `mailto:${process.env.CEO_EMAIL || 'innocentlombe727@gmail.com'}`
  ).trim();
  if (raw.startsWith('mailto:') || raw.startsWith('https://')) {
    return raw;
  }
  return `mailto:${raw}`;
}

export async function ensureVapidKeys(): Promise<VapidKeys> {
  if (cachedVapidKeys) {
    return cachedVapidKeys;
  }

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = resolveVapidSubject();

  if (envPub && envPriv) {
    cachedVapidKeys = { publicKey: envPub, privateKey: envPriv, subject };
    webpush.setVapidDetails(subject, envPub, envPriv);
    return cachedVapidKeys;
  }

  const stored = await getOrCreateVapidConfigRecord();
  if (stored) {
    cachedVapidKeys = stored;
    webpush.setVapidDetails(stored.subject, stored.publicKey, stored.privateKey);
    return stored;
  }

  const generated = webpush.generateVAPIDKeys();
  await saveVapidConfigRecord({
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  });

  // Re-read in case of concurrent startup race
  const verified = (await getOrCreateVapidConfigRecord()) || {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  };
  cachedVapidKeys = verified;
  webpush.setVapidDetails(verified.subject, verified.publicKey, verified.privateKey);
  return verified;
}

export async function getVapidPublicKey(): Promise<string> {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

export function registerSseClient(uid: string, role: string, res: Response): () => void {
  const client: SseClient = {
    id: `${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    uid,
    role,
    res,
  };
  sseClients.add(client);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(client);
    }
  }, 25_000);

  return () => {
    clearInterval(heartbeat);
    sseClients.delete(client);
  };
}

function isSubscriptionEligible(
  sub: PushSubscriptionRecord,
  audience: NotificationAudience,
  category: NotificationCategory
): boolean {
  const allowedAudiences = getAllowedAudiencesForRole(sub.userRole);
  if (!allowedAudiences.includes(audience)) {
    return false;
  }
  if (category === 'sale') return sub.notifySales;
  if (category === 'low_stock') return sub.notifyLowStock;
  if (category === 'security') return sub.notifySecurity;
  return sub.notifyCustom;
}

function sendSseNotification(item: NotificationItem): number {
  let delivered = 0;
  const payload = JSON.stringify({
    ...item,
    isRead: false,
  });

  for (const client of sseClients) {
    const allowed = getAllowedAudiencesForRole(client.role);
    if (!allowed.includes(item.targetAudience as NotificationAudience)) {
      continue;
    }
    try {
      client.res.write(`event: notification\ndata: ${payload}\n\n`);
      delivered += 1;
    } catch {
      sseClients.delete(client);
    }
  }
  return delivered;
}

async function deliverWebPushToSubscriptions(
  subscriptions: PushSubscriptionRecord[],
  payload: {
    title: string;
    body: string;
    tag: string;
    department: string;
    url: string;
  }
): Promise<{ delivered: number; failed: number }> {
  if (subscriptions.length === 0) {
    return { delivered: 0, failed: 0 };
  }

  const keys = await ensureVapidKeys();
  webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);

  const serialized = JSON.stringify(payload);
  const results = await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serialized,
          { TTL: 60 * 60 }
        );
        return true;
      } catch (err: any) {
        const statusCode = Number(err?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          await deletePushSubscriptionByEndpoint(sub.endpoint).catch(() => {});
        }
        throw err;
      }
    })
  );

  let delivered = 0;
  let failed = 0;
  for (const r of results) {
    if (r.status === 'fulfilled') delivered += 1;
    else failed += 1;
  }
  return { delivered, failed };
}

export async function createAndBroadcastNotification(input: {
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  targetDepartment: string;
  targetAudience: NotificationAudience;
  actorUid: string;
  actorEmail: string;
}): Promise<{ notification: NotificationItem; sseCount: number }> {
  const notification = await insertNotificationRecord(input);
  const sseCount = sendSseNotification(notification);

  // Fire-and-forget real Web Push delivery so API mutations never stall on external push relays
  listAllPushSubscriptions()
    .then((subs) => {
      const eligible = subs.filter((s) =>
        isSubscriptionEligible(s, input.targetAudience, input.category)
      );
      return deliverWebPushToSubscriptions(eligible, {
        title: notification.title,
        body: notification.body,
        tag: `innowear-${notification.category}-${notification.id}`,
        department: notification.targetDepartment,
        url: '/',
      });
    })
    .catch((err) => {
      console.error('Background Web Push dispatch error:', err);
    });

  return { notification, sseCount };
}

export async function sendTestPushToUser(params: {
  uid: string;
  email: string;
  role: string;
  businessName: string;
}): Promise<{
  notification: NotificationItem;
  pushDelivered: number;
  pushFailed: number;
  sseDelivered: number;
  deviceCount: number;
}> {
  const subs = await listUserPushSubscriptions(params.uid);
  const notification = await insertNotificationRecord({
    category: 'announcement',
    severity: 'info',
    title: `${params.businessName} Test Push`,
    body: `Push notifications are active for ${params.email}.`,
    targetDepartment: 'notifications',
    targetAudience: getAllowedAudiencesForRole(params.role).includes('owner')
      ? 'owner'
      : 'all',
    actorUid: params.uid,
    actorEmail: params.email,
  });

  // Emit SSE directly to this user's open sessions
  let sseDelivered = 0;
  const serialized = JSON.stringify({ ...notification, isRead: false });
  for (const client of sseClients) {
    if (client.uid === params.uid) {
      try {
        client.res.write(`event: notification\ndata: ${serialized}\n\n`);
        sseDelivered += 1;
      } catch {
        sseClients.delete(client);
      }
    }
  }

  const pushRes = await deliverWebPushToSubscriptions(subs, {
    title: notification.title,
    body: notification.body,
    tag: `innowear-test-${notification.id}`,
    department: 'notifications',
    url: '/',
  });

  return {
    notification,
    pushDelivered: pushRes.delivered,
    pushFailed: pushRes.failed,
    sseDelivered,
    deviceCount: subs.length,
  };
}
