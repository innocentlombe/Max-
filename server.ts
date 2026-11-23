import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AuthRequest,
  requireActiveMember,
  requireAuth,
  requireDashboardUnlocked,
  requireManagerOrOwner,
  requireOwner,
  requirePosStaff,
} from './src/middleware/auth.ts';
import {
  addVariantToProduct,
  adjustVariantStock,
  createProductWithVariants,
  deleteProductById,
  getOperationalSummary,
  listProductsWithVariants,
  listRecentStockMovements,
  listSalesOrders,
  recordPosSale,
} from './src/db/inventory-sales.ts';
import {
  authorizeStaffEmail,
  createPlanningItem,
  getBusinessSettings,
  getDashboardLockRecord,
  listAuditLogs,
  listPlanningItems,
  listRoadmapStages,
  listTeamAccess,
  recordAuditLog,
  removeAuthorizedEmail,
  saveDashboardLockHash,
  togglePlanningItem,
  updateBusinessSettings,
  updateProfileAccess,
} from './src/db/repository.ts';
import {
  getEnvManagementPasscode,
  hashDashboardPassword,
  issueDashboardUnlockToken,
  verifyDashboardPasswordHash,
  verifyPlainPasscodeConstantTime,
} from './src/lib/dashboard-lock.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '100kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'innowear-iems' });
});

app.get('/api/auth/session', requireAuth, (req: AuthRequest, res) => {
  res.json({
    profile: req.profile,
    isOwner: req.profile?.role === 'owner' && req.profile?.status === 'active',
  });
});

