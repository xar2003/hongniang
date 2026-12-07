import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { withTransaction } from '../../db/index.js';
import type {
  AttributionFingerprintItem,
  AttributionFingerprintsResponse,
  UserRow,
} from '../../types.js';
import { hmacHash } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

const PHONE_EXACT_REGEX = /^1[3-9]\d{9}$/;
const ID_CARD_EXACT_REGEX = /^[1-9]\d{16}[\dXx]$/;
const VALID_STATUS_FILTERS = new Set(['all', 'active', 'expired', 'orphan']);

interface FingerprintJoinRow {
  id: number;
  phone_hash: string;
  id_card_hash: string | null;
  phone_masked: string | null;
  guest_name_hint: string | null;
  owner_matchmaker_id: number;
  owner_matchmaker_name: string | null;
  owner_matchmaker_qr_code: string | null;
  first_submission_at: string;
  locked_until: string;
  updated_at: string;
  linked_submission_id: number | null;
  linked_guest_code: string | null;
  linked_guest_name: string | null;
  linked_phone_masked: string | null;
}

const FINGERPRINT_SELECT_SQL = `
  SELECT
    af.id,
    af.phone_hash,
    af.id_card_hash,
    af.phone_masked,
    af.guest_name_hint,
    af.owner_matchmaker_id,
    u.display_name AS owner_matchmaker_name,
    u.qr_code AS owner_matchmaker_qr_code,
    af.first_submission_at,
    af.locked_until,
    af.updated_at,
    s.id AS linked_submission_id,
    s.guest_code AS linked_guest_code,
    s.full_name AS linked_guest_name,
    s.phone_masked AS linked_phone_masked
  FROM attribution_fingerprints af
  LEFT JOIN users u ON u.id = af.owner_matchmaker_id
  LEFT JOIN submissions s ON s.id = (
    SELECT s2.id
    FROM submissions s2
    WHERE s2.phone_hash = af.phone_hash
       OR (COALESCE(af.id_card_hash, '') != '' AND s2.id_card_hash = af.id_card_hash)
    ORDER BY s2.id DESC
    LIMIT 1
  )
`;

function parseFingerprintId(raw: string): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new AppError(400, 'INVALID_ID', '防撞单指纹 ID 格式不正确');
  }
  return parsed;
}

function cleanReason(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 200);
}

function mapFingerprintRow(row: FingerprintJoinRow, nowMs: number): AttributionFingerprintItem {
  const linkedSubmissionId =
    row.linked_submission_id !== null && row.linked_submission_id !== undefined
      ? Number(row.linked_submission_id)
      : null;
  const linkedGuestName = String(row.linked_guest_name ?? '');
  const phoneMasked = String(row.phone_masked || row.linked_phone_masked || '');
  const guestNameHint = String(
    row.guest_name_hint || (linkedGuestName ? linkedGuestName.slice(0, 12) : '')
  );
  const lockedUntil = String(row.locked_until ?? '');
  const lockedMs = Date.parse(lockedUntil);

  return {
    id: Number(row.id),
    phoneHashPrefix: String(row.phone_hash ?? '').slice(0, 12),
    hasIdCardHash: Boolean(row.id_card_hash && String(row.id_card_hash).trim() !== ''),
    phoneMasked,
    guestNameHint,
    ownerMatchmakerId: Number(row.owner_matchmaker_id),
    ownerMatchmakerName:
      String(row.owner_matchmaker_name ?? '').trim() || `ID:${row.owner_matchmaker_id}`,
    ownerMatchmakerQrCode: String(row.owner_matchmaker_qr_code ?? ''),
    linkedSubmissionId,
    linkedGuestCode: String(row.linked_guest_code ?? ''),
    linkedGuestName,
    isExpired: !Number.isFinite(lockedMs) || lockedMs <= nowMs,
    isOrphan: linkedSubmissionId === null,
    firstSubmissionAt: String(row.first_submission_at ?? ''),
    lockedUntil,
    updatedAt: String(row.updated_at ?? ''),
  };
}

function getFingerprintJoinedRow(db: DatabaseSync, fpId: number): FingerprintJoinRow | undefined {
  return db
    .prepare(`${FINGERPRINT_SELECT_SQL} WHERE af.id = ?`)
    .get(fpId) as unknown as FingerprintJoinRow | undefined;
}

