import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { parseSubmissionIdParam } from '../../db/profileEdit.js';
import {
  createAdminOfficialBoardPost,
  deleteAdminBoardPost,
  listBoardPosts,
  moderateAdminBoardPost,
  parseBoardPostIdParam,
  updateSubmissionBoardBan,
} from '../../services/board.js';
import {
  createStaffOfficialBoardReply,
  deleteAdminBoardReply,
  listBoardReplies,
  moderateStaffBoardReply,
  parseBoardReplyIdParam,
} from '../../services/boardReplies.js';

export function registerAdminBoardRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 1. Admin list board posts (includes real author identity, owner matchmaker & ban info)
  app.get('/api/admin/board', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    return listBoardPosts(ctx.db, {
      mode: 'admin',
      status: query.status,
      category: query.category,
      q: query.q,
      page: Number(query.page) || 1,
      pageSize: Number(query.pageSize) || 20,
      viewerSubmissionId: null,
    });
  });

  // 2. Admin create official pinned topic (contact guard skipped for official topics)
  app.post('/api/admin/board', { preHandler: [requireAdmin] }, async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const result = createAdminOfficialBoardPost(ctx.db, body);
    return reply.code(201).send(result);
  });

  // 3. Admin moderate board post (toggle pin / hide / republish)
  app.patch<{ Params: { id: string } }>(
    '/api/admin/board/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return moderateAdminBoardPost(ctx.db, postId, body);
    }
  );

  // 4. Admin soft-delete board post
  app.delete<{ Params: { id: string } }>(
    '/api/admin/board/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      return deleteAdminBoardPost(ctx.db, postId);
    }
  );

  // 5. Admin list replies on a board post (full audit identity)
  app.get<{ Params: { id: string } }>(
    '/api/admin/board/:id/replies',
    { preHandler: [requireAdmin] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      return listBoardReplies(ctx.db, postId, {
        mode: 'admin',
      });
    }
  );

  // 6. Admin moderate a board reply (hide / republish)
  app.patch<{ Params: { replyId: string } }>(
    '/api/admin/board/replies/:replyId',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const replyId = parseBoardReplyIdParam(request.params.replyId);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return moderateStaffBoardReply(ctx.db, replyId, admin, body);
    }
  );

  // 7. Admin soft-delete a board reply
  app.delete<{ Params: { replyId: string } }>(
    '/api/admin/board/replies/:replyId',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const replyId = parseBoardReplyIdParam(request.params.replyId);
      return deleteAdminBoardReply(ctx.db, replyId, admin);
    }
  );

  // 8. Admin post an official reply on a board post
  app.post<{ Params: { id: string } }>(
    '/api/admin/board/:id/official-reply',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const admin = request.currentUser!;
      const postId = parseBoardPostIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const result = createStaffOfficialBoardReply(ctx.db, postId, admin, body);
      return reply.code(201).send(result);
    }
  );

  // 9. Admin board ban / unban a guest (3d / 7d / 30d / permanent / unban)
  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/board-ban',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return updateSubmissionBoardBan(ctx.db, subId, admin, body);
    }
  );
}
