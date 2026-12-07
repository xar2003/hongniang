import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { generateUniqueQrCode } from '../../db/index.js';
import { mapUserRowToAuthUser } from '../../db/mappers.js';
import type { MatchmakerAdminItem, UserRow } from '../../types.js';
import { generateStrongPassword, hashPassword } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { getDefaultFormConfig } from '../../utils/formConfig.js';
import { getCurrentMonthRange } from './dashboard.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,32}$/;

export function registerAdminMatchmakerRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 2. Matchmaker team management
  app.get('/api/admin/matchmakers', { preHandler: [requireAdmin] }, async () => {
    const { monthPrefix } = getCurrentMonthRange();

    const rows = ctx.db
      .prepare(
        `SELECT
           u.*,
           COUNT(s.id) AS total_count,
           SUM(CASE WHEN substr(s.created_at, 1, 7) = ? THEN 1 ELSE 0 END) AS this_month_count,
           SUM(CASE WHEN s.status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN s.status = 'settled' THEN 1 ELSE 0 END) AS settled_count
         FROM users u
         LEFT JOIN submissions s ON s.owner_matchmaker_id = u.id
         GROUP BY u.id
         ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.id ASC`
      )
      .all(monthPrefix) as unknown as Array<
      UserRow & {
        total_count: number;
        this_month_count: number | null;
        deal_count: number | null;
        settled_count: number | null;
      }
    >;

    const items: MatchmakerAdminItem[] = rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username),
      role: r.role,
      displayName: String(r.display_name),
      phone: String(r.phone ?? ''),
      region: String(r.region ?? ''),
      note: String(r.note ?? ''),
      qrCode: String(r.qr_code),
      formUrl: `${ctx.config.publicBaseUrl}/f/${r.qr_code}`,
      isActive: Number(r.is_active) === 1,
      mustChangePassword: Number(r.must_change_password) === 1,
      totalCount: Number(r.total_count ?? 0),
      thisMonthCount: Number(r.this_month_count ?? 0),
      dealCount: Number(r.deal_count ?? 0),
      settledCount: Number(r.settled_count ?? 0),
      createdAt: String(r.created_at),
    }));

    return { items };
  });

  app.post('/api/admin/matchmakers', { preHandler: [requireAdmin] }, async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const region = typeof body.region === 'string' ? body.region.trim().slice(0, 60) : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
    const rawPassword = typeof body.password === 'string' ? body.password : '';

    if (!USERNAME_REGEX.test(username)) {
      throw new AppError(
        400,
        'INVALID_USERNAME',
        '登录账号须为 3~32 位字母、数字、下划线、点或连字符'
      );
    }
    if (displayName.length < 1 || displayName.length > 30) {
      throw new AppError(400, 'INVALID_DISPLAY_NAME', '展示姓名长度须在 1~30 字之间');
    }

    let initialPassword: string;
    if (rawPassword.length > 0) {
      if (rawPassword.length < 6 || rawPassword.length > 64) {
        throw new AppError(400, 'INVALID_PASSWORD', '初始密码长度须在 6~64 位之间');
      }
      initialPassword = rawPassword;
    } else {
      initialPassword = generateStrongPassword(10);
    }

    const exists = ctx.db.prepare(`SELECT id FROM users WHERE username = ?`).get(username);
    if (exists) {
      throw new AppError(409, 'USERNAME_EXISTS', `登录账号「${username}」已存在`);
    }

    const passwordHash = await hashPassword(initialPassword, ctx.config.bcryptRounds);
    const qrCode = generateUniqueQrCode(ctx.db, 8);
    const formConfigJson = JSON.stringify(getDefaultFormConfig(displayName));
    const now = new Date().toISOString();

    const res = ctx.db
      .prepare(
        `INSERT INTO users (
           username, password_hash, role, display_name, phone, region, note, qr_code,
           is_active, must_change_password, form_config_json, created_at, updated_at
         ) VALUES (?, ?, 'matchmaker', ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`
      )
      .run(username, passwordHash, displayName, phone, region, note, qrCode, formConfigJson, now, now);

    const createdRow = ctx.db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(Number(res.lastInsertRowid)) as unknown as UserRow;

    return reply.code(201).send({
      user: {
        ...mapUserRowToAuthUser(createdRow),
        formUrl: `${ctx.config.publicBaseUrl}/f/${createdRow.qr_code}`,
      },
      initialPassword,
    });
  });

  app.patch<{ Params: { id: string } }>(
    '/api/admin/matchmakers/:id',
    { preHandler: [requireAdmin] },
    async (request) => {
      const targetId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的用户 ID');
      }

      const existing = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(targetId) as UserRow | undefined;
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', '未找到指定的红娘账号');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      let displayName = String(existing.display_name);
      let phone = String(existing.phone ?? '');
      let region = String(existing.region ?? '');
      let note = String(existing.note ?? '');
      let isActive = Number(existing.is_active);

      if (body.displayName !== undefined) {
        const nextName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
        if (nextName.length < 1 || nextName.length > 30) {
          throw new AppError(400, 'INVALID_DISPLAY_NAME', '展示姓名长度须在 1~30 字之间');
        }
        displayName = nextName;
      }

      if (body.phone !== undefined) {
        phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
      }

      if (body.region !== undefined) {
        region = typeof body.region === 'string' ? body.region.trim().slice(0, 60) : '';
      }

      if (body.note !== undefined) {
        note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : '';
      }

      if (body.isActive !== undefined) {
        const nextActive = Boolean(body.isActive);
        if (!nextActive && targetId === Number(request.currentUser!.id)) {
          throw new AppError(400, 'CANNOT_DISABLE_SELF', '禁止停用当前登录的总管理员账号');
        }
        isActive = nextActive ? 1 : 0;
      }

      const now = new Date().toISOString();
      ctx.db
        .prepare(
          `UPDATE users
           SET display_name = ?, phone = ?, region = ?, note = ?, is_active = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(displayName, phone, region, note, isActive, now, targetId);

      const updated = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(targetId) as unknown as UserRow;

      return { ok: true, user: mapUserRowToAuthUser(updated) };
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/admin/matchmakers/:id/reset-password',
    { preHandler: [requireAdmin] },
    async (request) => {
      const targetId = Number.parseInt(request.params.id, 10);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new AppError(400, 'INVALID_ID', '无效的用户 ID');
      }

      const existing = ctx.db
        .prepare(`SELECT * FROM users WHERE id = ?`)
        .get(targetId) as UserRow | undefined;
      if (!existing) {
        throw new AppError(404, 'USER_NOT_FOUND', '未找到指定的账号');
      }

      const body = (request.body ?? {}) as Record<string, unknown>;
      const rawNew = typeof body.newPassword === 'string' ? body.newPassword : '';
      let tempPassword: string;

      if (rawNew.length > 0) {
        if (rawNew.length < 6 || rawNew.length > 64) {
          throw new AppError(400, 'INVALID_PASSWORD', '重置密码长度须在 6~64 位之间');
        }
        tempPassword = rawNew;
      } else {
        tempPassword = generateStrongPassword(10);
      }

      const hash = await hashPassword(tempPassword, ctx.config.bcryptRounds);
      const now = new Date().toISOString();

      ctx.db
        .prepare(
          `UPDATE users
           SET password_hash = ?, must_change_password = 1, updated_at = ?
           WHERE id = ?`
        )
        .run(hash, now, targetId);

      return { ok: true, tempPassword };
    }
  );
}
