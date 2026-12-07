import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { createClientReport } from '../../services/reports.js';
import {
  getClientProfileViews,
  listBlockedGuests,
  toggleUserBlock,
  touchClientActivity,
} from '../../services/safetyAndActivity.js';
import type { ReportReasonKey } from '../../types.js';
import { extractClientIp } from '../../utils/ipRegion.js';
import {
  recordAndSendWechatCopyWebhook,
  sendContentReportWebhook,
} from '../../utils/webhookOps.js';

export function registerClientSafetyRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  optionalClientAuth: preHandlerHookHandler,
  requireClientAuth: preHandlerHookHandler
): void {
  // 0. V5.3 High-intent WeChat copy telemetry (allows both logged-in client & public visitor, 10-min dedup)
  app.post(
    '/api/client/events/wechat-copy',
    { preHandler: [optionalClientAuth] },
    async (request) => {
      const viewer = request.currentClient ?? null;
      if (viewer) {
        touchClientActivity(ctx.db, Number(viewer.id));
      }
      const body = (request.body ?? {}) as Record<string, unknown>;
      return recordAndSendWechatCopyWebhook(ctx.db, ctx.config, {
        viewer,
        clientIp: extractClientIp(request),
        body,
      });
    }
  );

  // 1. "Who Viewed Me" Profile Visitors (respects vipRequireForLikedMe paywall)
  app.get('/api/client/views', { preHandler: [requireClientAuth] }, async (request) => {
    const viewer = request.currentClient!;
    touchClientActivity(ctx.db, Number(viewer.id));
    return getClientProfileViews(ctx.db, ctx.config, viewer);
  });

  // 2. Toggle Mutual Block on target guest
  app.post<{ Params: { guestCode: string } }>(
    '/api/client/blocks/:guestCode',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const viewer = request.currentClient!;
      touchClientActivity(ctx.db, Number(viewer.id));
      return toggleUserBlock(ctx.db, viewer, request.params.guestCode);
    }
  );

  // 3. List Guests I Blocked
  app.get('/api/client/blocks', { preHandler: [requireClientAuth] }, async (request) => {
    const viewer = request.currentClient!;
    return listBlockedGuests(ctx.db, Number(viewer.id));
  });

  // 4. Submit Content / Guest Risk Report (+ immediate Ops Webhook)
  app.post('/api/client/reports', { preHandler: [requireClientAuth] }, async (request, reply) => {
    const viewer = request.currentClient!;
    touchClientActivity(ctx.db, Number(viewer.id));
    const body = (request.body ?? {}) as Record<string, unknown>;
    const result = createClientReport(ctx.db, viewer, body);

    const saved = ctx.db
      .prepare(
        `SELECT target_type, target_submission_id, target_board_post_id, reason, detail, created_at
         FROM content_reports WHERE id = ? LIMIT 1`
      )
      .get(result.reportId) as
      | {
          target_type: 'submission' | 'board_post';
          target_submission_id: number | null;
          target_board_post_id: number | null;
          reason: ReportReasonKey;
          detail: string;
          created_at: string;
        }
      | undefined;

    if (saved) {
      sendContentReportWebhook(ctx.db, ctx.config, {
        reportId: result.reportId,
        reporter: viewer,
        targetType: saved.target_type,
        targetSubmissionId: saved.target_submission_id,
        targetBoardPostId: saved.target_board_post_id,
        reason: saved.reason,
        detail: saved.detail,
        createdAt: saved.created_at,
      });
    }

    return reply.code(201).send(result);
  });
}
