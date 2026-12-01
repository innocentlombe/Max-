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
  role: text('role').notNull().default('auditor'), // 'owner' | 'manager' | 'accountant' | 'cashier' | 'stock_controller' | 'customer_support' | 'auditor' | 'viewer' | 'customer'
  departmentAccess: text('department_access').notNull().default('["overview"]'),
  status: text('status').notNull().default('active'), // 'active' | 'pending' | 'locked' | 'suspended'
  failedAttemptsCount: integer('failed_attempts_count').notNull().default(0),
  lastFailedAt: timestamp('last_failed_at'),
  lockedReason: text('locked_reason').notNull().default(''),
  lockedAt: timestamp('locked_at'),
  lockedUntil: timestamp('locked_until'),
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
  email: text('email').notNull().default('innowearfashioncollection.zy@gmail.com'),
  receiptFooter: text('receipt_footer').notNull().default('Thank you for choosing InnoWear.'),
  ceoImageUrl: text('ceo_image_url').notNull().default(''),
  operatingLockEnabled: boolean('operating_lock_enabled').notNull().default(true),
  operatingOpenTime: text('operating_open_time').notNull().default('06:00'),
  operatingCloseTime: text('operating_close_time').notNull().default('20:00'),
  operatingTimezone: text('operating_timezone').notNull().default('Africa/Lusaka'),
  updatedByUid: text('updated_by_uid'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authorizedEmails = pgTable('authorized_emails', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  assignedRole: text('assigned_role').notNull().default('viewer'), // 'manager' | 'cashier' | 'stock_controller' | 'viewer' | 'customer'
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
  imageUrl: text('image_url').notNull().default(''),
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

export const webauthnCredentials = pgTable('webauthn_credentials', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  userEmail: text('user_email').notNull(),
  credentialId: text('credential_id').notNull().unique(),
  publicKey: text('public_key').notNull(),
  counter: integer('counter').notNull().default(0),
  transports: text('transports').notNull().default('[]'),
  deviceName: text('device_name').notNull().default('Device Fingerprint'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastUsedAt: timestamp('last_used_at'),
});

export const pushVapidConfig = pgTable('push_vapid_config', {
  id: serial('id').primaryKey(),
  configKey: text('config_key').notNull().unique(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  subject: text('subject').notNull().default('mailto:innowearfashioncollection.zy@gmail.com'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  userEmail: text('user_email').notNull(),
  userRole: text('user_role').notNull(),
  subscriberType: text('subscriber_type').notNull().default('staff'), // 'staff' | 'customer'
  platform: text('platform').notNull().default('website'), // 'website' | 'android_pwa' | 'android_app'
  channel: text('channel').notNull().default('web_push'), // 'web_push' | 'android_capacitor' | 'android_fcm'
  permissionStatus: text('permission_status').notNull().default('granted'), // 'granted' | 'denied' | 'default'
  customerKey: text('customer_key').notNull().default(''),
  customerName: text('customer_name').notNull().default(''),
  nativeToken: text('native_token').notNull().default(''),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  deviceLabel: text('device_label').notNull().default('Browser Device'),
  notifySales: boolean('notify_sales').notNull().default(true),
  notifyLowStock: boolean('notify_low_stock').notNull().default(true),
  notifySecurity: boolean('notify_security').notNull().default(true),
  notifyCustom: boolean('notify_custom').notNull().default(true),
  notifyOrders: boolean('notify_orders').notNull().default(true),
  notifyPromotions: boolean('notify_promotions').notNull().default(true),
  notifyNewArrivals: boolean('notify_new_arrivals').notNull().default(true),
  lastConnectedAt: timestamp('last_connected_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notificationsFeed = pgTable('notifications_feed', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(), // 'sale' | 'low_stock' | 'security' | 'announcement' | 'order_update' | 'promotion' | 'new_arrivals'
  severity: text('severity').notNull().default('info'), // 'info' | 'success' | 'warning' | 'critical'
  title: text('title').notNull(),
  body: text('body').notNull(),
  targetDepartment: text('target_department').notNull().default('notifications'),
  targetAudience: text('target_audience').notNull().default('management'), // 'all' | 'management' | 'owner' | 'customers' | 'everyone'
  targetPlatform: text('target_platform').notNull().default('all'), // 'all' | 'website' | 'android'
  targetCustomerKey: text('target_customer_key').notNull().default(''),
  orderRef: text('order_ref').notNull().default(''),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notificationReads = pgTable('notification_reads', {
  id: serial('id').primaryKey(),
  notificationId: integer('notification_id')
    .references(() => notificationsFeed.id, { onDelete: 'cascade' })
    .notNull(),
  userUid: text('user_uid').notNull(),
  readAt: timestamp('read_at').defaultNow().notNull(),
});

export const onlineOrders = pgTable('online_orders', {
  id: serial('id').primaryKey(),
  orderRef: text('order_ref').notNull().unique(),
  paymentOption: text('payment_option').notNull().default('website'), // 'website' | 'whatsapp_link'
  paymentMethod: text('payment_method').notNull().default('airtel_money'), // 'airtel_money' | 'mtn_momo' | 'card'
  paymentStatus: text('payment_status').notNull().default('pending'), // 'pending' | 'processing' | 'paid' | 'failed'
  paymentReference: text('payment_reference').notNull().default(''),
  gatewayProvider: text('gateway_provider').notNull().default('innowear_instant'), // 'innowear_instant' | 'flutterwave' | 'stripe'
  checkoutUrl: text('checkout_url').notNull().default(''),
  paymentTokenHash: text('payment_token_hash').notNull(),
  tokenNonce: text('token_nonce').notNull(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull().default(''),
  customerNotificationKey: text('customer_notification_key').notNull().default(''),
  deliveryAddress: text('delivery_address').notNull(),
  deliveryStatus: text('delivery_status').notNull().default('pending'), // 'pending' | 'packed' | 'ready_for_pickup' | 'out_for_delivery' | 'delivered' | 'cancelled'
  courierName: text('courier_name').notNull().default(''),
  trackingNumber: text('tracking_number').notNull().default(''),
  deliveryNotes: text('delivery_notes').notNull().default(''),
  dispatchedAt: timestamp('dispatched_at'),
  deliveredAt: timestamp('delivered_at'),
  notes: text('notes').notNull().default(''),
  payerAccount: text('payer_account').notNull().default(''),
  subtotalZmw: doublePrecision('subtotal_zmw').notNull(),
  totalZmw: doublePrecision('total_zmw').notNull(),
  linkedSaleId: integer('linked_sale_id').references(() => salesOrders.id, {
    onDelete: 'set null',
  }),
  linkedReceiptNumber: text('linked_receipt_number').notNull().default(''),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const onlineOrderItems = pgTable('online_order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => onlineOrders.id, { onDelete: 'cascade' })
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

export const systemUpdates = pgTable('system_updates', {
  id: serial('id').primaryKey(),
  versionTag: text('version_tag').notNull(),
  title: text('title').notNull(),
  releaseNotes: text('release_notes').notNull().default(''),
  isMandatory: boolean('is_mandatory').notNull().default(false),
  publishedByUid: text('published_by_uid').notNull(),
  publishedByEmail: text('published_by_email').notNull(),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  address: text('address').notNull().default(''),
  notes: text('notes').notNull().default(''),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  lifetimePoints: integer('lifetime_points').notNull().default(0),
  tier: text('tier').notNull().default('Bronze'),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull(),
  contactName: text('contact_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  category: text('category').notNull().default('Apparel & Fabrics'),
  paymentTerms: text('payment_terms').notNull().default('Net 14 Days'),
  notes: text('notes').notNull().default(''),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const supplierPurchases = pgTable('supplier_purchases', {
  id: serial('id').primaryKey(),
  supplierId: integer('supplier_id')
    .references(() => suppliers.id, { onDelete: 'cascade' })
    .notNull(),
  purchaseRef: text('purchase_ref').notNull(),
  itemSummary: text('item_summary').notNull(),
  amountZmw: doublePrecision('amount_zmw').notNull(),
  paidZmw: doublePrecision('paid_zmw').notNull().default(0),
  status: text('status').notNull().default('pending'), // 'paid' | 'partial' | 'pending'
  purchaseDate: text('purchase_date').notNull(),
  recordedByUid: text('recorded_by_uid').notNull(),
  recordedByEmail: text('recorded_by_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  category: text('category').notNull(),
  vendor: text('vendor').notNull().default(''),
  description: text('description').notNull(),
  receiptRef: text('receipt_ref').notNull().default(''),
  paymentMethod: text('payment_method').notNull().default('cash'),
  amountZmw: doublePrecision('amount_zmw').notNull(),
  expenseDate: text('expense_date').notNull(),
  recordedByUid: text('recorded_by_uid').notNull(),
  recordedByEmail: text('recorded_by_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const loyaltyTransactions = pgTable('loyalty_transactions', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id, { onDelete: 'cascade' })
    .notNull(),
  txType: text('tx_type').notNull(), // 'earn' | 'redeem' | 'adjust'
  pointsDelta: integer('points_delta').notNull(),
  amountZmw: doublePrecision('amount_zmw').notNull().default(0),
  reference: text('reference').notNull().default(''),
  notes: text('notes').notNull().default(''),
  actorUid: text('actor_uid').notNull(),
  actorEmail: text('actor_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const returnsRecords = pgTable('returns_records', {
  id: serial('id').primaryKey(),
  returnRef: text('return_ref').notNull().unique(),
  saleId: integer('sale_id').references(() => salesOrders.id, {
    onDelete: 'set null',
  }),
  receiptNumber: text('receipt_number').notNull().default(''),
  customerName: text('customer_name').notNull().default('Walk-in Customer'),
  customerPhone: text('customer_phone').notNull().default(''),
  returnType: text('return_type').notNull().default('refund'), // 'refund' | 'exchange'
  productId: integer('product_id'),
  variantId: integer('variant_id'),
  itemSummary: text('item_summary').notNull(),
  quantity: integer('quantity').notNull().default(1),
  refundAmountZmw: doublePrecision('refund_amount_zmw').notNull().default(0),
  restockApplied: boolean('restock_applied').notNull().default(false),
  reason: text('reason').notNull(),
  exchangeNotes: text('exchange_notes').notNull().default(''),
  processedByUid: text('processed_by_uid').notNull(),
  processedByEmail: text('processed_by_email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const securityPolicies = pgTable('security_policies', {
  id: serial('id').primaryKey(),
  policyKey: text('policy_key').notNull().unique().default('default'),
  autoLockEnabled: boolean('auto_lock_enabled').notNull().default(true),
  maxFailedAttempts: integer('max_failed_attempts').notNull().default(5),
  lockoutDurationMinutes: integer('lockout_duration_minutes').notNull().default(30),
  unlockSessionMinutes: integer('unlock_session_minutes').notNull().default(480),
  minPasscodeLength: integer('min_passcode_length').notNull().default(6),
  requireFingerprintForManagers: boolean('require_fingerprint_for_managers')
    .notNull()
    .default(false),
  lockOnPrivilegeEscalation: boolean('lock_on_privilege_escalation')
    .notNull()
    .default(true),
  alertOnSuspiciousActivity: boolean('alert_on_suspicious_activity')
    .notNull()
    .default(true),
  enforceAfterHoursLock: boolean('enforce_after_hours_lock').notNull().default(true),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedByEmail: text('updated_by_email').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const securityIncidents = pgTable('security_incidents', {
  id: serial('id').primaryKey(),
  incidentRef: text('incident_ref').notNull().unique(),
  severity: text('severity').notNull().default('medium'), // 'low' | 'medium' | 'high' | 'critical'
  category: text('category').notNull(), // 'failed_login' | 'failed_unlock' | 'unauthorized_access' | 'account_locked' | 'policy_violation' | 'admin_probe'
  status: text('status').notNull().default('open'), // 'open' | 'investigating' | 'resolved' | 'dismissed'
  targetUid: text('target_uid').notNull().default(''),
  targetEmail: text('target_email').notNull().default(''),
  sourceIp: text('source_ip').notNull().default(''),
  title: text('title').notNull(),
  details: text('details').notNull(),
  autoLocked: boolean('auto_locked').notNull().default(false),
  resolvedByUid: text('resolved_by_uid').notNull().default(''),
  resolvedByEmail: text('resolved_by_email').notNull().default(''),
  resolutionNotes: text('resolution_notes').notNull().default(''),
  resolvedAt: timestamp('resolved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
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
export type WebauthnCredential = typeof webauthnCredentials.$inferSelect;
export type PushVapidConfig = typeof pushVapidConfig.$inferSelect;
export type PushSubscriptionRecord = typeof pushSubscriptions.$inferSelect;
export type NotificationItem = typeof notificationsFeed.$inferSelect;
export type NotificationRead = typeof notificationReads.$inferSelect;
export type OnlineOrder = typeof onlineOrders.$inferSelect;
export type OnlineOrderItem = typeof onlineOrderItems.$inferSelect;
export type SystemUpdate = typeof systemUpdates.$inferSelect;
export type CustomerRow = typeof customers.$inferSelect;
export type SupplierRow = typeof suppliers.$inferSelect;
export type SupplierPurchaseRow = typeof supplierPurchases.$inferSelect;
export type ExpenseRow = typeof expenses.$inferSelect;
export type LoyaltyTransactionRow = typeof loyaltyTransactions.$inferSelect;
export type ReturnRecordRow = typeof returnsRecords.$inferSelect;
export type SecurityPolicyRow = typeof securityPolicies.$inferSelect;
export type SecurityIncidentRow = typeof securityIncidents.$inferSelect;
