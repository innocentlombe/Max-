import { desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  customers,
  expenses,
  loyaltyTransactions,
  onlineOrderItems,
  onlineOrders,
  productVariants,
  returnsRecords,
  saleItems,
  salesOrders,
  stockMovements,
  supplierPurchases,
  suppliers,
  type CustomerRow,
  type ExpenseRow,
  type ReturnRecordRow,
  type SupplierPurchaseRow,
  type SupplierRow,
} from './schema.ts';
import { recordAuditLog } from './repository.ts';
import { createAndBroadcastNotification } from '../lib/push-notifications.ts';
import type {
  CustomerDetailPayload,
  CustomerPurchaseHistoryEntry,
  CustomerRecord,
  ExpensePaymentMethod,
  ExpenseRecord,
  ExpensesPayload,
  LoyaltySummaryPayload,
  LoyaltyTier,
  LoyaltyTransactionRecord,
  ReportPeriod,
  ReportSummaryPayload,
  ReturnRecord,
  ReturnsPayload,
  ReturnType,
  SaleWithItems,
  SupplierPurchaseRecord,
  SupplierRecord,
  SuppliersPayload,
} from '../types.ts';

export async function ensureEnterpriseModulesReady(): Promise<void> {
  // Tables are provisioned and maintained by Drizzle schema push (cloudsql UpdateSchema).
  return Promise.resolve();
}

function normalizePhoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits;
}

function computeLoyaltyTier(lifetimePoints: number): LoyaltyTier {
  if (lifetimePoints >= 5000) return 'Black & Gold VIP';
  if (lifetimePoints >= 2000) return 'Gold';
  if (lifetimePoints >= 800) return 'Silver';
  return 'Bronze';
}

function mapCustomerRow(
  row: CustomerRow,
  stats?: { count: number; totalZmw: number; lastPurchaseAt: string | null }
): CustomerRecord {
  return {
    id: row.id,
    fullName: row.fullName,
    phone: row.phone,
    email: row.email,
    address: row.address,
    notes: row.notes,
    loyaltyPoints: row.loyaltyPoints,
    lifetimePoints: row.lifetimePoints,
    tier: computeLoyaltyTier(row.lifetimePoints),
    purchaseCount: stats?.count ?? 0,
    totalSpentZmw: Number((stats?.totalZmw ?? 0).toFixed(2)),
    lastPurchaseAt: stats?.lastPurchaseAt ?? null,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export async function listCustomersWithStats(): Promise<CustomerRecord[]> {
  await ensureEnterpriseModulesReady();

  const [customerRows, posSales, paidOnline] = await Promise.all([
    db.select().from(customers).orderBy(desc(customers.updatedAt), desc(customers.id)),
    db.select().from(salesOrders).orderBy(desc(salesOrders.createdAt)).limit(500),
    db
      .select()
      .from(onlineOrders)
      .where(eq(onlineOrders.paymentStatus, 'paid'))
      .orderBy(desc(onlineOrders.createdAt))
      .limit(500),
  ]);

  const byPhone = new Map<
    string,
    { count: number; totalZmw: number; lastPurchaseAt: string | null }
  >();
  const byName = new Map<
    string,
    { count: number; totalZmw: number; lastPurchaseAt: string | null }
  >();

  const accumulate = (
    rawPhone: string,
    rawName: string,
    amount: number,
    createdAt: Date
  ) => {
    const iso = new Date(createdAt).toISOString();
    const phoneKey = normalizePhoneKey(rawPhone || '');
    const nameKey = (rawName || '').trim().toLowerCase();

    if (phoneKey.length >= 7) {
      const existing = byPhone.get(phoneKey) || { count: 0, totalZmw: 0, lastPurchaseAt: null };
      existing.count += 1;
      existing.totalZmw += amount;
      if (!existing.lastPurchaseAt || iso > existing.lastPurchaseAt) {
        existing.lastPurchaseAt = iso;
      }
      byPhone.set(phoneKey, existing);
    } else if (nameKey && nameKey !== 'walk-in customer') {
      const existing = byName.get(nameKey) || { count: 0, totalZmw: 0, lastPurchaseAt: null };
      existing.count += 1;
      existing.totalZmw += amount;
      if (!existing.lastPurchaseAt || iso > existing.lastPurchaseAt) {
        existing.lastPurchaseAt = iso;
      }
      byName.set(nameKey, existing);
    }
  };

  for (const s of posSales) {
    accumulate(s.customerPhone, s.customerName, s.totalZmw, s.createdAt);
  }
  for (const o of paidOnline) {
    accumulate(o.customerPhone, o.customerName, o.totalZmw, o.createdAt);
  }

  return customerRows.map((row) => {
    const phoneKey = normalizePhoneKey(row.phone);
    const nameKey = row.fullName.trim().toLowerCase();
    const phoneStats = phoneKey.length >= 7 ? byPhone.get(phoneKey) : undefined;
    const nameStats = byName.get(nameKey);
    const stats = phoneStats || nameStats;
    return mapCustomerRow(row, stats);
  });
}

export async function createCustomerProfile(
  actorUid: string,
  actorEmail: string,
  input: {
    fullName: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
    initialPoints?: number;
  }
): Promise<CustomerRecord> {
  await ensureEnterpriseModulesReady();

  const initialPoints = Math.max(0, Math.floor(Number(input.initialPoints) || 0));
  const tier = computeLoyaltyTier(initialPoints);

  const [created] = await db
    .insert(customers)
    .values({
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      email: input.email.trim().toLowerCase(),
      address: input.address.trim(),
      notes: input.notes.trim(),
      loyaltyPoints: initialPoints,
      lifetimePoints: initialPoints,
      tier,
      createdByUid: actorUid,
    })
    .returning();

  if (initialPoints > 0) {
    await db.insert(loyaltyTransactions).values({
      customerId: created.id,
      txType: 'earn',
      pointsDelta: initialPoints,
      amountZmw: 0,
      reference: 'WELCOME-BONUS',
      notes: 'Initial registration loyalty bonus',
      actorUid,
      actorEmail,
    });
  }

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'CUSTOMER_REGISTERED',
    target: created.fullName,
    details: `Registered customer${created.phone ? ` (${created.phone})` : ''}`,
  });

  return mapCustomerRow(created);
}

