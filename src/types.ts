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
  };
  auditLogs: AuditLog[];
  cachedAt?: string;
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
  | 'settings';
