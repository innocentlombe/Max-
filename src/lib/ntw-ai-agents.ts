import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import {
  getOperationalSummary,
  listProductsWithVariants,
  listRecentStockMovements,
  listSalesOrders,
} from '../db/inventory-sales.ts';
import {
  getBusinessReportPayload,
  getLoyaltySummaryPayload,
  listCustomersWithStats,
  listExpensesPayload,
  listReturnsPayload,
  listSuppliersWithPurchases,
} from '../db/enterprise-modules.ts';
import {
  getPublicOnlineOrder,
  listOnlineOrdersForStaff,
} from '../db/online-orders.ts';
import {
  getBusinessSettings,
  getOperatingScheduleStatus,
  listAuditLogs,
  listTeamAccess,
} from '../db/repository.ts';
import { getNotificationManagementOverview } from '../db/notifications-repository.ts';
import { isFcmConfigured } from './push-notifications.ts';
import type {
  NotificationAudienceType,
  NotificationCategoryType,
  NotificationTargetPlatform,
  NtwAgentId,
  NtwAgentMeta,
  NtwChatResponse,
  NtwNotificationDraft,
  UserRole,
} from '../types.ts';

export const NTW_GEMINI_MODEL = 'gemini-4-hydrogen';

export class NtwAiConfigError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 503) {
    super(message);
    this.name = 'NtwAiConfigError';
    this.statusCode = statusCode;
  }
}

export function extractCleanAiErrorMessage(error: any): string {
  const raw = String(error?.message || '').trim();
  if (!raw) {
    return 'NTW AI Chat Assistant encountered an error communicating with the AI service.';
  }
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      const nestedMsg = parsed?.error?.message || parsed?.message;
      if (typeof nestedMsg === 'string' && nestedMsg.trim()) {
        return nestedMsg.trim();
      }
    } catch {
      // Fall through to raw message
    }
  }
  return raw;
}

