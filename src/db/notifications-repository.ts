import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  notificationReads,
  notificationsFeed,
  pushSubscriptions,
  pushVapidConfig,
  type NotificationItem,
  type PushSubscriptionRecord,
} from './schema.ts';

export type NotificationCategory = 'sale' | 'low_stock' | 'security' | 'announcement';
export type NotificationSeverity = 'info' | 'success' | 'warning' | 'critical';
export type NotificationAudience = 'all' | 'management' | 'owner';

export interface NotificationWithRead extends NotificationItem {
  isRead: boolean;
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

export async function saveVapidConfigRecord(params: {
  publicKey: string;
  privateKey: string;
  subject: string;
}): Promise<void> {
  await db
    .insert(pushVapidConfig)
    .values({
      configKey: 'default',
      publicKey: params.publicKey,
      privateKey: params.privateKey,
      subject: params.subject,
    })
    .onConflictDoNothing();
}

export async function upsertPushSubscription(params: {
  userUid: string;
  userEmail: string;
  userRole: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel: string;
}): Promise<PushSubscriptionRecord> {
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
        p256dh: params.p256dh,
        auth: params.auth,
        deviceLabel: params.deviceLabel,
        updatedAt: new Date(),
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
      endpoint: params.endpoint,
      p256dh: params.p256dh,
      auth: params.auth,
      deviceLabel: params.deviceLabel,
      notifySales: true,
      notifyLowStock: true,
      notifySecurity: true,
      notifyCustom: true,
    })
    .returning();

  return created;
}

export async function listUserPushSubscriptions(
  userUid: string
): Promise<PushSubscriptionRecord[]> {
  return db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userUid, userUid))
    .orderBy(desc(pushSubscriptions.updatedAt));
}

export async function listAllPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  return db.select().from(pushSubscriptions);
}

export async function updatePushSubscriptionPreferences(
  userUid: string,
  subscriptionId: number,
  prefs: {
    notifySales?: boolean;
    notifyLowStock?: boolean;
    notifySecurity?: boolean;
    notifyCustom?: boolean;
  }
): Promise<PushSubscriptionRecord> {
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

export async function deletePushSubscriptionByEndpoint(
  endpoint: string,
  userUid?: string
): Promise<void> {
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
  if (role === 'owner') return ['all', 'management', 'owner'];
  if (role === 'manager') return ['all', 'management'];
  return ['all'];
}

export async function insertNotificationRecord(params: {
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  targetDepartment: string;
  targetAudience: NotificationAudience;
  actorUid: string;
  actorEmail: string;
}): Promise<NotificationItem> {
  const [inserted] = await db
    .insert(notificationsFeed)
    .values({
      category: params.category,
      severity: params.severity,
      title: params.title,
      body: params.body,
      targetDepartment: params.targetDepartment,
      targetAudience: params.targetAudience,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
    })
    .returning();

  return inserted;
}

export async function listNotificationsForUser(
  userUid: string,
  userRole: string,
  limit = 50
): Promise<{ notifications: NotificationWithRead[]; unreadCount: number }> {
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

export async function markNotificationAsRead(
  userUid: string,
  userRole: string,
  notificationId: number
): Promise<void> {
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
