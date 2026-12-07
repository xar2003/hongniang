import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { markSubmissionPaired, unpairSubmission } from '../../db/pairing.js';
import {
  createSubmissionFollowup,
  deleteSubmissionPhoto,
  listSubmissionFollowups,
  parseSubmissionIdParam,
  resetSubmissionClientPassword,
  updateSubmissionProfile,
  uploadSubmissionPhoto,
} from '../../db/profileEdit.js';
import { adoptRawPhotoAsShowcase, batchPublishToSquare } from '../../db/publishSquare.js';
import { deleteOrSlimSubmission } from '../../db/purge.js';
import { getSubmissionRecommendations } from '../../db/recommendations.js';
import {
  countAdminPublicPoolSubmissions,
  getSubmissionDetailById,
  querySubmissionsPaginated,
} from '../../db/submissions.js';
import {
  getSubmissionMembership,
  updateSubmissionMembership,
} from '../../services/membership.js';
import { quickCreateSubmission } from '../../services/quickCreate.js';
import { updateSubmissionVerifiedBadges } from '../../services/safetyAndActivity.js';
import { decryptPii } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

export function registerAdminSubmissionRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 3. Global Submissions Management
  app.get('/api/admin/submissions', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    let ownerId: number | undefined;
    if (query.ownerId && query.ownerId.trim() !== '') {
      const parsed = Number.parseInt(query.ownerId, 10);
      if (Number.isInteger(parsed)) ownerId = parsed;
    }

    let isCollision: boolean | undefined;
    if (query.isCollision === '1' || query.isCollision === 'true') {
      isCollision = true;
    } else if (query.isCollision === '0' || query.isCollision === 'false') {
      isCollision = false;
    }

    let expiringDays: number | undefined;
    if (query.expiringDays && query.expiringDays.trim() !== '') {
      const parsed = Number.parseInt(query.expiringDays, 10);
      if (Number.isInteger(parsed) && parsed > 0) expiringDays = parsed;
    } else if (query.expiringSoon === 'true' || query.expiringSoon === '1') {
      expiringDays = 7;
    }

    const rawMemberFilter = (query.memberFilter ?? '').trim();
    const memberFilter =
      rawMemberFilter === 'active' ||
      rawMemberFilter === 'expiring' ||
      rawMemberFilter === 'expired' ||
      rawMemberFilter === 'free'
        ? rawMemberFilter
        : undefined;

    const publicPool = query.publicPool === '1' || query.publicPool === 'true';
    const result = querySubmissionsPaginated(ctx.db, ctx.config, {
      page: query.page ? Number(query.page) : 1,
      pageSize: query.pageSize ? Number(query.pageSize) : 20,
      ownerId: publicPool ? undefined : ownerId,
      publicPool,
      status: query.status,
      isCollision,
      keyword: query.keyword,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      followUpDue: query.followUpDue === 'true' || query.followUpDue === '1',
      expiringDays,
      memberFilter,
    });

    return {
      ...result,
      publicPoolCount: countAdminPublicPoolSubmissions(ctx.db),
    };
  });

  // V4.1: Admin quick-create guest (no CAPTCHA, optional ownerMatchmakerId & initial VIP)
  app.post('/api/admin/submissions/quick-create', { preHandler: [requireAdmin] }, async (request, reply) => {
    const admin = request.currentUser!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const result = await quickCreateSubmission(ctx, admin, body, true);
    return reply.code(201).send(result);
  });

  // V2.1: Admin batch publish/unpublish submissions to client square across matchmakers
  app.post('/api/admin/submissions/batch-publish', { preHandler: [requireAdmin] }, async (request) => {
    const admin = request.currentUser!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    return batchPublishToSquare(
      ctx,
      {
        submissionIds: body.submissionIds,
        visible: body.visible,
        adoptRawPhotoIfEmpty: body.adoptRawPhotoIfEmpty,
        isFeatured: body.isFeatured,
      },
      admin,
      false
    );
  });

  app.get<{ Params: { id: string } }>(
    '/api/admin/submissions/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const subId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(subId) || subId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
      }

      const detail = getSubmissionDetailById(ctx.db, subId, true);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }

      return detail.item;
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/reveal',
    { preHandler: [requireAdmin] },
    async (request) => {
      const subId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(subId) || subId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的客户记录 ID');
      }

      const detail = getSubmissionDetailById(ctx.db, subId, false);
      if (!detail) {
        throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
      }

      const phone = decryptPii(String(detail.row.phone_enc), ctx.config.dataEncryptionKey);
      const idCard = detail.row.id_card_enc
        ? decryptPii(String(detail.row.id_card_enc), ctx.config.dataEncryptionKey)
        : '';

      const admin = request.currentUser!;
      const now = new Date().toISOString();
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'reveal_pii', NULL, NULL, ?, ?, ?)`
        )
        .run(subId, Number(admin.id), `管理员 ${admin.display_name} 查看客户明文联系方式`, now);

      return { phone, idCard };
    }
  );

  // V1.1: Admin profile edit, photo upload/delete, follow-up timeline
  app.put<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/profile',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = updateSubmissionProfile(ctx, subId, admin, body, {
        requireOwnership: false,
        includeOwnershipLogs: true,
      });
      return { ok: true, item };
    }
  );

  // V2.4.1: Admin unified manual pairing & unpairing
  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/pair',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return markSubmissionPaired(ctx, subId, admin, body, false);
    }
  );

  app.delete<{ Params: { id: string }; Querystring: { syncPartner?: string } }>(
    '/api/admin/submissions/:id/pair',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const syncPartner =
        request.query?.syncPartner !== 'false' && request.query?.syncPartner !== '0';
      return unpairSubmission(ctx, subId, admin, {
        requireOwnership: false,
        syncPartner,
      });
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/photos',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const photo = await uploadSubmissionPhoto(ctx, request, subId, admin, false);
      return reply.code(201).send({ ok: true, photo });
    }
  );

  app.delete<{ Params: { id: string; photoId: string } }>(
    '/api/admin/submissions/:id/photos/:photoId',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      deleteSubmissionPhoto(ctx, subId, request.params.photoId, admin, false);
      return { ok: true };
    }
  );

  // V2.1: Admin adopt a raw archive photo as an independent showcase copy
  app.post<{ Params: { id: string; photoId: string } }>(
    '/api/admin/submissions/:id/photos/:photoId/adopt-showcase',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const result = adoptRawPhotoAsShowcase(ctx, subId, request.params.photoId, admin, false);
      return reply.code(result.alreadyShowcase ? 200 : 201).send(result);
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/followups',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const items = listSubmissionFollowups(ctx, subId, admin, false);
      return { items };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/followups',
    { preHandler: [requireAdmin] },
    async (request, reply) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = createSubmissionFollowup(ctx, subId, admin, body, false);
      return reply.code(201).send({ ok: true, item });
    }
  );

  // V2.0: Admin reset client square login password
  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/reset-client-password',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      const result = await resetSubmissionClientPassword(
        ctx,
        subId,
        admin,
        body.newPassword,
        false
      );
      return { ok: true, ...result };
    }
  );

  // V3.0: Admin dual-mode submission delete & smart match recommendations
  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/delete',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return deleteOrSlimSubmission(ctx, subId, admin, body, false);
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/purge',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return deleteOrSlimSubmission(ctx, subId, admin, body, false);
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/recommendations',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      return getSubmissionRecommendations(ctx.db, subId, admin, false);
    }
  );

  // V4.0: Pluggable VIP Membership, Quota & Expiration/Renewal (global admin)
  app.get<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/membership',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      return getSubmissionMembership(ctx.db, subId, admin, false);
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/membership',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return updateSubmissionMembership(ctx.db, ctx.config, subId, admin, body, false);
    }
  );

  // V5.1: Admin multi-dimensional verified badges
  app.post<{ Params: { id: string } }>(
    '/api/admin/submissions/:id/verified-badges',
    { preHandler: [requireAdmin] },
    async (request) => {
      const admin = request.currentUser!;
      const subId = parseSubmissionIdParam(request.params.id);
      const body = (request.body ?? {}) as Record<string, unknown>;
      return updateSubmissionVerifiedBadges(ctx.db, subId, admin, body, false);
    }
  );
}