export async function updateCustomerProfile(
  customerId: number,
  actorUid: string,
  actorEmail: string,
  input: {
    fullName: string;
    phone: string;
    email: string;
    address: string;
    notes: string;
  }
): Promise<CustomerRecord> {
  await ensureEnterpriseModulesReady();

  const [updated] = await db
    .update(customers)
    .set({
      fullName: input.fullName.trim(),
      phone: input.phone.trim(),
      email: input.email.trim().toLowerCase(),
      address: input.address.trim(),
      notes: input.notes.trim(),
      updatedAt: new Date(),
    })
    .where(eq(customers.id, customerId))
    .returning();

  if (!updated) {
    throw new Error('Customer record not found.');
  }

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'CUSTOMER_UPDATED',
    target: updated.fullName,
    details: `Updated customer contact details (#${customerId})`,
  });

  return mapCustomerRow(updated);
}

export async function getCustomerPurchaseHistory(
  customerId: number
): Promise<CustomerDetailPayload> {
  await ensureEnterpriseModulesReady();

  const [row] = await db
    .select()
    .from(customers)
    .where(eq(customers.id, customerId))
    .limit(1);

  if (!row) {
    throw new Error('Customer record not found.');
  }

  const phoneKey = normalizePhoneKey(row.phone);
  const nameKey = row.fullName.trim().toLowerCase();

  const matchesCustomer = (custPhone: string, custName: string): boolean => {
    const p = normalizePhoneKey(custPhone || '');
    if (phoneKey.length >= 7 && p.length >= 7 && p === phoneKey) return true;
    const n = (custName || '').trim().toLowerCase();
    return Boolean(nameKey && n && n === nameKey);
  };

  const [allPos, allOnline, loyaltyRows] = await Promise.all([
    db.select().from(salesOrders).orderBy(desc(salesOrders.createdAt)).limit(500),
    db.select().from(onlineOrders).orderBy(desc(onlineOrders.createdAt)).limit(500),
    db
      .select()
      .from(loyaltyTransactions)
      .where(eq(loyaltyTransactions.customerId, customerId))
      .orderBy(desc(loyaltyTransactions.createdAt))
      .limit(50),
  ]);

  const matchingPos = allPos.filter((s) => matchesCustomer(s.customerPhone, s.customerName));
  const matchingOnline = allOnline.filter((o) => matchesCustomer(o.customerPhone, o.customerName));

  const posIds = matchingPos.map((s) => s.id);
  const onlineIds = matchingOnline.map((o) => o.id);

  const [posItemsRows, onlineItemsRows] = await Promise.all([
    posIds.length > 0
      ? db.select().from(saleItems).where(inArray(saleItems.saleId, posIds))
      : Promise.resolve([]),
    onlineIds.length > 0
      ? db.select().from(onlineOrderItems).where(inArray(onlineOrderItems.orderId, onlineIds))
      : Promise.resolve([]),
  ]);

  const posItemsMap = new Map<number, string[]>();
  for (const item of posItemsRows) {
    const list = posItemsMap.get(item.saleId) || [];
    list.push(`${item.productName} (${item.size}/${item.colour}) ×${item.quantity}`);
    posItemsMap.set(item.saleId, list);
  }

  const onlineItemsMap = new Map<number, string[]>();
  for (const item of onlineItemsRows) {
    const list = onlineItemsMap.get(item.orderId) || [];
    list.push(`${item.productName} (${item.size}/${item.colour}) ×${item.quantity}`);
    onlineItemsMap.set(item.orderId, list);
  }

  const purchases: CustomerPurchaseHistoryEntry[] = [
    ...matchingPos.map((s) => ({
      id: `pos-${s.id}`,
      channel: 'pos' as const,
      reference: s.receiptNumber,
      paymentMethod: s.paymentMethod,
      status: 'completed',
      totalZmw: s.totalZmw,
      itemSummary: (posItemsMap.get(s.id) || []).join(', ') || 'In-store sale',
      createdAt: new Date(s.createdAt).toISOString(),
    })),
    ...matchingOnline.map((o) => ({
      id: `online-${o.id}`,
      channel: 'online' as const,
      reference: o.orderRef,
      paymentMethod: o.paymentMethod,
      status: o.paymentStatus,
      totalZmw: o.totalZmw,
      itemSummary: (onlineItemsMap.get(o.id) || []).join(', ') || 'Online storefront order',
      createdAt: new Date(o.createdAt).toISOString(),
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const paidPurchases = purchases.filter(
    (p) => p.channel === 'pos' || p.status === 'paid'
  );
  const totalSpentZmw = paidPurchases.reduce((sum, p) => sum + p.totalZmw, 0);

  return {
    customer: mapCustomerRow(row, {
      count: paidPurchases.length,
      totalZmw: totalSpentZmw,
      lastPurchaseAt: purchases[0]?.createdAt ?? null,
    }),
    purchases,
    loyaltyTransactions: loyaltyRows.map((tx) => ({
      id: tx.id,
      customerId: tx.customerId,
      customerName: row.fullName,
      txType: tx.txType as 'earn' | 'redeem' | 'adjust',
      pointsDelta: tx.pointsDelta,
      amountZmw: tx.amountZmw,
      reference: tx.reference,
      notes: tx.notes,
      actorEmail: tx.actorEmail,
      createdAt: new Date(tx.createdAt).toISOString(),
    })),
  };
}

function mapSupplierPurchaseRow(
  row: SupplierPurchaseRow,
  supplierName: string
): SupplierPurchaseRecord {
  return {
    id: row.id,
    supplierId: row.supplierId,
    supplierName,
    purchaseRef: row.purchaseRef,
    itemSummary: row.itemSummary,
    amountZmw: Number(row.amountZmw.toFixed(2)),
    paidZmw: Number(row.paidZmw.toFixed(2)),
    status: row.status as 'paid' | 'partial' | 'pending',
    purchaseDate: row.purchaseDate,
    recordedByEmail: row.recordedByEmail,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listSuppliersWithPurchases(): Promise<SuppliersPayload> {
  await ensureEnterpriseModulesReady();

  const [supplierRows, purchaseRows] = await Promise.all([
    db.select().from(suppliers).orderBy(desc(suppliers.updatedAt), desc(suppliers.id)),
    db.select().from(supplierPurchases).orderBy(desc(supplierPurchases.createdAt)).limit(200),
  ]);

  const supplierNameMap = new Map<number, string>();
  const aggMap = new Map<number, { count: number; total: number; paid: number }>();

  for (const s of supplierRows) {
    supplierNameMap.set(s.id, s.companyName);
    aggMap.set(s.id, { count: 0, total: 0, paid: 0 });
  }

  for (const p of purchaseRows) {
    const agg = aggMap.get(p.supplierId);
    if (agg) {
      agg.count += 1;
      agg.total += p.amountZmw;
      agg.paid += p.paidZmw;
    }
  }

  const mappedSuppliers: SupplierRecord[] = supplierRows.map((s: SupplierRow) => {
    const agg = aggMap.get(s.id) || { count: 0, total: 0, paid: 0 };
    const balanceDue = Math.max(0, agg.total - agg.paid);
    return {
      id: s.id,
      companyName: s.companyName,
      contactName: s.contactName,
      phone: s.phone,
      email: s.email,
      category: s.category,
      paymentTerms: s.paymentTerms,
      notes: s.notes,
      purchaseCount: agg.count,
      totalPurchasedZmw: Number(agg.total.toFixed(2)),
      totalPaidZmw: Number(agg.paid.toFixed(2)),
      balanceDueZmw: Number(balanceDue.toFixed(2)),
      createdAt: new Date(s.createdAt).toISOString(),
      updatedAt: new Date(s.updatedAt).toISOString(),
    };
  });

  const mappedPurchases = purchaseRows.map((p) =>
    mapSupplierPurchaseRow(p, supplierNameMap.get(p.supplierId) || 'Supplier')
  );

  const totalPurchasedZmw = mappedSuppliers.reduce((acc, s) => acc + s.totalPurchasedZmw, 0);
  const totalPaidZmw = mappedSuppliers.reduce((acc, s) => acc + s.totalPaidZmw, 0);

  return {
    suppliers: mappedSuppliers,
    purchases: mappedPurchases,
    summary: {
      totalSuppliers: mappedSuppliers.length,
      totalPurchasedZmw: Number(totalPurchasedZmw.toFixed(2)),
      totalPaidZmw: Number(totalPaidZmw.toFixed(2)),
      totalBalanceDueZmw: Number(Math.max(0, totalPurchasedZmw - totalPaidZmw).toFixed(2)),
    },
  };
}

export async function createSupplierRecord(
  actorUid: string,
  actorEmail: string,
  input: {
    companyName: string;
    contactName: string;
    phone: string;
    email: string;
    category: string;
    paymentTerms: string;
    notes: string;
  }
): Promise<SupplierRecord> {
  await ensureEnterpriseModulesReady();

  const [created] = await db
    .insert(suppliers)
    .values({
      companyName: input.companyName.trim(),
      contactName: input.contactName.trim(),
      phone: input.phone.trim(),
      email: input.email.trim().toLowerCase(),
      category: input.category.trim() || 'Apparel & Fabrics',
      paymentTerms: input.paymentTerms.trim() || 'Net 14 Days',
      notes: input.notes.trim(),
      createdByUid: actorUid,
    })
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'SUPPLIER_ADDED',
    target: created.companyName,
    details: `Registered supplier (${created.category})`,
  });

  return {
    id: created.id,
    companyName: created.companyName,
    contactName: created.contactName,
    phone: created.phone,
    email: created.email,
    category: created.category,
    paymentTerms: created.paymentTerms,
    notes: created.notes,
    purchaseCount: 0,
    totalPurchasedZmw: 0,
    totalPaidZmw: 0,
    balanceDueZmw: 0,
    createdAt: new Date(created.createdAt).toISOString(),
    updatedAt: new Date(created.updatedAt).toISOString(),
  };
}

export async function recordSupplierPurchase(
  actorUid: string,
  actorEmail: string,
  input: {
    supplierId: number;
    purchaseRef: string;
    itemSummary: string;
    amountZmw: number;
    paidZmw: number;
    purchaseDate: string;
  }
): Promise<SupplierPurchaseRecord> {
  await ensureEnterpriseModulesReady();

  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, input.supplierId))
    .limit(1);

  if (!supplier) {
    throw new Error('Selected supplier does not exist.');
  }

  const amount = Math.max(0.01, Number(input.amountZmw));
  const paid = Math.min(amount, Math.max(0, Number(input.paidZmw) || 0));
  const status: 'paid' | 'partial' | 'pending' =
    paid >= amount - 0.005 ? 'paid' : paid > 0 ? 'partial' : 'pending';
  const ref =
    input.purchaseRef.trim() ||
    `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;

  const [inserted] = await db
    .insert(supplierPurchases)
    .values({
      supplierId: supplier.id,
      purchaseRef: ref,
      itemSummary: input.itemSummary.trim(),
      amountZmw: amount,
      paidZmw: paid,
      status,
      purchaseDate: input.purchaseDate.trim() || new Date().toISOString().slice(0, 10),
      recordedByUid: actorUid,
      recordedByEmail: actorEmail,
    })
    .returning();

  await db
    .update(suppliers)
    .set({ updatedAt: new Date() })
    .where(eq(suppliers.id, supplier.id));

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'SUPPLIER_PURCHASE_RECORDED',
    target: `${supplier.companyName} (${ref})`,
    details: `${inserted.itemSummary} — K ${amount.toFixed(2)} (Paid K ${paid.toFixed(2)})`,
  });

  return mapSupplierPurchaseRow(inserted, supplier.companyName);
}

export async function settleSupplierPurchase(
  purchaseId: number,
  paymentAmountZmw: number,
  actorUid: string,
  actorEmail: string
): Promise<SupplierPurchaseRecord> {
  await ensureEnterpriseModulesReady();

  const [purchase] = await db
    .select()
    .from(supplierPurchases)
    .where(eq(supplierPurchases.id, purchaseId))
    .limit(1);

  if (!purchase) {
    throw new Error('Supplier purchase record not found.');
  }

  const [supplier] = await db
    .select()
    .from(suppliers)
    .where(eq(suppliers.id, purchase.supplierId))
    .limit(1);

  const nextPaid = Math.min(
    purchase.amountZmw,
    Math.max(0, purchase.paidZmw + Math.max(0, paymentAmountZmw))
  );
  const nextStatus: 'paid' | 'partial' | 'pending' =
    nextPaid >= purchase.amountZmw - 0.005 ? 'paid' : nextPaid > 0 ? 'partial' : 'pending';

  const [updated] = await db
    .update(supplierPurchases)
    .set({
      paidZmw: nextPaid,
      status: nextStatus,
    })
    .where(eq(supplierPurchases.id, purchaseId))
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'SUPPLIER_PAYMENT_RECORDED',
    target: `${supplier?.companyName || 'Supplier'} (${purchase.purchaseRef})`,
    details: `Paid K ${paymentAmountZmw.toFixed(2)} · Status: ${nextStatus}`,
  });

  return mapSupplierPurchaseRow(updated, supplier?.companyName || 'Supplier');
}

function mapExpenseRow(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    category: row.category,
    vendor: row.vendor,
    description: row.description,
    receiptRef: row.receiptRef,
    paymentMethod: row.paymentMethod as ExpensePaymentMethod,
    amountZmw: Number(row.amountZmw.toFixed(2)),
    expenseDate: row.expenseDate,
    recordedByEmail: row.recordedByEmail,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listExpensesPayload(limit = 200): Promise<ExpensesPayload> {
  await ensureEnterpriseModulesReady();

  const rows = await db
    .select()
    .from(expenses)
    .orderBy(desc(expenses.expenseDate), desc(expenses.id))
    .limit(limit);

  const mapped = rows.map(mapExpenseRow);

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);
  const weekCutoff = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  let totalAllZmw = 0;
  let todayZmw = 0;
  let weekZmw = 0;
  let monthZmw = 0;
  const catMap = new Map<string, number>();

  for (const e of mapped) {
    totalAllZmw += e.amountZmw;
    if (e.expenseDate === todayStr) todayZmw += e.amountZmw;
    if (e.expenseDate >= weekCutoff) weekZmw += e.amountZmw;
    if (e.expenseDate.startsWith(monthPrefix)) monthZmw += e.amountZmw;
    catMap.set(e.category, (catMap.get(e.category) || 0) + e.amountZmw);
  }

  const byCategory = Array.from(catMap.entries())
    .map(([category, totalZmw]) => ({ category, totalZmw: Number(totalZmw.toFixed(2)) }))
    .sort((a, b) => b.totalZmw - a.totalZmw);

  const [posRows, paidOnlineRows, returnRows, supplierPurchaseRows] = await Promise.all([
    db.select({ totalZmw: salesOrders.totalZmw, cashierUid: salesOrders.cashierUid }).from(salesOrders),
    db
      .select({ totalZmw: onlineOrders.totalZmw })
      .from(onlineOrders)
      .where(eq(onlineOrders.paymentStatus, 'paid')),
    db.select({ refundAmountZmw: returnsRecords.refundAmountZmw }).from(returnsRecords),
    db
      .select({ amountZmw: supplierPurchases.amountZmw, paidZmw: supplierPurchases.paidZmw })
      .from(supplierPurchases),
  ]);

  const posRevenueZmw = posRows
    .filter((s) => s.cashierUid !== 'online-storefront')
    .reduce((sum, s) => sum + Number(s.totalZmw || 0), 0);
  const onlinePaidRevenueZmw = paidOnlineRows.reduce(
    (sum, o) => sum + Number(o.totalZmw || 0),
    0
  );
  const totalRevenueZmw = posRevenueZmw + onlinePaidRevenueZmw;
  const totalRefundsZmw = returnRows.reduce(
    (sum, r) => sum + Number(r.refundAmountZmw || 0),
    0
  );
  const supplierPayablesZmw = supplierPurchaseRows.reduce(
    (sum, sp) => sum + Math.max(0, Number(sp.amountZmw || 0) - Number(sp.paidZmw || 0)),
    0
  );
  const netProfitZmw = totalRevenueZmw - totalAllZmw - totalRefundsZmw;
  const profitMarginPct =
    totalRevenueZmw > 0 ? Number(((netProfitZmw / totalRevenueZmw) * 100).toFixed(1)) : 0;

  return {
    expenses: mapped,
    summary: {
      totalAllZmw: Number(totalAllZmw.toFixed(2)),
      todayZmw: Number(todayZmw.toFixed(2)),
      weekZmw: Number(weekZmw.toFixed(2)),
      monthZmw: Number(monthZmw.toFixed(2)),
      expenseCount: mapped.length,
      byCategory,
    },
    financialOverview: {
      totalRevenueZmw: Number(totalRevenueZmw.toFixed(2)),
      posRevenueZmw: Number(posRevenueZmw.toFixed(2)),
      onlinePaidRevenueZmw: Number(onlinePaidRevenueZmw.toFixed(2)),
      totalRefundsZmw: Number(totalRefundsZmw.toFixed(2)),
      supplierPayablesZmw: Number(supplierPayablesZmw.toFixed(2)),
      netProfitZmw: Number(netProfitZmw.toFixed(2)),
      profitMarginPct,
    },
  };
}

export async function createExpenseEntry(
  actorUid: string,
  actorEmail: string,
  input: {
    category: string;
    vendor: string;
    description: string;
    receiptRef: string;
    paymentMethod: ExpensePaymentMethod;
    amountZmw: number;
    expenseDate: string;
  }
): Promise<ExpenseRecord> {
  await ensureEnterpriseModulesReady();

  const amount = Number(input.amountZmw);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Expense amount in ZMW must be greater than zero.');
  }

  const [inserted] = await db
    .insert(expenses)
    .values({
      category: input.category.trim(),
      vendor: input.vendor.trim(),
      description: input.description.trim(),
      receiptRef: input.receiptRef.trim(),
      paymentMethod: input.paymentMethod,
      amountZmw: Number(amount.toFixed(2)),
      expenseDate: input.expenseDate.trim() || new Date().toISOString().slice(0, 10),
      recordedByUid: actorUid,
      recordedByEmail: actorEmail,
    })
    .returning();

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'EXPENSE_RECORDED',
    target: `${inserted.category} — K ${inserted.amountZmw.toFixed(2)}`,
    details: `${inserted.description}${inserted.vendor ? ` (${inserted.vendor})` : ''}`,
  });

  return mapExpenseRow(inserted);
}

export async function deleteExpenseEntry(
  expenseId: number,
  actorUid: string,
  actorEmail: string
): Promise<void> {
  await ensureEnterpriseModulesReady();

  const [existing] = await db
    .select()
    .from(expenses)
    .where(eq(expenses.id, expenseId))
    .limit(1);

  if (!existing) {
    throw new Error('Expense record not found.');
  }

  await db.delete(expenses).where(eq(expenses.id, expenseId));

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: 'EXPENSE_DELETED',
    target: `${existing.category} — K ${existing.amountZmw.toFixed(2)}`,
    details: `Removed expense entry #${expenseId}: ${existing.description}`,
  });
}

