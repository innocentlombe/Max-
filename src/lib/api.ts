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
  CustomerDetailPayload,
  CustomerNotificationConfigPayload,
  CustomerNotificationPreferences,
  CustomerRecord,
  DashboardPayload,
  EmployeeAssignableRole,
  ExpensePaymentMethod,
  ExpenseRecord,
  ExpensesPayload,
  LoyaltySummaryPayload,
  LoyaltyTransactionRecord,
  NotificationAudienceType,
  NotificationCategoryType,
  NotificationDashboardOverview,
  NotificationPlatform,
  NotificationTargetPlatform,
  NtwAgentId,
  NtwAgentMeta,
  NtwChatResponse,
  NtwNotificationDraft,
  OnlinePaymentMethod,
  OnlinePaymentStatus,
  OperatingScheduleStatus,
  OrderDeliveryStatus,
  OrdersDeliveryDashboardPayload,
  PaymentGatewayStatus,
  PaymentsDashboardPayload,
  PlanningItem,
  ProductCategory,
  ProductVariant,
  ProductWithVariants,
  Profile,
  PublicOnlineOrderPayload,
  PushNotificationItem,
  PushSubscriptionSummary,
  ReportPeriod,
  ReportSummaryPayload,
  ReturnRecord,
  ReturnsPayload,
  ReturnType,
  SaleWithItems,
  SecurityCenterOverviewPayload,
  SecurityIncidentRecord,
  SecurityIncidentStatus,
  SecurityPolicyConfig,
  StaffOnlineOrderSummary,
  StockMovementDetail,
  StorefrontCatalogPayload,
  SupplierPurchaseRecord,
  SupplierRecord,
  SuppliersPayload,
  SystemUpdateRecord,
  SystemUpdatesStatusPayload,
  WebauthnCredentialSummary,
  WhatsAppOrderRequest,
  WhatsAppOrderResponse,
} from '../types.ts';

// Kept strictly in JS memory (never persisted to localStorage/sessionStorage)
let dashboardUnlockToken: string | null = null;
let adminSessionToken: string | null = null;

export function setDashboardUnlockToken(token: string | null): void {
  dashboardUnlockToken = token;
}

export function getDashboardUnlockToken(): string | null {
  return dashboardUnlockToken;
}

export function setAdminSessionToken(token: string | null): void {
  adminSessionToken = token;
}

export function getAdminSessionToken(): string | null {
  return adminSessionToken;
}

async function getBearerToken(): Promise<string> {
  if (adminSessionToken) {
    return adminSessionToken;
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No active session. Please sign in.');
  }
  return user.getIdToken();
}

async function getBearerHeaders(): Promise<HeadersInit> {
  const token = await getBearerToken();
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
      systemLockedBySchedule?: boolean;
      operatingSchedule?: OperatingScheduleStatus;
      needsClaim?: boolean;
    };
    err.status = res.status;
    err.accountStatus = data.status;
    err.systemLockedBySchedule = Boolean(data.systemLockedBySchedule);
    err.operatingSchedule = data.operatingSchedule;
    err.needsClaim = Boolean(data.needsClaim);
    throw err;
  }
  return data as T;
}

export interface AdminAuthResult {
  adminSessionToken: string;
  ownerUnlockToken?: string;
  profile: Profile;
}

export async function fetchAdminAuthStatus(): Promise<{
  passwordConfigured: boolean;
  envManaged: boolean;
}> {
  const res = await fetch('/api/auth/admin-status');
  return handleResponse(res);
}