export function registerAdminFingerprintRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 1. List & search attribution fingerprints (strictly admin-only)
  app.get('/api/admin/fingerprints', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const status = (query.status ?? 'all').trim() || 'all';
    if (!VALID_STATUS_FILTERS.has(status)) {
      throw new AppError(400, 'INVALID_STATUS', '状态筛选参数无效');
    }

    const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize ?? '20', 10) || 20));
    const offset = (page - 1) * pageSize;

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const whereParts: string[] = [];
    const whereParams: SQLInputValue[] = [];

    if (query.ownerMatchmakerId !== undefined && query.ownerMatchmakerId.trim() !== '') {
      const ownerId = Number(query.ownerMatchmakerId);
      if (!Number.isInteger(ownerId) || ownerId <= 0) {
        throw new AppError(400, 'INVALID_OWNER', '归属红娘筛选参数无效');
      }
      whereParts.push('af.owner_matchmaker_id = ?');
      whereParams.push(ownerId);
    }

    if (status === 'active') {
      whereParts.push('af.locked_until > ?');
      whereParams.push(nowIso);
    } else if (status === 'expired') {
      whereParts.push('af.locked_until <= ?');
      whereParams.push(nowIso);
    } else if (status === 'orphan') {
      whereParts.push('s.id IS NULL');
    }

    const rawQ = typeof query.q === 'string' ? query.q.trim() : '';
    const compactQ = rawQ.replace(/\s+/g, '');
    let matchedByExactHash = false;

    if (PHONE_EXACT_REGEX.test(compactQ)) {
      const exactPhoneHash = hmacHash(compactQ, ctx.config.dataHashPepper, 'phone');
      whereParts.push('af.phone_hash = ?');
      whereParams.push(exactPhoneHash);
      matchedByExactHash = true;
    } else if (ID_CARD_EXACT_REGEX.test(compactQ)) {
      const exactIdCardHash = hmacHash(compactQ.toUpperCase(), ctx.config.dataHashPepper, 'idcard');
      whereParts.push('af.id_card_hash = ?');
      whereParams.push(exactIdCardHash);
      matchedByExactHash = true;
    } else if (rawQ.length > 0) {
      const like = `%${rawQ}%`;
      const upperLike = `%${rawQ.toUpperCase()}%`;
      const hashPrefix = `${compactQ.toLowerCase()}%`;
      whereParts.push(
        `(af.phone_masked LIKE ?
          OR af.guest_name_hint LIKE ?
          OR COALESCE(u.display_name, '') LIKE ?
          OR COALESCE(s.full_name, '') LIKE ?
          OR UPPER(COALESCE(s.guest_code, '')) LIKE ?
          OR af.phone_hash LIKE ?)`
      );
      whereParams.push(like, like, like, like, upperLike, hashPrefix);
    }

    const whereClause = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

    const countRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM attribution_fingerprints af
         LEFT JOIN users u ON u.id = af.owner_matchmaker_id
         LEFT JOIN submissions s ON s.id = (
           SELECT s2.id
           FROM submissions s2
           WHERE s2.phone_hash = af.phone_hash
              OR (COALESCE(af.id_card_hash, '') != '' AND s2.id_card_hash = af.id_card_hash)
           ORDER BY s2.id DESC
           LIMIT 1
         )
         ${whereClause}`
      )
      .get(...whereParams) as { cnt: number };

    const rows = ctx.db
      .prepare(
        `${FINGERPRINT_SELECT_SQL}
         ${whereClause}
         ORDER BY af.updated_at DESC, af.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...whereParams, pageSize, offset) as unknown as FingerprintJoinRow[];

    const summary = ctx.db
      .prepare(
        `SELECT
           SUM(CASE WHEN af.locked_until > ? THEN 1 ELSE 0 END) AS active_count,
           SUM(CASE WHEN af.locked_until <= ? THEN 1 ELSE 0 END) AS expired_count,
           SUM(CASE WHEN NOT EXISTS (
             SELECT 1 FROM submissions s2
             WHERE s2.phone_hash = af.phone_hash
                OR (COALESCE(af.id_card_hash, '') != '' AND s2.id_card_hash = af.id_card_hash)
           ) THEN 1 ELSE 0 END) AS orphan_count
         FROM attribution_fingerprints af`
      )
      .get(nowIso, nowIso) as {
      active_count: number | null;
      expired_count: number | null;
      orphan_count: number | null;
    };

    const response: AttributionFingerprintsResponse = {
      items: rows.map((row) => mapFingerprintRow(row, nowMs)),
      total: Number(countRow?.cnt ?? 0),
      page,
      pageSize,
      activeCount: Number(summary?.active_count ?? 0),
      expiredCount: Number(summary?.expired_count ?? 0),
      orphanCount: Number(summary?.orphan_count ?? 0),
      matchedByExactHash,
    };
    return response;
  });

  // 2. Patch a fingerprint: unlock immediately, extend lock, or change owner matchmaker
  app.patch<{ Params: { id: string } }>(
    '/api/admin/fingerprints/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const fpId = parseFingerprintId(request.params.id);
      const existing = getFingerprintJoinedRow(ctx.db, fpId);
      if (!existing) {
        throw new AppError(404, 'FINGERPRINT_NOT_FOUND', '未找到该防撞单指纹记录');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      const unlockNow = body.unlockNow === true;

      let extendDays: number | undefined;
      if (body.extendDays !== undefined && body.extendDays !== null && body.extendDays !== '') {
        const parsedDays = Number(body.extendDays);
        if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
          throw new AppError(400, 'INVALID_EXTEND_DAYS', '延长天数须为 1~3650 之间的整数');
        }
        extendDays = parsedDays;
      }

      if (unlockNow && extendDays !== undefined) {
        throw new AppError(400, 'INVALID_PARAMS', '不能同时执行立即解冻和延长保护期');
      }

      let nextOwnerUser: UserRow | undefined;
      if (
        body.ownerMatchmakerId !== undefined &&
        body.ownerMatchmakerId !== null &&
        body.ownerMatchmakerId !== ''
      ) {
        const ownerId = Number(body.ownerMatchmakerId);
        if (!Number.isInteger(ownerId) || ownerId <= 0) {
          throw new AppError(400, 'INVALID_OWNER', '目标归属红娘 ID 格式不正确');
        }
        const found = ctx.db
          .prepare(`SELECT * FROM users WHERE id = ?`)
          .get(ownerId) as unknown as UserRow | undefined;
        if (!found) {
          throw new AppError(404, 'MATCHMAKER_NOT_FOUND', '目标归属红娘账号不存在');
        }
        if (Number(found.is_active) !== 1) {
          throw new AppError(400, 'MATCHMAKER_DISABLED', '目标归属红娘账号已停用');
        }
        nextOwnerUser = found;
      }

      if (!unlockNow && extendDays === undefined && !nextOwnerUser) {
        throw new AppError(400, 'INVALID_PARAMS', '请至少指定一项保护期或归属调整操作');
      }

      const reason = cleanReason(body.reason);
      const admin = request.currentUser!;

      withTransaction(ctx.db, () => {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        let nextLockedUntil = String(existing.locked_until);
        let nextOwnerId = Number(existing.owner_matchmaker_id);
        const actionParts: string[] = [];

        if (unlockNow) {
          nextLockedUntil = new Date(nowMs - 1000).toISOString();
          actionParts.push('立即解冻保护期');
        } else if (extendDays !== undefined) {
          const curLockMs = Date.parse(String(existing.locked_until));
          const baseMs = Number.isFinite(curLockMs) ? Math.max(nowMs, curLockMs) : nowMs;
          nextLockedUntil = new Date(baseMs + extendDays * 24 * 60 * 60 * 1000).toISOString();
          actionParts.push(`延长保护期 ${extendDays} 天`);
        }

        if (nextOwnerUser) {
          nextOwnerId = Number(nextOwnerUser.id);
          actionParts.push(`归属红娘变更为 ${nextOwnerUser.display_name}`);
        }

        ctx.db
          .prepare(
            `UPDATE attribution_fingerprints
             SET owner_matchmaker_id = ?, locked_until = ?, updated_at = ?
             WHERE id = ?`
          )
          .run(nextOwnerId, nextLockedUntil, nowIso, fpId);

        if (unlockNow || extendDays !== undefined) {
          const idCardHash = String(existing.id_card_hash ?? '');
          ctx.db
            .prepare(
              `UPDATE submissions
               SET locked_until = ?, updated_at = ?
               WHERE phone_hash = ? OR (? != '' AND id_card_hash = ?)`
            )
            .run(nextLockedUntil, nowIso, String(existing.phone_hash), idCardHash, idCardHash);
        }

        const mapped = mapFingerprintRow(existing, nowMs);
        const identityHint = [mapped.phoneMasked || mapped.phoneHashPrefix, mapped.guestNameHint]
          .filter(Boolean)
          .join(' / ');
        const logReason = `管理员 ${admin.display_name} 维护防撞单指纹 #${fpId}（${identityHint}）：${actionParts.join('、')}${reason ? `；备注：${reason}` : ''}`;

        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (?, 'fingerprint_manage', ?, ?, ?, ?, ?)`
          )
          .run(
            mapped.linkedSubmissionId,
            Number(existing.owner_matchmaker_id),
            nextOwnerId,
            Number(admin.id),
            logReason,
            nowIso
          );
      });

      const refreshed = getFingerprintJoinedRow(ctx.db, fpId)!;
      return { ok: true, item: mapFingerprintRow(refreshed, Date.now()) };
    }
  );

  // 3. Hard-delete a single attribution fingerprint (lets client re-register cleanly anytime)
  app.delete<{ Params: { id: string } }>(
    '/api/admin/fingerprints/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const fpId = parseFingerprintId(request.params.id);
      const existing = getFingerprintJoinedRow(ctx.db, fpId);
      if (!existing) {
        throw new AppError(404, 'FINGERPRINT_NOT_FOUND', '未找到该防撞单指纹记录');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      const query = (request.query ?? {}) as Record<string, string | undefined>;
      const reason = cleanReason(body.reason ?? query.reason);
      const admin = request.currentUser!;

      withTransaction(ctx.db, () => {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const mapped = mapFingerprintRow(existing, nowMs);

        ctx.db.prepare(`DELETE FROM attribution_fingerprints WHERE id = ?`).run(fpId);

        const logReason = `管理员 ${admin.display_name} 删除防撞单指纹 #${fpId}（手机 ${mapped.phoneMasked || mapped.phoneHashPrefix} / 姓名提示 ${mapped.guestNameHint || '未知'} / 原归属 ${mapped.ownerMatchmakerName}）${reason ? `；原因：${reason}` : ''}`;

        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (?, 'fingerprint_manage', ?, NULL, ?, ?, ?)`
          )
          .run(
            mapped.linkedSubmissionId,
            Number(existing.owner_matchmaker_id),
            Number(admin.id),
            logReason,
            nowIso
          );
      });

      return { ok: true, deletedId: fpId };
    }
  );

  // 4. Bulk cleanup all expired attribution fingerprints
  app.post(
    '/api/admin/fingerprints/cleanup-expired',
    { preHandler: [requireAdmin] },
    async (request) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      const reason = cleanReason(body.reason);
      const admin = request.currentUser!;

      const deletedCount = withTransaction(ctx.db, () => {
        const nowIso = new Date().toISOString();
        const delRes = ctx.db
          .prepare(`DELETE FROM attribution_fingerprints WHERE locked_until <= ?`)
          .run(nowIso);
        const count = Number(delRes.changes ?? 0);

        const logReason = `管理员 ${admin.display_name} 批量清理已过期防撞单指纹（共清除 ${count} 条）${reason ? `；备注：${reason}` : ''}`;
        ctx.db
          .prepare(
            `INSERT INTO ownership_logs (
               submission_id, action, from_matchmaker_id, to_matchmaker_id,
               operator_user_id, reason, created_at
             ) VALUES (NULL, 'fingerprint_manage', NULL, NULL, ?, ?, ?)`
          )
          .run(Number(admin.id), logReason, nowIso);

        return count;
      });

      return { ok: true, deletedCount };
    }
  );
}
