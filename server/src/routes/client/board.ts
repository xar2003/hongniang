import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { getAmbientStream } from '../../services/ambientStream.js';
import {
  createBoardPrivateMatchRequest,
  createClientBoardPost,
  deleteClientBoardPost,
  listBoardPosts,
  markBoardMentionsRead,
  parseBoardPostIdParam,
  toggleBoardPostLike,
} from '../../services/board.js';
import {
  createClientBoardReply,
  deleteClientBoardReply,
  listBoardReplies,
  markBoardPostRepliesRead,
  parseBoardReplyIdParam,
} from '../../services/boardReplies.js';
import { touchClientActivity } from '../../utils/activityBadges.js';
import { extractClientIp } from '../../utils/ipRegion.js';

export function registerClientBoardRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  optionalClientAuth: preHandlerHookHandler,
  requireClientAuth: preHandlerHookHandler
): void {
  // 0. Desktop ambient floating stream (celebrations + top board posts, zero PII)
  app.get('/api/client/ambient-stream', { preHandler: [optionalClientAuth] }, async (request) => {
    const viewer = request.currentClient;
    return getAmbientStream(ctx.db, viewer ? Number(viewer.id) : null);
  });

  // 1. List public published board posts (optional client auth; strictly zero PII on anonymous posts)
  app.get('/api/client/board', { preHandler: [optionalClientAuth] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const viewer = request.currentClient;
    const onlyMine = query.onlyMine === '1' || query.onlyMine === 'true';
    const onlyUnread = query.onlyUnread === '1' || query.onlyUnread === 'true';
    const onlyMentioned = query.onlyMentioned === '1' || query.onlyMentioned === 'true';
    const parsedPostId =
      query.postId && query.postId.trim() ? Number.parseInt(query.postId, 10) : undefined;

    return listBoardPosts(ctx.db, {
      mode: 'public',
      category: query.category,
      onlyMine,
      onlyUnread,
      onlyMentioned,
      postId: parsedPostId && Number.isInteger(parsedPostId) && parsedPostId > 0 ? parsedPostId : undefined,
      page: Number(query.page) || 1,
      pageSize: Number(query.pageSize) || 15,
      viewerSubmissionId: viewer ? Number(viewer.id) : null,
      viewer: viewer ?? null,
    });
  });

  // 1b. Mark confession @mention alerts targeting current guest as read
  app.post(
    '/api/client/board/mentions/read',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const viewer = request.currentClient!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      return markBoardMentionsRead(ctx.db, viewer, body);
    }
  );

  // 2. Publish a new board post (real-name + ID gated, content/banned-word guarded, 5/40 daily limit)
  app.post('/api/client/board', { preHandler: [requireClientAuth] }, async (request, reply) => {
    const viewer = request.currentClient!;
    touchClientActivity(ctx.db, Number(viewer.id));
    const body = (request.body ?? {}) as Record<string, unknown>;
    const clientIp = extractClientIp(request);
    const result = await createClientBoardPost(ctx.db, ctx.config, viewer, body, clientIp);
    return reply.code(201).send(result);
  });

  // 3. Toggle empathy like on a board post
  app.post<{ Params: { id: string } }>(
    '/api/client/board/:id/like',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const viewer = request.currentClient!;
      touchClientActivity(ctx.db, Number(viewer.id));
      return toggleBoardPostLike(ctx.db, postId, Number(viewer.id));
    }
  );

  // 4. Author soft-delete own board post
  app.delete<{ Params: { id: string } }>(
    '/api/client/board/:id',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const viewer = request.currentClient!;
      return deleteClientBoardPost(ctx.db, postId, Number(viewer.id));
    }
  );

  // 5. List collapsed replies for a board post (auto-marks read when viewed by post author)
  app.get<{ Params: { id: string } }>(
    '/api/client/board/:id/replies',
    { preHandler: [optionalClientAuth] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const viewer = request.currentClient ?? null;
      return listBoardReplies(ctx.db, postId, {
        mode: 'public',
        viewer,
        autoMarkRead: true,
      });
    }
  );

  // 6. Publish a reply to a board post (real-name + ID gated, 5/50 cap per post, 30/200 daily cap)
  app.post<{ Params: { id: string } }>(
    '/api/client/board/:id/replies',
    { preHandler: [requireClientAuth] },
    async (request, reply) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const viewer = request.currentClient!;
      touchClientActivity(ctx.db, Number(viewer.id));
      const body = (request.body ?? {}) as Record<string, unknown>;
      const clientIp = extractClientIp(request);
      const result = await createClientBoardReply(
        ctx.db,
        ctx.config,
        postId,
        viewer,
        body,
        clientIp
      );
      return reply.code(201).send(result);
    }
  );

  // 7. Explicitly mark unread replies on own post as read
  app.post<{ Params: { id: string } }>(
    '/api/client/board/:id/replies/read',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const viewer = request.currentClient!;
      return markBoardPostRepliesRead(ctx.db, postId, Number(viewer.id));
    }
  );

  // 8. Author soft-delete own reply
  app.delete<{ Params: { replyId: string } }>(
    '/api/client/board/replies/:replyId',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const replyId = parseBoardReplyIdParam(request.params.replyId);
      const viewer = request.currentClient!;
      return deleteClientBoardReply(ctx.db, replyId, Number(viewer.id));
    }
  );

  // 9. Anonymous-to-Matchmaker private bridge (respects V4.2 VIP paywall, never leaks author identity)
  app.post<{ Params: { id: string } }>(
    '/api/client/board/:id/match-request',
    { preHandler: [requireClientAuth] },
    async (request, reply) => {
      const postId = parseBoardPostIdParam(request.params.id);
      const viewer = request.currentClient!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const result = createBoardPrivateMatchRequest(
        app,
        ctx,
        postId,
        viewer,
        request.ip,
        body
      );
      return reply.code(201).send(result);
    }
  );
}
