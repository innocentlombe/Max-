import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  notificationReads,
  notificationsFeed,
  pushSubscriptions,
  pushVapidConfig,
  type NotificationItem,
  type PushSubscriptionRecord,
} from './schema.ts';
import type {
  NotificationAudienceType,
  NotificationCategoryType,
  NotificationChannel,
  NotificationDashboardOverview,
  NotificationPlatform,
  NotificationTargetPlatform,
  PushSubscriptionSummary,
} from '../types.ts';

export type NotificationCategory = NotificationCategoryType;
export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';
export type NotificationAudience = NotificationAudienceType;

export interface NotificationWithRead extends NotificationItem {
  isRead: boolean;
}

export async function ensureNotificationsSchemaReady(): Promise<void> {
  // Tables and columns are provisioned and maintained by Drizzle schema push (cloudsql UpdateSchema).
  return Promise.resolve();
}

export function mapSubscriptionToSummary(s: PushSubscriptionRecord): PushSubscriptionSummary {
  return {
    id: s.id,
    endpoint: s.endpoint,
    deviceLabel: s.deviceLabel,
    subscriberType: (s.subscriberType as 'staff' | 'customer') || 'staff',
    platform: (s.platform as NotificationPlatform) || 'website',
    channel: (s.channel as NotificationChannel) || 'web_push',
    permissionStatus: (s.permissionStatus as 'granted' | 'denied' | 'default') || 'granted',
    customerKey: s.customerKey || undefined,
    customerName: s.customerName || undefined,
    userEmail: s.userEmail || undefined,
    userRole: s.userRole || undefined,
    notifySales: s.notifySales,
    notifyLowStock: s.notifyLowStock,
    notifySecurity: s.notifySecurity,
    notifyCustom: s.notifyCustom,
    notifyOrders: s.notifyOrders,
    notifyPromotions: s.notifyPromotions,
    notifyNewArrivals: s.notifyNewArrivals,
    lastConnectedAt: s.lastConnectedAt ? new Date(s.lastConnectedAt).toISOString() : undefined,
    createdAt: new Date(s.createdAt).toISOString(),
    updatedAt: new Date(s.updatedAt).toISOString(),
  };
}

export async function getOrCreateVapidConfigRecord(): Promise<{
  publicKey: string;
  privateKey: string;
  subject: string;
} | null> {
  const rows = await db
    .select()
    .from(pushVapidConfig)
    .where(eq(pushVapidConfig.configKey, 'default'))
    .limit(1);

  if (rows.length === 0) return null;
  return {
    publicKey: rows[0].publicKey,
    privateKey: rows[0].privateKey,
    subject: rows[0].subject,
  };
}

export async function saveVapidConfigRecord(
  params: {
    publicKey: string;
    privateKey: string;
    subject: string;
  },
  overwrite = false
): Promise<void> {
  const query = db.insert(pushVapidConfig).values({
    configKey: 'default',
    publicKey: params.publicKey,
    privateKey: params.privateKey,
    subject: params.subject,
  });

  if (overwrite) {
    await query.onConflictDoUpdate({
      target: pushVapidConfig.configKey,
      set: {
        publicKey: params.publicKey,
        privateKey: params.privateKey,
        subject: params.subject,
      },
    });
  } else {
    await query.onConflictDoNothing();
  }
}

