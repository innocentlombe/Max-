import { desc, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { systemUpdates, type SystemUpdate } from './schema.ts';
import { getInitialCeoEmail, getOperatingScheduleStatus, recordAuditLog } from './repository.ts';
import { createAndBroadcastNotification } from '../lib/push-notifications.ts';
import type { SystemUpdateRecord, SystemUpdatesStatusPayload } from '../types.ts';

let initPromise: Promise<void> | null = null;

function mapUpdateRow(row: SystemUpdate): SystemUpdateRecord {
  return {
    id: row.id,
    versionTag: row.versionTag,
    title: row.title,
    releaseNotes: row.releaseNotes,
    isMandatory: row.isMandatory,
    publishedByUid: row.publishedByUid,
    publishedByEmail: row.publishedByEmail,
    publishedAt: new Date(row.publishedAt).toISOString(),
  };
}

export async function ensureSystemUpdatesReady(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const existing = await db.select().from(systemUpdates).limit(1);
      if (existing.length === 0) {
        const ceoEmail = getInitialCeoEmail();
        await db.insert(systemUpdates).values({
          versionTag: 'v2026.11.27.1',
          title: 'InnoWear Fashion Collection Core Release',
          releaseNotes:
            'Live POS terminal, 24/7 online storefront, Admin-only after-hours lock (20:00–06:00), Google SEO indexing, and real-time push alerts.',
          isMandatory: false,
          publishedByUid: 'admin-primary',
          publishedByEmail: ceoEmail,
        });
      }
    })().catch((err: unknown) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function getSystemUpdatesStatus(
  includeHistory: boolean
): Promise<SystemUpdatesStatusPayload> {
  await ensureSystemUpdatesReady();

  const [rows, schedule, dbCheck] = await Promise.all([
    db
      .select()
      .from(systemUpdates)
      .orderBy(desc(systemUpdates.publishedAt), desc(systemUpdates.id))
      .limit(includeHistory ? 25 : 1),
    getOperatingScheduleStatus(),
    db
      .execute(sql`SELECT 1 AS ok`)
      .then(() => true)
      .catch(() => false),
  ]);

  const mapped = rows.map(mapUpdateRow);
  const latest = mapped[0] || {
    id: 0,
    versionTag: 'v2026.11.27.1',
    title: 'InnoWear Fashion Collection Core Release',
    releaseNotes: 'System running normally.',
    isMandatory: false,
    publishedByUid: 'admin-primary',
    publishedByEmail: getInitialCeoEmail(),
    publishedAt: new Date().toISOString(),
  };

  return {
    latest,
    history: includeHistory ? mapped : [latest],
    runtime: {
      serverTime: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      databaseConnected: dbCheck,
      operatingScheduleLocked: schedule.isClosedNow,
      environment: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    },
  };
}

export async function publishSystemUpdate(
  actorUid: string,
  actorEmail: string,
  input: {
    versionTag: string;
    title: string;
    releaseNotes: string;
    isMandatory: boolean;
  }
): Promise<SystemUpdateRecord> {
  await ensureSystemUpdatesReady();

  const [inserted] = await db
    .insert(systemUpdates)
    .values({
      versionTag: input.versionTag.trim(),
      title: input.title.trim(),
      releaseNotes: input.releaseNotes.trim(),
      isMandatory: Boolean(input.isMandatory),
      publishedByUid: actorUid,
      publishedByEmail: actorEmail,
    })
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'SYSTEM_UPDATE_PUBLISHED',
    target: inserted.versionTag,
    details: `${inserted.title}${inserted.isMandatory ? ' [Mandatory Refresh]' : ''}`,
  });

  createAndBroadcastNotification({
    category: 'security',
    severity: inserted.isMandatory ? 'warning' : 'info',
    title: `System Update ${inserted.versionTag}`,
    body: inserted.title,
    targetDepartment: 'system-updates',
    targetAudience: 'all',
    actorUid,
    actorEmail,
  }).catch((err: unknown) =>
    console.error('Failed to broadcast system update notification:', err)
  );

  return mapUpdateRow(inserted);
}
