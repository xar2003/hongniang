import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { withTransaction } from '../../db/index.js';
import { loadMatchRequestLogsMap } from '../../db/matchRequests.js';
import { getSystemSettings } from '../../db/settings.js';
import { computeMembershipState } from '../../services/membershipState.js';
import { isMutuallyBlocked, touchClientActivity } from '../../services/safetyAndActivity.js';
import type {
  BlurredLikedMePreview,
  ClientLikesResponse,
  ClientMatchRequestItem,
  MatchRequestLogItem,
  PublicGuestCard,
  SubmissionRow,
  UserRow,
} from '../../types.js';
import { AppError } from '../../utils/errors.js';
import { parseFormConfig } from '../../utils/formConfig.js';
import { buildPublicDisplayTitle } from '../../utils/soul.js';
import { sendMatchEventWebhook } from '../../utils/webhook.js';
import { resolveMatchmakerBadge } from '../../utils/webhookOps.js';
import {
  loadShowcasePhotosMap,
  loadViewerLikeContext,
  mapClientMatchRequestRow,
  mapPublicGuestCard,
  type ClientMatchRequestQueryRow,
} from './helpers.js';

export function registerClientInteractionRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireClientAuth: preHandlerHookHandler
): void {
  // 9. Toggle Like & Mutual-Like Webhook
  app.post<{ Params: { guestCode: string } }>(
    '/api/client/likes/:guestCode',
    { preHandler: [requireClientAuth] },
    async (request) => {
      const viewer = request.currentClient!;
      const viewerId = Number(viewer.id);
      const guestCode = (request.params.guestCode || '').trim().toUpperCase();

      if (!guestCode) {
        throw new AppError(400, 'INVALID_GUEST_CODE', '无效的嘉宾编号');
      }

      const target = ctx.db
        .prepare(`SELECT * FROM submissions WHERE UPPER(guest_code) = ? LIMIT 1`)
        .get(guestCode) as unknown as SubmissionRow | undefined;

      if (target && Number(target.id) === viewerId) {
        throw new AppError(400, 'CANNOT_LIKE_SELF', '不能对自己点心动哦');
      }

      if (
        !target ||
        Number(target.guest_public_visible ?? 0) !== 1 ||
        target.status === 'invalid' ||
        Number(target.is_paired ?? 0) === 1
      ) {
        throw new AppError(404, 'GUEST_NOT_FOUND', '该嘉宾暂未开放公开展示或不存在');
      }

      const targetId = Number(target.id);
      touchClientActivity(ctx.db, viewerId);
      if (isMutuallyBlocked(ctx.db, viewerId, targetId)) {
        throw new AppError(403, 'BLOCKED', '双方存在屏蔽关系，无法执行此操作');
      }
      const nowIso = new Date().toISOString();

      const result = withTransaction(ctx.db, () => {
        const existing = ctx.db
          .prepare(
            `SELECT id FROM guest_likes
             WHERE from_submission_id = ? AND to_submission_id = ?`
          )
          .get(viewerId, targetId) as { id: number } | undefined;

        if (existing) {
          ctx.db.prepare(`DELETE FROM guest_likes WHERE id = ?`).run(Number(existing.id));
          return { liked: false, isMutual: false };
        }

        ctx.db
          .prepare(
            `INSERT INTO guest_likes (from_submission_id, to_submission_id, created_at)
             VALUES (?, ?, ?)`
          )
          .run(viewerId, targetId, nowIso);

        const reverse = ctx.db
          .prepare(
            `SELECT 1 FROM guest_likes
             WHERE from_submission_id = ? AND to_submission_id = ?`
          )
          .get(targetId, viewerId);

        return { liked: true, isMutual: Boolean(reverse) };
      });

      if (result.liked && result.isMutual) {
        const settings = getSystemSettings(ctx.db, ctx.config);
        if (settings.webhookEnabled && settings.webhookUrl) {
          const handler = ctx.db
            .prepare(`SELECT display_name FROM users WHERE id = ?`)
            .get(Number(viewer.owner_matchmaker_id)) as { display_name: string } | undefined;

          void sendMatchEventWebhook(
            {
              webhookType: settings.webhookType,
              webhookUrl: settings.webhookUrl,
              allowTestLoopback: ctx.config.nodeEnv === 'test',
            },
            {
              event: 'guest.mutual_like',
              orgName: settings.orgName,
              fromGuestCode: String(viewer.guest_code ?? ''),
              fromFullName: String(viewer.full_name),
              fromGender: viewer.gender,
              fromAge: viewer.age !== null && viewer.age !== undefined ? Number(viewer.age) : null,
              fromPhoneMasked: String(viewer.phone_masked ?? ''),
              toGuestCode: String(target.guest_code ?? ''),
              toFullName: String(target.full_name),
              toGender: target.gender,
              toAge: target.age !== null && target.age !== undefined ? Number(target.age) : null,
              handlerMatchmakerName: String(handler?.display_name ?? ''),
              handlerMatchmakerBadge: resolveMatchmakerBadge(
                ctx.db,
                Number(viewer.owner_matchmaker_id)
              ).label,
              isMutual: true,
              createdAt: nowIso,
              adminUrl: `${ctx.config.publicBaseUrl}/admin/match-requests`,
            }
          ).catch((err) => {
            app.log.warn(
              { err, fromId: viewerId, toId: targetId },
              'Failed to deliver mutual-like webhook'
            );
          });
        }
      }

      return {
        ok: true,
        liked: result.liked,
        isMutual: result.isMutual,
      };
    }
  );

  // 10. My Likes, Mutual Matches & VIP-gated Who Liked Me (strictly zero PII leakage when locked)
  app.get('/api/client/likes', { preHandler: [requireClientAuth] }, async (request) => {
    const viewer = request.currentClient!;
    const viewerId = Number(viewer.id);
    touchClientActivity(ctx.db, viewerId);

    const myLikeRows = ctx.db
      .prepare(
        `SELECT s.*
         FROM guest_likes gl
         INNER JOIN submissions s ON s.id = gl.to_submission_id
         WHERE gl.from_submission_id = ?
           AND s.guest_public_visible = 1
           AND s.status != 'invalid'
           AND s.is_paired = 0
           AND NOT EXISTS (
             SELECT 1 FROM user_blocks ub
             WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = s.id)
                OR (ub.blocker_submission_id = s.id AND ub.blocked_submission_id = ?)
           )
         ORDER BY gl.created_at DESC, gl.id DESC`
      )
      .all(viewerId, viewerId, viewerId) as unknown as SubmissionRow[];

    const rawLikedMeRows = ctx.db
      .prepare(
        `SELECT s.*, gl.created_at AS liked_at
         FROM guest_likes gl
         INNER JOIN submissions s ON s.id = gl.from_submission_id
         WHERE gl.to_submission_id = ?
           AND s.status != 'invalid'
           AND s.is_paired = 0
           AND NOT EXISTS (
             SELECT 1 FROM user_blocks ub
             WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = s.id)
                OR (ub.blocker_submission_id = s.id AND ub.blocked_submission_id = ?)
           )
         ORDER BY gl.created_at DESC, gl.id DESC`
      )
      .all(viewerId, viewerId, viewerId) as unknown as Array<SubmissionRow & { liked_at: string }>;

    const settings = getSystemSettings(ctx.db, ctx.config);
    const membership = computeMembershipState(viewer);
    const likedMeLocked = settings.vipRequireForLikedMe && !membership.isActiveVip;
    const likedMeCount = rawLikedMeRows.length;

    const viewerCtx = loadViewerLikeContext(ctx.db, viewer);
    const myLikePhotoMap = loadShowcasePhotosMap(
      ctx.db,
      myLikeRows.map((r) => Number(r.id))
    );
    const myLikes: PublicGuestCard[] = myLikeRows.map((r) =>
      mapPublicGuestCard(r, myLikePhotoMap.get(Number(r.id)) ?? [], viewerCtx)
    );
    const mutualMatches = myLikes.filter((c) => c.isMutual === true);

    let likedMe: PublicGuestCard[] = [];
    let likedMeBlurredPreviews: BlurredLikedMePreview[] = [];

    if (likedMeLocked) {
      likedMeBlurredPreviews = rawLikedMeRows.slice(0, 6).map((r) => {
        const birthYear =
          r.birth_year !== null && r.birth_year !== undefined ? Number(r.birth_year) : null;
        return {
          hintGender: r.gender,
          hintAgeGroup: birthYear ? `${String(birthYear).slice(2, 3)}0后` : '优质嘉宾',
          hintCity: String(r.city ?? '').trim() || '同城',
          likedAt: String(r.liked_at),
        };
      });
    } else {
      const likedMePhotoMap = loadShowcasePhotosMap(
        ctx.db,
        rawLikedMeRows.map((r) => Number(r.id))
      );
      likedMe = rawLikedMeRows.map((r) =>
        mapPublicGuestCard(r, likedMePhotoMap.get(Number(r.id)) ?? [], viewerCtx)
      );
    }

    const res: ClientLikesResponse = {
      myLikes,
      likedMe,
      mutuals: mutualMatches,
      mutualMatches,
      likedMeCount,
      likedMeLocked,
      likedMeBlurredPreviews,
    };
    return res;
  });

  // 11. List My Match Requests (outgoing + incoming anonymous-origin with strict privacy masking)
  app.get('/api/client/match-requests', { preHandler: [requireClientAuth] }, async (request) => {
    const viewer = request.currentClient!;
    const viewerId = Number(viewer.id);

    const rows = ctx.db
      .prepare(
        `SELECT
           mr.id,
           mr.from_submission_id,
           fs.guest_code AS from_guest_code,
           fs.full_name AS from_full_name,
           fs.gender AS from_gender,
           fs.birth_year AS from_birth_year,
           fs.age AS from_age,
           fs.city AS from_city,
           fs.guest_public_visible AS from_guest_public_visible,
           fs.is_paired AS from_is_paired,
           fs.guest_nickname AS from_guest_nickname,
           fs.guest_display_mode AS from_guest_display_mode,
           fs.guest_honorific AS from_guest_honorific,
           fs.status AS from_status,
           mr.to_submission_id,
           ts.guest_code AS to_guest_code,
           ts.full_name AS to_full_name,
           ts.gender AS to_gender,
           ts.birth_year AS to_birth_year,
           ts.age AS to_age,
           ts.city AS to_city,
           ts.guest_public_visible AS to_guest_public_visible,
           ts.is_paired AS to_is_paired,
           ts.guest_nickname AS to_guest_nickname,
           ts.guest_display_mode AS to_guest_display_mode,
           ts.guest_honorific AS to_guest_honorific,
           ts.status AS to_status,
           mr.source_board_post_id,
           mr.source_anonymous_alias,
           mr.is_anonymous_origin,
           mr.identity_unlocked,
           mr.is_mutual,
           mr.note,
           mr.status,
           mr.matchmaker_reply,
           hu.display_name AS handler_display_name,
           hu.form_config_json AS handler_form_config_json,
           mr.created_at,
           mr.updated_at
         FROM match_requests mr
         INNER JOIN submissions fs ON fs.id = mr.from_submission_id
         INNER JOIN submissions ts ON ts.id = mr.to_submission_id
         LEFT JOIN users hu ON hu.id = mr.handler_matchmaker_id
         WHERE (mr.from_submission_id = ? OR (mr.to_submission_id = ? AND mr.is_anonymous_origin = 1))
           AND mr.is_deleted = 0
         ORDER BY mr.created_at DESC, mr.id DESC`
      )
      .all(viewerId, viewerId) as unknown as ClientMatchRequestQueryRow[];

    const publicCounterpartIds: number[] = [];
    for (const r of rows) {
      const isAnonymousLocked =
        Number(r.is_anonymous_origin ?? 0) === 1 && Number(r.identity_unlocked ?? 0) !== 1;
      if (isAnonymousLocked) continue;

      const isIncoming =
        Number(r.to_submission_id) === viewerId && Number(r.from_submission_id) !== viewerId;
      if (isIncoming) {
        if (
          Number(r.from_guest_public_visible) === 1 &&
          r.from_status !== 'invalid' &&
          Number(r.from_is_paired ?? 0) === 0
        ) {
          publicCounterpartIds.push(Number(r.from_submission_id));
        }
      } else if (
        Number(r.to_guest_public_visible) === 1 &&
        r.to_status !== 'invalid' &&
        Number(r.to_is_paired ?? 0) === 0
      ) {
        publicCounterpartIds.push(Number(r.to_submission_id));
      }
    }

    const photoMap = loadShowcasePhotosMap(ctx.db, Array.from(new Set(publicCounterpartIds)));
    const logsMap = loadMatchRequestLogsMap(
      ctx.db,
      rows.map((r) => Number(r.id))
    );

    const items: ClientMatchRequestItem[] = rows.map((r) => {
      const isAnonymousLocked =
        Number(r.is_anonymous_origin ?? 0) === 1 && Number(r.identity_unlocked ?? 0) !== 1;
      let coverId: string | null = null;
      if (!isAnonymousLocked) {
        const isIncoming =
          Number(r.to_submission_id) === viewerId && Number(r.from_submission_id) !== viewerId;
        const counterpartId = isIncoming
          ? Number(r.from_submission_id)
          : Number(r.to_submission_id);
        const counterpartPublic = isIncoming
          ? Number(r.from_guest_public_visible) === 1 &&
            r.from_status !== 'invalid' &&
            Number(r.from_is_paired ?? 0) === 0
          : Number(r.to_guest_public_visible) === 1 &&
            r.to_status !== 'invalid' &&
            Number(r.to_is_paired ?? 0) === 0;
        if (counterpartPublic) {
          const photos = photoMap.get(counterpartId);
          if (photos && photos.length > 0) {
            coverId = photos[0].id;
          }
        }
      }
      return mapClientMatchRequestRow(r, viewerId, coverId, logsMap.get(Number(r.id)) ?? []);
    });

    return { items };
  });

  // 12. Create Match Request (rate-limited + Webhook)
  app.post('/api/client/match-requests', { preHandler: [requireClientAuth] }, async (request, reply) => {
    const viewer = request.currentClient!;
    const viewerId = Number(viewer.id);

    const rl = ctx.rateLimiters.clientMatchRequest.consume(`${request.ip}:${viewerId}`);
    if (!rl.allowed) {
      throw new AppError(
        429,
        'TOO_MANY_REQUESTS',
        `牵线申请过于频繁，请 ${rl.retryAfterSec} 秒后再试`
      );
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const toGuestCode =
      typeof body.toGuestCode === 'string' ? body.toGuestCode.trim().toUpperCase() : '';
    if (!toGuestCode) {
      throw new AppError(400, 'INVALID_GUEST_CODE', '请指定心仪嘉宾的编号');
    }

    let note = '';
    if (body.note !== undefined && body.note !== null) {
      if (typeof body.note !== 'string') {
        throw new AppError(400, 'INVALID_NOTE', '给红娘的留言必须为文本');
      }
      note = body.note.trim();
      if (note.length > 300) {
        throw new AppError(400, 'INVALID_NOTE', '给红娘的留言不能超过 300 字');
      }
    }

    const target = ctx.db
      .prepare(`SELECT * FROM submissions WHERE UPPER(guest_code) = ? LIMIT 1`)
      .get(toGuestCode) as unknown as SubmissionRow | undefined;

    if (target && Number(target.id) === viewerId) {
      throw new AppError(400, 'CANNOT_REQUEST_SELF', '不能向自己发起牵线申请');
    }

    if (
      !target ||
      Number(target.guest_public_visible ?? 0) !== 1 ||
      target.status === 'invalid' ||
      Number(target.is_paired ?? 0) === 1
    ) {
      throw new AppError(404, 'GUEST_NOT_FOUND', '该嘉宾暂未开放公开展示或不存在');
    }

    const targetId = Number(target.id);
    touchClientActivity(ctx.db, viewerId);
    if (isMutuallyBlocked(ctx.db, viewerId, targetId)) {
      throw new AppError(403, 'BLOCKED', '双方存在屏蔽关系，无法发起牵线申请');
    }

    // V4.2 Paywall 1: VIP-only / free-quota gate for client-initiated manual match requests
    const settings = getSystemSettings(ctx.db, ctx.config);
    const membership = computeMembershipState(viewer);
    if (settings.vipRequireForMatchRequest) {
      if (membership.isActiveVip) {
        const quotaTotal = Number(viewer.member_quota_total ?? 0);
        const quotaUsed = Number(viewer.member_quota_used ?? 0);
        if (quotaTotal > 0 && quotaUsed >= quotaTotal) {
          throw new AppError(
            403,
            'VIP_QUOTA_EXHAUSTED',
            '您当前套餐的人工牵线次数已用完，请联系专属红娘续费或追加牵线额度'
          );
        }
      } else {
        const usedRow = ctx.db
          .prepare(`SELECT COUNT(*) AS cnt FROM match_requests WHERE from_submission_id = ?`)
          .get(viewerId) as { cnt: number } | undefined;
        const usedCount = Number(usedRow?.cnt ?? 0);
        if (usedCount >= settings.freeMatchRequestQuota) {
          throw new AppError(
            403,
            'VIP_REQUIRED',
            '人工牵线为 VIP 会员专属服务，开通 VIP 即可享受专属红娘一对一牵线与线下约见'
          );
        }
      }
    }

    const handlerMatchmakerId = Number(viewer.owner_matchmaker_id);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cutoff24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();

    const created = withTransaction(ctx.db, () => {
      const dup = ctx.db
        .prepare(
          `SELECT id FROM match_requests
           WHERE from_submission_id = ?
             AND to_submission_id = ?
             AND status = 'pending'
             AND is_deleted = 0
             AND created_at >= ?
           LIMIT 1`
        )
        .get(viewerId, targetId, cutoff24hIso) as { id: number } | undefined;

      if (dup) {
        throw new AppError(
          409,
          'DUPLICATE_MATCH_REQUEST',
          '您 24 小时内已向该嘉宾提交过牵线申请，专属红娘正在跟进处理中'
        );
      }

      const viewerLiked = ctx.db
        .prepare(
          `SELECT 1 FROM guest_likes WHERE from_submission_id = ? AND to_submission_id = ?`
        )
        .get(viewerId, targetId);
      const targetLiked = ctx.db
        .prepare(
          `SELECT 1 FROM guest_likes WHERE from_submission_id = ? AND to_submission_id = ?`
        )
        .get(targetId, viewerId);

      const isMutual = Boolean(viewerLiked && targetLiked) ? 1 : 0;

      const insertRes = ctx.db
        .prepare(
          `INSERT INTO match_requests (
             from_submission_id, to_submission_id, handler_matchmaker_id,
             is_mutual, note, status, matchmaker_reply, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, 'pending', '', ?, ?)`
        )
        .run(viewerId, targetId, handlerMatchmakerId, isMutual, note, nowIso, nowIso);

      const requestId = Number(insertRes.lastInsertRowid);
      const initialLogNote = note
        ? `发起牵线申请：${note}`
        : '已提交牵线申请，等待专属红娘受理';
      const logRes = ctx.db
        .prepare(
          `INSERT INTO match_request_logs (
             match_request_id, status, note, operator_user_id, operator_name, created_at
           ) VALUES (?, 'pending', ?, NULL, '嘉宾申请', ?)`
        )
        .run(requestId, initialLogNote, nowIso);

      const initialLog: MatchRequestLogItem = {
        id: Number(logRes.lastInsertRowid),
        matchRequestId: requestId,
        status: 'pending',
        note: initialLogNote,
        operatorUserId: null,
        operatorName: '嘉宾申请',
        createdAt: nowIso,
      };

      return {
        requestId,
        isMutual: isMutual === 1,
        initialLog,
      };
    });

    const handlerUser = ctx.db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(handlerMatchmakerId) as unknown as UserRow | undefined;

    const handlerName = handlerUser ? String(handlerUser.display_name) : '';
    const handlerWechat = handlerUser
      ? parseFormConfig(handlerUser.form_config_json, handlerUser.display_name).contactWechat
      : '';

    const coverRow = ctx.db
      .prepare(
        `SELECT id FROM submission_photos
         WHERE submission_id = ? AND photo_type = 'showcase'
         ORDER BY sort_order ASC, created_at ASC
         LIMIT 1`
      )
      .get(targetId) as { id: string } | undefined;

    const reqItem: ClientMatchRequestItem = {
      id: created.requestId,
      toGuestCode: String(target.guest_code ?? ''),
      toDisplayTitle: buildPublicDisplayTitle(target),
      toGender: target.gender,
      toAge: target.age !== null && target.age !== undefined ? Number(target.age) : null,
      toCity: String(target.city ?? ''),
      toCoverPhotoId: coverRow ? String(coverRow.id) : null,
      isMutual: created.isMutual,
      note,
      status: 'pending',
      matchmakerReply: '',
      handlerMatchmakerName: handlerName,
      handlerMatchmakerWechat: handlerWechat,
      progressLogs: [created.initialLog],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Async non-blocking webhook notification
    if (settings.webhookEnabled && settings.webhookUrl) {
      void sendMatchEventWebhook(
        {
          webhookType: settings.webhookType,
          webhookUrl: settings.webhookUrl,
          allowTestLoopback: ctx.config.nodeEnv === 'test',
        },
        {
          event: 'match_request.created',
          orgName: settings.orgName,
          fromGuestCode: String(viewer.guest_code ?? ''),
          fromFullName: String(viewer.full_name),
          fromGender: viewer.gender,
          fromAge: viewer.age !== null && viewer.age !== undefined ? Number(viewer.age) : null,
          fromPhoneMasked: String(viewer.phone_masked ?? ''),
          toGuestCode: String(target.guest_code ?? ''),
          toFullName: String(target.full_name),
          toGender: target.gender,
          toAge: target.age !== null && target.age !== undefined ? Number(target.age) : null,
          handlerMatchmakerName: handlerName,
          handlerMatchmakerBadge: resolveMatchmakerBadge(ctx.db, handlerMatchmakerId).label,
          isMutual: created.isMutual,
          note,
          createdAt: nowIso,
          adminUrl: `${ctx.config.publicBaseUrl}/admin/match-requests`,
        }
      ).catch((err) => {
        app.log.warn(
          { err, matchRequestId: created.requestId },
          'Failed to deliver match-request webhook'
        );
      });
    }

    return reply.code(201).send({
      ok: true,
      request: reqItem,
      matchmakerName: handlerName,
      contactWechat: handlerWechat,
    });
  });
}