export async function upsertPushSubscription(params: {
  userUid: string;
  userEmail: string;
  userRole: string;
  subscriberType?: 'staff' | 'customer';
  platform?: NotificationPlatform;
  channel?: NotificationChannel;
  permissionStatus?: 'granted' | 'denied' | 'default';
  customerKey?: string;
  customerName?: string;
  nativeToken?: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel: string;
  notifyOrders?: boolean;
  notifyPromotions?: boolean;
  notifyNewArrivals?: boolean;
}): Promise<PushSubscriptionRecord> {
  await ensureNotificationsSchemaReady();

  if (params.permissionStatus && params.permissionStatus !== 'granted') {
    throw new Error('Customer or device notification permission must be granted before subscribing.');
  }

  const now = new Date();
  const existing = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.endpoint, params.endpoint))
    .limit(1);

  if (existing.length > 0) {
    const [updated] = await db
      .update(pushSubscriptions)
      .set({
        userUid: params.userUid,
        userEmail: params.userEmail,
        userRole: params.userRole,
        subscriberType: params.subscriberType || existing[0].subscriberType,
        platform: params.platform || existing[0].platform,
        channel: params.channel || existing[0].channel,
        permissionStatus: params.permissionStatus || 'granted',
        customerKey: params.customerKey ?? existing[0].customerKey,
        customerName: params.customerName ?? existing[0].customerName,
        nativeToken: params.nativeToken ?? existing[0].nativeToken,
        p256dh: params.p256dh,
        auth: params.auth,
        deviceLabel: params.deviceLabel,
        notifyOrders:
          typeof params.notifyOrders === 'boolean' ? params.notifyOrders : existing[0].notifyOrders,
        notifyPromotions:
          typeof params.notifyPromotions === 'boolean'
            ? params.notifyPromotions
            : existing[0].notifyPromotions,
        notifyNewArrivals:
          typeof params.notifyNewArrivals === 'boolean'
            ? params.notifyNewArrivals
            : existing[0].notifyNewArrivals,
        lastConnectedAt: now,
        updatedAt: now,
      })
      .where(eq(pushSubscriptions.id, existing[0].id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(pushSubscriptions)
    .values({
      userUid: params.userUid,
      userEmail: params.userEmail,
      userRole: params.userRole,
      subscriberType: params.subscriberType || 'staff',
      platform: params.platform || 'website',
      channel: params.channel || 'web_push',
      permissionStatus: params.permissionStatus || 'granted',
      customerKey: params.customerKey || '',
      customerName: params.customerName || '',
      nativeToken: params.nativeToken || '',
      endpoint: params.endpoint,
      p256dh: params.p256dh,
      auth: params.auth,
      deviceLabel: params.deviceLabel,
      notifySales: true,
      notifyLowStock: true,
      notifySecurity: true,
      notifyCustom: true,
      notifyOrders: typeof params.notifyOrders === 'boolean' ? params.notifyOrders : true,
      notifyPromotions:
        typeof params.notifyPromotions === 'boolean' ? params.notifyPromotions : true,
      notifyNewArrivals:
        typeof params.notifyNewArrivals === 'boolean' ? params.notifyNewArrivals : true,
      lastConnectedAt: now,
    })
    .returning();

  return created;
}

export async function getCustomerSubscriptionByKey(
  customerKey: string
): Promise<PushSubscriptionRecord | null> {
  await ensureNotificationsSchemaReady();
  const cleanKey = customerKey.trim();
  if (!cleanKey) return null;

  const rows = await db
    .select()
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.subscriberType, 'customer'),
        eq(pushSubscriptions.customerKey, cleanKey)
      )
    )
    .orderBy(desc(pushSubscriptions.updatedAt))
    .limit(1);

  return rows[0] || null;
}

export async function updateCustomerSubscriptionPreferences(
  customerKey: string,
  prefs: {
    notifyOrders?: boolean;
    notifyPromotions?: boolean;
    notifyNewArrivals?: boolean;
    customerName?: string;
  }
): Promise<PushSubscriptionRecord> {
  await ensureNotificationsSchemaReady();
  const existing = await getCustomerSubscriptionByKey(customerKey);
  if (!existing) {
    throw new Error('Customer notification subscription not found. Grant permission first.');
  }

  const now = new Date();
  const [updated] = await db
    .update(pushSubscriptions)
    .set({
      notifyOrders:
        typeof prefs.notifyOrders === 'boolean' ? prefs.notifyOrders : existing.notifyOrders,
      notifyPromotions:
        typeof prefs.notifyPromotions === 'boolean'
          ? prefs.notifyPromotions
          : existing.notifyPromotions,
      notifyNewArrivals:
        typeof prefs.notifyNewArrivals === 'boolean'
          ? prefs.notifyNewArrivals
          : existing.notifyNewArrivals,
      customerName:
        typeof prefs.customerName === 'string' && prefs.customerName.trim()
          ? prefs.customerName.trim().slice(0, 80)
          : existing.customerName,
      lastConnectedAt: now,
      updatedAt: now,
    })
    .where(eq(pushSubscriptions.id, existing.id))
    .returning();

  return updated;
}

export async function unsubscribeCustomerByKey(customerKey: string): Promise<number> {
  await ensureNotificationsSchemaReady();
  const cleanKey = customerKey.trim();
  if (!cleanKey) return 0;

  const deleted = await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.subscriberType, 'customer'),
        eq(pushSubscriptions.customerKey, cleanKey)
      )
    )
    .returning({ id: pushSubscriptions.id });

  return deleted.length;
}