export async function getLoyaltySummaryPayload(): Promise<LoyaltySummaryPayload> {
  await ensureEnterpriseModulesReady();

  const [customerList, txRows] = await Promise.all([
    listCustomersWithStats(),
    db
      .select()
      .from(loyaltyTransactions)
      .orderBy(desc(loyaltyTransactions.createdAt))
      .limit(100),
  ]);

  const nameMap = new Map<number, string>();
  let activePointsTotal = 0;
  let lifetimePointsTotal = 0;
  let vipCount = 0;

  for (const c of customerList) {
    nameMap.set(c.id, c.fullName);
    activePointsTotal += c.loyaltyPoints;
    lifetimePointsTotal += c.lifetimePoints;
    if (c.tier === 'Gold' || c.tier === 'Black & Gold VIP') {
      vipCount += 1;
    }
  }

  const sortedCustomers = [...customerList].sort(
    (a, b) => b.loyaltyPoints - a.loyaltyPoints || b.lifetimePoints - a.lifetimePoints
  );

  const transactions: LoyaltyTransactionRecord[] = txRows.map((tx) => ({
    id: tx.id,
    customerId: tx.customerId,
    customerName: nameMap.get(tx.customerId) || 'Customer',
    txType: tx.txType as 'earn' | 'redeem' | 'adjust',
    pointsDelta: tx.pointsDelta,
    amountZmw: tx.amountZmw,
    reference: tx.reference,
    notes: tx.notes,
    actorEmail: tx.actorEmail,
    createdAt: new Date(tx.createdAt).toISOString(),
  }));

  return {
    customers: sortedCustomers,
    transactions,
    summary: {
      enrolledCount: sortedCustomers.length,
      activePointsTotal,
      lifetimePointsTotal,
      vipCount,
    },
  };
}

