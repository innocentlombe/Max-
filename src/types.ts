export type EmployeeAssignableRole =
  | 'manager'
  | 'accountant'
  | 'cashier'
  | 'stock_controller'
  | 'customer_support'
  | 'auditor'
  | 'viewer'
  | 'customer';

export type UserRole = 'owner' | EmployeeAssignableRole;

export type AccountStatus = 'active' | 'pending' | 'locked' | 'suspended';

export interface Profile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  departmentAccess: string;
  status: AccountStatus;
  failedAttemptsCount?: number;
  lastFailedAt?: string | null;
  lockedReason?: string;
  lockedAt?: string | null;
  lockedUntil?: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BusinessSettings {
  id: number;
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
  ceoImageUrl?: string;
  operatingLockEnabled: boolean;
  operatingOpenTime: string;
  operatingCloseTime: string;
  operatingTimezone: string;
  updatedByUid: string | null;
  updatedAt: string;
}

export interface OperatingScheduleStatus {
  lockEnabled: boolean;
  isClosedNow: boolean;
  openTime: string;
  closeTime: string;
  timezone: string;
  currentLocalTime: string;
  nextChangeLabel: string;
  minutesUntilChange: number;
}

export interface AuthorizedEmail {
  id: number;
  email: string;
  displayName: string;
  assignedRole: EmployeeAssignableRole;
  notes: string;
  addedByUid: string;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface RoadmapStage {
  id: number;
  stageOrder: number;
  code: string;
  title: string;
  department: string;
  status: 'completed' | 'active' | 'next' | 'planned';
  summary: string;
  updatedAt: string;
}

export interface PlanningItem {
  id: number;
  itemOrder: number;
  code: string;
  title: string;
  subtitle: string;
  department: string;
  isCompleted: boolean;
  completedByUid: string | null;
  completedAt: string | null;
  updatedAt: string;
}

export type ProductCategory =
  | 'clothes'
  | 'mens_fashion'
  | 'womens_fashion'
  | 'shoes'
  | 'bags'
  | 'curtains_carpets';

export interface ProductVariant {
  id: number;
  productId: number;
  size: string;
  colour: string;
  stockQty: number;
  reorderLevel: number;
  updatedAt: string;
}

export interface ProductWithVariants {
  id: number;
  sku: string;
  name: string;
  category: ProductCategory;
  costPriceZmw: number;
  sellingPriceZmw: number;
  description: string;
  imageUrl: string;
  isActive: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  variants: ProductVariant[];
  totalStock: number;
}

export interface StockMovementDetail {
  id: number;
  variantId: number;
  productId: number;
  productName: string;
  size: string;
  colour: string;
  changeQty: number;
  reason: string;
  reference: string;
  actorUid: string;
  createdAt: string;
}

export interface SaleItem {
  id: number;
  saleId: number;
  productId: number;
  variantId: number;
  productName: string;
  category: string;
  size: string;
  colour: string;
  quantity: number;
  unitPriceZmw: number;
  lineTotalZmw: number;
}

export interface SaleWithItems {
  id: number;
  receiptNumber: string;
  customerName: string;
  customerPhone: string;
  paymentMethod: 'cash' | 'airtel_money' | 'mtn_momo' | 'card';
  subtotalZmw: number;
  taxRatePercent: number;
  vatZmw: number;
  discountZmw: number;
  totalZmw: number;
  amountTenderedZmw: number;
  changeZmw: number;
  cashierUid: string;
  cashierEmail: string;
  createdAt: string;
  items: SaleItem[];
}

export interface BestSellingProductMetric {
  productId: number;
  productName: string;
  category: string;
  unitsSold: number;
  revenueZmw: number;
}

export interface MonthlySalesPoint {
  monthKey: string;
  label: string;
  year: number;
  revenueZmw: number;
  expensesZmw: number;
  ordersCount: number;
}

export interface RecentDashboardTransaction {
  id: string;
  kind: 'pos_sale' | 'online_paid' | 'online_order' | 'expense';
  reference: string;
  title: string;
  channel: string;
  paymentMethod: string;
  status: string;
  amountZmw: number;
  createdAt: string;
  targetDepartment: DepartmentId;
}

export interface BusinessAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category: 'stock' | 'payment' | 'supplier' | 'system';
  title: string;
  detail: string;
  targetDepartment: DepartmentId;
  createdAt: string;
}