app.get(
  '/api/dashboard-lock/status',
  requireAuth,
  requireActiveMember,
  async (_req: AuthRequest, res) => {
    try {
      const envCode = getEnvManagementPasscode();
      const record = envCode ? null : await getDashboardLockRecord();
      res.json({
        configured: Boolean(envCode || record),
        envManaged: Boolean(envCode),
      });
    } catch (error: any) {
      console.error('Failed to check dashboard lock status:', error);
      res.status(500).json({ error: error?.message || 'Unable to check lock status.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/setup',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const envCode = getEnvManagementPasscode();
      if (envCode) {
        return res.status(409).json({
          error: 'Dashboard lock is already managed via MANAGEMENT_PASSCODE environment configuration.',
        });
      }

      const existing = await getDashboardLockRecord();
      if (existing) {
        return res.status(409).json({
          error: 'Dashboard lock password is already set. Use Change Password in Settings.',
        });
      }

      const password = String(req.body?.password || '');
      if (password.length < 4 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      }

      const hash = hashDashboardPassword(password);
      await saveDashboardLockHash(req.user!.uid, req.profile!.email, hash, true);
      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.status(201).json({ configured: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to set dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to set dashboard lock password.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/verify',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const password = String(req.body?.password || '');
      if (!password) {
        return res.status(400).json({ error: 'Enter the dashboard lock password.' });
      }

      const envCode = getEnvManagementPasscode();
      let valid = false;

      if (envCode) {
        valid = verifyPlainPasscodeConstantTime(password, envCode);
      } else {
        const record = await getDashboardLockRecord();
        if (!record) {
          return res.status(400).json({
            error: 'No dashboard lock password has been set yet.',
          });
        }
        valid = verifyDashboardPasswordHash(password, record.passwordHash);
      }

      if (!valid) {
        await recordAuditLog({
          actorUid: req.user!.uid,
          actorEmail: req.profile!.email,
          action: 'DASHBOARD_UNLOCK_FAILED',
          target: 'management_lock',
          details: 'Incorrect password entered for restricted dashboards',
        });
        return res.status(401).json({ error: 'Incorrect password. Access denied.' });
      }

      await recordAuditLog({
        actorUid: req.user!.uid,
        actorEmail: req.profile!.email,
        action: 'DASHBOARD_UNLOCKED',
        target: 'management_lock',
        details: 'Unlocked restricted executive and management dashboards',
      });

      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.json({ unlocked: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to verify dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to verify password.' });
    }
  }
);

app.post(
  '/api/dashboard-lock/change',
  requireAuth,
  requireOwner,
  async (req: AuthRequest, res) => {
    try {
      const envCode = getEnvManagementPasscode();
      if (envCode) {
        return res.status(400).json({
          error: 'Dashboard lock is controlled by the MANAGEMENT_PASSCODE environment secret.',
        });
      }

      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');

      if (newPassword.length < 4 || newPassword.length > 128) {
        return res.status(400).json({ error: 'New password must be between 4 and 128 characters.' });
      }

      const existing = await getDashboardLockRecord();
      if (existing) {
        if (!currentPassword || !verifyDashboardPasswordHash(currentPassword, existing.passwordHash)) {
          return res.status(401).json({ error: 'Current dashboard lock password is incorrect.' });
        }
      }

      const nextHash = hashDashboardPassword(newPassword);
      await saveDashboardLockHash(req.user!.uid, req.profile!.email, nextHash, !existing);
      const unlockToken = issueDashboardUnlockToken(req.user!.uid);
      res.json({ updated: true, unlockToken });
    } catch (error: any) {
      console.error('Failed to change dashboard lock password:', error);
      res.status(500).json({ error: error?.message || 'Unable to update dashboard password.' });
    }
  }
);

app.get(
  '/api/dashboard',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const [settings, stages, planning, operations] = await Promise.all([
        getBusinessSettings(),
        listRoadmapStages(),
        listPlanningItems(),
        getOperationalSummary(),
      ]);

      const isOwner = req.profile?.role === 'owner';
      let teamCount = 1;
      let pendingCount = 0;
      let logs: Awaited<ReturnType<typeof listAuditLogs>> = [];

      if (isOwner) {
        const [access, recentLogs] = await Promise.all([
          listTeamAccess(),
          listAuditLogs(15),
        ]);
        teamCount = access.profiles.filter((p) => p.status === 'active').length;
        pendingCount = access.profiles.filter((p) => p.status === 'pending').length;
        logs = recentLogs;
      }

      res.json({
        profile: req.profile,
        businessSettings: settings,
        roadmapStages: stages,
        planningItems: planning,
        summary: {
          activeStaffCount: teamCount,
          pendingRequestsCount: pendingCount,
          completedStages: planning.filter((p) => p.isCompleted).length,
          totalStages: planning.length,
          ...operations,
        },
        auditLogs: logs,
      });
    } catch (error: any) {
      console.error('Failed to load dashboard:', error);
      res.status(500).json({ error: error?.message || 'Failed to load dashboard data.' });
    }
  }
);

app.patch(
  '/api/business-settings',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const businessName = String(body.businessName || '').trim();
      const legalName = String(body.legalName || '').trim();
      const tagline = String(body.tagline || '').trim();
      const currencyCode = String(body.currencyCode || 'ZMW').trim().toUpperCase();
      const currencySymbol = String(body.currencySymbol || 'K').trim();
      const taxRatePercent = 0;
      const fiscalYearStart = String(body.fiscalYearStart || 'January').trim();
      const headquarters = String(body.headquarters || '').trim();
      const phone = String(body.phone || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const receiptFooter = String(body.receiptFooter || '').trim();

      if (!businessName || businessName.length > 80) {
        return res.status(400).json({ error: 'Business name is required (max 80 characters).' });
      }
      if (!legalName || legalName.length > 120) {
        return res.status(400).json({ error: 'Legal entity name is required (max 120 characters).' });
      }
      if (!currencyCode || currencyCode.length > 6) {
        return res.status(400).json({ error: 'Valid currency code is required.' });
      }
      if (!currencySymbol || currencySymbol.length > 6) {
        return res.status(400).json({ error: 'Valid currency symbol is required.' });
      }
      if (!headquarters || headquarters.length > 120) {
        return res.status(400).json({ error: 'Headquarters location is required.' });
      }
      if (!email || !email.includes('@')) {
        return res.status(400).json({ error: 'Valid contact email is required.' });
      }

      const updated = await updateBusinessSettings(
        req.user!.uid,
        req.profile!.email,
        {
          businessName,
          legalName,
          tagline: tagline.slice(0, 140),
          currencyCode,
          currencySymbol,
          taxRatePercent,
          fiscalYearStart: fiscalYearStart.slice(0, 24),
          headquarters,
          phone: phone.slice(0, 40),
          email,
          receiptFooter: receiptFooter.slice(0, 200),
        }
      );

      res.json({ businessSettings: updated });
    } catch (error: any) {
      console.error('Failed to update business settings:', error);
      res.status(500).json({ error: error?.message || 'Failed to update business settings.' });
    }
  }
);

app.get('/api/access', requireAuth, requireOwner, requireDashboardUnlocked, async (_req: AuthRequest, res) => {
  try {
    const data = await listTeamAccess();
    res.json(data);
  } catch (error: any) {
    console.error('Failed to load team access:', error);
    res.status(500).json({ error: error?.message || 'Failed to load team access.' });
  }
});

app.post(
  '/api/access/authorize',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const email = String(body.email || '').trim().toLowerCase();
      const displayName = String(body.displayName || '').trim();
      const assignedRole = String(body.assignedRole || '').trim().toLowerCase();
      const notes = String(body.notes || '').trim();

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: 'Enter a valid team email address.' });
      }
      if (!displayName || displayName.length > 80) {
        return res.status(400).json({ error: 'Display name is required (max 80 characters).' });
      }
      if (assignedRole !== 'manager' && assignedRole !== 'cashier' && assignedRole !== 'viewer') {
        return res.status(400).json({
          error: 'Role must be manager, cashier, or viewer. Owner promotion is restricted to the database administration console.',
        });
      }

      const record = await authorizeStaffEmail(req.user!.uid, req.profile!.email, {
        email,
        displayName,
        assignedRole,
        notes: notes.slice(0, 200),
      });

      res.status(201).json({ authorizedEmail: record });
    } catch (error: any) {
      console.error('Failed to authorize team email:', error);
      res.status(500).json({ error: error?.message || 'Failed to authorize team email.' });
    }
  }
);

