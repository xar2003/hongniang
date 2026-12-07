import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import {
  createStaffMatchRequest,
  listStaffMatchRequests,
  parseMatchRequestIdParam,
  softDeleteStaffMatchRequest,
  updateStaffMatchRequest,
} from '../../db/matchRequests.js';
import {
  listStaffProfileChangeRequests,
  parseProfileChangeRequestIdParam,
  reviewProfileChangeRequest,
} from '../../db/profileRequests.js';

export function registerAdminMatchingRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // V2.0 / V2.3 / V3.0: Global match requests management
  app.get('/api/admin/match-requests', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    let handlerId: number | undefined;
    if (query.handlerId && query.handlerId.trim() !== '') {
      const parsed = Number.parseInt(query.handlerId, 10);
      if (Number.isInteger(parsed)) handlerId = parsed;
    }
    return listStaffMatchRequests(ctx.db, {
      handlerId,
      status: query.status,
      keyword: query.keyword,
      search: query.search,
      deletedMode: query.deletedMode === 'only' ? 'only' : 'active',
    });
  });

  app.post('/api/admin/match-requests', { preHandler: [requireAdmin] }, async (request, reply) => {
    const admin = request.currentUser!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const item = createStaffMatchRequest(ctx.db, body, admin);
    return reply.code(201).send({ ok: true, item });
  });

  app.patch<{ Params: { id: string } }>(
    '/api/admin/match-requests/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const reqId = parseMatchRequestIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = updateStaffMatchRequest(ctx.db, reqId, admin, body, false);
      return { ok: true, item };
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/admin/match-requests/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const reqId = parseMatchRequestIdParam(request.params.id);
      return softDeleteStaffMatchRequest(ctx.db, reqId, admin, false);
    }
  );

  // V3.0: Global client profile & photo update review queue
  app.get('/api/admin/profile-requests', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    return listStaffProfileChangeRequests(ctx.db, {
      status: query.status,
    });
  });

  app.post<{ Params: { id: string } }>(
    '/api/admin/profile-requests/:id/review',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const reqId = parseProfileChangeRequestIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = reviewProfileChangeRequest(ctx, reqId, admin, body, false);
      return { ok: true, item };
    }
  );
}
