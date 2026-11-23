import { desc, eq, asc, inArray, and } from 'drizzle-orm';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { db } from './index.ts';
import {
  auditLogs,
  authorizedEmails,
  businessSettings,
  dashboardSecurity,
  planningItems,
  profiles,
  roadmapStages,
  webauthnCredentials,
  type Profile,
} from './schema.ts';

const DEFAULT_ROADMAP_STAGES = [
  {
    stageOrder: 1,
    code: 'STAGE_1_INTERFACE',
    title: 'Executive Dashboard & Black-Gold Interface',
    department: 'Control Centre',
    status: 'completed',
    summary: 'Responsive desktop and mobile black-and-gold executive shell with department navigation.',
  },
  {
    stageOrder: 2,
    code: 'STAGE_2_AUTH_CLOUD',
    title: 'CEO Authentication & Cloud PostgreSQL Foundation',
    department: 'Security & Access',
    status: 'active',
    summary: 'Verified authentication, owner role enforcement, business settings, ZMW currency, and dashboard caching.',
  },
  {
    stageOrder: 3,
    code: 'STAGE_3_INVENTORY',
    title: 'Business Profile & Inventory Database',
    department: 'Inventory & Catalog',
    status: 'next',
    summary: 'Garment SKUs, size/colour variants, Lusaka warehouse stock levels, and reorder thresholds.',
  },
  {
    stageOrder: 4,
    code: 'STAGE_4_POS',
    title: 'POS & In-Store Sales Integration',
    department: 'POS & Sales',
    status: 'planned',
    summary: 'ZMW (K) checkout terminal, receipt generation, cash/mobile money reconciliation, and cashier shifts.',
  },
  {
    stageOrder: 5,
    code: 'STAGE_5_CRM',
    title: 'CRM & Customer Records',
    department: 'CRM & Customers',
    status: 'planned',
    summary: 'Client measurements, purchase history, VIP loyalty tiers, and tailored order tracking.',
  },
  {
    stageOrder: 6,
    code: 'STAGE_6_ACCOUNTING',
    title: 'Accounting & Finance Ledger',
    department: 'Accounting & Finance',
    status: 'planned',
    summary: 'ZMW revenue ledger, expense tracking, financial statements, and supplier payables.',
  },
  {
    stageOrder: 7,
    code: 'STAGE_7_ONLINE_STORE',
    title: 'Online Store & Payment Integration',
    department: 'Online Store',
    status: 'planned',
    summary: 'Direct-to-consumer storefront synchronised with central inventory and digital payments.',
  },
  {
    stageOrder: 8,
    code: 'STAGE_8_REPORTS_OFFLINE',
    title: 'Executive Reports, Analytics & Offline Sync',
    department: 'Reports & Analytics',
    status: 'planned',
    summary: 'Cross-department margin analytics and bi-directional offline transaction synchronisation.',
  },
];

function getInitialCeoEmail(): string {
  return (process.env.CEO_EMAIL || 'innocentlombe727@gmail.com').trim().toLowerCase();
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: params.action,
      target: params.target,
      details: params.details,
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
  }
}

