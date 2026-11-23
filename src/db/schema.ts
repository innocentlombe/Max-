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

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(), // 'clothes' | 'shoes' | 'bags'
  costPriceZmw: doublePrecision('cost_price_zmw').notNull().default(0),
  sellingPriceZmw: doublePrecision('selling_price_zmw').notNull(),
  description: text('description').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const productVariants = pgTable('product_variants', {
  id: serial('id').primaryKey(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  size: text('size').notNull(),
  colour: text('colour').notNull(),
  stockQty: integer('stock_qty').notNull().default(0),
  reorderLevel: integer('reorder_level').notNull().default(3),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const salesOrders = pgTable('sales_orders', {
  id: serial('id').primaryKey(),
  receiptNumber: text('receipt_number').notNull().unique(),
  customerName: text('customer_name').notNull().default('Walk-in Customer'),
  customerPhone: text('customer_phone').notNull().default(''),
  paymentMethod: text('payment_method').notNull().default('cash'), // 'cash' | 'airtel_money' | 'mtn_momo' | 'card'
  subtotalZmw: doublePrecision('subtotal_zmw').notNull(),
  taxRatePercent: doublePrecision('tax_rate_percent').notNull(),
  vatZmw: doublePrecision('vat_zmw').notNull(),
  discountZmw: doublePrecision('discount_zmw').notNull().default(0),
  totalZmw: doublePrecision('total_zmw').notNull(),
  amountTenderedZmw: doublePrecision('amount_tendered_zmw').notNull(),
  changeZmw: doublePrecision('change_zmw').notNull().default(0),
  cashierUid: text('cashier_uid').notNull(),
  cashierEmail: text('cashier_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const saleItems = pgTable('sale_items', {
  id: serial('id').primaryKey(),
  saleId: integer('sale_id')
    .references(() => salesOrders.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id)
    .notNull(),
  variantId: integer('variant_id')
    .references(() => productVariants.id)
    .notNull(),
  productName: text('product_name').notNull(),
  category: text('category').notNull(),
  size: text('size').notNull(),
  colour: text('colour').notNull(),
  quantity: integer('quantity').notNull(),
  unitPriceZmw: doublePrecision('unit_price_zmw').notNull(),
  lineTotalZmw: doublePrecision('line_total_zmw').notNull(),
});

export const stockMovements = pgTable('stock_movements', {
  id: serial('id').primaryKey(),
  variantId: integer('variant_id')
    .references(() => productVariants.id, { onDelete: 'cascade' })
    .notNull(),
  productId: integer('product_id')
    .references(() => products.id, { onDelete: 'cascade' })
    .notNull(),
  changeQty: integer('change_qty').notNull(),
  reason: text('reason').notNull(), // 'initial_stock' | 'restock' | 'adjustment' | 'sale'
  reference: text('reference').notNull(),
  actorUid: text('actor_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dashboardSecurity = pgTable('dashboard_security', {
  id: serial('id').primaryKey(),
  lockKey: text('lock_key').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  updatedByUid: text('updated_by_uid').notNull(),
  updatedByEmail: text('updated_by_email').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type Profile = typeof profiles.$inferSelect;
export type BusinessSettings = typeof businessSettings.$inferSelect;
export type AuthorizedEmail = typeof authorizedEmails.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type RoadmapStage = typeof roadmapStages.$inferSelect;
export type PlanningItem = typeof planningItems.$inferSelect;
export type Product = typeof products.$inferSelect;
export type ProductVariant = typeof productVariants.$inferSelect;
export type SalesOrder = typeof salesOrders.$inferSelect;
export type SaleItem = typeof saleItems.$inferSelect;
export type StockMovement = typeof stockMovements.$inferSelect;
export type DashboardSecurity = typeof dashboardSecurity.$inferSelect;