async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0]
) {
  let lastError: any;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: any) {
      lastError = err;
      const status = Number(err?.status || err?.code || 0);
      const msg = String(err?.message || '');
      const isTransient =
        status === 503 ||
        status === 429 ||
        msg.includes('"code":503') ||
        msg.includes('"status":"UNAVAILABLE"');
      if (!isTransient || attempt === 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
  }
  throw lastError;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new NtwAiConfigError(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Settings > Secrets to enable NTW AI Chat Assistant.',
      503
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type NtwToolName =
  | 'get_store_catalog_and_stock'
  | 'get_stock_movements'
  | 'get_sales_and_online_orders'
  | 'get_customer_directory_and_loyalty'
  | 'get_returns_and_exchanges'
  | 'get_financial_and_supplier_summary'
  | 'get_ceo_executive_briefing'
  | 'prepare_notification_draft';

interface AgentDefinition {
  id: NtwAgentId;
  name: string;
  shortLabel: string;
  roleTitle: string;
  description: string;
  allowedRoles: UserRole[];
  starterPrompts: string[];
  toolNames: NtwToolName[];
  systemInstruction: string;
}

const AGENT_DEFINITIONS: Record<NtwAgentId, AgentDefinition> = {
  customer_support: {
    id: 'customer_support',
    name: 'Customer Support Agent',
    shortLabel: 'Support',
    roleTitle: 'Customer Experience & Order Care',
    description:
      'Resolves sizing, colour, stock availability, payment link, return/exchange, and delivery questions using live inventory and order records.',
    allowedRoles: ['owner', 'manager', 'stock_controller', 'cashier', 'customer_support'],
    starterPrompts: [
      'Which shoes and handbags are currently in stock with available sizes?',
      'Check recent online orders waiting for Airtel Money or MTN MoMo payment.',
      'Summarize recent returns and exchanges so we can prevent repeat sizing issues.',
    ],
    toolNames: [
      'get_store_catalog_and_stock',
      'get_sales_and_online_orders',
      'get_returns_and_exchanges',
    ],
    systemInstruction: `You are the NTW Customer Support Agent for InnoWear Fashion Collection in Lusaka, Zambia (currency ZMW, symbol K).
Help staff resolve customer inquiries professionally, warmly, and accurately.
Always check live catalog, order status, or returns tools before quoting prices, stock counts, sizes, colours, or order details.
Supported payment methods: Cash in-store, Airtel Money, MTN MoMo, Card, and WhatsApp Payment Links.
Keep answers concise, clear, and structured with exact ZMW (K) amounts and SKU/order references.`,
  },
  sales_orders: {
    id: 'sales_orders',
    name: 'Sales & Orders Agent',
    shortLabel: 'Sales & Orders',
    roleTitle: 'POS & Online Order Specialist',
    description:
      'Tracks POS receipts, website & WhatsApp orders, best-selling products, and payment confirmation bottlenecks.',
    allowedRoles: ['owner', 'manager', 'stock_controller', 'cashier', 'customer_support'],
    starterPrompts: [
      'What are today’s POS and online sales totals and our top best-selling items?',
      'List pending online orders that still need payment confirmation or follow-up.',
      'Compare Airtel Money, MTN MoMo, Card, and Cash sales performance.',
    ],
    toolNames: [
      'get_sales_and_online_orders',
      'get_store_catalog_and_stock',
      'get_returns_and_exchanges',
    ],
    systemInstruction: `You are the NTW Sales & Orders Agent for InnoWear Fashion Collection (Zambia, currency ZMW / K).
Analyze in-store POS sales, online website orders, WhatsApp orders, payment statuses, and best-selling items.
Always query live sales/order data first. Present clear figures in ZMW (K) with order references, customer names, payment methods, and actionable next steps for cashiers or online fulfillment.`,
  },
  inventory: {
    id: 'inventory',
    name: 'Inventory Agent',
    shortLabel: 'Inventory',
    roleTitle: 'Stock, SKU & Restock Controller',
    description:
      'Monitors clothes, shoes, handbags, curtains & carpets across sizes and colours, flagging low-stock and out-of-stock variants.',
    allowedRoles: ['owner', 'manager', 'stock_controller', 'cashier'],
    starterPrompts: [
      'Which products or size/colour variants are low on stock or out of stock right now?',
      'Show our stock breakdown across Men’s Fashion, Women’s Fashion, Shoes, Handbags, and Curtains & Carpets.',
      'Summarize the latest stock movements and suggest immediate restock priorities.',
    ],
    toolNames: ['get_store_catalog_and_stock', 'get_stock_movements', 'get_returns_and_exchanges'],
    systemInstruction: `You are the NTW Inventory Agent for InnoWear Fashion Collection in Lusaka, Zambia (currency ZMW / K).
Monitor product SKUs, categories (Men's Fashion, Women's Fashion, Shoes, Handbags, Curtains & Carpets), size/colour variants, stock quantities, reorder levels, and recent stock movements.
Always inspect live catalog and stock movement tools before reporting quantities. Highlight critical out-of-stock or below-reorder variants clearly and suggest practical restock quantities.`,
  },
  customer_reminder: {
    id: 'customer_reminder',
    name: 'Customer Reminder Agent',
    shortLabel: 'Reminders',
    roleTitle: 'Follow-Ups, Loyalty & Payment Nudges',
    description:
      'Identifies unpaid online orders, VIP loyalty balances, and repeat buyers, and drafts ready-to-send customer push or WhatsApp reminders.',
    allowedRoles: ['owner', 'manager', 'customer_support'],
    starterPrompts: [
      'Find pending online orders and draft a polite payment reminder notification for customers.',
      'Which Gold and Black & Gold VIP customers have high loyalty points we should remind?',
      'Draft a new-arrivals and loyalty check-in reminder for our mobile app & website subscribers.',
    ],
    toolNames: [
      'get_customer_directory_and_loyalty',
      'get_sales_and_online_orders',
      'prepare_notification_draft',
    ],
    systemInstruction: `You are the NTW Customer Reminder Agent for InnoWear Fashion Collection (Zambia, ZMW / K).
Your job is to identify customers needing follow-up (pending payment online orders, VIP loyalty members with unredeemed points, or repeat buyers) and compose polite, conversion-friendly reminders.
When the user asks to draft or prepare a customer reminder, call prepare_notification_draft with concise title (<= 90 chars) and body (<= 240 chars) plus optional WhatsApp follow-up text so the Manager or CEO can dispatch it in one click.
Note: Customer notifications require customer permission and an active internet connection on their website or Android device.`,
  },
  marketing: {
    id: 'marketing',
    name: 'Marketing Agent',
    shortLabel: 'Marketing',
    roleTitle: 'Promotions, New Arrivals & Campaigns',
    description:
      'Crafts high-converting Zambia fashion campaigns, seasonal promos, New Arrivals launches, and Android/Web push broadcasts.',
    allowedRoles: ['owner', 'manager', 'customer_support'],
    starterPrompts: [
      'Check our best-selling and high-stock items and create a weekend ZMW promotion campaign.',
      'Draft a New Arrivals push notification for our website and Android app customers.',
      'Suggest a bundle campaign pairing Shoes, Handbags, and Women’s Fashion.',
    ],
    toolNames: [
      'get_store_catalog_and_stock',
      'get_sales_and_online_orders',
      'get_customer_directory_and_loyalty',
      'prepare_notification_draft',
    ],
    systemInstruction: `You are the NTW Marketing Agent for InnoWear Fashion Collection (Zambia, luxury Black & Gold fashion retail, currency ZMW / K).
Ground every campaign in real in-stock products, prices, best-sellers, and subscriber counts. Never promote out-of-stock SKUs as available.
When creating a campaign, you can call prepare_notification_draft to output a ready-to-send push broadcast (title <= 90 chars, body <= 240 chars, category 'promotion' or 'new_arrivals', targetAudience 'customers') and include suggested WhatsApp / social copy in your reply.`,
  },
  financial_analysis: {
    id: 'financial_analysis',
    name: 'Financial Analysis Agent',
    shortLabel: 'Finance',
    roleTitle: 'Profit, Expenses & Cashflow Analyst',
    description:
      'Analyzes ZMW revenue, operating expenses, net profit, refunds, supplier payables, and daily/weekly/monthly margins.',
    allowedRoles: ['owner', 'manager', 'accountant', 'auditor', 'viewer'],
    starterPrompts: [
      'Give me a complete financial health check: total revenue, expenses, net profit, and outstanding balances.',
      'Break down our expenses by category and compare daily vs weekly vs monthly performance.',
      'Which supplier balances are still unpaid and how do refunds affect net operating profit?',
    ],
    toolNames: [
      'get_financial_and_supplier_summary',
      'get_sales_and_online_orders',
      'get_returns_and_exchanges',
    ],
    systemInstruction: `You are the NTW Financial Analysis Agent for InnoWear Fashion Collection (Zambia, currency ZMW / K).
Provide rigorous, audit-accurate financial commentary covering gross revenue (POS + paid online orders), VAT, operating expenses by category, refunds, supplier purchases & unpaid balances, payment method mix (Cash, Airtel Money, MTN MoMo, Card), and net profit.
Always cite live data from tools, never invent numbers, and express all monetary figures clearly in ZMW (e.g., K 1,250.00).`,
  },
  ceo_assistant: {
    id: 'ceo_assistant',
    name: 'CEO Personal Assistant',
    shortLabel: 'CEO Assistant',
    roleTitle: 'Executive Strategy & All-Module Advisor',
    description:
      'Synthesizes cross-module performance, security/audit alerts, staff directory, supplier commitments, and priority decisions for the CEO.',
    allowedRoles: ['owner'],
    starterPrompts: [
      'Give me today’s CEO executive briefing across sales, profit, stock alerts, and pending orders.',
      'What are the top 3 operational risks or urgent actions I should handle right now?',
      'Review team access, recent audit events, notification reach, and supplier balances.',
    ],
    toolNames: [
      'get_ceo_executive_briefing',
      'get_financial_and_supplier_summary',
      'get_store_catalog_and_stock',
      'get_sales_and_online_orders',
      'prepare_notification_draft',
    ],
    systemInstruction: `You are the NTW CEO Personal Assistant for the Founder & CEO of InnoWear Fashion Collection (Zambia, currency ZMW / K).
Act as an executive chief of staff: concise, decisive, numbers-first, and cross-functional across POS, Inventory, CRM, Finance, Suppliers, Employees, Notifications, Online Store, and Security Audit Logs.
Always check live business telemetry first. Structure executive briefings into:
1. Executive Snapshot (Key ZMW & operational figures)
2. Urgent Alerts & Risks (low stock, unpaid orders, supplier balances, security)
3. Recommended CEO Actions (prioritized, concrete next steps).`,
  },
};

export const AGENT_ORDER: NtwAgentId[] = [
  'ceo_assistant',
  'financial_analysis',
  'sales_orders',
  'inventory',
  'customer_support',
  'customer_reminder',
  'marketing',
];

export function listAgentsForRole(role: UserRole): NtwAgentMeta[] {
  return AGENT_ORDER.map((id) => {
    const def = AGENT_DEFINITIONS[id];
    return {
      id: def.id,
      name: def.name,
      shortLabel: def.shortLabel,
      roleTitle: def.roleTitle,
      description: def.description,
      allowedRoles: def.allowedRoles,
      accessible: def.allowedRoles.includes(role),
      starterPrompts: def.starterPrompts,
    };
  });
}

export function isAgentAllowedForRole(agentId: string, role: UserRole): agentId is NtwAgentId {
  if (!(agentId in AGENT_DEFINITIONS)) return false;
  return AGENT_DEFINITIONS[agentId as NtwAgentId].allowedRoles.includes(role);
}

const TOOL_DECLARATIONS: Record<NtwToolName, FunctionDeclaration> = {
  get_store_catalog_and_stock: {
    name: 'get_store_catalog_and_stock',
    description:
      'Fetches active InnoWear products, categories, SKUs, selling prices in ZMW, size/colour variants, stock quantities, and low-stock flags.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description:
            'Optional category filter: mens_fashion, womens_fashion, shoes, bags, curtains_carpets, or all',
        },
        onlyLowStock: {
          type: Type.BOOLEAN,
          description: 'If true, returns primarily variants at or below reorder level or out of stock.',
        },
      },
    },
  },
  get_stock_movements: {
    name: 'get_stock_movements',
    description:
      'Fetches the latest inventory stock movement records (restocks, sales deductions, return restocks, manual adjustments).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.INTEGER,
          description: 'Number of movements to return (max 40).',
        },
      },
    },
  },
  get_sales_and_online_orders: {
    name: 'get_sales_and_online_orders',
    description:
      'Fetches live POS receipts, online storefront/WhatsApp orders, payment statuses, best-selling products, and operational totals.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        statusFilter: {
          type: Type.STRING,
          description: 'Optional online order filter: all, pending, processing, paid, failed.',
        },
      },
    },
  },
  get_customer_directory_and_loyalty: {
    name: 'get_customer_directory_and_loyalty',
    description:
      'Fetches CRM customers, spend totals, loyalty points/tiers, and customer notification subscriber reach.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  get_returns_and_exchanges: {
    name: 'get_returns_and_exchanges',
    description: 'Fetches recent customer refunds and exchanges with restock flags and reasons.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  get_financial_and_supplier_summary: {
    name: 'get_financial_and_supplier_summary',
    description:
      'Fetches comprehensive ZMW financial report (daily, weekly, monthly), operating expenses by category, supplier payables, and payment breakdown.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          description: 'Report period: daily, weekly, or monthly (default monthly).',
        },
      },
    },
  },
  get_ceo_executive_briefing: {
    name: 'get_ceo_executive_briefing',
    description:
      'Fetches executive dashboard KPIs, alerts, business settings, operating schedule, staff access list, notification stats, and recent security/audit logs.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  prepare_notification_draft: {
    name: 'prepare_notification_draft',
    description:
      'Prepares a structured customer/staff notification draft & optional WhatsApp follow-up message that authorized staff can send with one click.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: 'Short push notification headline (max 90 characters).',
        },
        body: {
          type: Type.STRING,
          description: 'Concise push notification body (max 240 characters).',
        },
        category: {
          type: Type.STRING,
          description: 'One of: promotion, new_arrivals, order_update, announcement',
        },
        severity: {
          type: Type.STRING,
          description: 'One of: info, success, warning',
        },
        targetAudience: {
          type: Type.STRING,
          description: 'One of: customers, everyone, all, management',
        },
        targetPlatform: {
          type: Type.STRING,
          description: 'One of: all, website, android',
        },
        whatsappFollowUpText: {
          type: Type.STRING,
          description: 'Optional WhatsApp reminder or campaign message text.',
        },
      },
      required: ['title', 'body', 'category', 'targetAudience'],
    },
  },
};