export async function ensureFoundationSeeded() {
  try {
    const existingSettings = await db.select().from(businessSettings).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(businessSettings).values({
        businessName: 'InnoWear',
        legalName: 'InnoWear Apparel Ltd',
        tagline: 'Tailored Apparel & Retail Operations',
        currencyCode: 'ZMW',
        currencySymbol: 'K',
        taxRatePercent: 0,
        fiscalYearStart: 'January',
        headquarters: 'Lusaka, Zambia',
        phone: '+260 97 000 0000',
        email: getInitialCeoEmail(),
        receiptFooter: 'Thank you for choosing InnoWear.',
      });
    }

    const existingStages = await db.select().from(roadmapStages).limit(1);
    if (existingStages.length === 0) {
      await db.insert(roadmapStages).values(DEFAULT_ROADMAP_STAGES);
    }

    const existingPlanning = await db.select().from(planningItems).limit(1);
    if (existingPlanning.length === 0) {
      await db.insert(planningItems).values([
        {
          itemOrder: 1,
          code: 'PLAN_CEO_CLOUD_DB',
          title: 'CEO login and cloud database',
          subtitle: 'Authentication, owner role and ZMW settings',
          department: 'settings',
          isCompleted: true,
          completedAt: new Date(),
        },
        {
          itemOrder: 2,
          code: 'PLAN_POS_INVENTORY',
          title: 'POS and inventory',
          subtitle: 'Sales, receipts and stock',
          department: 'inventory',
          isCompleted: false,
        },
        {
          itemOrder: 3,
          code: 'PLAN_CRM_ACCOUNTING',
          title: 'CRM and accounting',
          subtitle: 'Customers, income and expenses',
          department: 'crm',
          isCompleted: false,
        },
        {
          itemOrder: 4,
          code: 'PLAN_ONLINE_STORE',
          title: 'Online store and payments',
          subtitle: 'Orders and payment integration',
          department: 'store',
          isCompleted: false,
        },
        {
          itemOrder: 5,
          code: 'PLAN_SUPPLIERS_EMPLOYEES',
          title: 'Suppliers and employees',
          subtitle: 'Purchasing and staff management',
          department: 'suppliers',
          isCompleted: false,
        },
        {
          itemOrder: 6,
          code: 'PLAN_REPORTS_NOTIFICATIONS',
          title: 'Reports and notifications',
          subtitle: 'Analytics and automatic alerts',
          department: 'notifications',
          isCompleted: false,
        },
        {
          itemOrder: 7,
          code: 'PLAN_OFFLINE_SYNC',
          title: 'Offline synchronisation',
          subtitle: 'Reliable offline and online operation',
          department: 'reports',
          isCompleted: false,
        },
        {
          itemOrder: 8,
          code: 'PLAN_TESTING_LAUNCH',
          title: 'Testing and launch',
          subtitle: 'Security, backups and deployment',
          department: 'employees',
          isCompleted: false,
        },
      ]);
    }
  } catch (error) {
    console.error('Database seed failed:', error);
    throw new Error('Unable to initialize business configuration.', { cause: error });
  }
}

export async function getOrSyncProfile(decodedToken: DecodedIdToken): Promise<Profile> {
  try {
    const email = (decodedToken.email || '').trim().toLowerCase();
    if (!email) {
      throw new Error('Authenticated account does not contain an email address.');
    }

    const ceoEmail = getInitialCeoEmail();
    const isDesignatedCeo = email === ceoEmail;
    const now = new Date();

    const byUid = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, decodedToken.uid))
      .limit(1);

    if (byUid.length > 0) {
      const existing = byUid[0];
      const shouldLogSession =
        !existing.lastLoginAt ||
        now.getTime() - new Date(existing.lastLoginAt).getTime() > 15 * 60 * 1000;

      // Ensure designated CEO remains active owner if not already
      const nextRole = isDesignatedCeo ? 'owner' : existing.role;
      const nextStatus = isDesignatedCeo ? 'active' : existing.status;

      const updated = await db
        .update(profiles)
        .set({
          email,
          role: nextRole,
          status: nextStatus,
          lastLoginAt: now,
          updatedAt: now,
        })
        .where(eq(profiles.id, existing.id))
        .returning();

      if (shouldLogSession) {
        await recordAuditLog({
          actorUid: decodedToken.uid,
          actorEmail: email,
          action: 'SESSION_SIGN_IN',
          target: 'auth',
          details: `Verified sign-in (${nextRole})`,
        });
      }

      return updated[0];
    }

    // Check if email was pre-authorized by the CEO/Owner
    const invited = await db
      .select()
      .from(authorizedEmails)
      .where(eq(authorizedEmails.email, email))
      .limit(1);

    let role: string = 'viewer';
    let status: string = 'pending';
    let displayName = decodedToken.name || email.split('@')[0];
    let departmentAccess = '["overview"]';

    if (isDesignatedCeo) {
      role = 'owner';
      status = 'active';
      displayName = decodedToken.name || 'InnoWear CEO';
      departmentAccess = '["all"]';
    } else if (invited.length > 0) {
      const safeRole = ['manager', 'cashier', 'viewer'].includes(invited[0].assignedRole)
        ? invited[0].assignedRole
        : 'viewer';
      role = safeRole;
      status = 'active';
      displayName = invited[0].displayName || displayName;
      departmentAccess =
        safeRole === 'manager'
          ? '["overview","inventory","pos","crm","reports"]'
          : safeRole === 'cashier'
            ? '["overview","pos","crm"]'
            : '["overview"]';
    }

    const inserted = await db
      .insert(profiles)
      .values({
        uid: decodedToken.uid,
        email,
        displayName,
        role,
        departmentAccess,
        status,
        lastLoginAt: now,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email,
          lastLoginAt: now,
          updatedAt: now,
        },
      })
      .returning();

    await recordAuditLog({
      actorUid: decodedToken.uid,
      actorEmail: email,
      action: isDesignatedCeo ? 'OWNER_PROFILE_INITIALIZED' : 'PROFILE_CREATED',
      target: email,
      details: `Provisioned profile with role=${role}, status=${status}`,
    });

    return inserted[0];
  } catch (error) {
    console.error('Error syncing user profile:', error);
    throw new Error('Failed to verify user profile in database.', { cause: error });
  }
}