app.patch(
  '/api/access/profiles/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid profile identifier.' });
      }

      const body = req.body ?? {};
      const role = String(body.role || '').trim().toLowerCase();
      const status = String(body.status || '').trim().toLowerCase();

      if (role !== 'manager' && role !== 'cashier' && role !== 'viewer') {
        return res.status(400).json({
          error: 'Role must be manager, cashier, or viewer. Owner accounts are managed via the database console.',
        });
      }
      if (status !== 'active' && status !== 'suspended') {
        return res.status(400).json({ error: 'Status must be active or suspended.' });
      }

      const updated = await updateProfileAccess(
        req.user!.uid,
        req.profile!.email,
        id,
        { role, status }
      );

      res.json({ profile: updated });
    } catch (error: any) {
      console.error('Failed to update profile access:', error);
      res.status(400).json({ error: error?.message || 'Failed to update profile access.' });
    }
  }
);

app.delete(
  '/api/access/authorized/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid authorization identifier.' });
      }

      const result = await removeAuthorizedEmail(
        req.user!.uid,
        req.profile!.email,
        id
      );

      res.json(result);
    } catch (error: any) {
      console.error('Failed to remove authorized email:', error);
      res.status(400).json({ error: error?.message || 'Failed to remove authorized email.' });
    }
  }
);

app.get('/api/audit-logs', requireAuth, requireOwner, requireDashboardUnlocked, async (_req: AuthRequest, res) => {
  try {
    const logs = await listAuditLogs(50);
    res.json({ auditLogs: logs });
  } catch (error: any) {
    console.error('Failed to fetch audit logs:', error);
    res.status(500).json({ error: error?.message || 'Failed to fetch audit logs.' });
  }
});

app.patch(
  '/api/planning-tracker/:id',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid planning item identifier.' });
      }
      if (typeof req.body?.isCompleted !== 'boolean') {
        return res.status(400).json({ error: 'isCompleted boolean value is required.' });
      }
      const updated = await togglePlanningItem(
        req.user!.uid,
        req.profile!.email,
        id,
        req.body.isCompleted
      );
      res.json({ planningItem: updated });
    } catch (error: any) {
      console.error('Failed to toggle planning item:', error);
      res.status(400).json({ error: error?.message || 'Failed to update planning tracker.' });
    }
  }
);