export interface DashboardPayload {
  profile: Profile;
  businessSettings: BusinessSettings;
  roadmapStages: RoadmapStage[];
  planningItems: PlanningItem[];
  summary: {
    activeStaffCount: number;
    pendingRequestsCount: number;
    completedStages: number;
    totalStages: number;
    totalStockUnits?: number;
    lowStockCount?: number;
    variantCount?: number;
    totalSalesCount?: number;
    totalSalesRevenueZmw?: number;
    totalRevenueZmw?: number;
    totalExpensesZmw?: number;
    totalRefundsZmw?: number;
    totalOrdersCount?: number;
    todaySalesZmw?: number;
    todayOrdersCount?: number;
    totalProductsCount?: number;
    totalCustomersCount?: number;
    netProfitZmw?: number;
    outstandingPaymentsZmw?: number;
    outstandingOnlineOrdersZmw?: number;
    outstandingOnlineOrdersCount?: number;
    outstandingSuppliersZmw?: number;
    outstandingSuppliersCount?: number;
    bestSellingProducts?: BestSellingProductMetric[];
    monthlySales?: MonthlySalesPoint[];
    recentTransactions?: RecentDashboardTransaction[];
    businessAlerts?: BusinessAlertItem[];
  };
  auditLogs: AuditLog[];
  operatingSchedule?: OperatingScheduleStatus;
  cachedAt?: string;
}

export type AuditLogScope = 'all' | 'admin' | 'settings' | 'passcode';