export async function getBusinessSettings() {
  try {
    await ensureFoundationSeeded();
    const rows = await db.select().from(businessSettings).limit(1);
    return rows[0];
  } catch (error) {
    console.error('Failed to read business settings:', error);
    throw new Error('Failed to load business settings.', { cause: error });
  }
}

export interface UpdateBusinessSettingsInput {
  businessName: string;
  legalName: string;
  tagline: string;
  currencyCode: string;
  currencySymbol: string;
  taxRatePercent: number;
  fiscalYearStart: string;
  headquarters: string;
  phone: string;
  email: string;
  receiptFooter: string;
}

export async function updateBusinessSettings(
  actorUid: string,
  actorEmail: string,
  input: UpdateBusinessSettingsInput
) {
  try {
    await ensureFoundationSeeded();
    const current = await db.select().from(businessSettings).limit(1);
    const prev = current[0];
    const targetId = prev.id;

    const changes: string[] = [];
    const trackChange = (label: string, beforeVal: string, afterVal: string) => {
      if (beforeVal !== afterVal) {
        changes.push(`${label}: "${beforeVal}" -> "${afterVal}"`);
      }
    };

    trackChange('Trading Name', prev.businessName, input.businessName);
    trackChange('Legal Name', prev.legalName, input.legalName);
    trackChange('Tagline', prev.tagline, input.tagline);
    trackChange('Currency Code', prev.currencyCode, input.currencyCode);
    trackChange('Currency Symbol', prev.currencySymbol, input.currencySymbol);
    trackChange('Fiscal Year Start', prev.fiscalYearStart, input.fiscalYearStart);
    trackChange('Headquarters', prev.headquarters, input.headquarters);
    trackChange('Phone', prev.phone, input.phone);
    trackChange('Email', prev.email, input.email);
    trackChange('Receipt Footer', prev.receiptFooter, input.receiptFooter);

    const updated = await db
      .update(businessSettings)
      .set({
        businessName: input.businessName,
        legalName: input.legalName,
        tagline: input.tagline,
        currencyCode: input.currencyCode,
        currencySymbol: input.currencySymbol,
        taxRatePercent: 0,
        fiscalYearStart: input.fiscalYearStart,
        headquarters: input.headquarters,
        phone: input.phone,
        email: input.email,
        receiptFooter: input.receiptFooter,
        updatedByUid: actorUid,
        updatedAt: new Date(),
      })
      .where(eq(businessSettings.id, targetId))
      .returning();

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'BUSINESS_SETTINGS_UPDATED',
      target: input.businessName,
      details:
        changes.length > 0
          ? `Admin updated ${changes.join('; ')}`.slice(0, 500)
          : `Admin saved business settings (no field changes; ${input.currencyCode} ${input.currencySymbol})`,
    });

    return updated[0];
  } catch (error) {
    console.error('Failed to update business settings:', error);
    throw new Error('Failed to save business settings.', { cause: error });
  }
}

