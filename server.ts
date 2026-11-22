import express from 'express';
import * as dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  AuthRequest,
  requireActiveMember,
  requireAuth,
  requireOwner,
} from './src/middleware/auth.ts';
import {
  authorizeStaffEmail,
  createPlanningItem,
  getBusinessSettings,
  listAuditLogs,
  listPlanningItems,
  listRoadmapStages,
  listTeamAccess,
  removeAuthorizedEmail,
  togglePlanningItem,
  updateBusinessSettings,
  updateProfileAccess,
} from './src/db/repository.ts';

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
  '/api/dashboard',
  requireAuth,
  requireActiveMember,
  async (req: AuthRequest, res) => {
    try {
      const [settings, stages, planning] = await Promise.all([
        getBusinessSettings(),
        listRoadmapStages(),
        listPlanningItems(),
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
  async (req: AuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const businessName = String(body.businessName || '').trim();
      const legalName = String(body.legalName || '').trim();
      const tagline = String(body.tagline || '').trim();
      const currencyCode = String(body.currencyCode || 'ZMW').trim().toUpperCase();
      const currencySymbol = String(body.currencySymbol || 'K').trim();
      const taxRatePercent = Number(body.taxRatePercent);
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
      if (!Number.isFinite(taxRatePercent) || taxRatePercent < 0 || taxRatePercent > 100) {
        return res.status(400).json({ error: 'Tax rate must be between 0% and 100%.' });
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

app.get('/api/access', requireAuth, requireOwner, async (_req: AuthRequest, res) => {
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

app.get('/api/audit-logs', requireAuth, requireOwner, async (_req: AuthRequest, res) => {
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
