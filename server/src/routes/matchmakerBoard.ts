import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { createRequireAuth } from '../middleware/auth.js';
import {
  listBoardPosts,
  moderateMatchmakerBoardPost,
  parseBoardPostIdParam,
} from '../services/board.js';
import {
  createStaffOfficialBoardReply,
  listBoardReplies,
  moderateStaffBoardReply,
  parseBoardReplyIdParam,
} from '../services/boardReplies.js';

export function registerMatchmakerBoardRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireAuth = createRequireAuth(ctx);

  // 1. Patrol board posts (anti-poaching: matchmakers only see full name/code for their OWN clients)
  app.get('/api/matchmaker/board', { preHandler: [requireAuth] }, async (request) => {
    const staff = request.currentUser!;
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    return listBoardPosts(ctx.db, {
      mode: staff.role === 'admin' ? 'admin' : 'matchmaker',
      category: query.category,
      status: query.status,
      q: query.q,
      page: Number(query.page) || 1,
      pageSize: Number(query.pageSize) || 20,
      staffUserId: Number(staff.id),
    });
  });

  // 2. Patrol replies on a post (same anti-poaching rule)
  app.get<{ Params: { id: string } }>(
    '/api/matchmaker/board/:id/replies',
    { preHandler: [requireAuth] },
    async (request) => {
      const staff = request.currentUser!;
      const postId = parseBoardPostIdParam(request.params.id);
      return listBoardReplies(ctx.db, postId, {
        mode: staff.role === 'admin' ? 'admin' : 'matchmaker',
        staffUserId: Number(staff.id),
      });
    }
  );

  // 3. Patrol hide / republish post (with ownership_logs audit)
  app.patch<{ Params: { id: string } }>(
    '/api/matchmaker/board/:id',
    { preHandler: [requireAuth] },
    async (request) => {
      const staff = request.currentUser!;
      const postId = parseBoardPostIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return moderateMatchmakerBoardPost(ctx.db, postId, staff, body);
    }
  );

  // 4. Patrol hide / republish reply (with ownership_logs audit)
  app.patch<{ Params: { replyId: string } }>(
    '/api/matchmaker/board/replies/:replyId',
    { preHandler: [requireAuth] },
    async (request) => {
      const staff = request.currentUser!;
      const replyId = parseBoardReplyIdParam(request.params.replyId);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return moderateStaffBoardReply(ctx.db, replyId, staff, body);
    }
  );

  // 5. Post official matchmaker guidance reply (bypasses user reply cap)
  app.post<{ Params: { id: string } }>(
    '/api/matchmaker/board/:id/official-reply',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const staff = request.currentUser!;
      const postId = parseBoardPostIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const result = createStaffOfficialBoardReply(ctx.db, postId, staff, body);
      return reply.code(201).send(result);
    }
  );
}