const TOOL_LABELS: Record<NtwToolName, string> = {
  get_store_catalog_and_stock: 'Live Inventory & Catalog',
  get_stock_movements: 'Stock Movements',
  get_sales_and_online_orders: 'POS Sales & Online Orders',
  get_customer_directory_and_loyalty: 'CRM & Loyalty Directory',
  get_returns_and_exchanges: 'Returns & Exchanges',
  get_financial_and_supplier_summary: 'Finance & Supplier Ledger',
  get_ceo_executive_briefing: 'CEO Executive Telemetry',
  prepare_notification_draft: 'Notification Campaign Draft',
};

async function executeStaffTool(
  toolName: NtwToolName,
  args: Record<string, any>,
  baseUrl: string,
  state: { draft: NtwNotificationDraft | null }
): Promise<Record<string, unknown>> {
  switch (toolName) {
    case 'get_store_catalog_and_stock': {
      const products = await listProductsWithVariants();
      const categoryFilter = String(args?.category || 'all').trim().toLowerCase();
      const onlyLowStock = Boolean(args?.onlyLowStock);

      const filtered = products
        .filter((p) => categoryFilter === 'all' || !categoryFilter || p.category === categoryFilter)
        .map((p) => {
          const variants = p.variants
            .filter((v) => !onlyLowStock || v.stockQty <= v.reorderLevel)
            .map((v) => ({
              variantId: v.id,
              size: v.size,
              colour: v.colour,
              stockQty: v.stockQty,
              reorderLevel: v.reorderLevel,
              lowStock: v.stockQty <= v.reorderLevel,
            }));
          return {
            id: p.id,
            sku: p.sku,
            name: p.name,
            category: p.category,
            sellingPriceZmw: p.sellingPriceZmw,
            costPriceZmw: p.costPriceZmw,
            totalStock: p.totalStock,
            variants,
          };
        })
        .filter((p) => !onlyLowStock || p.variants.length > 0 || p.totalStock === 0);

      const categoryTotals: Record<string, { products: number; units: number }> = {};
      for (const p of products) {
        const current = categoryTotals[p.category] || { products: 0, units: 0 };
        current.products += 1;
        current.units += p.totalStock;
        categoryTotals[p.category] = current;
      }

      return {
        totalActiveProducts: products.length,
        totalUnitsInStock: products.reduce((sum, p) => sum + p.totalStock, 0),
        categoryTotals,
        products: filtered.slice(0, 60),
      };
    }

    case 'get_stock_movements': {
      const limit = Math.min(Math.max(Number(args?.limit) || 20, 1), 40);
      const movements = await listRecentStockMovements(limit);
      return {
        movements: movements.map((m) => ({
          id: m.id,
          productName: m.productName,
          size: m.size,
          colour: m.colour,
          changeQty: m.changeQty,
          reason: m.reason,
          reference: m.reference,
          createdAt: new Date(m.createdAt).toISOString(),
        })),
      };
    }

    case 'get_sales_and_online_orders': {
      const statusFilter = String(args?.statusFilter || 'all').trim().toLowerCase();
      const [summary, posSales, onlineOrders] = await Promise.all([
        getOperationalSummary(),
        listSalesOrders(25),
        listOnlineOrdersForStaff(baseUrl, 30),
      ]);

      const filteredOnline =
        statusFilter && statusFilter !== 'all'
          ? onlineOrders.filter((o) => o.paymentStatus === statusFilter)
          : onlineOrders;

      return {
        kpis: {
          todaySalesZmw: summary.todaySalesZmw,
          todayOrdersCount: summary.todayOrdersCount,
          totalOrdersCount: summary.totalOrdersCount,
          totalRevenueZmw: summary.totalRevenueZmw,
          outstandingOnlineOrdersCount: summary.outstandingOnlineOrdersCount,
          outstandingOnlineOrdersZmw: summary.outstandingOnlineOrdersZmw,
          bestSellingProducts: summary.bestSellingProducts,
        },
        recentPosSales: posSales.slice(0, 15).map((s) => ({
          receiptNumber: s.receiptNumber,
          customerName: s.customerName,
          paymentMethod: s.paymentMethod,
          totalZmw: s.totalZmw,
          createdAt: new Date(s.createdAt).toISOString(),
          items: s.items.map((i) => `${i.quantity}x ${i.productName} (${i.size}/${i.colour})`),
        })),
        onlineOrders: filteredOnline.slice(0, 20).map((o) => ({
          orderRef: o.orderRef,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          paymentOption: o.paymentOption,
          paymentMethod: o.paymentMethod,
          paymentStatus: o.paymentStatus,
          totalZmw: o.totalZmw,
          deliveryAddress: o.deliveryAddress,
          createdAt: o.createdAt,
          items: o.items.map((i) => `${i.quantity}x ${i.productName} (${i.size}/${i.colour})`),
        })),
      };
    }

    case 'get_customer_directory_and_loyalty': {
      const [customers, loyalty, notifOverview] = await Promise.all([
        listCustomersWithStats(),
        getLoyaltySummaryPayload(),
        getNotificationManagementOverview({
          vapidConfigured: true,
          fcmConfigured: isFcmConfigured(),
        }),
      ]);

      return {
        totalCustomers: customers.length,
        loyaltySummary: loyalty.summary,
        notificationSubscribers: {
          customerSubscribers: notifOverview.stats.customerSubscribers,
          websiteCustomers: notifOverview.stats.websiteCustomers,
          androidDevices: notifOverview.stats.totalAndroidDevices,
        },
        topCustomers: customers.slice(0, 25).map((c) => ({
          id: c.id,
          fullName: c.fullName,
          phone: c.phone,
          tier: c.tier,
          loyaltyPoints: c.loyaltyPoints,
          purchaseCount: c.purchaseCount,
          totalSpentZmw: c.totalSpentZmw,
          lastPurchaseAt: c.lastPurchaseAt,
        })),
        recentLoyaltyTransactions: loyalty.transactions.slice(0, 15),
      };
    }

    case 'get_returns_and_exchanges': {
      const payload = await listReturnsPayload(30);
      return {
        summary: payload.summary,
        returns: payload.returns.slice(0, 20),
      };
    }

    case 'get_financial_and_supplier_summary': {
      const rawPeriod = String(args?.period || 'monthly').trim().toLowerCase();
      const period = rawPeriod === 'daily' || rawPeriod === 'weekly' ? rawPeriod : 'monthly';
      const [summary, report, expenses, suppliers] = await Promise.all([
        getOperationalSummary(),
        getBusinessReportPayload(period),
        listExpensesPayload(50),
        listSuppliersWithPurchases(),
      ]);

      return {
        allTimeSnapshot: {
          totalRevenueZmw: summary.totalRevenueZmw,
          totalExpensesZmw: summary.totalExpensesZmw,
          totalRefundsZmw: summary.totalRefundsZmw,
          netProfitZmw: summary.netProfitZmw,
          outstandingOnlineOrdersZmw: summary.outstandingOnlineOrdersZmw,
          outstandingSuppliersZmw: summary.outstandingSuppliersZmw,
          outstandingPaymentsZmw: summary.outstandingPaymentsZmw,
          monthlySalesTrend: summary.monthlySales,
        },
        periodReport: {
          period: report.period,
          rangeLabel: report.rangeLabel,
          metrics: report.metrics,
          paymentBreakdown: report.paymentBreakdown,
          topProducts: report.topProducts,
        },
        expensesSummary: expenses.summary,
        recentExpenses: expenses.expenses.slice(0, 15),
        suppliersSummary: suppliers.summary,
        suppliersWithBalances: suppliers.suppliers
          .filter((s) => s.balanceDueZmw > 0)
          .map((s) => ({
            companyName: s.companyName,
            contactName: s.contactName,
            phone: s.phone,
            balanceDueZmw: s.balanceDueZmw,
            paymentTerms: s.paymentTerms,
          })),
      };
    }

    case 'get_ceo_executive_briefing': {
      const [settings, schedule, summary, team, auditLogs, notifOverview] = await Promise.all([
        getBusinessSettings(),
        getOperatingScheduleStatus(),
        getOperationalSummary(),
        listTeamAccess(),
        listAuditLogs(20, 'all'),
        getNotificationManagementOverview({
          vapidConfigured: true,
          fcmConfigured: isFcmConfigured(),
        }),
      ]);

      return {
        business: {
          businessName: settings.businessName,
          headquarters: settings.headquarters,
          currencyCode: settings.currencyCode,
          currencySymbol: settings.currencySymbol,
          taxRatePercent: settings.taxRatePercent,
          operatingSchedule: schedule,
        },
        kpis: {
          todaySalesZmw: summary.todaySalesZmw,
          todayOrdersCount: summary.todayOrdersCount,
          totalRevenueZmw: summary.totalRevenueZmw,
          totalExpensesZmw: summary.totalExpensesZmw,
          netProfitZmw: summary.netProfitZmw,
          totalOrdersCount: summary.totalOrdersCount,
          totalProductsCount: summary.totalProductsCount,
          totalStockUnits: summary.totalStockUnits,
          lowStockCount: summary.lowStockCount,
          totalCustomersCount: summary.totalCustomersCount,
          outstandingOnlineOrdersZmw: summary.outstandingOnlineOrdersZmw,
          outstandingSuppliersZmw: summary.outstandingSuppliersZmw,
          bestSellingProducts: summary.bestSellingProducts,
          businessAlerts: summary.businessAlerts,
        },
        teamOverview: {
          authorizedCount: team.authorizedEmails.length,
          profilesCount: team.profiles.length,
          activeProfiles: team.profiles.map((p) => ({
            displayName: p.displayName,
            email: p.email,
            role: p.role,
            status: p.status,
            lastLoginAt: p.lastLoginAt,
          })),
        },
        notificationReach: notifOverview.stats,
        recentAuditLogs: auditLogs.slice(0, 12),
      };
    }

    case 'prepare_notification_draft': {
      const title = String(args?.title || '').trim().slice(0, 90);
      const body = String(args?.body || '').trim().slice(0, 240);
      const rawCat = String(args?.category || 'promotion').trim().toLowerCase();
      const category: NotificationCategoryType = (
        ['promotion', 'new_arrivals', 'order_update', 'announcement'].includes(rawCat)
          ? rawCat
          : 'promotion'
      ) as NotificationCategoryType;

      const rawSev = String(args?.severity || 'info').trim().toLowerCase();
      const severity = (
        ['info', 'success', 'warning'].includes(rawSev) ? rawSev : 'info'
      ) as 'info' | 'success' | 'warning';

      const rawAudience = String(args?.targetAudience || 'customers').trim().toLowerCase();
      const targetAudience: NotificationAudienceType = (
        ['customers', 'everyone', 'all', 'management'].includes(rawAudience)
          ? rawAudience
          : 'customers'
      ) as NotificationAudienceType;

      const rawPlatform = String(args?.targetPlatform || 'all').trim().toLowerCase();
      const targetPlatform: NotificationTargetPlatform =
        rawPlatform === 'website' || rawPlatform === 'android' ? rawPlatform : 'all';

      const whatsappFollowUpText = String(args?.whatsappFollowUpText || '').trim();

      if (title && body) {
        state.draft = {
          kind: 'notification',
          title,
          body,
          category,
          severity,
          targetAudience,
          targetPlatform,
          targetDepartment: targetAudience === 'customers' ? 'store' : 'notifications',
          whatsappFollowUpText: whatsappFollowUpText || undefined,
        };
      }

      return {
        prepared: Boolean(state.draft),
        draft: state.draft,
        deliveryNote:
          'Draft attached to response. Authorized Management/CEO can dispatch it with one click when connected to the internet; customers receive alerts only if they granted notification permission.',
      };
    }
  }
}

