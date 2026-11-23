import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { auth } from './firebase.ts';
import type {
  AuditLog,
  AuditLogScope,
  AuthorizedEmail,
  BusinessSettings,
  DashboardPayload,
  PlanningItem,
  ProductCategory,
  ProductVariant,
  ProductWithVariants,
  Profile,
  PushNotificationItem,
  PushSubscriptionSummary,
  SaleWithItems,
  StockMovementDetail,
  WebauthnCredentialSummary,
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
  fingerprintEnrolled: boolean;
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

export async function resetDashboardLockAsAdmin(
  newPassword: string
): Promise<{ reset: boolean; unlockToken: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/reset', {
    method: 'POST',
    headers,
    body: JSON.stringify({ newPassword }),
  });
  return handleResponse(res);
}

export async function requestDashboardLockReset(
  note?: string
): Promise<{ requested: boolean; message: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/request-reset', {
    method: 'POST',
    headers,
    body: JSON.stringify({ note: note || '' }),
  });
  return handleResponse(res);
}

export async function checkBiometricSupport(): Promise<{
  supported: boolean;
  platformAvailable: boolean;
  inIframe: boolean;
}> {
  const supported = browserSupportsWebAuthn();
  const inIframe =
    typeof window !== 'undefined' && window.self !== window.top;
  if (!supported) {
    return { supported: false, platformAvailable: false, inIframe };
  }
  try {
    const platformAvailable = await platformAuthenticatorIsAvailable();
    return { supported: true, platformAvailable, inIframe };
  } catch {
    return { supported: true, platformAvailable: false, inIframe };
  }
}

function formatWebAuthnBrowserError(err: any, fallback: string): Error & { isIframeBlocked?: boolean } {
  const name = String(err?.name || '');
  const msg = String(err?.message || '');
  if (
    name === 'SecurityError' ||
    /publickey-credentials|permissions policy|iframe|cross-origin/i.test(msg)
  ) {
    const wrapped = new Error(
      'Your browser restricts fingerprint prompts inside this embedded preview frame. Open the app link in a new browser tab or installed app to use Fingerprint Unlock.'
    ) as Error & { isIframeBlocked?: boolean };
    wrapped.isIframeBlocked = true;
    return wrapped;
  }
  if (name === 'NotAllowedError') {
    const isInIframe = typeof window !== 'undefined' && window.self !== window.top;
    if (isInIframe) {
      const wrapped = new Error(
        'Fingerprint prompt was cancelled or blocked by the embedded preview frame. Try opening the app in a dedicated browser tab.'
      ) as Error & { isIframeBlocked?: boolean };
      wrapped.isIframeBlocked = true;
      return wrapped;
    }
    return new Error('Fingerprint scan was cancelled or timed out. Please try again.');
  }
  if (name === 'InvalidStateError') {
    return new Error('This device fingerprint is already registered.');
  }
  return new Error(msg || fallback);
}

