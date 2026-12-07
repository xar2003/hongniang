import type { SQLInputValue } from 'node:sqlite';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { withTransaction } from '../../db/index.js';
import { mapAuditLogRow } from '../../db/mappers.js';
import { getSystemSettings, getVipConfig, updateSystemSettings } from '../../db/settings.js';
import { syncActiveVipTierQuotas } from '../../services/membershipSync.js';
import {
  getShanghaiTodayStartIso,
  normalizeDateEnd,
  normalizeDateStart,
  VALID_AUDIT_ACTIONS,
} from '../../db/submissions.js';
import type {
  AuditAction,
  AuditLogsResponse,
  SystemSettings,
  TodayRevealUsageItem,
  WebhookType,
} from '../../types.js';
import { verifyPassword } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { resolveUploadPath, safeUnlinkFile } from '../../utils/image.js';
import { getStorageStatus } from '../../utils/storage.js';
import {
  buildDailyDigestSnapshot,
  buildTestWebhookBody,
  postWebhookJson,
  sendDailyDigestWebhook,
  VALID_WEBHOOK_TYPES,
} from '../../utils/webhook.js';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function registerAdminStorageSettingsRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 4. Storage monitoring & safe cleanup
  app.get('/api/admin/storage', { preHandler: [requireAdmin] }, async () => {
    const settings = getSystemSettings(ctx.db, ctx.config);
    return getStorageStatus(ctx.db, ctx.config, settings, true);
  });

  app.post('/api/admin/storage/cleanup', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const beforeDate = typeof body.beforeDate === 'string' ? body.beforeDate.trim() : '';
    const adminPassword = typeof body.adminPassword === 'string' ? body.adminPassword : '';
    const deleteRecords = Boolean(body.deleteRecords);
    const deletePhotosOnly = Boolean(body.deletePhotosOnly);

    if (!DATE_ONLY_REGEX.test(beforeDate)) {
      throw new AppError(400, 'INVALID_DATE', '请选择有效的清理截止日期（YYYY-MM-DD）');
    }
    const parsedDate = new Date(`${beforeDate}T00:00:00.000Z`);
    if (Number.isNaN(parsedDate.getTime())) {
      throw new AppError(400, 'INVALID_DATE', '清理截止日期无效');
    }

    if (!adminPassword) {
      throw new AppError(400, 'ADMIN_PASSWORD_REQUIRED', '请输入当前管理员密码以确认清理操作');
    }

    const admin = request.currentUser!;
    const pwdOk = await verifyPassword(adminPassword, String(admin.password_hash));
    if (!pwdOk) {
      throw new AppError(403, 'INVALID_ADMIN_PASSWORD', '管理员密码验证失败，已取消清理操作');
    }

    const shouldDeleteRecords = deleteRecords && !deletePhotosOnly;
    const cutoffIso = `${beforeDate}T00:00:00.000Z`;

    const targetSubs = ctx.db
      .prepare(`SELECT id FROM submissions WHERE created_at < ?`)
      .all(cutoffIso) as Array<{ id: number }>;
    const subIds = targetSubs.map((r) => Number(r.id));

    let photosToDelete: Array<{
      id: string;
      orig_path: string;
      thumb_path: string;
      size_bytes: number;
    }> = [];

    if (subIds.length > 0) {
      const placeholders = subIds.map(() => '?').join(',');
      photosToDelete = ctx.db
        .prepare(
          `SELECT id, orig_path, thumb_path, size_bytes
           FROM submission_photos
           WHERE submission_id IN (${placeholders})
              OR (submission_id IS NULL AND created_at < ?)`
        )
        .all(...subIds, cutoffIso) as typeof photosToDelete;
    } else {
      photosToDelete = ctx.db
        .prepare(
          `SELECT id, orig_path, thumb_path, size_bytes
           FROM submission_photos
           WHERE submission_id IS NULL AND created_at < ?`
        )
        .all(cutoffIso) as typeof photosToDelete;
    }

    let freedBytes = 0;
    for (const p of photosToDelete) {
      try {
        const freedOrig = safeUnlinkFile(
          resolveUploadPath(ctx.config.uploadsDir, String(p.orig_path))
        );
        const freedThumb = safeUnlinkFile(
          resolveUploadPath(ctx.config.uploadsDir, String(p.thumb_path))
        );
        freedBytes += freedOrig + freedThumb || Number(p.size_bytes ?? 0);
      } catch {
        // continue cleaning other files
      }
    }

    const deletedPhotos = photosToDelete.length;
    const deletedSubmissions = shouldDeleteRecords ? subIds.length : 0;

    withTransaction(ctx.db, () => {
      if (photosToDelete.length > 0) {
        const delPhotoStmt = ctx.db.prepare(`DELETE FROM submission_photos WHERE id = ?`);
        for (const p of photosToDelete) {
          delPhotoStmt.run(String(p.id));
        }
      }

      if (shouldDeleteRecords && subIds.length > 0) {
        const delSubStmt = ctx.db.prepare(`DELETE FROM submissions WHERE id = ?`);
        for (const id of subIds) {
          delSubStmt.run(id);
        }
      }

      // IMPORTANT: NEVER delete attribution_fingerprints!
      const now = new Date().toISOString();
      const modeText = shouldDeleteRecords ? '清理旧记录及照片' : '仅清理旧照片文件';
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (NULL, 'cleanup_archive', NULL, NULL, ?, ?, ?)`
        )
        .run(
          Number(admin.id),
          `${modeText}（早于 ${beforeDate}）：删除记录 ${deletedSubmissions} 条、照片 ${deletedPhotos} 张，保留归属指纹`,
          now
        );
    });

    // Reclaim freed SQLite pages outside transaction
    try {
      ctx.db.exec('VACUUM;');
    } catch {
      // ignore if busy
    }

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, true);

    return {
      ok: true,
      deletedSubmissions,
      deletedPhotos,
      freedBytes,
      storage,
    };
  });

  // 5. System settings & Webhook testing
  app.get('/api/admin/settings', { preHandler: [requireAdmin] }, async () => {
    return getSystemSettings(ctx.db, ctx.config);
  });

  app.get('/api/admin/vip-config', { preHandler: [requireAdmin] }, async () => {
    return getVipConfig(ctx.db, ctx.config);
  });

  app.put('/api/admin/settings', { preHandler: [requireAdmin] }, async (request) => {
    const body = (request.body ?? {}) as Partial<SystemSettings> & {
      syncActiveVipQuotas?: boolean;
    };
    const updated = updateSystemSettings(ctx.db, ctx.config, body);
    if (body.syncActiveVipQuotas === true) {
      const syncedVipCount = syncActiveVipTierQuotas(ctx.db, updated, request.currentUser!);
      return { ...updated, syncedVipCount };
    }
    return updated;
  });

  app.post(
    '/api/admin/settings/test-webhook',
    { preHandler: [requireAdmin] },
    async (request) => {
      const settings = getSystemSettings(ctx.db, ctx.config);
      const body = (request.body ?? {}) as Record<string, unknown>;

      const webhookType = (
        body.webhookType !== undefined ? String(body.webhookType) : settings.webhookType
      ) as WebhookType;
      if (!VALID_WEBHOOK_TYPES.has(webhookType)) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_TYPE',
          'Webhook 类型仅支持 wecom、dingtalk、feishu 或 custom'
        );
      }

      const webhookUrl =
        body.webhookUrl !== undefined ? String(body.webhookUrl).trim() : settings.webhookUrl;

      const testPayload = buildTestWebhookBody(
        webhookType,
        settings.orgName,
        `${ctx.config.publicBaseUrl}/admin/submissions`
      );

      const { statusCode } = await postWebhookJson(
        webhookUrl,
        testPayload,
        ctx.config.nodeEnv === 'test'
      );

      return {
        ok: true,
        statusCode,
        message: `测试消息发送成功（目标响应 HTTP ${statusCode}）`,
      };
    }
  );

  // V1.2: Manual Daily Operational Digest trigger (does not modify daily_digest_last_sent_date)
  app.post(
    '/api/admin/settings/send-daily-digest',
    { preHandler: [requireAdmin] },
    async (request) => {
      const settings = getSystemSettings(ctx.db, ctx.config);
      const body = (request.body ?? {}) as Record<string, unknown>;

      const webhookType = (
        body.webhookType !== undefined ? String(body.webhookType) : settings.webhookType
      ) as WebhookType;
      if (!VALID_WEBHOOK_TYPES.has(webhookType)) {
        throw new AppError(
          400,
          'INVALID_WEBHOOK_TYPE',
          'Webhook 类型仅支持 wecom、dingtalk、feishu 或 custom'
        );
      }

      const webhookUrl =
        body.webhookUrl !== undefined ? String(body.webhookUrl).trim() : settings.webhookUrl;

      const { summary, topDueMatchmakers } = buildDailyDigestSnapshot(
        ctx.db,
        ctx.config,
        settings
      );

      const { statusCode } = await sendDailyDigestWebhook(
        {
          webhookType,
          webhookUrl,
          orgName: settings.orgName,
          adminUrl: `${ctx.config.publicBaseUrl}/admin/dashboard`,
          allowTestLoopback: ctx.config.nodeEnv === 'test',
        },
        summary,
        topDueMatchmakers
      );

      return {
        ok: true,
        statusCode,
        summary,
      };
    }
  );

  // 6. V1.1: Anti-Poaching Security Audit Logs Center
  app.get('/api/admin/audit-logs', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(query.pageSize) || 30)));
    const offset = (page - 1) * pageSize;

    const whereClauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (query.action && query.action.trim()) {
      const action = query.action.trim() as AuditAction;
      if (VALID_AUDIT_ACTIONS.has(action)) {
        whereClauses.push('l.action = ?');
        params.push(action);
      } else {
        whereClauses.push('1 = 0');
      }
    }

    if (query.operatorId && query.operatorId.trim()) {
      const opId = Number.parseInt(query.operatorId, 10);
      if (Number.isInteger(opId)) {
        whereClauses.push('l.operator_user_id = ?');
        params.push(opId);
      }
    }

    if (query.dateFrom && query.dateFrom.trim()) {
      whereClauses.push('l.created_at >= ?');
      params.push(normalizeDateStart(query.dateFrom));
    }

    if (query.dateTo && query.dateTo.trim()) {
      whereClauses.push('l.created_at <= ?');
      params.push(normalizeDateEnd(query.dateTo));
    }

    if (query.keyword && query.keyword.trim()) {
      const like = `%${query.keyword.trim()}%`;
      whereClauses.push(
        `(l.reason LIKE ? OR opu.display_name LIKE ? OR opu.username LIKE ? OR s.full_name LIKE ? OR fu.display_name LIKE ? OR tu.display_name LIKE ?)`
      );
      params.push(like, like, like, like, like, like);
    }

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    const countRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM ownership_logs l
         LEFT JOIN users fu ON fu.id = l.from_matchmaker_id
         LEFT JOIN users tu ON tu.id = l.to_matchmaker_id
         LEFT JOIN users opu ON opu.id = l.operator_user_id
         LEFT JOIN submissions s ON s.id = l.submission_id
         ${whereSql}`
      )
      .get(...params) as { cnt: number };

    const logRows = ctx.db
      .prepare(
        `SELECT
           l.*,
           fu.display_name AS from_display_name,
           tu.display_name AS to_display_name,
           opu.display_name AS operator_display_name,
           opu.role AS operator_role,
           s.full_name AS submission_full_name
         FROM ownership_logs l
         LEFT JOIN users fu ON fu.id = l.from_matchmaker_id
         LEFT JOIN users tu ON tu.id = l.to_matchmaker_id
         LEFT JOIN users opu ON opu.id = l.operator_user_id
         LEFT JOIN submissions s ON s.id = l.submission_id
         ${whereSql}
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, pageSize, offset) as Array<{
      id: number;
      submission_id: number | null;
      action: string;
      from_matchmaker_id: number | null;
      from_display_name: string | null;
      to_matchmaker_id: number | null;
      to_display_name: string | null;
      operator_user_id: number | null;
      operator_display_name: string | null;
      operator_role: string | null;
      submission_full_name: string | null;
      reason: string;
      created_at: string;
    }>;

    const settings = getSystemSettings(ctx.db, ctx.config);
    const todayStartIso = getShanghaiTodayStartIso();

    const usageRows = ctx.db
      .prepare(
        `SELECT
           u.id AS user_id,
           u.display_name,
           u.username,
           COALESCE(SUM(CASE WHEN l.action = 'reveal_pii' THEN 1 ELSE 0 END), 0) AS used_today,
           COALESCE(SUM(CASE WHEN l.action = 'reveal_limit_hit' THEN 1 ELSE 0 END), 0) AS hit_limit_today
         FROM users u
         LEFT JOIN ownership_logs l
           ON l.operator_user_id = u.id
          AND l.created_at >= ?
          AND l.action IN ('reveal_pii', 'reveal_limit_hit')
         WHERE u.role = 'matchmaker'
         GROUP BY u.id
         ORDER BY used_today DESC, hit_limit_today DESC, u.id ASC`
      )
      .all(todayStartIso) as Array<{
      user_id: number;
      display_name: string;
      username: string;
      used_today: number | null;
      hit_limit_today: number | null;
    }>;

    const todayRevealUsage: TodayRevealUsageItem[] = usageRows.map((u) => ({
      userId: Number(u.user_id),
      displayName: String(u.display_name),
      username: String(u.username),
      usedToday: Number(u.used_today ?? 0),
      limit: settings.dailyRevealLimit,
      hitLimitToday: Number(u.hit_limit_today ?? 0),
    }));

    const response: AuditLogsResponse = {
      items: logRows.map(mapAuditLogRow),
      total: Number(countRow?.cnt ?? 0),
      page,
      pageSize,
      todayRevealUsage,
      dailyRevealLimit: settings.dailyRevealLimit,
    };

    return response;
  });
}