app.post(
  '/api/planning-tracker',
  requireAuth,
  requireOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const subtitle = String(req.body?.subtitle || '').trim();
      const department = String(req.body?.department || 'overview').trim();
      if (!title || title.length > 100) {
        return res.status(400).json({ error: 'Milestone title is required (max 100 characters).' });
      }
      if (!subtitle || subtitle.length > 160) {
        return res.status(400).json({ error: 'Milestone summary is required (max 160 characters).' });
      }
      const created = await createPlanningItem(req.user!.uid, req.profile!.email, {
        title,
        subtitle,
        department,
      });
      res.status(201).json({ planningItem: created });
    } catch (error: any) {
      console.error('Failed to create planning item:', error);
      res.status(500).json({ error: error?.message || 'Failed to add planning milestone.' });
    }
  }
);

app.get('/api/products', requireAuth, requireActiveMember, async (_req: AuthRequest, res) => {
  try {
    const [catalog, movements] = await Promise.all([
      listProductsWithVariants(),
      listRecentStockMovements(30),
    ]);
    res.json({ products: catalog, movements });
  } catch (error: any) {
    console.error('Failed to load inventory:', error);
    res.status(500).json({ error: error?.message || 'Failed to load products.' });
  }
});

app.post(
  '/api/products',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const sku = String(body.sku || '').trim().toUpperCase();
      const name = String(body.name || '').trim();
      const category = String(body.category || '').trim().toLowerCase();
      const costPriceZmw = Number(body.costPriceZmw || 0);
      const sellingPriceZmw = Number(body.sellingPriceZmw);
      const description = String(body.description || '').trim();
      const rawVariants = Array.isArray(body.variants) ? body.variants : [];

      if (!sku || sku.length > 40) {
        return res.status(400).json({ error: 'Product SKU is required (max 40 characters).' });
      }
      if (!name || name.length > 120) {
        return res.status(400).json({ error: 'Product name is required (max 120 characters).' });
      }
      if (category !== 'clothes' && category !== 'shoes' && category !== 'bags') {
        return res.status(400).json({ error: 'Category must be clothes, shoes, or bags.' });
      }
      if (!Number.isFinite(costPriceZmw) || costPriceZmw < 0) {
        return res.status(400).json({ error: 'Cost price must be 0 or greater.' });
      }
      if (!Number.isFinite(sellingPriceZmw) || sellingPriceZmw <= 0) {
        return res.status(400).json({ error: 'Selling price in ZMW must be greater than 0.' });
      }
      if (rawVariants.length === 0 || rawVariants.length > 30) {
        return res.status(400).json({ error: 'Add between 1 and 30 size/colour variants.' });
      }

      const variants = rawVariants.map((v: any) => {
        const size = String(v?.size || '').trim();
        const colour = String(v?.colour || '').trim();
        const stockQty = Number(v?.stockQty ?? 0);
        const reorderLevel = Number(v?.reorderLevel ?? 3);
        if (!size || size.length > 30) {
          throw new Error('Every variant must specify a valid size.');
        }
        if (!colour || colour.length > 40) {
          throw new Error('Every variant must specify a valid colour.');
        }
        if (!Number.isInteger(stockQty) || stockQty < 0) {
          throw new Error('Initial stock quantity must be a whole number (0 or greater).');
        }
        if (!Number.isInteger(reorderLevel) || reorderLevel < 0) {
          throw new Error('Reorder level must be 0 or greater.');
        }
        return { size, colour, stockQty, reorderLevel };
      });

      const created = await createProductWithVariants(req.user!.uid, req.profile!.email, {
        sku,
        name,
        category,
        costPriceZmw,
        sellingPriceZmw,
        description: description.slice(0, 300),
        variants,
      });

      res.status(201).json({ product: created });
    } catch (error: any) {
      console.error('Failed to create product:', error);
      res.status(400).json({ error: error?.message || 'Failed to add product.' });
    }
  }
);

app.delete(
  '/api/products/:id',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const result = await deleteProductById(req.user!.uid, req.profile!.email, productId);
      res.json(result);
    } catch (error: any) {
      console.error('Failed to delete product:', error);
      res.status(400).json({ error: error?.message || 'Failed to delete product.' });
    }
  }
);

