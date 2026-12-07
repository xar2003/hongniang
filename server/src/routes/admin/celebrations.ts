import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import {
  createManualCelebration,
  deleteCelebration,
  listAdminCelebrations,
  parseCelebrationIdParam,
  updateCelebration,
  updateCelebrationConfig,
} from '../../db/celebrations.js';

export function registerAdminCelebrationRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // V2.3: Real Match Celebration Wall / Ticker Management
  app.get('/api/admin/celebrations', { preHandler: [requireAdmin] }, async () => {
    return listAdminCelebrations(ctx.db, ctx.config);
  });

  app.put('/api/admin/celebrations/config', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const config = updateCelebrationConfig(ctx.db, ctx.config, body);
    return { ok: true, config };
  });

  app.post('/api/admin/celebrations', { preHandler: [requireAdmin] }, async (request, reply) => {
    const admin = request.currentUser!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const item = createManualCelebration(ctx.db, body, admin);
    return reply.code(201).send({ ok: true, item });
  });

  app.patch<{ Params: { id: string } }>(
    '/api/admin/celebrations/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const id = parseCelebrationIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = updateCelebration(ctx.db, id, body);
      return { ok: true, item };
    }
  );

  app.delete<{ Params: { id: string }; Querystring: { restoreSingle?: string } }>(
    '/api/admin/celebrations/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const id = parseCelebrationIdParam(request.params.id);
      const restoreSingle =
        request.query?.restoreSingle === 'true' || request.query?.restoreSingle === '1';
      const result = deleteCelebration(ctx.db, id, { restoreSingle, operator: admin });
      if (restoreSingle) {
        return { ok: true, restoredSubmissionIds: result.restoredSubmissionIds };
      }
      return { ok: true };
    }
  );
}