export async function updateCeoImageUrl(
  actorUid: string,
  actorEmail: string,
  ceoImageUrl: string
) {
  try {
    await ensureFoundationSeeded();
    const current = await db.select().from(businessSettings).limit(1);
    const prev = current[0];
    const updated = await db
      .update(businessSettings)
      .set({
        ceoImageUrl,
        updatedByUid: actorUid,
        updatedAt: new Date(),
      })
      .where(eq(businessSettings.id, prev.id))
      .returning();

    const isReset = ceoImageUrl === '';
    await recordAuditLog({
      actorUid,
      actorEmail,
      action: isReset ? 'CEO_PICTURE_RESET' : 'CEO_PICTURE_UPDATED',
      target: prev.businessName,
      details: isReset
        ? 'Admin removed custom CEO picture and restored default portrait'
        : 'Admin updated CEO portrait displayed on the Cashier front',
    });

    return updated[0];
  } catch (error) {
    console.error('Failed to update CEO picture:', error);
    throw new Error('Failed to save CEO picture.', { cause: error });
  }
}

export async function listRoadmapStages() {
  try {
    await ensureFoundationSeeded();
    return await db.select().from(roadmapStages).orderBy(asc(roadmapStages.stageOrder));
  } catch (error) {
    console.error('Failed to load roadmap stages:', error);
    throw new Error('Failed to load implementation roadmap.', { cause: error });
  }
}

export async function listTeamAccess() {
  try {
    const allProfiles = await db
      .select()
      .from(profiles)
      .orderBy(asc(profiles.createdAt));
    const allAuthorized = await db
      .select()
      .from(authorizedEmails)
      .orderBy(desc(authorizedEmails.createdAt));
    return { profiles: allProfiles, authorizedEmails: allAuthorized };
  } catch (error) {
    console.error('Failed to load team access records:', error);
    throw new Error('Failed to load team access records.', { cause: error });
  }
}

export async function authorizeStaffEmail(
  actorUid: string,
  actorEmail: string,
  input: { email: string; displayName: string; assignedRole: 'manager' | 'cashier' | 'viewer'; notes: string }
) {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const inserted = await db
      .insert(authorizedEmails)
      .values({
        email: normalizedEmail,
        displayName: input.displayName.trim(),
        assignedRole: input.assignedRole,
        notes: input.notes.trim(),
        addedByUid: actorUid,
      })
      .onConflictDoUpdate({
        target: authorizedEmails.email,
        set: {
          displayName: input.displayName.trim(),
          assignedRole: input.assignedRole,
          notes: input.notes.trim(),
        },
      })
      .returning();

    // If that user already signed in previously as pending/viewer, activate and apply role (unless they are already owner)
    const existingProfile = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, normalizedEmail))
      .limit(1);

    if (existingProfile.length > 0 && existingProfile[0].role !== 'owner') {
      await db
        .update(profiles)
        .set({
          role: input.assignedRole,
          displayName: input.displayName.trim(),
          status: 'active',
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, existingProfile[0].id));
    }

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'STAFF_EMAIL_AUTHORIZED',
      target: normalizedEmail,
      details: `Authorized ${input.displayName.trim()} with role=${input.assignedRole}`,
    });

    return inserted[0];
  } catch (error) {
    console.error('Failed to authorize staff email:', error);
    throw new Error('Failed to save staff authorization.', { cause: error });
  }
}

