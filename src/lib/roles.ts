import type { DepartmentId, EmployeeAssignableRole, UserRole } from '../types.ts';

export interface RoleDefinition {
  role: UserRole;
  label: string;
  accessSummary: string;
  description: string;
  isReadOnly?: boolean;
}

export const EMPLOYEE_ROLE_MATRIX: RoleDefinition[] = [
  {
    role: 'owner',
    label: 'CEO',
    accessSummary: 'Full system control',
    description:
      'Complete authority across POS, finance, inventory, employee accounts, security policies, incidents, and system settings.',
  },
  {
    role: 'manager',
    label: 'General Manager',
    accessSummary: 'Business operations',
    description:
      'Oversees daily operations across POS, inventory, orders, CRM, suppliers, accounting, reports, and customer notifications.',
  },
  {
    role: 'accountant',
    label: 'Accountant',
    accessSummary: 'Financial records',
    description:
      'Manages accounting ledger, operating expenses, supplier settlements, payments reconciliation, and financial reports.',
  },
  {
    role: 'cashier',
    label: 'Salesperson',
    accessSummary: 'POS and customer orders',
    description:
      'Operates POS terminal, processes walk-in & customer orders, looks up CRM profiles, and logs customer returns.',
  },
  {
    role: 'stock_controller',
    label: 'Storekeeper',
    accessSummary: 'Inventory',
    description:
      'Manages product catalog, barcode/QR stock scanning, stock counts, supplier receiving, order packing, and restocks.',
  },
  {
    role: 'customer_support',
    label: 'Customer Support',
    accessSummary: 'Customer communication',
    description:
      'Handles customer reviews & feedback, customer notifications, CRM records, loyalty points, order follow-ups, and returns.',
  },
  {
    role: 'auditor',
    label: 'Auditor',
    accessSummary: 'Read-only reports',
    description:
      'Read-only inspection of executive KPIs, financial reports, payment/accounting ledgers, audit logs, and security incidents.',
    isReadOnly: true,
  },
];

export const ASSIGNABLE_EMPLOYEE_ROLES: Array<{
  value: EmployeeAssignableRole;
  label: string;
  accessSummary: string;
}> = [
  { value: 'manager', label: 'General Manager', accessSummary: 'Business operations' },
  { value: 'accountant', label: 'Accountant', accessSummary: 'Financial records' },
  { value: 'cashier', label: 'Salesperson', accessSummary: 'POS and customer orders' },
  { value: 'stock_controller', label: 'Storekeeper', accessSummary: 'Inventory' },
  { value: 'customer_support', label: 'Customer Support', accessSummary: 'Customer communication' },
  { value: 'auditor', label: 'Auditor', accessSummary: 'Read-only reports' },
  { value: 'customer', label: 'Storefront Customer', accessSummary: 'Online store account' },
];

export function normalizeRole(role?: string | null): UserRole {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'owner' || r === 'ceo') return 'owner';
  if (r === 'manager' || r === 'general_manager') return 'manager';
  if (r === 'accountant') return 'accountant';
  if (r === 'cashier' || r === 'salesperson') return 'cashier';
  if (r === 'stock_controller' || r === 'storekeeper') return 'stock_controller';
  if (r === 'customer_support') return 'customer_support';
  if (r === 'auditor' || r === 'viewer') return 'auditor';
  if (r === 'customer') return 'customer';
  return 'auditor';
}

export function isAuditorRole(role?: string | null): boolean {
  const r = String(role || '').trim().toLowerCase();
  return r === 'auditor' || r === 'viewer';
}

export function getRoleDisplayLabel(role?: string | null): string {
  const norm = normalizeRole(role);
  const found = EMPLOYEE_ROLE_MATRIX.find((item) => item.role === norm);
  if (found) return found.label;
  if (norm === 'customer') return 'Customer';
  return norm.replace(/_/g, ' ');
}

export function getRoleAccessSummary(role?: string | null): string {
  const norm = normalizeRole(role);
  const found = EMPLOYEE_ROLE_MATRIX.find((item) => item.role === norm);
  if (found) return found.accessSummary;
  if (norm === 'customer') return 'Online storefront';
  return 'Restricted access';
}

export function getAllowedDepartmentsForRole(role?: string | null): DepartmentId[] {
  const norm = normalizeRole(role);
  switch (norm) {
    case 'owner':
      return [
        'overview',
        'ai-assistant',
        'pos',
        'inventory',
        'crm',
        'suppliers',
        'accounting',
        'store',
        'payments',
        'orders',
        'employees',
        'reports',
        'notifications',
        'security',
        'settings',
        'loyalty',
        'returns',
        'feedback',
        'audit-log',
        'system-updates',
      ];
    case 'manager':
      return [
        'overview',
        'ai-assistant',
        'pos',
        'inventory',
        'crm',
        'suppliers',
        'accounting',
        'store',
        'payments',
        'orders',
        'employees',
        'reports',
        'notifications',
        'loyalty',
        'returns',
        'feedback',
      ];
    case 'accountant':
      return [
        'overview',
        'ai-assistant',
        'accounting',
        'payments',
        'suppliers',
        'reports',
        'employees',
      ];
    case 'cashier':
      return ['pos', 'orders', 'crm', 'returns', 'ai-assistant', 'employees'];
    case 'stock_controller':
      return [
        'overview',
        'ai-assistant',
        'inventory',
        'suppliers',
        'orders',
        'returns',
        'employees',
        'notifications',
      ];
    case 'customer_support':
      return [
        'overview',
        'ai-assistant',
        'notifications',
        'crm',
        'orders',
        'loyalty',
        'returns',
        'employees',
      ];
    case 'auditor':
    case 'viewer':
      return [
        'overview',
        'reports',
        'audit-log',
        'security',
        'accounting',
        'payments',
        'employees',
      ];
    default:
      return ['overview'];
  }
}

export function getDefaultDepartmentForRole(role?: string | null): DepartmentId {
  const norm = normalizeRole(role);
  if (norm === 'cashier') return 'pos';
  if (norm === 'stock_controller') return 'inventory';
  if (norm === 'accountant') return 'accounting';
  if (norm === 'customer_support') return 'notifications';
  if (norm === 'auditor' || norm === 'viewer') return 'reports';
  return 'overview';
}