export async function runNtwAgentChat(params: {
  agentId: NtwAgentId;
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  extraContext?: string;
  actorName: string;
  actorRole: UserRole;
  baseUrl: string;
}): Promise<NtwChatResponse> {
  const def = AGENT_DEFINITIONS[params.agentId];
  if (!def) {
    throw new NtwAiConfigError('Unknown NTW AI agent requested.', 400);
  }
  if (!def.allowedRoles.includes(params.actorRole)) {
    throw new NtwAiConfigError(
      `Your role (${params.actorRole}) does not have access to ${def.name}.`,
      403
    );
  }

  const ai = getGeminiClient();

  const recentHistory: Content[] = (params.history || [])
    .slice(-10)
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.trim().slice(0, 4000) }],
    }));

  const userPrompt = params.extraContext?.trim()
    ? `${params.message.trim()}\n\n[Attached Context from Staff Workspace]\n${params.extraContext.trim().slice(0, 3500)}`
    : params.message.trim();

  const contents: Content[] = [
    ...recentHistory,
    {
      role: 'user',
      parts: [{ text: userPrompt }],
    },
  ];

  const agentTools = def.toolNames.map((t) => TOOL_DECLARATIONS[t]);
  const toolsUsedSet = new Set<string>();
  const toolState: { draft: NtwNotificationDraft | null } = { draft: null };

  const systemInstruction = `${def.systemInstruction}\nCurrent signed-in user: ${params.actorName} (${params.actorRole}). Current server time (UTC): ${new Date().toISOString()}.`;

  let finalText = '';
  const maxRounds = 4;

  for (let round = 0; round < maxRounds; round += 1) {
    const response = await generateContentWithRetry(ai, {
      model: NTW_GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ functionDeclarations: agentTools }],
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      finalText = (response.text || '').trim();
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts = [];
    for (const call of functionCalls) {
      const toolName = call.name as NtwToolName;
      let toolResult: Record<string, unknown>;
      if (!def.toolNames.includes(toolName)) {
        toolResult = { error: `Tool "${call.name}" is not authorized for ${def.name}.` };
      } else {
        toolsUsedSet.add(TOOL_LABELS[toolName] || toolName);
        try {
          toolResult = await executeStaffTool(
            toolName,
            (call.args as Record<string, any>) || {},
            params.baseUrl,
            toolState
          );
        } catch (err: any) {
          toolResult = { error: err?.message || `Failed executing ${toolName}.` };
        }
      }

      responseParts.push({
        functionResponse: {
          id: call.id,
          name: call.name,
          response: toolResult,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  if (!finalText) {
    const followUp = await generateContentWithRetry(ai, {
      model: NTW_GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    finalText = (followUp.text || '').trim();
  }

  if (!finalText) {
    throw new NtwAiConfigError(
      'NTW AI Assistant returned an empty response. Please try rephrasing your question.',
      502
    );
  }

  return {
    agentId: def.id,
    model: NTW_GEMINI_MODEL,
    reply: finalText,
    toolsUsed: Array.from(toolsUsedSet),
    actionDraft: toolState.draft,
    createdAt: new Date().toISOString(),
  };
}

// --- Public Storefront Customer Support Agent (Strictly Public Data Only) ---

const STOREFRONT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_public_storefront_catalog',
    description:
      'Fetches public InnoWear Fashion Collection products, ZMW prices, categories, descriptions, and available sizes/colours currently in stock.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        searchQuery: {
          type: Type.STRING,
          description: 'Optional product name, category, size, or colour keyword.',
        },
      },
    },
  },
  {
    name: 'get_public_store_info',
    description:
      'Fetches InnoWear showroom location, WhatsApp/phone contact, currency, operating hours, and supported online payment methods.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'lookup_verified_customer_order',
    description:
      'Looks up a specific customer online order ONLY when the shopper supplies both orderRef and paymentToken.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        orderRef: { type: Type.STRING, description: 'Order reference (e.g. IW-ORD-...).' },
        paymentToken: { type: Type.STRING, description: 'Order verification token.' },
      },
      required: ['orderRef', 'paymentToken'],
    },
  },
];

