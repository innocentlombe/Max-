import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  role: text('role').notNull().default('viewer'), // 'owner' | 'manager' | 'cashier' | 'viewer'
  departmentAccess: text('department_access').notNull().default('["overview"]'),
  status: text('status').notNull().default('active'), // 'active' | 'pending' | 'suspended'
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const businessSettings = pgTable('business_settings', {
  id: serial('id').primaryKey(),
  businessName: text('business_name').notNull().default('InnoWear'),
  legalName: text('legal_name').notNull().default('InnoWear Apparel Ltd'),
  tagline: text('tagline').notNull().default('Tailored Apparel & Retail Operations'),
  currencyCode: text('currency_code').notNull().default('ZMW'),
  currencySymbol: text('currency_symbol').notNull().default('K'),
  taxRatePercent: doublePrecision('tax_rate_percent').notNull().default(16),
  fiscalYearStart: text('fiscal_year_start').notNull().default('January'),
  headquarters: text('headquarters').notNull().default('Lusaka, Zambia'),
  phone: text('phone').notNull().default('+260 97 000 0000'),
  email: text('email').notNull().default('innocentlombe727@gmail.com'),
  receiptFooter: text('receipt_footer').notNull().default('Thank you for choosing InnoWear.'),
  updatedByUid: text('updated_by_uid'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authorizedEmails = pgTable('authorized_emails', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  assignedRole: text('assigned_role').notNull().default('viewer'), // 'manager' | 'cashier' | 'viewer'
  notes: text('notes').notNull().default(''),
  addedByUid: text('added_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  target: text('target').notNull(),
  details: text('details').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roadmapStages = pgTable('roadmap_stages', {
  id: serial('id').primaryKey(),
  stageOrder: integer('stage_order').notNull().unique(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  department: text('department').notNull(),
  status: text('status').notNull().default('planned'), // 'completed' | 'active' | 'next' | 'planned'
  summary: text('summary').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const planningItems = pgTable('planning_items', {
  id: serial('id').primaryKey(),
  itemOrder: integer('item_order').notNull().unique(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull(),
  department: text('department').notNull(),
  isCompleted: boolean('is_completed').notNull().default(false),
  completedByUid: text('completed_by_uid'),
  completedAt: timestamp('completed_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type Profile = typeof profiles.$inferSelect;
export type BusinessSettings = typeof businessSettings.$inferSelect;
export type AuthorizedEmail = typeof authorizedEmails.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type RoadmapStage = typeof roadmapStages.$inferSelect;
export type PlanningItem = typeof planningItems.$inferSelect;

