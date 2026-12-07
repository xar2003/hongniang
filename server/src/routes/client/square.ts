import fs from 'node:fs';
import type { SQLInputValue } from 'node:sqlite';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { listPublicCelebrations } from '../../db/celebrations.js';
import { getSystemSettings } from '../../db/settings.js';
import {
  isMutuallyBlocked,
  recordProfileView,
  touchClientActivity,
} from '../../services/safetyAndActivity.js';
import type {
  PublicGuestCard,
  PublicGuestShareCardResponse,
  SubmissionRow,
} from '../../types.js';
import { AppError } from '../../utils/errors.js';
import { parseFormConfig } from '../../utils/formConfig.js';
import { resolveUploadPath } from '../../utils/image.js';
import { extractNearbyMatchToken } from '../../utils/ipRegion.js';
import {
  GUEST_PREVIEW_LIMIT,
  loadShowcasePhotosMap,
  loadViewerLikeContext,
  mapPublicGuestCard,
} from './helpers.js';

export function registerClientSquareRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  optionalClientAuth: preHandlerHookHandler
): void {
  // 1b. Public Desensitized Match Celebrations (ticker / unlock wall)
  app.get('/api/client/celebrations', async () => {
    return listPublicCelebrations(ctx.db, ctx.config);
  });

  // 1c. V3.0 Public Single-Guest Share Card (zero PII, showcase photos only, optional ?ref=qrCode attribution)
  app.get<{ Params: { guestCode: string }; Querystring: { ref?: string } }>(
    '/api/client/card/:guestCode',
    async (request) => {
      const guestCode = (request.params.guestCode || '').trim().toUpperCase();
      if (!guestCode) {
        throw new AppError(404, 'GUEST_NOT_AVAILABLE', '该嘉宾名片暂未公开展示或已脱单下架');
      }

      const row = ctx.db
        .prepare(
          `SELECT * FROM submissions
           WHERE UPPER(guest_code) = ?
             AND guest_public_visible = 1
             AND is_paired = 0
             AND status != 'invalid'
           LIMIT 1`
        )
        .get(guestCode) as unknown as SubmissionRow | undefined;

      if (!row) {
        throw new AppError(404, 'GUEST_NOT_AVAILABLE', '该嘉宾名片暂未公开展示或已脱单下架');
      }

      const refQr = (request.query?.ref || '').trim();
      let mmRow:
        | { qr_code: string; display_name: string; form_config_json: string }
        | undefined;

      if (refQr) {
        mmRow = ctx.db
          .prepare(
            `SELECT qr_code, display_name, form_config_json
             FROM users
             WHERE qr_code = ? AND is_active = 1
             LIMIT 1`
          )
          .get(refQr) as typeof mmRow;
      }
      if (!mmRow) {
        mmRow = ctx.db
          .prepare(
            `SELECT qr_code, display_name, form_config_json
             FROM users
             WHERE id = ? AND is_active = 1
             LIMIT 1`
          )
          .get(Number(row.owner_matchmaker_id)) as typeof mmRow;
      }
      if (!mmRow) {
        mmRow = ctx.db
          .prepare(
            `SELECT qr_code, display_name, form_config_json
             FROM users
             WHERE role = 'admin' AND is_active = 1
             ORDER BY id ASC
             LIMIT 1`
          )
          .get() as typeof mmRow;
      }

      const settings = getSystemSettings(ctx.db, ctx.config);
      const photoMap = loadShowcasePhotosMap(ctx.db, [Number(row.id)]);
      const guest = mapPublicGuestCard(row, photoMap.get(Number(row.id)) ?? []);
      const mmName = mmRow ? String(mmRow.display_name) : '';
      const mmWechat = mmRow
        ? parseFormConfig(mmRow.form_config_json, mmName).contactWechat
        : '';

      const response: PublicGuestShareCardResponse = {
        orgName: settings.orgName,
        guest,
        matchmaker: {
          qrCode: mmRow ? String(mmRow.qr_code) : '',
          displayName: mmName,
          contactWechat: mmWechat,
        },
      };
      return response;
    }
  );

  // 7. Public Guest Square (optional client auth; strictly zero PII & showcase photos only)
  app.get('/api/client/square', { preHandler: [optionalClientAuth] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const viewer = request.currentClient;

    // Unauthenticated visitors are strictly locked to page 1 with admin-configured guestPreviewLimit
    const settings = getSystemSettings(ctx.db, ctx.config);
    const guestPreviewLimit = settings.guestPreviewLimit ?? GUEST_PREVIEW_LIMIT;
    const requestedPage = Math.max(1, Math.floor(Number(query.page) || 1));
    const requestedPageSize = Math.min(50, Math.max(1, Math.floor(Number(query.pageSize) || 12)));
    const effectivePage = viewer ? requestedPage : 1;
    const effectivePageSize = viewer ? requestedPageSize : guestPreviewLimit;
    const offset = (effectivePage - 1) * effectivePageSize;

    const whereClauses: string[] = [
      `s.guest_public_visible = 1`,
      `s.status != 'invalid'`,
      `s.is_paired = 0`,
    ];
    const params: SQLInputValue[] = [];

    if (viewer) {
      const viewerId = Number(viewer.id);
      touchClientActivity(ctx.db, viewerId);
      whereClauses.push('s.id != ?');
      params.push(viewerId);
      whereClauses.push(
        `NOT EXISTS (
          SELECT 1 FROM user_blocks ub
          WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = s.id)
             OR (ub.blocker_submission_id = s.id AND ub.blocked_submission_id = ?)
        )`
      );
      params.push(viewerId, viewerId);
    }

    if (query.gender === 'male' || query.gender === 'female') {
      whereClauses.push('s.gender = ?');
      params.push(query.gender);
    }

    if (query.ageMin !== undefined && query.ageMin.trim() !== '') {
      const ageMin = Number.parseInt(query.ageMin, 10);
      if (Number.isInteger(ageMin) && ageMin >= 18 && ageMin <= 100) {
        whereClauses.push('s.age IS NOT NULL AND s.age >= ?');
        params.push(ageMin);
      }
    }

    if (query.ageMax !== undefined && query.ageMax.trim() !== '') {
      const ageMax = Number.parseInt(query.ageMax, 10);
      if (Number.isInteger(ageMax) && ageMax >= 18 && ageMax <= 100) {
        whereClauses.push('s.age IS NOT NULL AND s.age <= ?');
        params.push(ageMax);
      }
    }

    const tab = query.tab === 'nearby' ? 'nearby' : 'recommend';
    if (tab !== 'nearby' && query.city && query.city.trim()) {
      whereClauses.push('s.city LIKE ?');
      params.push(`%${query.city.trim()}%`);
    }

    if (query.education && query.education.trim()) {
      whereClauses.push('s.education = ?');
      params.push(query.education.trim());
    }

    if (query.verifiedOnly === 'true' || query.verifiedOnly === '1') {
      whereClauses.push(`s.status IN ('verified','matched','deal','settled')`);
    }

    const nowIso = new Date().toISOString();

    if (query.featuredOnly === 'true' || query.featuredOnly === '1') {
      whereClauses.push('s.is_featured = 1');
    }

    if (query.vipOnly === 'true' || query.vipOnly === '1') {
      whereClauses.push(
        `s.member_tier != 'free' AND (s.member_expires_at = '' OR s.member_expires_at >= ?)`
      );
      params.push(nowIso);
    }

    if (query.keyword && query.keyword.trim()) {
      const kw = query.keyword.trim().slice(0, 40);
      const like = `%${kw}%`;
      const upperLike = `%${kw.toUpperCase()}%`;
      // Strictly ONLY search public non-PII columns (NEVER full_name, phone_*, wechat, id_card_*)
      whereClauses.push(
        `(UPPER(s.guest_code) LIKE ?
          OR s.guest_nickname LIKE ?
          OR s.city LIKE ?
          OR s.education LIKE ?
          OR s.occupation LIKE ?
          OR s.guest_tags_json LIKE ?
          OR s.soul_profile_json LIKE ?
          OR s.partner_expectation LIKE ?)`
      );
      params.push(upperLike, like, like, like, like, like, like, like);
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

    const aggRow = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS cnt,
           COALESCE(SUM(CASE WHEN s.is_featured = 1 THEN 1 ELSE 0 END), 0) AS featured_cnt
         FROM submissions s
         ${whereSql}`
      )
      .get(...params) as { cnt: number; featured_cnt: number | null };
    const total = Number(aggRow?.cnt ?? 0);
    const featuredCount = Number(aggRow?.featured_cnt ?? 0);

    let nearbyOrderSql = '';
    const orderParams: SQLInputValue[] = [];
    if (tab === 'nearby') {
      const explicitCity = query.city?.trim() || '';
      const viewerIpRegion = viewer ? String(viewer.ip_region ?? '').trim() : '';
      const viewerCity = viewer ? String(viewer.city ?? '').trim() : '';
      const nearbyRef =
        explicitCity ||
        (viewerIpRegion && viewerIpRegion !== '本地' ? viewerIpRegion : viewerCity);
      const nearbyToken = extractNearbyMatchToken(nearbyRef);
      if (nearbyToken) {
        const likeToken = `%${nearbyToken}%`;
        nearbyOrderSql = `CASE WHEN (s.city != '' AND s.city LIKE ?) OR (s.ip_region != '' AND s.ip_region LIKE ?) THEN 0 ELSE 1 END ASC,`;
        orderParams.push(likeToken, likeToken);
      }
    }

    const rows = ctx.db
      .prepare(
        `SELECT s.*
         FROM submissions s
         ${whereSql}
         ORDER BY
           ${nearbyOrderSql}
           s.is_featured DESC,
           CASE WHEN s.member_tier != 'free' AND (s.member_expires_at = '' OR s.member_expires_at >= ?) THEN 1 ELSE 0 END DESC,
           s.created_at DESC,
           s.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, ...orderParams, nowIso, effectivePageSize, offset) as unknown as SubmissionRow[];

    const photoMap = loadShowcasePhotosMap(
      ctx.db,
      rows.map((r) => Number(r.id))
    );
    const viewerCtx = viewer ? loadViewerLikeContext(ctx.db, viewer) : undefined;

    const items: PublicGuestCard[] = rows.map((r) =>
      mapPublicGuestCard(r, photoMap.get(Number(r.id)) ?? [], viewerCtx)
    );

    return {
      items,
      total,
      page: effectivePage,
      pageSize: effectivePageSize,
      featuredCount,
      guestPreviewLimited: !viewer && total > items.length,
      guestPreviewLimit,
    };
  });

  // 8. Public Guest Detail by guestCode (optional client auth; strictly zero PII)
  app.get<{ Params: { guestCode: string } }>(
    '/api/client/square/:guestCode',
    { preHandler: [optionalClientAuth] },
    async (request) => {
      const guestCode = (request.params.guestCode || '').trim().toUpperCase();
      if (!guestCode) {
        throw new AppError(404, 'GUEST_NOT_FOUND', '未找到该公开展示嘉宾');
      }

      const row = ctx.db
        .prepare(
          `SELECT * FROM submissions
           WHERE UPPER(guest_code) = ?
             AND guest_public_visible = 1
             AND status != 'invalid'
             AND is_paired = 0
           LIMIT 1`
        )
        .get(guestCode) as unknown as SubmissionRow | undefined;

      if (!row) {
        throw new AppError(404, 'GUEST_NOT_FOUND', '未找到该公开展示嘉宾');
      }

      const viewer = request.currentClient;
      if (viewer) {
        const viewerId = Number(viewer.id);
        touchClientActivity(ctx.db, viewerId);
        if (isMutuallyBlocked(ctx.db, viewerId, Number(row.id))) {
          throw new AppError(404, 'GUEST_NOT_FOUND', '未找到该公开展示嘉宾');
        }
        if (viewerId !== Number(row.id)) {
          recordProfileView(ctx.db, viewerId, Number(row.id));
        }
      } else {
        const guestPreviewLimit =
          getSystemSettings(ctx.db, ctx.config).guestPreviewLimit ?? GUEST_PREVIEW_LIMIT;
        const nowIso = new Date().toISOString();
        const previewRows = ctx.db
          .prepare(
            `SELECT id FROM submissions
             WHERE guest_public_visible = 1
               AND status != 'invalid'
               AND is_paired = 0
             ORDER BY
               is_featured DESC,
               CASE WHEN member_tier != 'free' AND (member_expires_at = '' OR member_expires_at >= ?) THEN 1 ELSE 0 END DESC,
               created_at DESC,
               id DESC
             LIMIT ?`
          )
          .all(nowIso, guestPreviewLimit) as Array<{ id: number }>;

        const allowedPreviewIds = new Set(previewRows.map((r) => Number(r.id)));
        if (!allowedPreviewIds.has(Number(row.id))) {
          throw new AppError(401, 'LOGIN_REQUIRED', '登录后即可查看全部嘉宾详情');
        }
      }

      const photoMap = loadShowcasePhotosMap(ctx.db, [Number(row.id)]);
      const viewerCtx = viewer ? loadViewerLikeContext(ctx.db, viewer) : undefined;

      return mapPublicGuestCard(row, photoMap.get(Number(row.id)) ?? [], viewerCtx);
    }
  );

  // 13. Public Showcase Photo Stream (STRICTLY photo_type='showcase' AND guest_public_visible=1 AND status!='invalid')
  app.get<{ Params: { photoId: string }; Querystring: { type?: string; variant?: string } }>(
    '/api/client/media/:photoId',
    async (request, reply) => {
      const photoId = (request.params.photoId || '').trim();
      if (!photoId) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '照片不存在或未开放展示');
      }

      const row = ctx.db
        .prepare(
          `SELECT p.id, p.orig_path, p.thumb_path, p.mime_type
           FROM submission_photos p
           INNER JOIN submissions s ON s.id = p.submission_id
           WHERE p.id = ?
             AND p.photo_type = 'showcase'
             AND s.guest_public_visible = 1
             AND s.status != 'invalid'
             AND s.is_paired = 0`
        )
        .get(photoId) as
        | {
            id: string;
            orig_path: string;
            thumb_path: string;
            mime_type: string;
          }
        | undefined;

      if (!row) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '照片不存在或未开放展示');
      }

      const reqType =
        request.query?.type === 'thumb' || request.query?.variant === 'thumb' ? 'thumb' : 'orig';
      const relPath = reqType === 'thumb' ? String(row.thumb_path) : String(row.orig_path);
      const absPath = resolveUploadPath(ctx.config.uploadsDir, relPath);

      if (!fs.existsSync(absPath)) {
        throw new AppError(404, 'PHOTO_NOT_FOUND', '照片文件不存在');
      }

      reply
        .header('Content-Type', String(row.mime_type || 'image/webp'))
        .header('Cache-Control', 'public, max-age=300')
        .header('X-Content-Type-Options', 'nosniff');

      return reply.send(fs.createReadStream(absPath));
    }
  );
}