export async function runStorefrontSupportChat(params: {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  baseUrl: string;
}): Promise<{
  model: string;
  reply: string;
  toolsUsed: string[];
  createdAt: string;
}> {
  const ai = getGeminiClient();

  const recentHistory: Content[] = (params.history || [])
    .slice(-8)
    .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.trim().slice(0, 2000) }],
    }));

  const contents: Content[] = [
    ...recentHistory,
    { role: 'user', parts: [{ text: params.message.trim() }] },
  ];

  const systemInstruction = `You are the NTW Customer Support Assistant on the InnoWear Fashion Collection online store (Zambia, ZMW / K).
You help shoppers browse products, check available sizes & colours, compare ZMW prices, understand Airtel Money / MTN MoMo / Card / WhatsApp Payment Link checkout, and learn about Lusaka delivery or notification permissions.
STRICT PRIVACY RULES:
- Only use the public storefront tools provided.
- Never invent product prices, stock, or order statuses.
- Never share internal business finances, cost prices, supplier details, or other customers' information.
- Keep answers friendly, concise, and helpful.`;

  const toolsUsedSet = new Set<string>();
  let finalText = '';

  for (let round = 0; round < 3; round += 1) {
    const response = await generateContentWithRetry(ai, {
      model: NTW_GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        tools: [{ functionDeclarations: STOREFRONT_TOOLS }],
      },
    });

    const candidateContent = response.candidates?.[0]?.content;
    const functionCalls = response.functionCalls;

    if (!functionCalls || functionCalls.length === 0) {
      finalText = (response.text || '').trim();
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts = [];
    for (const call of functionCalls) {
      const args = (call.args as Record<string, any>) || {};
      let result: Record<string, unknown>;

      if (call.name === 'get_public_storefront_catalog') {
        toolsUsedSet.add('Storefront Catalog');
        const query = String(args.searchQuery || '').trim().toLowerCase();
        const products = await listProductsWithVariants();
        const matched = products
          .filter((p) => {
            if (!query) return true;
            return (
              p.name.toLowerCase().includes(query) ||
              p.category.toLowerCase().includes(query) ||
              p.description.toLowerCase().includes(query) ||
              p.variants.some(
                (v) =>
                  v.size.toLowerCase().includes(query) || v.colour.toLowerCase().includes(query)
              )
            );
          })
          .slice(0, 35)
          .map((p) => ({
            sku: p.sku,
            name: p.name,
            category: p.category,
            priceZmw: p.sellingPriceZmw,
            description: p.description,
            inStock: p.totalStock > 0,
            availableVariants: p.variants
              .filter((v) => v.stockQty > 0)
              .map((v) => ({
                size: v.size,
                colour: v.colour,
                inStockCount: v.stockQty,
              })),
          }));
        result = { products: matched };
      } else if (call.name === 'get_public_store_info') {
        toolsUsedSet.add('Store Contact & Policies');
        const [settings, schedule] = await Promise.all([
          getBusinessSettings(),
          getOperatingScheduleStatus(),
        ]);
        result = {
          businessName: settings.businessName,
          tagline: settings.tagline,
          headquarters: settings.headquarters,
          phone: settings.phone,
          currency: `${settings.currencyCode} (${settings.currencySymbol})`,
          paymentOptions: [
            'Pay on Website (Airtel Money, MTN MoMo, Card)',
            'WhatsApp Payment Link',
          ],
          notificationsPolicy:
            'Customers can enable real-time order & promotion alerts in the Store Alerts bell (requires notification permission and internet connection).',
          operatingHours: schedule,
        };
      } else if (call.name === 'lookup_verified_customer_order') {
        toolsUsedSet.add('Verified Order Lookup');
        const orderRef = String(args.orderRef || '').trim();
        const paymentToken = String(args.paymentToken || '').trim();
        if (!orderRef || !paymentToken) {
          result = {
            error: 'Both orderRef and paymentToken are required to verify order ownership.',
          };
        } else {
          try {
            const order = await getPublicOnlineOrder(orderRef, paymentToken, params.baseUrl);
            result = {
              orderRef: order.orderRef,
              paymentStatus: order.paymentStatus,
              paymentMethod: order.paymentMethod,
              totalZmw: order.totalZmw,
              deliveryAddress: order.deliveryAddress,
              items: order.items.map((i) => ({
                productName: i.productName,
                size: i.size,
                colour: i.colour,
                quantity: i.quantity,
                lineTotalZmw: i.lineTotalZmw,
              })),
            };
          } catch (err: any) {
            result = { error: err?.message || 'Unable to verify order reference and token.' };
          }
        }
      } else {
        result = { error: 'Unsupported storefront tool.' };
      }

      responseParts.push({
        functionResponse: {
          id: call.id,
          name: call.name,
          response: result,
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  if (!finalText) {
    throw new NtwAiConfigError(
      'Unable to generate a support response right now. Please try again.',
      502
    );
  }

  return {
    model: NTW_GEMINI_MODEL,
    reply: finalText,
    toolsUsed: Array.from(toolsUsedSet),
    createdAt: new Date().toISOString(),
  };
}
