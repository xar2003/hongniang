import fs from 'node:fs';
import type { FastifyInstance, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { withTransaction } from '../../db/index.js';
import {
  createClientProfileChangeRequest,
  listClientProfileChangeRequests,
  uploadClientPendingPhoto,
} from '../../db/profileRequests.js';
import type { SubmissionRow } from '../../types.js';
import { touchClientActivity } from '../../utils/activityBadges.js';
import { AppError } from '../../utils/errors.js';
import { resolveUploadPath } from '../../utils/image.js';
import { parseSoulProfile, validateAndNormalizeSoulProfile } from '../../utils/soul.js';
import { sendClientPauseWebhook, sendProfileRequestWebhook } from '../../utils/webhookOps.js';
import { EMAIL_REGEX, mapClientSelfProfile } from './helpers.js';

export function registerClientProfileRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireClientAuth: preHandlerHookHandler
): void {
  // 4. Current client profile & stats
  app.get('/api/client/me', { preHandler: [requireClientAuth] }, async (request) => {
    const me = request.currentClient!;
    const meId = Number(me.id);
    const activeAt = touchClientActivity(ctx.db, meId);

    const likedRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM guest_likes gl
         INNER JOIN submissions s ON s.id = gl.to_submission_id
         WHERE gl.from_submission_id = ?
           AND s.guest_public_visible = 1
           AND s.status != 'invalid'
           AND s.is_paired = 0`
      )
      .get(meId) as { cnt: number };

    const receivedRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM guest_likes gl
         INNER JOIN submissions s ON s.id = gl.from_submission_id
         WHERE gl.to_submission_id = ?
           AND s.status != 'invalid'`
      )
      .get(meId) as { cnt: number };

    const mutualRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM guest_likes l1
         INNER JOIN guest_likes l2
           ON l2.from_submission_id = l1.to_submission_id
          AND l2.to_submission_id = l1.from_submission_id
         INNER JOIN submissions s ON s.id = l1.to_submission_id
         WHERE l1.from_submission_id = ?
           AND s.guest_public_visible = 1
           AND s.status != 'invalid'
           AND s.is_paired = 0`
      )
      .get(meId) as { cnt: number };

    const reqRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM match_requests
         WHERE (from_submission_id = ? OR (to_submission_id = ? AND is_anonymous_origin = 1))
           AND is_deleted = 0`
      )
      .get(meId, meId) as { cnt: number };

    const profile = mapClientSelfProfile(ctx.db, { ...me, last_active_at: activeAt });
    return {
      profile,
      stats: {
        likedCount: Number(likedRow?.cnt ?? 0),
        receivedLikeCount: Number(receivedRow?.cnt ?? 0),
        mutualCount: Number(mutualRow?.cnt ?? 0),
        requestCount: Number(reqRow?.cnt ?? 0),
        unreadBoardReplyCount: Number(profile.unreadBoardReplyCount ?? 0),
        unreadConfessionCount: Number(profile.unreadConfessionCount ?? 0),
        myBoardPostCount: Number(profile.myBoardPostCount ?? 0),
      },
    };
  });

  // 5. Update own soul profile (including V5.1 valuesAnswers), email, nickname (NEVER changes guest_public_visible!)
  const handleUpdateSoul = async (request: FastifyRequest) => {
    const me = request.currentClient!;
    const meId = Number(me.id);
    const body = (request.body ?? {}) as Record<string, unknown>;

    const rawSoulInput =
      body.soulProfile !== undefined
        ? body.soulProfile
        : body.valuesAnswers !== undefined ||
            body.mbti !== undefined ||
            body.lifestyle !== undefined ||
            body.hobbies !== undefined ||
            body.lovePace !== undefined ||
            body.bio !== undefined
          ? body
          : undefined;

    const currentSoul = parseSoulProfile(me.soul_profile_json);
    const nextSoul =
      rawSoulInput !== undefined
        ? validateAndNormalizeSoulProfile(rawSoulInput, currentSoul)
        : currentSoul;

    let nextEmail = String(me.client_email ?? '');
    if (body.clientEmail !== undefined) {
      if (body.clientEmail === null || body.clientEmail === '') {
        nextEmail = '';
      } else if (typeof body.clientEmail === 'string') {
        const trimmed = body.clientEmail.trim();
        if (trimmed === '') {
          nextEmail = '';
        } else {
          if (trimmed.length > 100 || !EMAIL_REGEX.test(trimmed)) {
            throw new AppError(400, 'INVALID_EMAIL', '邮箱格式不正确');
          }
          nextEmail = trimmed;
        }
      } else {
        throw new AppError(400, 'INVALID_EMAIL', '邮箱格式不正确');
      }
    }

    let nextNickname = String(me.guest_nickname ?? '');
    if (body.guestNickname !== undefined) {
      if (body.guestNickname === null || body.guestNickname === '') {
        nextNickname = '';
      } else if (typeof body.guestNickname === 'string') {
        const trimmed = body.guestNickname.trim();
        if (trimmed.length > 30) {
          throw new AppError(400, 'INVALID_NICKNAME', '展示昵称长度不能超过 30 个字符');
        }
        nextNickname = trimmed;
      } else {
        throw new AppError(400, 'INVALID_NICKNAME', '展示昵称必须为文本');
      }
    }

    const nowIso = new Date().toISOString();
    ctx.db
      .prepare(
        `UPDATE submissions
         SET soul_profile_json = ?, client_email = ?, guest_nickname = ?, last_active_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(JSON.stringify(nextSoul), nextEmail, nextNickname, nowIso, nowIso, meId);

    const updated = ctx.db
      .prepare(`SELECT * FROM submissions WHERE id = ?`)
      .get(meId) as unknown as SubmissionRow;

    return {
      ok: true,
      profile: mapClientSelfProfile(ctx.db, updated),
    };
  };

  app.put('/api/client/me/soul-profile', { preHandler: [requireClientAuth] }, handleUpdateSoul);
  app.put('/api/client/me/soul', { preHandler: [requireClientAuth] }, handleUpdateSoul);

  // 5b. V3.0 Client Self-Pause ("暂时隐身" -> immediate unlist + audit log)
  app.post('/api/client/me/pause', { preHandler: [requireClientAuth] }, async (request) => {
    const me = request.currentClient!;
    const meId = Number(me.id);
    const nowIso = new Date().toISOString();

    withTransaction(ctx.db, () => {
      ctx.db
        .prepare(
          `UPDATE submissions
           SET guest_public_visible = 0, is_featured = 0, updated_at = ?
           WHERE id = ?`
        )
        .run(nowIso, meId);

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'client_pause', NULL, NULL, NULL, ?, ?)`
        )
        .run(meId, '嘉宾在客户端主动开启「暂时隐身」，已撤出交友圈大厅', nowIso);
    });

    const updated = ctx.db
      .prepare(`SELECT * FROM submissions WHERE id = ?`)
      .get(meId) as unknown as SubmissionRow;

    sendClientPauseWebhook(ctx.db, ctx.config, { viewer: me, createdAt: nowIso });

    return {
      ok: true,
      profile: mapClientSelfProfile(ctx.db, updated),
    };
  });

  // 5c. V3.0 Client Pending Showcase Photo Upload, Own Media Preview & Profile Change Request Queue
  app.post('/api/client/me/photos', { preHandler: [requireClientAuth] }, async (request, reply) => {
    const me = request.currentClient!;
    const result = await uploadClientPendingPhoto(ctx, request, me);
    return reply.code(201).send(result);
  });

  app.get<{ Params: { photoId: string }; Querystring: { type?: string } }>(
    '/api/client/me/media/:photoId',
    { preHandler: [requireClientAuth] },
    async (request, reply) => {
      const me = request.currentClient!;
      const photoId = (request.params.photoId || '').trim();
      if (!photoId) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '照片不存在');
      }

      const row = ctx.db
        .prepare(
          `SELECT id, orig_path, thumb_path, mime_type
           FROM submission_photos
           WHERE id = ?
             AND submission_id = ?
             AND photo_type IN ('showcase', 'pending_showcase')`
        )
        .get(photoId, Number(me.id)) as
        | {
            id: string;
            orig_path: string;
            thumb_path: string;
            mime_type: string;
          }
        | undefined;

      if (!row) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '照片不存在或无权访问');
      }

      const reqType = request.query?.type === 'thumb' ? 'thumb' : 'orig';
      const relPath = reqType === 'thumb' ? String(row.thumb_path) : String(row.orig_path);
      const absPath = resolveUploadPath(ctx.config.uploadsDir, relPath);

      if (!fs.existsSync(absPath)) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '照片文件不存在');
      }

      reply
        .header('Content-Type', String(row.mime_type || 'image/webp'))
        .header('Cache-Control', 'private, max-age=300')
        .header('X-Content-Type-Options', 'nosniff');

      return reply.send(fs.createReadStream(absPath));
    }
  );

  app.post(
    '/api/client/me/profile-requests',
    { preHandler: [requireClientAuth] },
    async (request, reply) => {
      const me = request.currentClient!;
      const body = (request.body ?? {}) as Record<string, unknown>;
      const item = createClientProfileChangeRequest(ctx.db, me, body);
      sendProfileRequestWebhook(ctx.db, ctx.config, {
        clientRow: me,
        changedFieldKeys: Object.keys(item.payload),
        uploadedPhotoCount: item.uploadedPhotoIds.length,
        clientNote: item.clientNote,
        createdAt: item.createdAt,
      });
      return reply.code(201).send({ ok: true, item });
    }
  );

  app.get('/api/client/me/profile-requests', { preHandler: [requireClientAuth] }, async (request) => {
    const me = request.currentClient!;
    const items = listClientProfileChangeRequests(ctx.db, Number(me.id));
    return { items };
  });
}