export async function fetchWebauthnCredentials(): Promise<{
  credentials: WebauthnCredentialSummary[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/dashboard-lock/webauthn/credentials', { headers });
  return handleResponse(res);
}

export async function registerFingerprintPasskey(deviceName?: string): Promise<{
  registered: boolean;
  credential: WebauthnCredentialSummary;
  unlockToken: string;
}> {
  const headers = await getBearerHeaders();
  const optsRes = await fetch('/api/dashboard-lock/webauthn/register/options', {
    method: 'POST',
    headers,
  });
  const { options } = await handleResponse<{ options: any }>(optsRes);

  let attestation: any;
  try {
    attestation = await startRegistration({ optionsJSON: options });
  } catch (err: any) {
    throw formatWebAuthnBrowserError(err, 'Unable to read fingerprint from this device.');
  }

  const verifyHeaders = await getBearerHeaders();
  const verifyRes = await fetch('/api/dashboard-lock/webauthn/register/verify', {
    method: 'POST',
    headers: verifyHeaders,
    body: JSON.stringify({
      response: attestation,
      deviceName: deviceName || 'Device Fingerprint',
    }),
  });
  return handleResponse(verifyRes);
}

export async function unlockWithFingerprint(): Promise<{
  unlocked: boolean;
  unlockToken: string;
}> {
  const headers = await getBearerHeaders();
  const optsRes = await fetch('/api/dashboard-lock/webauthn/auth/options', {
    method: 'POST',
    headers,
  });
  const { options } = await handleResponse<{ options: any }>(optsRes);

  let assertion: any;
  try {
    assertion = await startAuthentication({ optionsJSON: options });
  } catch (err: any) {
    throw formatWebAuthnBrowserError(err, 'Fingerprint verification cancelled.');
  }

  const verifyHeaders = await getBearerHeaders();
  const verifyRes = await fetch('/api/dashboard-lock/webauthn/auth/verify', {
    method: 'POST',
    headers: verifyHeaders,
    body: JSON.stringify({ response: assertion }),
  });
  return handleResponse(verifyRes);
}

export async function deleteWebauthnCredential(id: number): Promise<{ deleted: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/dashboard-lock/webauthn/credentials/${id}`, {
    method: 'DELETE',
    headers,
  });
  return handleResponse(res);
}

export async function saveBusinessSettings(
  payload: Omit<BusinessSettings, 'id' | 'ceoImageUrl' | 'updatedByUid' | 'updatedAt'>
): Promise<{ businessSettings: BusinessSettings }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/business-settings', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateCeoPicture(
  ceoImageUrl: string
): Promise<{ businessSettings: BusinessSettings }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/business-settings/ceo-image', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ ceoImageUrl }),
  });
  return handleResponse(res);
}

export async function deleteCeoPicture(): Promise<{ businessSettings: BusinessSettings }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/business-settings/ceo-image', {
    method: 'DELETE',
    headers,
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

export async function fetchAuditLogs(options?: {
  scope?: AuditLogScope;
  limit?: number;
}): Promise<{ auditLogs: AuditLog[]; readOnly?: boolean; scope?: AuditLogScope }> {
  const headers = await getBearerHeaders();
  const params = new URLSearchParams();
  if (options?.scope) params.set('scope', options.scope);
  if (options?.limit) params.set('limit', String(options.limit));
  const qs = params.toString();
  const res = await fetch(qs ? `/api/audit-logs?${qs}` : '/api/audit-logs', { headers });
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

export async function deletePlanningTrackerItem(
  itemId: number
): Promise<{ deleted: boolean; id: number; title: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/planning-tracker/${itemId}`, {
    method: 'DELETE',
    headers,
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
  imageUrl?: string;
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

export async function updateProductImage(
  productId: number,
  imageUrl: string
): Promise<{ product: { id: number; imageUrl: string; name: string } }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/products/${productId}/image`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ imageUrl }),
  });
  return handleResponse(res);
}

export async function deleteProductImage(
  productId: number
): Promise<{ deleted: boolean; product: { id: number; imageUrl: string; name: string } }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/products/${productId}/image`, {
    method: 'DELETE',
    headers,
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

export async function deleteProductVariant(
  variantId: number
): Promise<{ deleted: boolean; variantId: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/variants/${variantId}`, {
    method: 'DELETE',
    headers,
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

export async function deleteSaleReceipt(
  saleId: number
): Promise<{ deleted: boolean; receiptNumber: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/sales/${saleId}`, {
    method: 'DELETE',
    headers,
  });
  return handleResponse(res);
}

export async function fetchPushConfig(): Promise<{
  vapidPublicKey: string;
  subscriptions: PushSubscriptionSummary[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/push/config', { headers });
  return handleResponse(res);
}

export async function savePushSubscription(
  subscription: PushSubscriptionJSON,
  deviceLabel: string
): Promise<{ subscription: PushSubscriptionSummary }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({ subscription, deviceLabel }),
  });
  return handleResponse(res);
}

export async function updatePushPreferences(
  subscriptionId: number,
  prefs: {
    notifySales?: boolean;
    notifyLowStock?: boolean;
    notifySecurity?: boolean;
    notifyCustom?: boolean;
  }
): Promise<{ subscription: PushSubscriptionSummary }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/push/subscriptions/${subscriptionId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(prefs),
  });
  return handleResponse(res);
}

export async function deletePushDevice(subscriptionId: number): Promise<{ deleted: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/push/subscriptions/${subscriptionId}`, {
    method: 'DELETE',
    headers,
  });
  return handleResponse(res);
}

export async function unsubscribePushEndpoint(endpoint: string): Promise<{ unsubscribed: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({ endpoint }),
  });
  return handleResponse(res);
}

export async function fetchNotificationsFeed(limit = 50): Promise<{
  notifications: PushNotificationItem[];
  unreadCount: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/notifications?limit=${limit}`, { headers });
  return handleResponse(res);
}

export async function markNotificationRead(notificationId: number): Promise<{ read: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/notifications/${notificationId}/read`, {
    method: 'POST',
    headers,
  });
  return handleResponse(res);
}

export async function markAllNotificationsRead(): Promise<{ markedCount: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/read-all', {
    method: 'POST',
    headers,
  });
  return handleResponse(res);
}

export async function sendTestPushNotification(): Promise<{
  notification: PushNotificationItem;
  pushDelivered: number;
  pushFailed: number;
  sseDelivered: number;
  deviceCount: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/test', {
    method: 'POST',
    headers,
  });
  return handleResponse(res);
}

export async function sendPushBroadcast(payload: {
  title: string;
  body: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  targetAudience: 'all' | 'management' | 'owner';
  targetDepartment: string;
}): Promise<{ notification: PushNotificationItem; sseCount: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function getAuthTokenForStream(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No active session.');
  }
  return user.getIdToken();
}

export function formatZmw(amount: number, symbol = 'K'): string {
  return `${symbol} ${amount.toLocaleString('en-ZM', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
