import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { RetrievalMode, UserProfile, UserRole } from './src/types/rag.ts';
import { ragEngine } from './server/ragEngine.ts';
import { authStore } from './server/authStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];
const VALID_MODES: RetrievalMode[] = ['hybrid_rerank', 'hybrid_rrf', 'dense', 'bm25'];

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && VALID_ROLES.includes(value as UserRole);
}

function isValidMode(value: unknown): value is RetrievalMode {
  return typeof value === 'string' && VALID_MODES.includes(value as RetrievalMode);
}

interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = authStore.getSessionUser(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.user = user;
  next();
}

function requireApprovedRole(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = authStore.getSessionUser(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (user.roleStatus !== 'approved' || !user.approvedRole) {
    res.status(403).json({
      error: 'Your requested role is awaiting Administrator approval before accessing organization documents.',
    });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const user = authStore.getSessionUser(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (user.roleStatus !== 'approved' || user.approvedRole !== 'Admin') {
    res.status(403).json({ error: 'Administrator approval and privileges are required for this action.' });
    return;
  }
  req.user = user;
  next();
}

/**
 * Resolves effective (orgId, role) strictly from verified session.
 * Non-admin staff can NEVER spoof another organization or role.
 * Approved Admins may optionally switch orgId / preview role to test RBAC boundaries.
 */
function resolveEffectiveScope(
  user: UserProfile,
  requestedOrgId: unknown,
  requestedRole: unknown
): { orgId: string; role: UserRole } {
  const isAdmin = user.roleStatus === 'approved' && user.approvedRole === 'Admin';
  if (isAdmin) {
    const orgId =
      typeof requestedOrgId === 'string' &&
      ragEngine.getOrganizations().some((o) => o.id === requestedOrgId)
        ? requestedOrgId
        : user.orgId;
    const role = isValidRole(requestedRole) ? requestedRole : 'Admin';
    return { orgId, role };
  }
  return {
    orgId: user.orgId,
    role: user.approvedRole!,
  };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // =========================================================================
  // PUBLIC AUTHENTICATION & ORGANIZATIONS ROUTES
  // =========================================================================

  app.get('/api/auth/status', (_req, res) => {
    res.json({
      bootstrap: authStore.getBootstrapStatus(),
      organizations: ragEngine.getOrganizations(),
    });
  });

  app.post('/api/auth/bootstrap-admin', (req, res) => {
    try {
      const body = req.body ?? {};
      const result = authStore.bootstrapFirstAdmin({
        name: String(body.name ?? ''),
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        orgId: typeof body.orgId === 'string' ? body.orgId : 'org_mercy',
      });
      res.status(201).json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Admin setup failed.',
      });
    }
  });

  app.post('/api/auth/signup', async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await authStore.signup({
        name: String(body.name ?? ''),
        email: String(body.email ?? ''),
        password: String(body.password ?? ''),
        orgId: typeof body.orgId === 'string' ? body.orgId : 'org_mercy',
        requestedRole: isValidRole(body.requestedRole) ? body.requestedRole : 'Intern',
      });
      res.status(201).json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Signup failed.',
      });
    }
  });

  app.post('/api/auth/verify-email', (req, res) => {
    try {
      const body = req.body ?? {};
      const result = authStore.verifyEmailCode(
        String(body.email ?? ''),
        String(body.code ?? '')
      );
      res.json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  });

  app.post('/api/auth/resend-code', async (req, res) => {
    try {
      const result = await authStore.resendVerificationCode(
        String(req.body?.email ?? '')
      );
      res.json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Could not resend code.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await authStore.login(
        String(body.email ?? ''),
        String(body.password ?? '')
      );
      res.json(result);
    } catch (err: unknown) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid credentials.',
      });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    authStore.revokeSession(req.headers.authorization);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/request-role', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const requestedRole = isValidRole(req.body?.requestedRole)
        ? req.body.requestedRole
        : null;
      if (!requestedRole) {
        res.status(400).json({ error: 'Please select a valid role.' });
        return;
      }
      const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId : undefined;
      const updated = authStore.requestRoleChange(req.user!.id, requestedRole, orgId);
      res.json({ user: updated });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Role request failed.',
      });
    }
  });

  // =========================================================================
  // ADMIN ROLE APPROVAL MANAGEMENT ROUTES (ADMIN ONLY)
  // =========================================================================

  app.get('/api/admin/users', requireAdmin, (_req, res) => {
    res.json({ users: authStore.listAllUsers() });
  });

  app.patch('/api/admin/users/:id/decision', requireAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const decision = req.body?.decision;
      if (decision !== 'approve' && decision !== 'reject' && decision !== 'revoke') {
        res.status(400).json({ error: 'Decision must be approve, reject, or revoke.' });
        return;
      }
      const assignedRole = isValidRole(req.body?.assignedRole)
        ? req.body.assignedRole
        : undefined;
      const updated = authStore.reviewUserRole({
        targetUserId: req.params.id,
        adminUser: req.user!,
        decision,
        assignedRole,
      });
      res.json({ user: updated });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Role decision failed.',
      });
    }
  });

  // =========================================================================
  // GUEST & PENDING-USER GENERAL HEALTH / EVERYDAY CHAT (ZERO SOP ACCESS)
  // =========================================================================

  app.post('/api/query/guest', async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Please enter a question.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await ragEngine.streamGuestQuery({ query, onEvent: sendEvent });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to answer right now.';
      sendEvent('error', { message });
    } finally {
      res.end();
    }
  });

  // =========================================================================
  // PROTECTED MULTI-TENANT RAG WORKSPACE ROUTES (APPROVED ROLES ONLY)
  // =========================================================================

  app.get('/api/bootstrap', requireAuth, async (req: AuthenticatedRequest, res) => {
    await ragEngine.ensureReady();
    const user = req.user!;
    const isApproved = user.roleStatus === 'approved' && Boolean(user.approvedRole);

    if (!isApproved) {
      res.json({
        user,
        organizations: ragEngine.getOrganizations(),
        documents: [],
        stats: null,
        pipelineInfo: ragEngine.getPipelineRuntimeInfo(),
        jobs: [],
        evalCases: [],
        lastEvalSummary: null,
        pendingUserCount: 0,
      });
      return;
    }

    const scope = resolveEffectiveScope(user, req.query.orgId, req.query.role);
    const isAdmin = user.approvedRole === 'Admin';
    const tenantDocs = ragEngine.getDocuments(scope.orgId);
    // Non-admins only see metadata for documents their approved role is allowed to access
    const visibleDocs = isAdmin
      ? tenantDocs
      : tenantDocs.filter((d) => d.allowedRoles.includes(scope.role));

    const pendingUserCount = isAdmin
      ? authStore.listAllUsers().filter((u) => u.roleStatus === 'pending').length
      : 0;

    res.json({
      user,
      effectiveScope: scope,
      organizations: isAdmin
        ? ragEngine.getOrganizations()
        : ragEngine.getOrganizations().filter((o) => o.id === user.orgId),
      documents: visibleDocs,
      stats: ragEngine.getWorkspaceStats(scope.orgId, scope.role),
      pipelineInfo: ragEngine.getPipelineRuntimeInfo(),
      jobs: isAdmin ? ragEngine.getJobs() : [],
      evalCases: isAdmin ? ragEngine.getEvalCases(scope.orgId) : [],
      lastEvalSummary: isAdmin ? ragEngine.getLastEvalSummary() : null,
      pendingUserCount,
    });
  });

  app.get('/api/documents', requireApprovedRole, async (req: AuthenticatedRequest, res) => {
    await ragEngine.ensureReady();
    const user = req.user!;
    const scope = resolveEffectiveScope(user, req.query.orgId, req.query.role);
    const docs = ragEngine.getDocuments(scope.orgId);
    const visible =
      user.approvedRole === 'Admin'
        ? docs
        : docs.filter((d) => d.allowedRoles.includes(scope.role));
    res.json({ documents: visible });
  });

  app.get('/api/documents/:id', requireApprovedRole, async (req: AuthenticatedRequest, res) => {
    await ragEngine.ensureReady();
    const user = req.user!;
    const doc = ragEngine.getDocumentById(req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    const isAdmin = user.approvedRole === 'Admin';
    if (
      !isAdmin &&
      (doc.orgId !== user.orgId || !doc.allowedRoles.includes(user.approvedRole!))
    ) {
      res.status(403).json({ error: 'Access denied for your current role.' });
      return;
    }
    const chunks = ragEngine.getChunksForDocument(doc.id);
    res.json({ document: doc, chunks });
  });

  app.patch('/api/documents/:id/roles', requireAdmin, (req, res) => {
    const allowedRoles = Array.isArray(req.body?.allowedRoles)
      ? req.body.allowedRoles.filter(isValidRole)
      : [];
    if (allowedRoles.length === 0) {
      res.status(400).json({ error: 'At least one valid role is required.' });
      return;
    }
    const updated = ragEngine.updateDocumentRoles(req.params.id, allowedRoles);
    if (!updated) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ document: updated });
  });

  app.delete('/api/documents/:id', requireAdmin, (req, res) => {
    const ok = ragEngine.deleteDocument(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json({ deleted: true });
  });

  app.post('/api/documents/ingest', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const category = typeof body.category === 'string' ? body.category.trim() : 'Clinical Protocol';
    const orgId = typeof body.orgId === 'string' ? body.orgId : req.user!.orgId;
    const allowedRoles = Array.isArray(body.allowedRoles)
      ? body.allowedRoles.filter(isValidRole)
      : [];
    const fileName = typeof body.fileName === 'string' ? body.fileName : `${code || 'document'}.md`;
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'text/markdown';
    const uploadedBy = `${req.user!.name} (${req.user!.approvedRole})`;
    const chunkSizeTokens = Math.min(600, Math.max(80, Number(body.chunkSizeTokens) || 180));
    const overlapPercent = Math.min(40, Math.max(0, Number(body.overlapPercent) || 15));
    const rawText = typeof body.rawText === 'string' ? body.rawText : undefined;
    const pdfBase64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64 : undefined;

    if (!title) {
      res.status(400).json({ error: 'Document title is required.' });
      return;
    }
    if (allowedRoles.length === 0) {
      res.status(400).json({ error: 'Select at least one allowed role for RBAC enforcement.' });
      return;
    }
    if (!rawText && !pdfBase64) {
      res.status(400).json({ error: 'Provide either document text/Markdown or a PDF file.' });
      return;
    }

    const job = ragEngine.enqueueDocumentIngestion({
      title,
      code,
      category,
      orgId,
      allowedRoles,
      fileName,
      mimeType,
      uploadedBy,
      chunkSizeTokens,
      overlapPercent,
      rawText,
      pdfBase64,
    });
    res.status(202).json({ job });
  });

  app.get('/api/jobs', requireAdmin, (_req, res) => {
    res.json({ jobs: ragEngine.getJobs() });
  });

  // Streaming Grounded RAG Query (Strictly Authenticated & Role-Enforced)
  app.post('/api/query/stream', requireApprovedRole, async (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const scope = resolveEffectiveScope(req.user!, body.orgId, body.role);
    const mode = isValidMode(body.mode) ? body.mode : 'hybrid_rerank';
    const useSemanticCache = body.useSemanticCache !== false;
    const allowGeneralFallback = body.allowGeneralFallback !== false;
    const topK = Math.min(8, Math.max(1, Number(body.topK) || 5));

    if (!query) {
      res.status(400).json({ error: 'Query text is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      await ragEngine.streamGroundedQuery({
        query,
        orgId: scope.orgId,
        role: scope.role,
        mode,
        useSemanticCache,
        allowGeneralFallback,
        topK,
        onEvent: sendEvent,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unexpected server error during RAG query.';
      sendEvent('error', { message });
    } finally {
      res.end();
    }
  });

  // Observability Logs & Human Feedback
  app.get('/api/observability', requireApprovedRole, (req: AuthenticatedRequest, res) => {
    const scope = resolveEffectiveScope(req.user!, req.query.orgId, req.query.role);
    res.json({
      logs: ragEngine.getQueryLogs(scope.orgId),
      cacheEntries: ragEngine.getCacheEntries(scope.orgId),
    });
  });

  app.post('/api/logs/:id/feedback', requireApprovedRole, (req, res) => {
    const fb = req.body?.feedback;
    if (fb !== 'up' && fb !== 'down' && fb !== null) {
      res.status(400).json({ error: 'Invalid feedback value.' });
      return;
    }
    const updated = ragEngine.setLogFeedback(req.params.id, fb);
    if (!updated) {
      res.status(404).json({ error: 'Query log not found.' });
      return;
    }
    res.json({ log: updated });
  });

  app.delete('/api/cache', requireAdmin, (req, res) => {
    const orgId = typeof req.query.orgId === 'string' ? req.query.orgId : undefined;
    const cleared = ragEngine.clearCache(orgId);
    res.json({ cleared });
  });

  // RAGAS Evaluation Suite (Admin Only)
  app.get('/api/eval', requireAdmin, (req: AuthenticatedRequest, res) => {
    const scope = resolveEffectiveScope(req.user!, req.query.orgId, req.query.role);
    res.json({
      cases: ragEngine.getEvalCases(scope.orgId),
      lastSummary: ragEngine.getLastEvalSummary(),
    });
  });

  app.post('/api/eval/cases', requireAdmin, (req: AuthenticatedRequest, res) => {
    const body = req.body ?? {};
    const question = typeof body.question === 'string' ? body.question.trim() : '';
    const orgId = typeof body.orgId === 'string' ? body.orgId : req.user!.orgId;
    const role = isValidRole(body.role) ? body.role : 'Clinician';
    const expectedDocCodes = Array.isArray(body.expectedDocCodes)
      ? body.expectedDocCodes.filter((s: unknown) => typeof s === 'string' && s.trim())
      : [];
    const expectedAnswerKey =
      typeof body.expectedAnswerKey === 'string' ? body.expectedAnswerKey.trim() : '';
    const expectRefusal = Boolean(body.expectRefusal);
    const category =
      body.category === 'Exact Keyword' ||
      body.category === 'Multi-Hop SOP' ||
      body.category === 'Clinical Dosing' ||
      body.category === 'RBAC Access Control'
        ? body.category
        : 'Multi-Hop SOP';

    if (!question) {
      res.status(400).json({ error: 'Evaluation question is required.' });
      return;
    }
    const created = ragEngine.addEvalCase({
      question,
      orgId,
      role,
      expectedDocCodes,
      expectedAnswerKey,
      expectRefusal,
      category,
    });
    res.status(201).json({ testCase: created });
  });

  app.post('/api/eval/run', requireAdmin, async (req: AuthenticatedRequest, res) => {
    const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId : req.user!.orgId;
    try {
      const summary = await ragEngine.runEvaluationSuite(orgId);
      res.json({ summary });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Evaluation run failed.';
      res.status(500).json({ error: message });
    }
  });

  // Vite dev middleware vs production dist static serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`DocuGuard server running at http://localhost:${port}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start DocuGuard server:', err);
  process.exit(1);
});