export async function recordLoyaltyPointsTransaction(
  actorUid: string,
  actorEmail: string,
  input: {
    customerId: number;
    txType: 'earn' | 'redeem' | 'adjust';
    points: number;
    amountZmw?: number;
    reference?: string;
    notes?: string;
  }
): Promise<{ customer: CustomerRecord; transaction: LoyaltyTransactionRecord }> {
  await ensureEnterpriseModulesReady();

  const rawPoints = Math.floor(Number(input.points) || 0);
  if (rawPoints <= 0) {
    throw new Error('Points must be a positive whole number.');
  }

  const delta = input.txType === 'redeem' ? -rawPoints : rawPoints;

  const result = await db.transaction(async (tx) => {
    const [cust] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, input.customerId))
      .limit(1);

    if (!cust) {
      throw new Error('Customer record not found.');
    }

    const nextBalance = cust.loyaltyPoints + delta;
    if (nextBalance < 0) {
      throw new Error(
        `Insufficient loyalty points. Customer only has ${cust.loyaltyPoints} points.`
      );
    }

    const nextLifetime =
      delta > 0 ? cust.lifetimePoints + delta : cust.lifetimePoints;
    const nextTier = computeLoyaltyTier(nextLifetime);

    const [updatedCustomer] = await tx
      .update(customers)
      .set({
        loyaltyPoints: nextBalance,
        lifetimePoints: nextLifetime,
        tier: nextTier,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, cust.id))
      .returning();

    const [insertedTx] = await tx
      .insert(loyaltyTransactions)
      .values({
        customerId: cust.id,
        txType: input.txType,
        pointsDelta: delta,
        amountZmw: Number(input.amountZmw || 0),
        reference: (input.reference || '').trim(),
        notes: (input.notes || '').trim(),
        actorUid,
        actorEmail,
      })
      .returning();

    return { updatedCustomer, insertedTx };
  });

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: input.txType === 'redeem' ? 'LOYALTY_REDEEMED' : 'LOYALTY_POINTS_ISSUED',
    target: result.updatedCustomer.fullName,
    details: `${delta > 0 ? '+' : ''}${delta} pts (${input.txType}) · New balance: ${result.updatedCustomer.loyaltyPoints} pts`,
  });

  return {
    customer: mapCustomerRow(result.updatedCustomer),
    transaction: {
      id: result.insertedTx.id,
      customerId: result.insertedTx.customerId,
      customerName: result.updatedCustomer.fullName,
      txType: result.insertedTx.txType as 'earn' | 'redeem' | 'adjust',
      pointsDelta: result.insertedTx.pointsDelta,
      amountZmw: result.insertedTx.amountZmw,
      reference: result.insertedTx.reference,
      notes: result.insertedTx.notes,
      actorEmail: result.insertedTx.actorEmail,
      createdAt: new Date(result.insertedTx.createdAt).toISOString(),
    },
  };
}

