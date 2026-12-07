import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import {
  handleAdminReport,
  listAdminReports,
  parseReportIdParam,
} from '../../services/reports.js';

export function registerAdminReportRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 1. List content & guest risk reports
  app.get('/api/admin/reports', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    return listAdminReports(ctx.db, { status: query.status });
  });

  // 2. Dispose a report (unlist_guest | hide_post | resolve_only | dismiss)
  app.post<{ Params: { id: string } }>(
    '/api/admin/reports/:id/handle',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const reportId = parseReportIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return handleAdminReport(ctx.db, reportId, admin, body);
    }
  );
}