export async function claimAdminPassword(
  email: string,
  password: string
): Promise<AdminAuthResult> {
  const res = await fetch('/api/auth/admin-claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse(res);
}

export async function loginAdminWithPassword(
  email: string,
  password: string
): Promise<AdminAuthResult> {
  const res = await fetch('/api/auth/admin-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return handleResponse(res);
}

export async function fetchPublicOperatingSchedule(): Promise<OperatingScheduleStatus> {
  const res = await fetch('/api/system/schedule');
  return handleResponse(res);
}

export async function fetchSession(): Promise<{
  profile: Profile;
  isOwner: boolean;
  ownerUnlockToken?: string;
  operatingSchedule?: OperatingScheduleStatus;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/auth/session', { headers });
  return handleResponse(res);
}

export async function fetchOwnProfile(): Promise<{
  profile: Profile;
  isOwner: boolean;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/profiles/me', { headers });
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
  payload: Omit<
    BusinessSettings,
    | 'id'
    | 'ceoImageUrl'
    | 'updatedByUid'
    | 'updatedAt'
    | 'operatingLockEnabled'
    | 'operatingOpenTime'
    | 'operatingCloseTime'
    | 'operatingTimezone'
  >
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
  assignedRole: EmployeeAssignableRole;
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
  payload: {
    role: EmployeeAssignableRole;
    status: 'active' | 'locked' | 'suspended';
  }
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

// --- Security Center (Account Lockout, Policies, Incidents) ---
export async function fetchSecurityCenterOverview(): Promise<SecurityCenterOverviewPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/security/overview', { headers });
  return handleResponse(res);
}

export async function saveSecurityPolicies(
  payload: Partial<
    Pick<
      SecurityPolicyConfig,
      | 'autoLockEnabled'
      | 'maxFailedAttempts'
      | 'lockoutDurationMinutes'
      | 'unlockSessionMinutes'
      | 'minPasscodeLength'
      | 'requireFingerprintForManagers'
      | 'lockOnPrivilegeEscalation'
      | 'alertOnSuspiciousActivity'
      | 'enforceAfterHoursLock'
    >
  >
): Promise<{ policy: SecurityPolicyConfig }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/security/policies', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function lockEmployeeAccount(
  profileId: number,
  payload: { reason?: string; durationMinutes?: number | null }
): Promise<{ account: Profile }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/security/accounts/${profileId}/lock`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function unlockEmployeeAccount(
  profileId: number,
  notes?: string
): Promise<{ account: Profile }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/security/accounts/${profileId}/unlock`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ notes: notes || '' }),
  });
  return handleResponse(res);
}

export async function updateSecurityIncident(
  incidentId: number,
  payload: { status: SecurityIncidentStatus; resolutionNotes?: string }
): Promise<{ incident: SecurityIncidentRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/security/incidents/${incidentId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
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
  subscription: PushSubscriptionJSON | null,
  deviceLabel: string,
  options?: {
    platform?: NotificationPlatform;
    nativeToken?: string;
    permissionStatus?: NotificationPermission | 'unsupported';
  }
): Promise<{ subscription: PushSubscriptionSummary }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      subscription,
      deviceLabel,
      platform: options?.platform,
      nativeToken: options?.nativeToken,
      permissionStatus: options?.permissionStatus || 'granted',
    }),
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

export async function fetchNotificationsFeed(limit = 60): Promise<{
  notifications: PushNotificationItem[];
  unreadCount: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/notifications?limit=${limit}`, { headers });
  return handleResponse(res);
}

export async function fetchNotificationDashboardOverview(): Promise<NotificationDashboardOverview> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/overview', { headers });
  return handleResponse(res);
}

export async function deleteNotificationSubscriber(
  subscriberId: number
): Promise<{ deleted: boolean; deviceLabel: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/notifications/subscribers/${subscriberId}`, {
    method: 'DELETE',
    headers,
  });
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

export async function sendCustomerTestNotification(
  targetPlatform: NotificationTargetPlatform = 'all'
): Promise<{
  notification: PushNotificationItem;
  pushDelivered: number;
  pushFailed: number;
  sseDelivered: number;
  customerDeviceCount: number;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/test-customers', {
    method: 'POST',
    headers,
    body: JSON.stringify({ targetPlatform }),
  });
  return handleResponse(res);
}

export async function sendPushBroadcast(payload: {
  title: string;
  body: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  targetAudience: NotificationAudienceType;
  targetPlatform?: NotificationTargetPlatform;
  category?: NotificationCategoryType;
  targetDepartment: string;
}): Promise<{ notification: PushNotificationItem; sseCount: number; eligibleDevices?: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/notifications/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function getAuthTokenForStream(): Promise<string> {
  return getBearerToken();
}

// --- Customer Website & Android App Notification API ---
export async function fetchCustomerNotificationConfig(
  customerKey: string
): Promise<CustomerNotificationConfigPayload> {
  const res = await fetch(
    `/api/storefront/notifications/config?customerKey=${encodeURIComponent(customerKey)}`
  );
  return handleResponse(res);
}

export async function subscribeCustomerNotifications(payload: {
  customerKey: string;
  permissionStatus: 'granted';
  platform: NotificationPlatform;
  customerName?: string;
  deviceLabel: string;
  nativeToken?: string;
  subscription?: PushSubscriptionJSON | null;
  notifyOrders: boolean;
  notifyPromotions: boolean;
  notifyNewArrivals: boolean;
}): Promise<{ subscribed: boolean; subscription: PushSubscriptionSummary }> {
  const endpoint =
    payload.platform === 'android_app'
      ? '/api/android/notifications/register'
      : '/api/storefront/notifications/subscribe';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateCustomerNotificationPreferences(
  customerKey: string,
  prefs: Partial<CustomerNotificationPreferences> & { customerName?: string }
): Promise<{ subscription: PushSubscriptionSummary }> {
  const res = await fetch('/api/storefront/notifications/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerKey, ...prefs }),
  });
  return handleResponse(res);
}

export async function unsubscribeCustomerNotifications(
  customerKey: string
): Promise<{ unsubscribed: boolean; removed: number }> {
  const res = await fetch('/api/storefront/notifications/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerKey }),
  });
  return handleResponse(res);
}