export async function updateProfileAccess(
  actorUid: string,
  actorEmail: string,
  targetProfileId: number,
  input: { role: 'manager' | 'cashier' | 'viewer'; status: 'active' | 'suspended' }
) {
  try {
    const existing = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, targetProfileId))
      .limit(1);

    if (existing.length === 0) {
      throw new Error('Profile not found.');
    }
    if (existing[0].role === 'owner') {
      throw new Error('Owner role cannot be modified from the application console.');
    }

    const updated = await db
      .update(profiles)
      .set({
        role: input.role,
        status: input.status,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, targetProfileId))
      .returning();

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'STAFF_ACCESS_UPDATED',
      target: existing[0].email,
      details: `Updated role=${input.role}, status=${input.status}`,
    });

    return updated[0];
  } catch (error: any) {
    console.error('Failed to update profile access:', error);
    throw new Error(error?.message || 'Failed to update staff access.', { cause: error });
  }
}

export async function removeAuthorizedEmail(
  actorUid: string,
  actorEmail: string,
  id: number
) {
  try {
    const existing = await db
      .select()
      .from(authorizedEmails)
      .where(eq(authorizedEmails.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new Error('Authorization record not found.');
    }

    await db.delete(authorizedEmails).where(eq(authorizedEmails.id, id));

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'STAFF_AUTHORIZATION_REMOVED',
      target: existing[0].email,
      details: 'Removed pre-authorized email entry',
    });

    return { deleted: true, email: existing[0].email };
  } catch (error: any) {
    console.error('Failed to remove authorized email:', error);
    throw new Error(error?.message || 'Failed to remove authorization.', { cause: error });
  }
}

export type AuditLogQueryScope = 'all' | 'admin' | 'settings' | 'passcode';

const SETTINGS_AUDIT_ACTIONS = [
  'BUSINESS_SETTINGS_UPDATED',
  'CEO_PICTURE_UPDATED',
  'CEO_PICTURE_RESET',
];
const PASSCODE_AUDIT_ACTIONS = [
  'DASHBOARD_LOCK_CONFIGURED',
  'DASHBOARD_LOCK_UPDATED',
  'DASHBOARD_LOCK_RESET_BY_ADMIN',
  'FINGERPRINT_REGISTERED',
  'FINGERPRINT_REMOVED',
];
const ADMIN_AUDIT_ACTIONS = [...SETTINGS_AUDIT_ACTIONS, ...PASSCODE_AUDIT_ACTIONS];

export async function listAuditLogs(limit = 50, scope: AuditLogQueryScope = 'all') {
  try {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const actionFilter =
      scope === 'settings'
        ? SETTINGS_AUDIT_ACTIONS
        : scope === 'passcode'
          ? PASSCODE_AUDIT_ACTIONS
          : scope === 'admin'
            ? ADMIN_AUDIT_ACTIONS
            : null;

    const baseQuery = db.select().from(auditLogs);
    const filteredQuery = actionFilter
      ? baseQuery.where(inArray(auditLogs.action, actionFilter))
      : baseQuery;

    return await filteredQuery.orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)).limit(safeLimit);
  } catch (error) {
    console.error('Failed to fetch audit logs:', error);
    throw new Error('Failed to load security audit logs.', { cause: error });
  }
}

export async function listPlanningItems() {
  try {
    await ensureFoundationSeeded();
    return await db
      .select()
      .from(planningItems)
      .orderBy(asc(planningItems.itemOrder), asc(planningItems.id));
  } catch (error) {
    console.error('Failed to load planning tracker items:', error);
    throw new Error('Failed to load planning tracker.', { cause: error });
  }
}

