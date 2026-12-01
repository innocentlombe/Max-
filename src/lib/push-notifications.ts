import { createRequire } from 'module';
import type { Response } from 'express';
import type * as WebPushTypes from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof WebPushTypes;

import {
  deletePushSubscriptionByEndpoint,
  getAllowedAudiencesForRole,
  getCustomerSubscriptionByKey,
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
import type { NotificationPlatform, NotificationTargetPlatform } from '../types.ts';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

interface StaffSseClient {
  kind: 'staff';
  id: string;
  uid: string;
  role: string;
  res: Response;
}

interface CustomerSseClient {
  kind: 'customer';
  id: string;
  customerKey: string;
  platform: NotificationPlatform;
  notifyOrders: boolean;
  notifyPromotions: boolean;
  notifyNewArrivals: boolean;
  res: Response;
}

type SseClient = StaffSseClient | CustomerSseClient;

let cachedVapidKeys: VapidKeys | null = null;
const sseClients = new Set<SseClient>();

function resolveVapidSubject(): string {
  const raw = (
    process.env.VAPID_SUBJECT ||
    'mailto:innowearfashioncollection.zy@gmail.com'
  ).trim();
  if (raw.startsWith('mailto:') || raw.startsWith('https://')) {
    return raw;
  }
  return `mailto:${raw}`;
}

function isValidVapidKeyPair(
  subject: string,
  publicKey: string,
  privateKey: string
): boolean {
  try {
    if (!publicKey || !privateKey) return false;
    const pubBytes = Buffer.from(publicKey, 'base64url');
    const privBytes = Buffer.from(privateKey, 'base64url');
    if (pubBytes.length !== 65 || privBytes.length !== 32) {
      return false;
    }
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return true;
  } catch {
    return false;
  }
}

export async function ensureVapidKeys(): Promise<VapidKeys> {
  if (cachedVapidKeys) {
    return cachedVapidKeys;
  }

  const envPub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = resolveVapidSubject();

  if (envPub && envPriv) {
    if (isValidVapidKeyPair(subject, envPub, envPriv)) {
      cachedVapidKeys = { publicKey: envPub, privateKey: envPriv, subject };
      return cachedVapidKeys;
    }
    console.warn(
      'Ignoring invalid VAPID environment keypair (public key must decode to 65 bytes); falling back to stored database keypair.'
    );
  }

  const stored = await getOrCreateVapidConfigRecord();
  if (stored && isValidVapidKeyPair(stored.subject, stored.publicKey, stored.privateKey)) {
    cachedVapidKeys = stored;
    return stored;
  }

  const generated = webpush.generateVAPIDKeys();
  await saveVapidConfigRecord(
    {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
      subject,
    },
    Boolean(stored)
  );

  const reread = await getOrCreateVapidConfigRecord();
  const verified =
    reread && isValidVapidKeyPair(reread.subject, reread.publicKey, reread.privateKey)
      ? reread
      : {
          publicKey: generated.publicKey,
          privateKey: generated.privateKey,
          subject,
        };
  webpush.setVapidDetails(verified.subject, verified.publicKey, verified.privateKey);
  cachedVapidKeys = verified;
  return verified;
}

export async function getVapidPublicKey(): Promise<string> {
  const keys = await ensureVapidKeys();
  return keys.publicKey;
}

export function isFcmConfigured(): boolean {
  return Boolean(
    process.env.FCM_SERVER_KEY ||
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS
  );
}

export function registerSseClient(uid: string, role: string, res: Response): () => void {
  const client: StaffSseClient = {
    kind: 'staff',
    id: `staff-${uid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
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

export async function registerCustomerSseClient(
  customerKey: string,
  platform: NotificationPlatform,
  res: Response
): Promise<(() => void) | null> {
  const sub = await getCustomerSubscriptionByKey(customerKey);
  if (!sub || sub.permissionStatus !== 'granted') {
    return null;
  }

  const client: CustomerSseClient = {
    kind: 'customer',
    id: `cust-${customerKey.slice(0, 12)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    customerKey,
    platform,
    notifyOrders: sub.notifyOrders,
    notifyPromotions: sub.notifyPromotions,
    notifyNewArrivals: sub.notifyNewArrivals,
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

function matchesTargetPlatform(
  platform: string,
  targetPlatform: NotificationTargetPlatform
): boolean {
  if (targetPlatform === 'all') return true;
  if (targetPlatform === 'android') {
    return platform === 'android_app' || platform === 'android_pwa';
  }
  return platform === 'website';
}

function isSubscriptionEligible(
  sub: PushSubscriptionRecord,
  audience: NotificationAudience,
  category: NotificationCategory,
  targetPlatform: NotificationTargetPlatform = 'all',
  targetCustomerKey = ''
): boolean {
  if (sub.permissionStatus !== 'granted') {
    return false;
  }

  if (targetCustomerKey && sub.customerKey !== targetCustomerKey) {
    return false;
  }

  if (sub.subscriberType === 'customer') {
    if (audience !== 'customers' && audience !== 'everyone') {
      return false;
    }
    if (!matchesTargetPlatform(sub.platform, targetPlatform)) {
      return false;
    }
    if (category === 'order_update') return sub.notifyOrders;
    if (category === 'promotion' || category === 'sale') return sub.notifyPromotions;
    if (category === 'new_arrivals') return sub.notifyNewArrivals;
    return sub.notifyCustom;
  }

  // Staff device filtering
  if (audience === 'customers') {
    return false;
  }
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

  const audience = item.targetAudience as NotificationAudience;
  const targetPlatform = (item.targetPlatform as NotificationTargetPlatform) || 'all';
  const targetCustomerKey = item.targetCustomerKey || '';

  for (const client of sseClients) {
    if (client.kind === 'customer') {
      if (audience !== 'customers' && audience !== 'everyone') continue;
      if (!matchesTargetPlatform(client.platform, targetPlatform)) continue;
      if (targetCustomerKey && client.customerKey !== targetCustomerKey) continue;
      if (item.category === 'order_update' && !client.notifyOrders) continue;
      if ((item.category === 'promotion' || item.category === 'sale') && !client.notifyPromotions) {
        continue;
      }
      if (item.category === 'new_arrivals' && !client.notifyNewArrivals) continue;
    } else {
      const allowed = getAllowedAudiencesForRole(client.role);
      if (!allowed.includes(audience)) continue;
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

async function deliverNativeFcmIfAvailable(
  tokens: string[],
  payload: { title: string; body: string; department: string; url: string; orderRef?: string }
): Promise<{ delivered: number; failed: number }> {
  if (tokens.length === 0 || !isFcmConfigured()) {
    return { delivered: 0, failed: 0 };
  }
  try {
    const [{ getApps }, { getMessaging }] = await Promise.all([
      import('firebase-admin/app'),
      import('firebase-admin/messaging'),
    ]);
    if (getApps().length === 0) {
      return { delivered: 0, failed: 0 };
    }
    const messaging = getMessaging();
    const res = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: {
        department: payload.department,
        url: payload.url,
        orderRef: payload.orderRef || '',
      },
      android: {
        priority: 'high',
      },
    });
    return { delivered: res.successCount, failed: res.failureCount };
  } catch {
    return { delivered: 0, failed: tokens.length };
  }
}

async function deliverWebPushToSubscriptions(
  subscriptions: PushSubscriptionRecord[],
  payload: {
    title: string;
    body: string;
    tag: string;
    department: string;
    url: string;
    orderRef?: string;
    audience?: string;
  }
): Promise<{ delivered: number; failed: number }> {
  if (subscriptions.length === 0) {
    return { delivered: 0, failed: 0 };
  }

  const webPushSubs = subscriptions.filter(
    (s) => s.endpoint.startsWith('https://') && s.p256dh !== 'android-native'
  );
  const fcmTokens = subscriptions
    .filter((s) => Boolean(s.nativeToken && !s.nativeToken.startsWith('capacitor-local-')))
    .map((s) => s.nativeToken);

  let delivered = 0;
  let failed = 0;

  if (webPushSubs.length > 0) {
    const keys = await ensureVapidKeys();
    webpush.setVapidDetails(keys.subject, keys.publicKey, keys.privateKey);

    const serialized = JSON.stringify(payload);
    const results = await Promise.allSettled(
      webPushSubs.map(async (sub) => {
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

    for (const r of results) {
      if (r.status === 'fulfilled') delivered += 1;
      else failed += 1;
    }
  }

  if (fcmTokens.length > 0) {
    const fcmRes = await deliverNativeFcmIfAvailable(fcmTokens, payload);
    delivered += fcmRes.delivered;
    failed += fcmRes.failed;
  }

  return { delivered, failed };
}

function resolveNotificationTargetUrl(input: {
  targetAudience: NotificationAudience;
  targetDepartment: string;
  category: NotificationCategory;
  orderRef?: string;
}): string {
  if (
    input.targetAudience === 'customers' ||
    input.category === 'order_update' ||
    input.category === 'promotion' ||
    input.category === 'new_arrivals'
  ) {
    if (input.orderRef) {
      return `/store?order=${encodeURIComponent(input.orderRef)}`;
    }
    return '/store';
  }
  return '/';
}

export async function createAndBroadcastNotification(input: {
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  targetDepartment: string;
  targetAudience: NotificationAudience;
  targetPlatform?: NotificationTargetPlatform;
  targetCustomerKey?: string;
  orderRef?: string;
  actorUid: string;
  actorEmail: string;
}): Promise<{ notification: NotificationItem; sseCount: number; eligibleDevices: number }> {
  const notification = await insertNotificationRecord(input);
  const sseCount = sendSseNotification(notification);

  const allSubs = await listAllPushSubscriptions().catch(() => [] as PushSubscriptionRecord[]);
  const targetPlatform = input.targetPlatform || 'all';
  const targetCustomerKey = input.targetCustomerKey || '';

  const eligible = allSubs.filter((s) =>
    isSubscriptionEligible(
      s,
      input.targetAudience,
      input.category,
      targetPlatform,
      targetCustomerKey
    )
  );

  const targetUrl = resolveNotificationTargetUrl({
    targetAudience: input.targetAudience,
    targetDepartment: input.targetDepartment,
    category: input.category,
    orderRef: input.orderRef,
  });

  // Fire-and-forget real Web Push / FCM delivery so API mutations never stall on push relays
  deliverWebPushToSubscriptions(eligible, {
    title: notification.title,
    body: notification.body,
    tag: `innowear-${notification.category}-${notification.id}`,
    department: notification.targetDepartment,
    url: targetUrl,
    orderRef: input.orderRef,
    audience: input.targetAudience,
  }).catch((err) => {
    console.error('Background Web Push dispatch error:', err);
  });

  return { notification, sseCount, eligibleDevices: eligible.length };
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
    targetPlatform: 'all',
    actorUid: params.uid,
    actorEmail: params.email,
  });

  let sseDelivered = 0;
  const serialized = JSON.stringify({ ...notification, isRead: false });
  for (const client of sseClients) {
    if (client.kind === 'staff' && client.uid === params.uid) {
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

export async function sendTestPushToCustomers(params: {
  uid: string;
  email: string;
  businessName: string;
  targetPlatform?: NotificationTargetPlatform;
}): Promise<{
  notification: NotificationItem;
  pushDelivered: number;
  pushFailed: number;
  sseDelivered: number;
  customerDeviceCount: number;
}> {
  const targetPlatform = params.targetPlatform || 'all';
  const allSubs = await listAllPushSubscriptions();
  const eligible = allSubs.filter((s) =>
    isSubscriptionEligible(s, 'customers', 'promotion', targetPlatform)
  );

  const notification = await insertNotificationRecord({
    category: 'promotion',
    severity: 'info',
    title: `${params.businessName} Storefront Alert`,
    body: `Live website & Android customer alerts are connected and verified.`,
    targetDepartment: 'store',
    targetAudience: 'customers',
    targetPlatform,
    actorUid: params.uid,
    actorEmail: params.email,
  });

  const sseDelivered = sendSseNotification(notification);
  const pushRes = await deliverWebPushToSubscriptions(eligible, {
    title: notification.title,
    body: notification.body,
    tag: `innowear-customer-test-${notification.id}`,
    department: 'store',
    url: '/store',
    audience: 'customers',
  });

  return {
    notification,
    pushDelivered: pushRes.delivered,
    pushFailed: pushRes.failed,
    sseDelivered,
    customerDeviceCount: eligible.length,
  };
}