export async function fetchCustomerNotificationsFeed(
  customerKey: string,
  platform: NotificationPlatform
): Promise<{ notifications: PushNotificationItem[]; unreadCount: number }> {
  const res = await fetch(
    `/api/storefront/notifications?customerKey=${encodeURIComponent(customerKey)}&platform=${encodeURIComponent(platform)}`
  );
  return handleResponse(res);
}

export async function markCustomerNotificationRead(
  notificationId: number,
  customerKey: string
): Promise<{ read: boolean }> {
  const res = await fetch(`/api/storefront/notifications/${notificationId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerKey }),
  });
  return handleResponse(res);
}

export async function markAllCustomerNotificationsRead(
  customerKey: string,
  platform: NotificationPlatform
): Promise<{ markedCount: number }> {
  const res = await fetch('/api/storefront/notifications/read-all', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerKey, platform }),
  });
  return handleResponse(res);
}

export async function fetchStorefrontCatalog(): Promise<StorefrontCatalogPayload> {
  const res = await fetch('/api/storefront/catalog');
  return handleResponse(res);
}

export async function fetchStorefrontPaymentCapabilities(): Promise<PaymentGatewayStatus> {
  const res = await fetch('/api/storefront/payment-capabilities');
  return handleResponse(res);
}

export async function submitWhatsAppOrder(
  payload: WhatsAppOrderRequest
): Promise<WhatsAppOrderResponse> {
  const res = await fetch('/api/storefront/whatsapp-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchPublicOnlineOrder(
  orderRef: string,
  token: string,
  transactionId?: string
): Promise<{ order: PublicOnlineOrderPayload }> {
  const params = new URLSearchParams({ token });
  if (transactionId) {
    params.set('transaction_id', transactionId);
  }
  const res = await fetch(
    `/api/storefront/orders/${encodeURIComponent(orderRef)}?${params.toString()}`
  );
  return handleResponse(res);
}

export async function initiatePublicOnlinePayment(
  orderRef: string,
  payload: {
    token: string;
    paymentMethod: OnlinePaymentMethod;
    mobileNumber?: string;
    cardLast4?: string;
    cardHolderName?: string;
  }
): Promise<{ order: PublicOnlineOrderPayload }> {
  const res = await fetch(`/api/storefront/orders/${encodeURIComponent(orderRef)}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchOnlineOrders(
  limit = 40
): Promise<{ orders: StaffOnlineOrderSummary[] }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/online-orders?limit=${limit}`, { headers });
  return handleResponse(res);
}

export async function fetchPaymentsDashboard(): Promise<PaymentsDashboardPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/payments/overview', { headers });
  return handleResponse(res);
}

export async function fetchOrdersDeliveryDashboard(): Promise<OrdersDeliveryDashboardPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/orders-delivery', { headers });
  return handleResponse(res);
}

export async function updateOrderDelivery(
  orderRef: string,
  payload: {
    deliveryStatus: OrderDeliveryStatus;
    courierName?: string;
    trackingNumber?: string;
    deliveryNotes?: string;
  }
): Promise<{ order: StaffOnlineOrderSummary }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/orders-delivery/${encodeURIComponent(orderRef)}/status`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function verifyStaffOnlinePayment(
  orderRef: string,
  manualConfirm = false
): Promise<{
  verified: boolean;
  status: OnlinePaymentStatus;
  message: string;
  canManualConfirm?: boolean;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/payments/verify/${encodeURIComponent(orderRef)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ manualConfirm }),
  });
  return handleResponse(res);
}

export async function fetchSystemUpdates(): Promise<SystemUpdatesStatusPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/system/updates', { headers });
  return handleResponse(res);
}

export async function publishSystemUpdateRecord(payload: {
  versionTag: string;
  title: string;
  releaseNotes: string;
  isMandatory: boolean;
}): Promise<{ release: SystemUpdateRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/system/updates/publish', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// --- Customers ---
export async function fetchCustomersList(): Promise<{ customers: CustomerRecord[] }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/customers', { headers });
  return handleResponse(res);
}