export async function listUserPushSubscriptions(
  userUid: string
): Promise<PushSubscriptionRecord[]> {
  await ensureNotificationsSchemaReady();
  return db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userUid, userUid))
    .orderBy(desc(pushSubscriptions.updatedAt));
}

export async function listAllPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  await ensureNotificationsSchemaReady();
  return db.select().from(pushSubscriptions).orderBy(desc(pushSubscriptions.updatedAt));
}

export async function updatePushSubscriptionPreferences(
  userUid: string,
  subscriptionId: number,
  prefs: {
    notifySales?: boolean;
    notifyLowStock?: boolean;
    notifySecurity?: boolean;
    notifyCustom?: boolean;
    notifyOrders?: boolean;
    notifyPromotions?: boolean;
    notifyNewArrivals?: boolean;
  }
): Promise<PushSubscriptionRecord> {
  await ensureNotificationsSchemaReady();
  const existing = await db
    .select()
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.id, subscriptionId),
        eq(pushSubscriptions.userUid, userUid)
      )
    )
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Push subscription device not found.');
  }

  const current = existing[0];
  const [updated] = await db
    .update(pushSubscriptions)
    .set({
      notifySales:
        typeof prefs.notifySales === 'boolean' ? prefs.notifySales : current.notifySales,
      notifyLowStock:
        typeof prefs.notifyLowStock === 'boolean'
          ? prefs.notifyLowStock
          : current.notifyLowStock,
      notifySecurity:
        typeof prefs.notifySecurity === 'boolean'
          ? prefs.notifySecurity
          : current.notifySecurity,
      notifyCustom:
        typeof prefs.notifyCustom === 'boolean' ? prefs.notifyCustom : current.notifyCustom,
      notifyOrders:
        typeof prefs.notifyOrders === 'boolean' ? prefs.notifyOrders : current.notifyOrders,
      notifyPromotions:
        typeof prefs.notifyPromotions === 'boolean'
          ? prefs.notifyPromotions
          : current.notifyPromotions,
      notifyNewArrivals:
        typeof prefs.notifyNewArrivals === 'boolean'
          ? prefs.notifyNewArrivals
          : current.notifyNewArrivals,
      updatedAt: new Date(),
    })
    .where(eq(pushSubscriptions.id, subscriptionId))
    .returning();

  return updated;
}

export async function deletePushSubscriptionById(
  userUid: string,
  subscriptionId: number
): Promise<{ deleted: boolean }> {
  await ensureNotificationsSchemaReady();
  const deleted = await db
    .delete(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.id, subscriptionId),
        eq(pushSubscriptions.userUid, userUid)
      )
    )
    .returning({ id: pushSubscriptions.id });

  if (deleted.length === 0) {
    throw new Error('Push subscription device not found.');
  }
  return { deleted: true };
}

export async function deletePushSubscriptionAsAdmin(
  subscriptionId: number
): Promise<{ deleted: boolean; deviceLabel: string }> {
  await ensureNotificationsSchemaReady();
  const deleted = await db
    .delete(pushSubscriptions)
    .where(eq(pushSubscriptions.id, subscriptionId))
    .returning({ id: pushSubscriptions.id, deviceLabel: pushSubscriptions.deviceLabel });

  if (deleted.length === 0) {
    throw new Error('Subscriber device not found.');
  }
  return { deleted: true, deviceLabel: deleted[0].deviceLabel };
}

export async function deletePushSubscriptionByEndpoint(
  endpoint: string,
  userUid?: string
): Promise<void> {
  await ensureNotificationsSchemaReady();
  if (userUid) {
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.endpoint, endpoint),
          eq(pushSubscriptions.userUid, userUid)
        )
      );
    return;
  }
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
}

export function getAllowedAudiencesForRole(role: string): NotificationAudience[] {
  if (role === 'owner') return ['all', 'management', 'owner', 'customers', 'everyone'];
  if (role === 'manager' || role === 'stock_controller') {
    return ['all', 'management', 'customers', 'everyone'];
  }
  if (role === 'customer') return ['customers', 'everyone'];
  return ['all', 'everyone'];
}

export async function insertNotificationRecord(params: {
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
}): Promise<NotificationItem> {
  await ensureNotificationsSchemaReady();
  const [inserted] = await db
    .insert(notificationsFeed)
    .values({
      category: params.category,
      severity: params.severity,
      title: params.title,
      body: params.body,
      targetDepartment: params.targetDepartment,
      targetAudience: params.targetAudience,
      targetPlatform: params.targetPlatform || 'all',
      targetCustomerKey: params.targetCustomerKey || '',
      orderRef: params.orderRef || '',
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
    })
    .returning();

  return inserted;
}