app.post(
  '/api/products/:id/variants',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const size = String(req.body?.size || '').trim();
      const colour = String(req.body?.colour || '').trim();
      const stockQty = Number(req.body?.stockQty ?? 0);
      const reorderLevel = Number(req.body?.reorderLevel ?? 3);

      if (!size || size.length > 30) {
        return res.status(400).json({ error: 'Size is required.' });
      }
      if (!colour || colour.length > 40) {
        return res.status(400).json({ error: 'Colour is required.' });
      }
      if (!Number.isInteger(stockQty) || stockQty < 0) {
        return res.status(400).json({ error: 'Stock quantity must be 0 or greater.' });
      }

      const variant = await addVariantToProduct(req.user!.uid, req.profile!.email, productId, {
        size,
        colour,
        stockQty,
        reorderLevel: Number.isInteger(reorderLevel) && reorderLevel >= 0 ? reorderLevel : 3,
      });
      res.status(201).json({ variant });
    } catch (error: any) {
      console.error('Failed to add variant:', error);
      res.status(400).json({ error: error?.message || 'Failed to add variant.' });
    }
  }
);

app.patch(
  '/api/variants/:id/stock',
  requireAuth,
  requireManagerOrOwner,
  requireDashboardUnlocked,
  async (req: AuthRequest, res) => {
    try {
      const variantId = Number(req.params.id);
      if (!Number.isInteger(variantId) || variantId <= 0) {
        return res.status(400).json({ error: 'Invalid variant ID.' });
      }
      const deltaQty = Number(req.body?.deltaQty);
      const reason = req.body?.reason === 'adjustment' ? 'adjustment' : 'restock';
      const reference = String(req.body?.reference || 'Manual Stock Update').trim().slice(0, 80);

      if (!Number.isInteger(deltaQty) || deltaQty === 0) {
        return res.status(400).json({ error: 'Stock change quantity must be a non-zero integer.' });
      }

      const variant = await adjustVariantStock(
        req.user!.uid,
        req.profile!.email,
        variantId,
        deltaQty,
        reason,
        reference
      );
      res.json({ variant });
    } catch (error: any) {
      console.error('Failed to adjust stock:', error);
      res.status(400).json({ error: error?.message || 'Failed to adjust stock.' });
    }
  }
);

app.get('/api/sales', requireAuth, requireActiveMember, async (_req: AuthRequest, res) => {
  try {
    const orders = await listSalesOrders(40);
    res.json({ sales: orders });
  } catch (error: any) {
    console.error('Failed to load sales:', error);
    res.status(500).json({ error: error?.message || 'Failed to load sales.' });
  }
});

app.post('/api/sales', requireAuth, requirePosStaff, async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const customerName = String(body.customerName || 'Walk-in Customer').trim().slice(0, 100);
    const customerPhone = String(body.customerPhone || '').trim().slice(0, 40);
    const paymentMethod = String(body.paymentMethod || 'cash').trim().toLowerCase();
    const discountZmw = Number(body.discountZmw || 0);
    const amountTenderedZmw = Number(body.amountTenderedZmw || 0);
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!['cash', 'airtel_money', 'mtn_momo', 'card'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Unsupported payment method.' });
    }
    if (!Number.isFinite(discountZmw) || discountZmw < 0) {
      return res.status(400).json({ error: 'Discount cannot be negative.' });
    }
    if (!Number.isFinite(amountTenderedZmw) || amountTenderedZmw < 0) {
      return res.status(400).json({ error: 'Amount tendered cannot be negative.' });
    }
    if (rawItems.length === 0 || rawItems.length > 50) {
      return res.status(400).json({ error: 'Add at least one item to complete a sale.' });
    }

    const items = rawItems.map((i: any) => {
      const variantId = Number(i?.variantId);
      const quantity = Number(i?.quantity);
      if (!Number.isInteger(variantId) || variantId <= 0) {
        throw new Error('Invalid product variant selected.');
      }
      if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 500) {
        throw new Error('Quantity must be a positive whole number.');
      }
      return { variantId, quantity };
    });

    const sale = await recordPosSale(req.user!.uid, req.profile!.email, {
      customerName: customerName || 'Walk-in Customer',
      customerPhone,
      paymentMethod: paymentMethod as 'cash' | 'airtel_money' | 'mtn_momo' | 'card',
      discountZmw,
      amountTenderedZmw,
      items,
    });

    res.status(201).json({ sale });
  } catch (error: any) {
    console.error('Failed to record sale:', error);
    res.status(400).json({ error: error?.message || 'Failed to record purchase.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InnoWear IEMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