export async function createCustomerRecord(payload: {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  initialPoints?: number;
}): Promise<{ customer: CustomerRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/customers', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function updateCustomerRecord(
  customerId: number,
  payload: {
    fullName: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }
): Promise<{ customer: CustomerRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/customers/${customerId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function fetchCustomerHistory(customerId: number): Promise<CustomerDetailPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/customers/${customerId}/history`, { headers });
  return handleResponse(res);
}

// --- Suppliers ---
export async function fetchSuppliersData(): Promise<SuppliersPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/suppliers', { headers });
  return handleResponse(res);
}

export async function createSupplierProfile(payload: {
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  category: string;
  paymentTerms: string;
  notes: string;
}): Promise<{ supplier: SupplierRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/suppliers', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function createSupplierPurchaseOrder(payload: {
  supplierId: number;
  purchaseRef: string;
  itemSummary: string;
  amountZmw: number;
  paidZmw: number;
  purchaseDate: string;
}): Promise<{ purchase: SupplierPurchaseRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/suppliers/purchases', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function recordSupplierPurchasePayment(
  purchaseId: number,
  paymentAmountZmw: number
): Promise<{ purchase: SupplierPurchaseRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/suppliers/purchases/${purchaseId}/pay`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ paymentAmountZmw }),
  });
  return handleResponse(res);
}

// --- Expenses ---
export async function fetchExpensesData(): Promise<ExpensesPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/expenses', { headers });
  return handleResponse(res);
}

export async function createExpenseRecord(payload: {
  category: string;
  vendor: string;
  description: string;
  receiptRef: string;
  paymentMethod: ExpensePaymentMethod;
  amountZmw: number;
  expenseDate: string;
}): Promise<{ expense: ExpenseRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/expenses', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function deleteExpenseRecord(expenseId: number): Promise<{ deleted: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/expenses/${expenseId}`, {
    method: 'DELETE',
    headers,
  });
  return handleResponse(res);
}

// --- Loyalty ---
export async function fetchLoyaltySummary(): Promise<LoyaltySummaryPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/loyalty', { headers });
  return handleResponse(res);
}

export async function submitLoyaltyPointsTx(payload: {
  customerId: number;
  txType: 'earn' | 'redeem' | 'adjust';
  points: number;
  amountZmw?: number;
  reference?: string;
  notes?: string;
}): Promise<{ customer: CustomerRecord; transaction: LoyaltyTransactionRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/loyalty/transactions', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// --- Returns ---
export async function fetchReturnsData(): Promise<ReturnsPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/returns', { headers });
  return handleResponse(res);
}

export async function lookupReturnSaleReceipt(
  receiptNumber: string
): Promise<{ sale: SaleWithItems }> {
  const headers = await getBearerHeaders();
  const res = await fetch(
    `/api/returns/lookup?receipt=${encodeURIComponent(receiptNumber.trim())}`,
    { headers }
  );
  return handleResponse(res);
}

export async function submitReturnRecord(payload: {
  saleId?: number | null;
  receiptNumber?: string;
  customerName: string;
  customerPhone: string;
  returnType: ReturnType;
  productId?: number | null;
  variantId?: number | null;
  itemSummary: string;
  quantity: number;
  refundAmountZmw: number;
  restockItem: boolean;
  reason: string;
  exchangeNotes?: string;
}): Promise<{ returnRecord: ReturnRecord }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/returns', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

// --- Reports ---
export async function fetchBusinessReport(
  period: ReportPeriod
): Promise<ReportSummaryPayload> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/reports/summary?period=${encodeURIComponent(period)}`, {
    headers,
  });
  return handleResponse(res);
}

// --- NTW AI Chat Assistant ---
export async function fetchNtwAgents(): Promise<{ model: string; agents: NtwAgentMeta[] }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/agents', { headers });
  return handleResponse(res);
}

export async function sendNtwAgentChat(payload: {
  agentId: NtwAgentId;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  extraContext?: string;
}): Promise<NtwChatResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return handleResponse(res);
}

export async function executeNtwNotificationDraft(
  draft: NtwNotificationDraft
): Promise<{ notification: PushNotificationItem; sseCount: number; eligibleDevices?: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/execute-notification-draft', {
    method: 'POST',
    headers,
    body: JSON.stringify(draft),
  });
  return handleResponse(res);
}

export async function sendStorefrontSupportChat(payload: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<{ model: string; reply: string; toolsUsed: string[]; createdAt: string }> {
  const res = await fetch('/api/storefront/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