export async function listNotificationsForUser(
  userUid: string,
  userRole: string,
  limit = 60
): Promise<{ notifications: NotificationWithRead[]; unreadCount: number }> {
  await ensureNotificationsSchemaReady();
  const audiences = getAllowedAudiencesForRole(userRole);
  const rows = await db
    .select()
    .from(notificationsFeed)
    .where(inArray(notificationsFeed.targetAudience, audiences))
    .orderBy(desc(notificationsFeed.createdAt))
    .limit(limit);

  if (rows.length === 0) {
    return { notifications: [], unreadCount: 0 };
  }

  const ids = rows.map((r) => r.id);
  const readRows = await db
    .select({ notificationId: notificationReads.notificationId })
    .from(notificationReads)
    .where(
      and(
        eq(notificationReads.userUid, userUid),
        inArray(notificationReads.notificationId, ids)
      )
    );

  const readSet = new Set(readRows.map((r) => r.notificationId));
  const notifications: NotificationWithRead[] = rows.map((item) => ({
    ...item,
    isRead: readSet.has(item.id),
  }));

  const unreadCount = notifications.reduce((acc, item) => (item.isRead ? acc : acc + 1), 0);
  return { notifications, unreadCount };
}

export async function listNotificationsForCustomer(
  customerKey: string,
  platform: NotificationPlatform = 'website',
  limit = 40
): Promise<{ notifications: NotificationWithRead[]; unreadCount: number }> {
  await ensureNotificationsSchemaReady();
  const sub = await getCustomerSubscriptionByKey(customerKey);
  if (!sub || sub.permissionStatus !== 'granted') {
    return { notifications: [], unreadCount: 0 };
  }

  const platformTargets: NotificationTargetPlatform[] =
    platform === 'android_app' || platform === 'android_pwa'
      ? ['all', 'android']
      : ['all', 'website'];

  const rows = await db
    .select()
    .from(notificationsFeed)
    .where(
      and(
        inArray(notificationsFeed.targetAudience, ['customers', 'everyone']),
        inArray(notificationsFeed.targetPlatform, platformTargets),
        or(
          eq(notificationsFeed.targetCustomerKey, ''),
          eq(notificationsFeed.targetCustomerKey, customerKey)
        )
      )
    )
    .orderBy(desc(notificationsFeed.createdAt))
    .limit(limit);

  const filteredRows = rows.filter((item) => {
    if (item.category === 'order_update') return sub.notifyOrders;
    if (item.category === 'promotion' || item.category === 'sale') return sub.notifyPromotions;
    if (item.category === 'new_arrivals') return sub.notifyNewArrivals;
    return true;
  });

  if (filteredRows.length === 0) {
    return { notifications: [], unreadCount: 0 };
  }

  const readKey = `customer:${customerKey}`;
  const ids = filteredRows.map((r) => r.id);
  const readRows = await db
    .select({ notificationId: notificationReads.notificationId })
    .from(notificationReads)
    .where(
      and(
        eq(notificationReads.userUid, readKey),
        inArray(notificationReads.notificationId, ids)
      )
    );

  const readSet = new Set(readRows.map((r) => r.notificationId));
  const notifications: NotificationWithRead[] = filteredRows.map((item) => ({
    ...item,
    isRead: readSet.has(item.id),
  }));

  const unreadCount = notifications.reduce((acc, item) => (item.isRead ? acc : acc + 1), 0);
  return { notifications, unreadCount };
}

export async function markCustomerNotificationAsRead(
  customerKey: string,
  notificationId: number
): Promise<void> {
  await ensureNotificationsSchemaReady();
  const sub = await getCustomerSubscriptionByKey(customerKey);
  if (!sub || sub.permissionStatus !== 'granted') {
    throw new Error('Notification permission is required.');
  }

  const existing = await db
    .select({ id: notificationsFeed.id })
    .from(notificationsFeed)
    .where(
      and(
        eq(notificationsFeed.id, notificationId),
        inArray(notificationsFeed.targetAudience, ['customers', 'everyone']),
        or(
          eq(notificationsFeed.targetCustomerKey, ''),
          eq(notificationsFeed.targetCustomerKey, customerKey)
        )
      )
    )
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Notification not found.');
  }

  const readKey = `customer:${customerKey}`;
  const already = await db
    .select({ id: notificationReads.id })
    .from(notificationReads)
    .where(
      and(
        eq(notificationReads.notificationId, notificationId),
        eq(notificationReads.userUid, readKey)
      )
    )
    .limit(1);

  if (already.length === 0) {
    await db.insert(notificationReads).values({
      notificationId,
      userUid: readKey,
    });
  }
}

