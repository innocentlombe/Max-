import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { BusinessSettings, DepartmentId } from '../types.ts';
import { formatZmw } from '../lib/api.ts';

interface DepartmentModuleViewProps {
  department: Exclude<
    DepartmentId,
    'overview' | 'pos' | 'inventory' | 'settings' | 'employees' | 'notifications' | 'audit-log'
  >;
  settings: BusinessSettings;
  onBack: () => void;
}

interface DepartmentBlueprint {
  stageLabel: string;
  moduleName: string;
  dashboardFunction: string;
  description: string;
  plannedEntities: string[];
  roleAccess: string;
  zmwRule: string;
  offlinePlan: string;
}

const BLUEPRINTS: Record<
  Exclude<
    DepartmentId,
    'overview' | 'pos' | 'inventory' | 'settings' | 'employees' | 'notifications' | 'audit-log'
  >,
  DepartmentBlueprint
> = {
  crm: {
    stageLabel: 'Stage 5 · Scheduled',
    moduleName: 'CRM',
    dashboardFunction: 'Customer information',
    description:
      'Client directory tracking contact details, bespoke garment measurements, purchase history, store credit in ZMW, and VIP customer communication.',
    plannedEntities: [
      'customers (name, phone, email, loyalty_tier)',
      'client_measurements (chest, waist, sleeve, inseam)',
      'customer_notes & order_history',
    ],
    roleAccess: 'Owner, Manager & Cashier: Client lookup and order linking',
    zmwRule: 'Lifetime spend and credit balances tracked strictly in ZMW (K).',
    offlinePlan: 'Recent client profiles cached for showroom consultations.',
  },
  accounting: {
    stageLabel: 'Stage 6 · Scheduled',
    moduleName: 'Accounting',
    dashboardFunction: 'Income and expenses',
    description:
      'Structured cashbook, operating expenses, gross margin tracking, and ZMW income and expenditure statements.',
    plannedEntities: [
      'ledger_entries (type, category, amount_zmw)',
      'expenses (vendor, receipt_ref, approved_by_uid)',
      'closing_periods (month, revenue_zmw, net_margin_zmw)',
    ],
    roleAccess: 'Owner: Full financial control · Manager: Expense submission only',
    zmwRule: 'Every ledger entry anchored to ZMW (K) and fiscal year start month.',
    offlinePlan: 'Strict server-authoritative posting; read-only cached financial summaries.',
  },
  payments: {
    stageLabel: 'Stage 6 · Scheduled',
    moduleName: 'Payments',
    dashboardFunction: 'Payment tracking',
    description:
      'Unified payment reconciliation across cash, Airtel Money, MTN MoMo, card terminals, and online checkout callbacks with settlement verification.',
    plannedEntities: [
      'payment_transactions (method, reference_id, amount_zmw, status)',
      'mobile_money_settlements (provider, batch_ref, reconciled_at)',
      'refund_records (original_tx_id, approved_by_uid, amount_zmw)',
    ],
    roleAccess: 'Owner: Full reconciliation & refunds · Manager & Cashier: Payment logging',
    zmwRule: 'All tender types and settlement fees reconciled in ZMW (K).',
    offlinePlan: 'Cash receipts queued offline; digital payment webhooks verified online.',
  },
  store: {
    stageLabel: 'Stage 7 · Scheduled',
    moduleName: 'Online store',
    dashboardFunction: 'Products and orders',
    description:
      'Direct-to-consumer InnoWear storefront drawing live size and colour availability from central inventory with online order fulfillment tracking.',
    plannedEntities: [
      'web_catalog_listings (visibility, featured_order)',
      'online_orders (fulfillment_status, delivery_zone, total_zmw)',
      'order_tracking_events (packed, dispatched, delivered)',
    ],
    roleAccess: 'Owner & Manager: Catalog publishing & order fulfillment',
    zmwRule: 'Unified ZMW (K) storefront pricing synced with in-store POS.',
    offlinePlan: 'Cloud-only order placement with real-time inventory reservation.',
  },
  suppliers: {
    stageLabel: 'Stage 7 · Scheduled',
    moduleName: 'Suppliers',
    dashboardFunction: 'Supplier records',
    description:
      'Vendor directory, fabric and garment purchasing orders, supplier lead times, and ZMW payable balance tracking.',
    plannedEntities: [
      'suppliers (name, contact_phone, payment_terms)',
      'purchase_orders (po_number, total_zmw, delivery_status)',
      'supplier_invoices (invoice_ref, due_date, paid_zmw)',
    ],
    roleAccess: 'Owner: Full purchasing & payables · Manager: Receiving stock deliveries',
    zmwRule: 'All supplier purchase orders and invoices denominated in ZMW (K).',
    offlinePlan: 'Read-only supplier directory cached; PO approvals require online sync.',
  },
  reports: {
    stageLabel: 'Stage 8 · Scheduled',
    moduleName: 'Reports',
    dashboardFunction: 'Business performance',
    description:
      'Cross-department executive analytics, gross margin reporting, top-performing collections, branch comparisons, and exportable ZMW summaries.',
    plannedEntities: [
      'daily_close_snapshots (sales_zmw, cogs_zmw, gross_margin)',
      'department_kpis (period, revenue_zmw, margin_zmw)',
      'sync_outbox (device_id, idempotency_key, sync_state)',
    ],
    roleAccess: 'Owner: Full executive analytics · Manager: Operational reports',
    zmwRule: 'Multi-period ZMW (K) revenue, cost, and margin exports.',
    offlinePlan: 'Cached executive snapshots paired with Stage 8 offline sync.',
  },
};

