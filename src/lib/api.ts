import { auth } from './firebase.ts';
import type {
  AuditLog,
  AuthorizedEmail,
  BusinessSettings,
  DashboardPayload,
  PlanningItem,
  ProductCategory,
  ProductVariant,
  ProductWithVariants,
  Profile,
  SaleWithItems,
  StockMovementDetail,
} from '../types.ts';

// Kept strictly in JS memory (never persisted to localStorage/sessionStorage)
let dashboardUnlockToken: string | null = null;

export function setDashboardUnlockToken(token: string | null): void {
  dashboardUnlockToken = token;
}

export function getDashboardUnlockToken(): string | null {
  return dashboardUnlockToken;
}

async function getBearerHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No active session. Please sign in.');
  }
  const token = await user.getIdToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (dashboardUnlockToken) {
    headers['X-Dashboard-Unlock'] = dashboardUnlockToken;
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      accountStatus?: string;
    };
    err.status = res.status;
    err.accountStatus = data.status;
    throw err;
  }
  return data as T;
}

export async function fetchSession(): Promise<{ profile: Profile; isOwner: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/auth/session', { headers });
  return handleResponse(res);
}

export async function fetchDashboard(): Promise<DashboardPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard', { headers });
  return handleResponse(res);
}

export async function fetchDashboardLockStatus(): Promise<{
  configured: boolean;
  envManaged: boolean;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/status', { headers });
  return handleResponse(res);
}

export async function setupDashboardLock(
  password: string
): Promise<{ configured: boolean; unlockToken: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/setup', {
    method: 'POST',
    headers,
    body: JSON.stringify({ password }),
  });
  return handleResponse(res);
}

export async function verifyDashboardLock(
  password: string
): Promise<{ unlocked: boolean; unlockToken: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ password }),
  });
  return handleResponse(res);
}

export async function changeDashboardLock(
  currentPassword: string,
  newPassword: string
): Promise<{ updated: boolean; unlockToken: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/change', {
    method: 'POST',
    headers,
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  return handleResponse(res);
}

export async function saveBusinessSettings(
  payload: Omit<BusinessSettings, 'id' | 'updatedByUid' | 'updatedAt'>
): Promise<{ businessSettings: BusinessSettings }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/business-settings', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchTeamAccess(): Promise<{
  profiles: Profile[];
  authorizedEmails: AuthorizedEmail[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/access', { headers });
  return handleResponse(res);
}

export async function authorizeTeamEmail(payload: {
  email: string;
  displayName: string;
  assignedRole: 'manager' | 'cashier' | 'viewer';
  notes: string;
}): Promise<{ authorizedEmail: AuthorizedEmail }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/access/authorize', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateTeamProfile(
  profileId: number,
  payload: { role: 'manager' | 'cashier' | 'viewer'; status: 'active' | 'suspended' }
): Promise<{ profile: Profile }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/access/profiles/${profileId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deleteAuthorizedEmail(id: number): Promise<{ deleted: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/access/authorized/${id}`, {
    method: 'DELETE',
    headers,
  });
  return handleResponse(res);
}

export async function fetchAuditLogs(): Promise<{ auditLogs: AuditLog[] }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/audit-logs', { headers });
  return handleResponse(res);
}

export async function togglePlanningTrackerItem(
  itemId: number,
  isCompleted: boolean
): Promise<{ planningItem: PlanningItem }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/planning-tracker/${itemId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ isCompleted }),
  });
  return handleResponse(res);
}

export async function addPlanningTrackerItem(payload: {
  title: string;
  subtitle: string;
  department: string;
}): Promise<{ planningItem: PlanningItem }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/planning-tracker', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchProducts(): Promise<{
  products: ProductWithVariants[];
  movements: StockMovementDetail[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/products', { headers });
  return handleResponse(res);
}

export async function createProduct(payload: {
  sku: string;
  name: string;
  category: ProductCategory;
  costPriceZmw: number;
  sellingPriceZmw: number;
  description: string;
  variants: Array<{
    size: string;
    colour: string;
    stockQty: number;
    reorderLevel: number;
  }>;
}): Promise<{ product: ProductWithVariants }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/products', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deleteProduct(productId: number): Promise<{
  deleted: boolean;
  archived: boolean;
  productName: string;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/products/${productId}`, {
    method: 'DELETE',
    headers,
  });
  return handleResponse(res);
}

export async function addProductVariant(
  productId: number,
  payload: { size: string; colour: string; stockQty: number; reorderLevel: number }
): Promise<{ variant: ProductVariant }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/products/${productId}/variants`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function adjustVariantStock(
  variantId: number,
  payload: { deltaQty: number; reason: 'restock' | 'adjustment'; reference?: string }
): Promise<{ variant: ProductVariant }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/variants/${variantId}/stock`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchSales(): Promise<{ sales: SaleWithItems[] }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/sales', { headers });
  return handleResponse(res);
}

export async function createSale(payload: {
  customerName: string;
  customerPhone: string;
  paymentMethod: 'cash' | 'airtel_money' | 'mtn_momo' | 'card';
  discountZmw: number;
  amountTenderedZmw: number;
  items: Array<{ variantId: number; quantity: number }>;
}): Promise<{ sale: SaleWithItems }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/sales', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export function formatZmw(amount: number, symbol = 'K'): string {
  return `${symbol} ${amount.toLocaleString('en-ZM', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
