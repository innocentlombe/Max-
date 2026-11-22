import { auth } from './firebase.ts';
import type {
  AuditLog,
  AuthorizedEmail,
  BusinessSettings,
  DashboardPayload,
  PlanningItem,
  Profile,
} from '../types.ts';

async function getBearerHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('No active session. Please sign in.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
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

export function formatZmw(amount: number, symbol = 'K'): string {
  return `${symbol} ${amount.toLocaleString('en-ZM', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