function mapReturnRow(row: ReturnRecordRow): ReturnRecord {
  return {
    id: row.id,
    returnRef: row.returnRef,
    saleId: row.saleId,
    receiptNumber: row.receiptNumber,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    returnType: row.returnType as ReturnType,
    productId: row.productId,
    variantId: row.variantId,
    itemSummary: row.itemSummary,
    quantity: row.quantity,
    refundAmountZmw: Number(row.refundAmountZmw.toFixed(2)),
    restockApplied: row.restockApplied,
    reason: row.reason,
    exchangeNotes: row.exchangeNotes,
    processedByEmail: row.processedByEmail,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export async function listReturnsPayload(limit = 100): Promise<ReturnsPayload> {
  await ensureEnterpriseModulesReady();

  const rows = await db
    .select()
    .from(returnsRecords)
    .orderBy(desc(returnsRecords.createdAt))
    .limit(limit);

  const mapped = rows.map(mapReturnRow);

  let refundCount = 0;
  let exchangeCount = 0;
  let totalRefundedZmw = 0;
  let restockedUnits = 0;

  for (const r of mapped) {
    if (r.returnType === 'refund') refundCount += 1;
    else exchangeCount += 1;
    totalRefundedZmw += r.refundAmountZmw;
    if (r.restockApplied) restockedUnits += r.quantity;
  }

  return {
    returns: mapped,
    summary: {
      totalReturnsCount: mapped.length,
      refundCount,
      exchangeCount,
      totalRefundedZmw: Number(totalRefundedZmw.toFixed(2)),
      restockedUnits,
    },
  };
}

export async function lookupSaleReceipt(receiptNumber: string): Promise<SaleWithItems | null> {
  const cleanRef = receiptNumber.trim().toUpperCase();
  if (!cleanRef) return null;

  const [sale] = await db
    .select()
    .from(salesOrders)
    .where(sql`UPPER(${salesOrders.receiptNumber}) = ${cleanRef}`)
    .limit(1);

  if (!sale) return null;

  const items = await db
    .select()
    .from(saleItems)
    .where(eq(saleItems.saleId, sale.id));

  return {
    id: sale.id,
    receiptNumber: sale.receiptNumber,
    customerName: sale.customerName,
    customerPhone: sale.customerPhone,
    paymentMethod: sale.paymentMethod as SaleWithItems['paymentMethod'],
    subtotalZmw: sale.subtotalZmw,
    taxRatePercent: sale.taxRatePercent,
    vatZmw: sale.vatZmw,
    discountZmw: sale.discountZmw,
    totalZmw: sale.totalZmw,
    amountTenderedZmw: sale.amountTenderedZmw,
    changeZmw: sale.changeZmw,
    cashierUid: sale.cashierUid,
    cashierEmail: sale.cashierEmail,
    createdAt: new Date(sale.createdAt).toISOString(),
    items,
  };
}

export async function processReturnEntry(
  actorUid: string,
  actorEmail: string,
  input: {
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
  }
): Promise<ReturnRecord> {
  await ensureEnterpriseModulesReady();

  const qty = Math.max(1, Math.floor(Number(input.quantity) || 1));
  const refundAmt = Math.max(0, Number(input.refundAmountZmw) || 0);
  const returnRef = `RET-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(
    1000 + Math.random() * 9000
  )}`;

  const inserted = await db.transaction(async (tx) => {
    let restocked = false;
    if (input.restockItem && input.variantId && input.productId) {
      const [variant] = await tx
        .select()
        .from(productVariants)
        .where(eq(productVariants.id, input.variantId))
        .limit(1);

      if (variant) {
        await tx
          .update(productVariants)
          .set({
            stockQty: variant.stockQty + qty,
            updatedAt: new Date(),
          })
          .where(eq(productVariants.id, variant.id));

        await tx.insert(stockMovements).values({
          variantId: variant.id,
          productId: variant.productId,
          changeQty: qty,
          reason: 'return_restock',
          reference: returnRef,
          actorUid,
        });
        restocked = true;
      }
    }

    const [created] = await tx
      .insert(returnsRecords)
      .values({
        returnRef,
        saleId: input.saleId ?? null,
        receiptNumber: (input.receiptNumber || '').trim(),
        customerName: input.customerName.trim() || 'Walk-in Customer',
        customerPhone: input.customerPhone.trim(),
        returnType: input.returnType,
        productId: input.productId ?? null,
        variantId: input.variantId ?? null,
        itemSummary: input.itemSummary.trim(),
        quantity: qty,
        refundAmountZmw: Number(refundAmt.toFixed(2)),
        restockApplied: restocked,
        reason: input.reason.trim(),
        exchangeNotes: (input.exchangeNotes || '').trim(),
        processedByUid: actorUid,
        processedByEmail: actorEmail,
      })
      .returning();

    return created;
  });

  await recordAuditLog({
    actorUid,
    actorEmail,
    action: input.returnType === 'refund' ? 'RETURN_REFUND_PROCESSED' : 'RETURN_EXCHANGE_PROCESSED',
    target: `${inserted.returnRef} (${inserted.receiptNumber || 'Direct'})`,
    details: `${inserted.itemSummary} ×${inserted.quantity} · Refund K ${inserted.refundAmountZmw.toFixed(2)}${inserted.restockApplied ? ' · Restocked' : ''}`,
  });

  createAndBroadcastNotification({
    category: 'sale',
    severity: 'warning',
    title: `${inserted.returnType === 'refund' ? 'Refund' : 'Exchange'} Processed (${inserted.returnRef})`,
    body: `${inserted.itemSummary} ×${inserted.quantity} · K ${inserted.refundAmountZmw.toFixed(2)}`,
    targetDepartment: 'returns',
    targetAudience: 'management',
    actorUid,
    actorEmail,
  }).catch((err: unknown) => console.error('Return broadcast failed:', err));

  return mapReturnRow(inserted);
}

export async function getBusinessReportPayload(
  period: ReportPeriod
): Promise<ReportSummaryPayload> {
  await ensureEnterpriseModulesReady();

  const now = new Date();
  let startDate: Date;
  let rangeLabel: string;

  if (period === 'daily') {
    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    rangeLabel = `Today · ${now.toLocaleDateString('en-ZM', {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })}`;
  } else if (period === 'weekly') {
    startDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    startDate.setHours(0, 0, 0, 0);
    rangeLabel = `Last 7 Days (${startDate.toLocaleDateString('en-ZM', {
      month: 'short',
      day: 'numeric',
    })} – ${now.toLocaleDateString('en-ZM', { month: 'short', day: 'numeric' })})`;
  } else {
    startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    rangeLabel = now.toLocaleDateString('en-ZM', { month: 'long', year: 'numeric' });
  }

  const startIsoDate = startDate.toISOString().slice(0, 10);

  const [posRows, onlineRows, expenseRows, returnRows, supplierRows] = await Promise.all([
    db
      .select()
      .from(salesOrders)
      .where(gte(salesOrders.createdAt, startDate))
      .orderBy(desc(salesOrders.createdAt)),
    db
      .select()
      .from(onlineOrders)
      .where(gte(onlineOrders.createdAt, startDate))
      .orderBy(desc(onlineOrders.createdAt)),
    db
      .select()
      .from(expenses)
      .where(gte(expenses.expenseDate, startIsoDate))
      .orderBy(desc(expenses.expenseDate)),
    db
      .select()
      .from(returnsRecords)
      .where(gte(returnsRecords.createdAt, startDate))
      .orderBy(desc(returnsRecords.createdAt)),
    db
      .select()
      .from(supplierPurchases)
      .where(gte(supplierPurchases.purchaseDate, startIsoDate))
      .orderBy(desc(supplierPurchases.purchaseDate)),
  ]);

  const paidOnlineRows = onlineRows.filter((o) => o.paymentStatus === 'paid');

  const posIds = posRows.map((s) => s.id);
  const onlineIds = paidOnlineRows.map((o) => o.id);

  const [posItemRows, onlineItemRows] = await Promise.all([
    posIds.length > 0
      ? db.select().from(saleItems).where(inArray(saleItems.saleId, posIds))
      : Promise.resolve([]),
    onlineIds.length > 0
      ? db.select().from(onlineOrderItems).where(inArray(onlineOrderItems.orderId, onlineIds))
      : Promise.resolve([]),
  ]);

  let posRevenueZmw = 0;
  let vatCollectedZmw = 0;
  const paymentBreakdown = { cash: 0, airtel_money: 0, mtn_momo: 0, card: 0 };

  const bucketMap = new Map<
    string,
    { salesZmw: number; expensesZmw: number; refundsZmw: number; ordersCount: number }
  >();

  const ensureBucket = (label: string) => {
    const existing = bucketMap.get(label);
    if (existing) return existing;
    const fresh = { salesZmw: 0, expensesZmw: 0, refundsZmw: 0, ordersCount: 0 };
    bucketMap.set(label, fresh);
    return fresh;
  };

  const toBucketLabel = (dateVal: Date | string) => {
    const d = typeof dateVal === 'string' ? new Date(`${dateVal}T12:00:00Z`) : new Date(dateVal);
    if (period === 'daily') {
      return `${String(d.getHours()).padStart(2, '0')}:00`;
    }
    return d.toISOString().slice(0, 10);
  };

  for (const s of posRows) {
    posRevenueZmw += s.totalZmw;
    vatCollectedZmw += s.vatZmw;
    if (s.paymentMethod in paymentBreakdown) {
      paymentBreakdown[s.paymentMethod as keyof typeof paymentBreakdown] += s.totalZmw;
    }
    const b = ensureBucket(toBucketLabel(s.createdAt));
    b.salesZmw += s.totalZmw;
    b.ordersCount += 1;
  }

  let onlinePaidRevenueZmw = 0;
  for (const o of paidOnlineRows) {
    onlinePaidRevenueZmw += o.totalZmw;
    if (o.paymentMethod in paymentBreakdown) {
      paymentBreakdown[o.paymentMethod as keyof typeof paymentBreakdown] += o.totalZmw;
    }
    const b = ensureBucket(toBucketLabel(o.paidAt || o.createdAt));
    b.salesZmw += o.totalZmw;
    b.ordersCount += 1;
  }

  let expensesTotalZmw = 0;
  for (const e of expenseRows) {
    expensesTotalZmw += e.amountZmw;
    const label = period === 'daily' ? 'Today Expenses' : e.expenseDate;
    const b = ensureBucket(label);
    b.expensesZmw += e.amountZmw;
  }

  let refundsTotalZmw = 0;
  for (const r of returnRows) {
    refundsTotalZmw += r.refundAmountZmw;
    const b = ensureBucket(toBucketLabel(r.createdAt));
    b.refundsZmw += r.refundAmountZmw;
  }

  const supplierPurchasesZmw = supplierRows.reduce((sum, sp) => sum + sp.amountZmw, 0);
  const grossRevenueZmw = posRevenueZmw + onlinePaidRevenueZmw;
  const netOperatingProfitZmw = grossRevenueZmw - expensesTotalZmw - refundsTotalZmw;

  const productAgg = new Map<
    string,
    { productName: string; category: string; unitsSold: number; revenueZmw: number }
  >();

  for (const item of [...posItemRows, ...onlineItemRows]) {
    const key = `${item.productName}__${item.category}`;
    const existing = productAgg.get(key) || {
      productName: item.productName,
      category: item.category,
      unitsSold: 0,
      revenueZmw: 0,
    };
    existing.unitsSold += item.quantity;
    existing.revenueZmw += item.lineTotalZmw;
    productAgg.set(key, existing);
  }

  const topProducts = Array.from(productAgg.values())
    .sort((a, b) => b.revenueZmw - a.revenueZmw)
    .slice(0, 10)
    .map((p) => ({
      ...p,
      revenueZmw: Number(p.revenueZmw.toFixed(2)),
    }));

  const breakdownRows = Array.from(bucketMap.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([label, val]) => ({
      label,
      salesZmw: Number(val.salesZmw.toFixed(2)),
      expensesZmw: Number(val.expensesZmw.toFixed(2)),
      refundsZmw: Number(val.refundsZmw.toFixed(2)),
      netZmw: Number((val.salesZmw - val.expensesZmw - val.refundsZmw).toFixed(2)),
      ordersCount: val.ordersCount,
    }));

  return {
    period,
    rangeLabel,
    generatedAt: now.toISOString(),
    metrics: {
      posRevenueZmw: Number(posRevenueZmw.toFixed(2)),
      onlinePaidRevenueZmw: Number(onlinePaidRevenueZmw.toFixed(2)),
      grossRevenueZmw: Number(grossRevenueZmw.toFixed(2)),
      vatCollectedZmw: Number(vatCollectedZmw.toFixed(2)),
      expensesTotalZmw: Number(expensesTotalZmw.toFixed(2)),
      refundsTotalZmw: Number(refundsTotalZmw.toFixed(2)),
      supplierPurchasesZmw: Number(supplierPurchasesZmw.toFixed(2)),
      netOperatingProfitZmw: Number(netOperatingProfitZmw.toFixed(2)),
      posOrderCount: posRows.length,
      onlineOrderCount: paidOnlineRows.length,
      expenseCount: expenseRows.length,
      returnCount: returnRows.length,
    },
    paymentBreakdown: {
      cash: Number(paymentBreakdown.cash.toFixed(2)),
      airtel_money: Number(paymentBreakdown.airtel_money.toFixed(2)),
      mtn_momo: Number(paymentBreakdown.mtn_momo.toFixed(2)),
      card: Number(paymentBreakdown.card.toFixed(2)),
    },
    topProducts,
    breakdownRows,
  };
}