export const DepartmentModuleView: React.FC<DepartmentModuleViewProps> = ({
  department,
  settings,
  onBack,
}) => {
  const bp = BLUEPRINTS[department];

  return (
    <div className="space-y-6 max-w-4xl">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Overview
      </button>

      <section className="border border-zinc-800 bg-[#111114] p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span className="font-medium text-[#D4AF37]">{bp.stageLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{bp.dashboardFunction}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            {settings.currencyCode} ({settings.currencySymbol})
          </span>
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-zinc-50">
          {bp.moduleName} — {bp.dashboardFunction}
        </h1>
        <p className="text-sm text-zinc-300 leading-relaxed max-w-2xl">
          {bp.description}
        </p>

        <div className="border-t border-zinc-800/80 pt-5 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
          <div>
            <p className="text-zinc-500">Current Ledger Balance</p>
            <p className="mt-1 font-mono-tabular text-base font-semibold text-zinc-200">
              {formatZmw(0, settings.currencySymbol)}
            </p>
            <p className="mt-1 text-zinc-500">Awaiting department database activation</p>
          </div>
          <div>
            <p className="text-zinc-500">Currency Standard</p>
            <p className="mt-1 font-mono-tabular text-base font-semibold text-zinc-200">
              {settings.currencyCode} ({settings.currencySymbol})
            </p>
            <p className="mt-1 text-zinc-500">Inherited from Settings</p>
          </div>
          <div>
            <p className="text-zinc-500">Headquarters Scope</p>
            <p className="mt-1 text-base font-semibold text-zinc-200">
              {settings.headquarters}
            </p>
            <p className="mt-1 text-zinc-500">{settings.businessName}</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-3">
          <h2 className="font-display text-sm font-semibold text-zinc-100">
            Planned PostgreSQL Schema Entities
          </h2>
          <ul className="space-y-2 text-xs text-zinc-300 font-mono-tabular">
            {bp.plannedEntities.map((entity) => (
              <li
                key={entity}
                className="border border-zinc-800/80 bg-[#09090B] px-3 py-2"
              >
                {entity}
              </li>
            ))}
          </ul>
        </section>

        <section className="border border-zinc-800 bg-[#111114] p-6 space-y-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-zinc-100">
              Role-Based Access Policy
            </h2>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{bp.roleAccess}</p>
          </div>
          <div className="border-t border-zinc-800/80 pt-3">
            <h3 className="font-display text-sm font-semibold text-zinc-100">
              Currency Enforcement
            </h3>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{bp.zmwRule}</p>
          </div>
          <div className="border-t border-zinc-800/80 pt-3">
            <h3 className="font-display text-sm font-semibold text-zinc-100">
              Offline Caching & Sync Plan
            </h3>
            <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{bp.offlinePlan}</p>
          </div>
        </section>
      </div>
    </div>
  );
};