export async function togglePlanningItem(
  actorUid: string,
  actorEmail: string,
  itemId: number,
  isCompleted: boolean
) {
  try {
    const existing = await db
      .select()
      .from(planningItems)
      .where(eq(planningItems.id, itemId))
      .limit(1);

    if (existing.length === 0) {
      throw new Error('Planning tracker item not found.');
    }

    const now = new Date();
    const updated = await db
      .update(planningItems)
      .set({
        isCompleted,
        completedByUid: isCompleted ? actorUid : null,
        completedAt: isCompleted ? now : null,
        updatedAt: now,
      })
      .where(eq(planningItems.id, itemId))
      .returning();

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: isCompleted ? 'PLANNING_ITEM_CHECKED' : 'PLANNING_ITEM_UNCHECKED',
      target: existing[0].title,
      details: `${isCompleted ? 'Completed' : 'Reopened'} milestone: ${existing[0].title}`,
    });

    return updated[0];
  } catch (error: any) {
    console.error('Failed to update planning item:', error);
    throw new Error(error?.message || 'Failed to update planning tracker.', { cause: error });
  }
}

export async function createPlanningItem(
  actorUid: string,
  actorEmail: string,
  input: { title: string; subtitle: string; department: string }
) {
  try {
    const existing = await db
      .select()
      .from(planningItems)
      .orderBy(desc(planningItems.itemOrder))
      .limit(1);
    const nextOrder = existing.length > 0 ? existing[0].itemOrder + 1 : 1;
    const code = `PLAN_CUSTOM_${Date.now()}`;

    const inserted = await db
      .insert(planningItems)
      .values({
        itemOrder: nextOrder,
        code,
        title: input.title,
        subtitle: input.subtitle,
        department: input.department,
        isCompleted: false,
      })
      .returning();

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'PLANNING_ITEM_ADDED',
      target: input.title,
      details: `Added planning milestone: ${input.title}`,
    });

    return inserted[0];
  } catch (error) {
    console.error('Failed to create planning item:', error);
    throw new Error('Failed to add planning milestone.', { cause: error });
  }
}

export async function deletePlanningItem(
  actorUid: string,
  actorEmail: string,
  itemId: number
) {
  try {
    const existing = await db
      .select()
      .from(planningItems)
      .where(eq(planningItems.id, itemId))
      .limit(1);

    if (existing.length === 0) {
      throw new Error('Feature milestone not found.');
    }

    await db.delete(planningItems).where(eq(planningItems.id, itemId));

    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'PLANNING_ITEM_DELETED',
      target: existing[0].title,
      details: `Deleted feature milestone: ${existing[0].title}`,
    });

    return { deleted: true, id: itemId, title: existing[0].title };
  } catch (error: any) {
    console.error('Failed to delete planning item:', error);
    throw new Error(error?.message || 'Failed to delete feature milestone.', { cause: error });
  }
}

const MANAGEMENT_LOCK_KEY = 'management_lock';

export async function getDashboardLockRecord() {
  try {
    const rows = await db
      .select()
      .from(dashboardSecurity)
      .where(eq(dashboardSecurity.lockKey, MANAGEMENT_LOCK_KEY))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to load dashboard security status:', error);
    throw new Error('Failed to load dashboard lock status.', { cause: error });
  }
}

export async function saveDashboardLockHash(
  actorUid: string,
  actorEmail: string,
  passwordHash: string,
  isInitialSetup: boolean,
  options?: { skipAuditLog?: boolean }
) {
  try {
    const now = new Date();
    const rows = await db
      .insert(dashboardSecurity)
      .values({
        lockKey: MANAGEMENT_LOCK_KEY,
        passwordHash,
        updatedByUid: actorUid,
        updatedByEmail: actorEmail,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: dashboardSecurity.lockKey,
        set: {
          passwordHash,
          updatedByUid: actorUid,
          updatedByEmail: actorEmail,
          updatedAt: now,
        },
      })
      .returning();

    if (!options?.skipAuditLog) {
      await recordAuditLog({
        actorUid,
        actorEmail,
        action: isInitialSetup ? 'DASHBOARD_LOCK_CONFIGURED' : 'DASHBOARD_LOCK_UPDATED',
        target: 'management_lock',
        details: isInitialSetup
          ? 'Admin configured initial management dashboard passcode'
          : 'Admin changed management dashboard passcode',
      });
    }

    return rows[0];
  } catch (error) {
    console.error('Failed to save dashboard lock password:', error);
    throw new Error('Failed to save dashboard lock password.', { cause: error });
  }
}

