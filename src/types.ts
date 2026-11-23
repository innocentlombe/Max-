export type UserRole = 'owner' | 'manager' | 'cashier' | 'viewer';
export type AccountStatus = 'active' | 'pending' | 'suspended';

export interface Profile {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  departmentAccess: string;
  status: AccountStatus;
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
  updatedByUid: string | null;
  updatedAt: string;
}

export interface AuthorizedEmail {
  id: number;
  email: string;
  displayName: string;
  assignedRole: 'manager' | 'cashier' | 'viewer';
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

export type ProductCategory = 'clothes' | 'shoes' | 'bags';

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
  };
  auditLogs: AuditLog[];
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

export interface PushSubscriptionSummary {
  id: number;
  endpoint: string;
  deviceLabel: string;
  notifySales: boolean;
  notifyLowStock: boolean;
  notifySecurity: boolean;
  notifyCustom: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PushNotificationItem {
  id: number;
  category: 'sale' | 'low_stock' | 'security' | 'announcement';
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  body: string;
  targetDepartment: string;
  targetAudience: 'all' | 'management' | 'owner';
  actorUid: string;
  actorEmail: string;
  createdAt: string;
  isRead: boolean;
}

export type DepartmentId =
  | 'overview'
  | 'pos'
  | 'inventory'
  | 'crm'
  | 'accounting'
  | 'payments'
  | 'store'
  | 'suppliers'
  | 'employees'
  | 'reports'
  | 'notifications'
  | 'audit-log'
  | 'settings';