export interface WebauthnCredentialSummary {
  id: number;
  credentialId: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export type NotificationPlatform = 'website' | 'android_pwa' | 'android_app';
export type NotificationChannel = 'web_push' | 'android_capacitor' | 'android_fcm';
export type NotificationSubscriberType = 'staff' | 'customer';
export type NotificationCategoryType =
  | 'sale'
  | 'low_stock'
  | 'security'
  | 'announcement'
  | 'order_update'
  | 'promotion'
  | 'new_arrivals';
export type NotificationAudienceType =
  | 'all'
  | 'management'
  | 'owner'
  | 'customers'
  | 'everyone';
export type NotificationTargetPlatform = 'all' | 'website' | 'android';

export interface PushSubscriptionSummary {
  id: number;
  endpoint: string;
  deviceLabel: string;
  subscriberType?: NotificationSubscriberType;
  platform?: NotificationPlatform;
  channel?: NotificationChannel;
  permissionStatus?: 'granted' | 'denied' | 'default';
  customerKey?: string;
  customerName?: string;
  userEmail?: string;
  userRole?: string;
  notifySales: boolean;
  notifyLowStock: boolean;
  notifySecurity: boolean;
  notifyCustom: boolean;
  notifyOrders?: boolean;
  notifyPromotions?: boolean;
  notifyNewArrivals?: boolean;
  lastConnectedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PushNotificationItem {
  id: number;
  category: NotificationCategoryType;
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  body: string;
  targetDepartment: string;
  targetAudience: NotificationAudienceType;
  targetPlatform?: NotificationTargetPlatform;
  targetCustomerKey?: string;
  orderRef?: string;
  actorUid: string;
  actorEmail: string;
  createdAt: string;
  isRead: boolean;
}

export interface NotificationDashboardOverview {
  stats: {
    totalActiveSubscribers: number;
    staffSubscribers: number;
    customerSubscribers: number;
    websiteCustomers: number;
    androidAppSubscribers: number;
    androidPwaSubscribers: number;
    totalAndroidDevices: number;
    totalNotificationsSent: number;
    customerBroadcastsSent: number;
    grantedCount: number;
  };
  gateway: {
    vapidConfigured: boolean;
    fcmConfigured: boolean;
    requiresCustomerPermission: boolean;
    requiresInternetConnection: boolean;
    androidCapacitorBridgeReady: boolean;
    websiteEndpoint: string;
    androidEndpoint: string;
  };
  subscribers: PushSubscriptionSummary[];
}

export interface CustomerNotificationPreferences {
  notifyOrders: boolean;
  notifyPromotions: boolean;
  notifyNewArrivals: boolean;
}

export interface CustomerNotificationConfigPayload {
  vapidPublicKey: string;
  internetRequired: boolean;
  permissionRequired: boolean;
  subscribed: boolean;
  subscription: PushSubscriptionSummary | null;
  serverTime: string;
}

export type DepartmentId =
  | 'overview'
  | 'ai-assistant'
  | 'pos'
  | 'inventory'
  | 'crm'
  | 'accounting'
  | 'payments'
  | 'orders'
  | 'store'
  | 'feedback'
  | 'suppliers'
  | 'loyalty'
  | 'returns'
  | 'employees'
  | 'reports'
  | 'notifications'
  | 'security'
  | 'audit-log'
  | 'system-updates'
  | 'settings';

export interface StorefrontVariant {
  id: number;
  productId: number;
  size: string;
  colour: string;
  stockQty: number;
}

export interface StorefrontProduct {
  id: number;
  sku: string;
  name: string;
  category: ProductCategory;
  sellingPriceZmw: number;
  description: string;
  imageUrl: string;
  variants: StorefrontVariant[];
  totalStock: number;
}

export interface StorefrontBusinessInfo {
  businessName: string;
  tagline: string;
  currencyCode: string;
  currencySymbol: string;
  headquarters: string;
  phone: string;
  receiptFooter: string;
}

export interface StorefrontCatalogPayload {
  business: StorefrontBusinessInfo;
  products: StorefrontProduct[];
  operatingSchedule?: OperatingScheduleStatus;
}

export type OnlinePaymentOption = 'website' | 'whatsapp_link';
export type OnlinePaymentMethod = 'airtel_money' | 'mtn_momo' | 'card';
export type OnlinePaymentStatus = 'pending' | 'processing' | 'paid' | 'failed';

export interface OnlineOrderItemRecord {
  id: number;
  productId: number;
  variantId: number;
  productName: string;
  category: string;
  size: string;
  colour: string;
  quantity: number;
  unitPriceZmw: number;
  lineTotalZmw: number;
}

export interface WhatsAppOrderRequest {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  notes?: string;
  paymentOption?: OnlinePaymentOption;
  paymentMethod?: OnlinePaymentMethod;
  customerNotificationKey?: string;
  items: Array<{ variantId: number; quantity: number }>;
}

export interface WhatsAppOrderResponse {
  orderRef: string;
  totalZmw: number;
  paymentOption: OnlinePaymentOption;
  paymentMethod: OnlinePaymentMethod;
  paymentStatus: OnlinePaymentStatus;
  paymentToken: string;
  paymentLink: string;
  whatsappUrl: string;
  customerWhatsappLinkUrl: string | null;
  messageText: string;
  whatsappNumber: string;
}

export type OrderDeliveryStatus =
  | 'pending'
  | 'packed'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export interface PublicOnlineOrderPayload {
  orderRef: string;
  paymentOption: OnlinePaymentOption;
  paymentMethod: OnlinePaymentMethod;
  paymentStatus: OnlinePaymentStatus;
  paymentReference: string;
  gatewayProvider: string;
  checkoutUrl: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryStatus: OrderDeliveryStatus;
  courierName: string;
  trackingNumber: string;
  deliveryNotes: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  notes: string;
  payerAccount: string;
  totalZmw: number;
  linkedReceiptNumber: string;
  paidAt: string | null;
  createdAt: string;
  items: OnlineOrderItemRecord[];
  business: StorefrontBusinessInfo;
  whatsappUrl: string;
  liveGatewayEnabled: boolean;
}

export interface StaffOnlineOrderSummary {
  id: number;
  orderRef: string;
  paymentOption: OnlinePaymentOption;
  paymentMethod: OnlinePaymentMethod;
  paymentStatus: OnlinePaymentStatus;
  paymentReference: string;
  gatewayProvider: string;
  checkoutUrl: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryStatus: OrderDeliveryStatus;
  courierName: string;
  trackingNumber: string;
  deliveryNotes: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  payerAccount: string;
  totalZmw: number;
  linkedReceiptNumber: string;
  paidAt: string | null;
  createdAt: string;
  paymentLink: string;
  customerWhatsappUrl: string | null;
  items: OnlineOrderItemRecord[];
}

export interface OrdersDeliveryDashboardPayload {
  summary: {
    totalOnlineOrders: number;
    pendingDispatchCount: number;
    packedOrReadyCount: number;
    outForDeliveryCount: number;
    deliveredCount: number;
    cancelledCount: number;
    posCounterOrdersCount: number;
  };
  onlineOrders: StaffOnlineOrderSummary[];
  posSales: SaleWithItems[];
}

export interface PaymentGatewayStatus {
  liveGatewayEnabled: boolean;
  activeProvider: 'flutterwave' | 'stripe' | 'innowear_instant';
  flutterwaveConfigured: boolean;
  stripeConfigured: boolean;
  webhookConfigured: boolean;
  webhookUrl: string;
  currencyCode: string;
  supportedMethods: OnlinePaymentMethod[];
}

export interface PaymentsDashboardPayload {
  gatewayStatus: PaymentGatewayStatus;
  summary: {
    totalCollectedZmw: number;
    onlinePaidZmw: number;
    posDigitalZmw: number;
    posCashZmw: number;
    pendingZmw: number;
    paidCount: number;
    pendingCount: number;
    failedCount: number;
    byMethod: {
      airtel_money: number;
      mtn_momo: number;
      card: number;
      cash: number;
    };
  };
  onlineOrders: StaffOnlineOrderSummary[];
  posSales: SaleWithItems[];
}

export interface SystemUpdateRecord {
  id: number;
  versionTag: string;
  title: string;
  releaseNotes: string;
  isMandatory: boolean;
  publishedByUid: string;
  publishedByEmail: string;
  publishedAt: string;
}

export interface SystemUpdatesStatusPayload {
  latest: SystemUpdateRecord;
  history: SystemUpdateRecord[];
  runtime: {
    serverTime: string;
    uptimeSeconds: number;
    databaseConnected: boolean;
    operatingScheduleLocked: boolean;
    environment: string;
  };
}

export type LoyaltyTier = 'Bronze' | 'Silver' | 'Gold' | 'Black & Gold VIP';

export interface CustomerRecord {
  id: number;
  fullName: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  loyaltyPoints: number;
  lifetimePoints: number;
  tier: LoyaltyTier;
  purchaseCount: number;
  totalSpentZmw: number;
  lastPurchaseAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerPurchaseHistoryEntry {
  id: string;
  channel: 'pos' | 'online';
  reference: string;
  paymentMethod: string;
  status: string;
  totalZmw: number;
  itemSummary: string;
  createdAt: string;
}

export interface CustomerDetailPayload {
  customer: CustomerRecord;
  purchases: CustomerPurchaseHistoryEntry[];
  loyaltyTransactions: LoyaltyTransactionRecord[];
}

export interface SupplierRecord {
  id: number;
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  paymentTerms: string;
  notes: string;
  purchaseCount: number;
  totalPurchasedZmw: number;
  totalPaidZmw: number;
  balanceDueZmw: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierPurchaseRecord {
  id: number;
  supplierId: number;
  supplierName: string;
  purchaseRef: string;
  itemSummary: string;
  amountZmw: number;
  paidZmw: number;
  status: 'paid' | 'partial' | 'pending';
  purchaseDate: string;
  recordedByEmail: string;
  createdAt: string;
}

export interface SuppliersPayload {
  suppliers: SupplierRecord[];
  purchases: SupplierPurchaseRecord[];
  summary: {
    totalSuppliers: number;
    totalPurchasedZmw: number;
    totalPaidZmw: number;
    totalBalanceDueZmw: number;
  };
}

export type ExpensePaymentMethod = 'cash' | 'airtel_money' | 'mtn_momo' | 'card' | 'bank_transfer';

export interface ExpenseRecord {
  id: number;
  category: string;
  vendor: string;
  description: string;
  receiptRef: string;
  paymentMethod: ExpensePaymentMethod;
  amountZmw: number;
  expenseDate: string;
  recordedByEmail: string;
  createdAt: string;
}

export interface ExpensesPayload {
  expenses: ExpenseRecord[];
  summary: {
    totalAllZmw: number;
    todayZmw: number;
    weekZmw: number;
    monthZmw: number;
    expenseCount: number;
    byCategory: Array<{ category: string; totalZmw: number }>;
  };
  financialOverview?: {
    totalRevenueZmw: number;
    posRevenueZmw: number;
    onlinePaidRevenueZmw: number;
    totalRefundsZmw: number;
    supplierPayablesZmw: number;
    netProfitZmw: number;
    profitMarginPct: number;
  };
}

export interface LoyaltyTransactionRecord {
  id: number;
  customerId: number;
  customerName: string;
  txType: 'earn' | 'redeem' | 'adjust';
  pointsDelta: number;
  amountZmw: number;
  reference: string;
  notes: string;
  actorEmail: string;
  createdAt: string;
}

export interface LoyaltySummaryPayload {
  customers: CustomerRecord[];
  transactions: LoyaltyTransactionRecord[];
  summary: {
    enrolledCount: number;
    activePointsTotal: number;
    lifetimePointsTotal: number;
    vipCount: number;
  };
}

export type ReturnType = 'refund' | 'exchange';

export interface ReturnRecord {
  id: number;
  returnRef: string;
  saleId: number | null;
  receiptNumber: string;
  customerName: string;
  customerPhone: string;
  returnType: ReturnType;
  productId: number | null;
  variantId: number | null;
  itemSummary: string;
  quantity: number;
  refundAmountZmw: number;
  restockApplied: boolean;
  reason: string;
  exchangeNotes: string;
  processedByEmail: string;
  createdAt: string;
}

export interface ReturnsPayload {
  returns: ReturnRecord[];
  summary: {
    totalReturnsCount: number;
    refundCount: number;
    exchangeCount: number;
    totalRefundedZmw: number;
    restockedUnits: number;
  };
}

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export interface ReportSummaryPayload {
  period: ReportPeriod;
  rangeLabel: string;
  generatedAt: string;
  metrics: {
    posRevenueZmw: number;
    onlinePaidRevenueZmw: number;
    grossRevenueZmw: number;
    vatCollectedZmw: number;
    expensesTotalZmw: number;
    refundsTotalZmw: number;
    supplierPurchasesZmw: number;
    netOperatingProfitZmw: number;
    posOrderCount: number;
    onlineOrderCount: number;
    expenseCount: number;
    returnCount: number;
  };
  paymentBreakdown: {
    cash: number;
    airtel_money: number;
    mtn_momo: number;
    card: number;
  };
  topProducts: Array<{
    productName: string;
    category: string;
    unitsSold: number;
    revenueZmw: number;
  }>;
  breakdownRows: Array<{
    label: string;
    salesZmw: number;
    expensesZmw: number;
    refundsZmw: number;
    netZmw: number;
    ordersCount: number;
  }>;
}

export type CustomerFeedbackStatus = 'new' | 'reviewed';

export interface CustomerFeedbackRecord {
  id: string;
  customerName: string;
  rating: number;
  message: string;
  orderRef: string;
  status: CustomerFeedbackStatus;
  adminReply: string;
  authorId: string;
  createdAt?: any;
  updatedAt?: any;
}

export type StaffAttendanceStatus = 'checked_in' | 'checked_out';

export type StaffAttendanceRole =
  | 'owner'
  | 'manager'
  | 'accountant'
  | 'cashier'
  | 'stock_controller'
  | 'customer_support'
  | 'auditor'
  | 'viewer';

export interface StaffAttendanceRecord {
  id: string;
  staffUid: string;
  staffName: string;
  staffRole: StaffAttendanceRole;
  shiftDate: string;
  status: StaffAttendanceStatus;
  checkInNote: string;
  checkOutNote: string;
  checkInAt?: any;
  checkOutAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export type SecurityIncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type SecurityIncidentCategory =
  | 'failed_login'
  | 'failed_unlock'
  | 'unauthorized_access'
  | 'account_locked'
  | 'policy_violation'
  | 'admin_probe';
export type SecurityIncidentStatus = 'open' | 'investigating' | 'resolved' | 'dismissed';

export interface SecurityPolicyConfig {
  id: number;
  policyKey: string;
  autoLockEnabled: boolean;
  maxFailedAttempts: number;
  lockoutDurationMinutes: number;
  unlockSessionMinutes: number;
  minPasscodeLength: number;
  requireFingerprintForManagers: boolean;
  lockOnPrivilegeEscalation: boolean;
  alertOnSuspiciousActivity: boolean;
  enforceAfterHoursLock: boolean;
  updatedByUid: string;
  updatedByEmail: string;
  updatedAt: string;
}

export interface SecurityIncidentRecord {
  id: number;
  incidentRef: string;
  severity: SecurityIncidentSeverity;
  category: SecurityIncidentCategory;
  status: SecurityIncidentStatus;
  targetUid: string;
  targetEmail: string;
  sourceIp: string;
  title: string;
  details: string;
  autoLocked: boolean;
  resolvedByUid: string;
  resolvedByEmail: string;
  resolutionNotes: string;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityCenterOverviewPayload {
  policy: SecurityPolicyConfig;
  incidents: SecurityIncidentRecord[];
  accounts: Profile[];
  readOnly: boolean;
  stats: {
    openIncidentsCount: number;
    investigatingCount: number;
    criticalOpenCount: number;
    resolvedCount: number;
    lockedAccountsCount: number;
    suspendedAccountsCount: number;
    activeEmployeesCount: number;
    suspiciousLast24hCount: number;
  };
}

export type NtwAgentId =
  | 'customer_support'
  | 'sales_orders'
  | 'inventory'
  | 'customer_reminder'
  | 'marketing'
  | 'financial_analysis'
  | 'ceo_assistant';

export interface NtwAgentMeta {
  id: NtwAgentId;
  name: string;
  shortLabel: string;
  roleTitle: string;
  description: string;
  allowedRoles: UserRole[];
  accessible: boolean;
  starterPrompts: string[];
}

export interface NtwNotificationDraft {
  kind: 'notification';
  title: string;
  body: string;
  category: NotificationCategoryType;
  severity: 'info' | 'success' | 'warning' | 'critical';
  targetAudience: NotificationAudienceType;
  targetPlatform: NotificationTargetPlatform;
  targetDepartment: DepartmentId;
  whatsappFollowUpText?: string;
}

export interface NtwChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  toolsUsed?: string[];
  actionDraft?: NtwNotificationDraft | null;
}

export interface NtwChatResponse {
  agentId: NtwAgentId;
  model: string;
  reply: string;
  toolsUsed: string[];
  actionDraft: NtwNotificationDraft | null;
  createdAt: string;
}