export async function listUserWebauthnCredentials(userUid: string) {
  try {
    return await db
      .select({
        id: webauthnCredentials.id,
        credentialId: webauthnCredentials.credentialId,
        transports: webauthnCredentials.transports,
        deviceName: webauthnCredentials.deviceName,
        createdAt: webauthnCredentials.createdAt,
        lastUsedAt: webauthnCredentials.lastUsedAt,
      })
      .from(webauthnCredentials)
      .where(eq(webauthnCredentials.userUid, userUid))
      .orderBy(desc(webauthnCredentials.createdAt));
  } catch (error) {
    console.error('Failed to list fingerprint credentials:', error);
    throw new Error('Failed to load registered fingerprints.', { cause: error });
  }
}

export async function getWebauthnCredentialById(userUid: string, credentialId: string) {
  try {
    const rows = await db
      .select()
      .from(webauthnCredentials)
      .where(
        and(
          eq(webauthnCredentials.userUid, userUid),
          eq(webauthnCredentials.credentialId, credentialId)
        )
      )
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to fetch fingerprint credential:', error);
    throw new Error('Failed to verify registered fingerprint.', { cause: error });
  }
}

export async function saveWebauthnCredential(params: {
  userUid: string;
  userEmail: string;
  credentialId: string;
  publicKey: string;
  counter: number;
  transports: string[];
  deviceName: string;
}) {
  try {
    const rows = await db
      .insert(webauthnCredentials)
      .values({
        userUid: params.userUid,
        userEmail: params.userEmail,
        credentialId: params.credentialId,
        publicKey: params.publicKey,
        counter: params.counter,
        transports: JSON.stringify(params.transports || []),
        deviceName: params.deviceName.slice(0, 80) || 'Device Fingerprint',
      })
      .returning({
        id: webauthnCredentials.id,
        credentialId: webauthnCredentials.credentialId,
        deviceName: webauthnCredentials.deviceName,
        createdAt: webauthnCredentials.createdAt,
        lastUsedAt: webauthnCredentials.lastUsedAt,
      });

    await recordAuditLog({
      actorUid: params.userUid,
      actorEmail: params.userEmail,
      action: 'FINGERPRINT_REGISTERED',
      target: 'management_lock',
      details: `Registered biometric fingerprint passkey (${params.deviceName.slice(0, 80)})`,
    });

    return rows[0];
  } catch (error) {
    console.error('Failed to save fingerprint credential:', error);
    throw new Error('Failed to save fingerprint passkey.', { cause: error });
  }
}

export async function updateWebauthnCredentialCounter(id: number, newCounter: number) {
  try {
    await db
      .update(webauthnCredentials)
      .set({
        counter: newCounter,
        lastUsedAt: new Date(),
      })
      .where(eq(webauthnCredentials.id, id));
  } catch (error) {
    console.error('Failed to update fingerprint usage counter:', error);
  }
}

export async function deleteUserWebauthnCredential(
  userUid: string,
  userEmail: string,
  id: number
) {
  try {
    const deleted = await db
      .delete(webauthnCredentials)
      .where(and(eq(webauthnCredentials.id, id), eq(webauthnCredentials.userUid, userUid)))
      .returning({
        id: webauthnCredentials.id,
        deviceName: webauthnCredentials.deviceName,
      });

    if (deleted.length === 0) {
      throw new Error('Registered fingerprint not found.');
    }

    await recordAuditLog({
      actorUid: userUid,
      actorEmail: userEmail,
      action: 'FINGERPRINT_REMOVED',
      target: 'management_lock',
      details: `Removed biometric fingerprint passkey (${deleted[0].deviceName})`,
    });

    return { deleted: true, id: deleted[0].id };
  } catch (error: any) {
    console.error('Failed to delete fingerprint credential:', error);
    throw new Error(error?.message || 'Failed to remove fingerprint.', { cause: error });
  }
}