export async function markAllCustomerNotificationsAsRead(
  customerKey: string,
  platform: NotificationPlatform = 'website'
): Promise<number> {
  const { notifications } = await listNotificationsForCustomer(customerKey, platform, 80);
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return 0;

  const readKey = `customer:${customerKey}`;
  await db.insert(notificationReads).values(
    unread.map((n) => ({
      notificationId: n.id,
      userUid: readKey,
    }))
  );
  return unread.length;
}

export async function markNotificationAsRead(
  userUid: string,
  userRole: string,
  notificationId: number
): Promise<void> {
  await ensureNotificationsSchemaReady();
  const audiences = getAllowedAudiencesForRole(userRole);
  const existing = await db
    .select({ id: notificationsFeed.id })
    .from(notificationsFeed)
    .where(
      and(
        eq(notificationsFeed.id, notificationId),
        inArray(notificationsFeed.targetAudience, audiences)
      )
    )
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Notification not found.');
  }

  const already = await db
    .select({ id: notificationReads.id })
    .from(notificationReads)
    .where(
      and(
        eq(notificationReads.notificationId, notificationId),
        eq(notificationReads.userUid, userUid)
      )
    )
    .limit(1);

  if (already.length === 0) {
    await db.insert(notificationReads).values({
      notificationId,
      userUid,
    });
  }
}

export async function markAllNotificationsAsRead(
  userUid: string,
  userRole: string
): Promise<number> {
  const { notifications } = await listNotificationsForUser(userUid, userRole, 100);
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return 0;

  await db.insert(notificationReads).values(
    unread.map((n) => ({
      notificationId: n.id,
      userUid,
    }))
  );
  return unread.length;
}

export async function getNotificationManagementOverview(options: {
  vapidConfigured: boolean;
  fcmConfigured: boolean;
}): Promise<NotificationDashboardOverview> {
  await ensureNotificationsSchemaReady();
  const [subs, feedRows] = await Promise.all([
    db.select().from(pushSubscriptions).orderBy(desc(pushSubscriptions.updatedAt)),
    db
      .select({
        id: notificationsFeed.id,
        targetAudience: notificationsFeed.targetAudience,
      })
      .from(notificationsFeed),
  ]);

  const grantedSubs = subs.filter((s) => s.permissionStatus === 'granted');
  const staffSubscribers = grantedSubs.filter((s) => s.subscriberType !== 'customer').length;
  const customerSubs = grantedSubs.filter((s) => s.subscriberType === 'customer');
  const websiteCustomers = customerSubs.filter((s) => s.platform === 'website').length;
  const androidAppSubscribers = grantedSubs.filter((s) => s.platform === 'android_app').length;
  const androidPwaSubscribers = grantedSubs.filter((s) => s.platform === 'android_pwa').length;

  return {
    stats: {
      totalActiveSubscribers: grantedSubs.length,
      staffSubscribers,
      customerSubscribers: customerSubs.length,
      websiteCustomers,
      androidAppSubscribers,
      androidPwaSubscribers,
      totalAndroidDevices: androidAppSubscribers + androidPwaSubscribers,
      totalNotificationsSent: feedRows.length,
      customerBroadcastsSent: feedRows.filter(
        (f) => f.targetAudience === 'customers' || f.targetAudience === 'everyone'
      ).length,
      grantedCount: grantedSubs.length,
    },
    gateway: {
      vapidConfigured: options.vapidConfigured,
      fcmConfigured: options.fcmConfigured,
      requiresCustomerPermission: true,
      requiresInternetConnection: true,
      androidCapacitorBridgeReady: true,
      websiteEndpoint: '/api/storefront/notifications/subscribe',
      androidEndpoint: '/api/android/notifications/register',
    },
    subscribers: subs.map((s) => ({
      ...mapSubscriptionToSummary(s),
      endpoint:
        s.subscriberType === 'customer'
          ? `${s.platform}://${s.customerKey.slice(0, 10) || 'guest'}`
          : s.endpoint,
    })),
  };
}
