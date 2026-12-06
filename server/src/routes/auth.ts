import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { mapUserRowToAuthUser } from '../db/mappers.js';
import { getSystemSettings } from '../db/settings.js';
import { createRequireAuth, signAuthToken } from '../middleware/auth.js';
import type { UserRow } from '../types.js';
import { hashPassword, verifyPassword } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';

export function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): void {
  const requireAuth = createRequireAuth(ctx);

  app.get('/api/auth/captcha', async () => {
    return ctx.captcha.generate();
  });

  app.post('/api/auth/login', async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const captchaId = typeof body.captchaId === 'string' ? body.captchaId : '';
    const captchaCode = typeof body.captchaCode === 'string' ? body.captchaCode : '';

    const rlKey = `${request.ip}:${username.toLowerCase()}`;
    const rl = ctx.rateLimiters.login.consume(rlKey);
    if (!rl.allowed) {
      throw new AppError(
        429,
        'TOO_MANY_LOGIN_ATTEMPTS',
        `登录尝试过于频繁，请 ${rl.retryAfterSec} 秒后再试`
      );
    }

    if (!ctx.captcha.verify(captchaId, captchaCode)) {
      throw new AppError(400, 'CAPTCHA_INVALID', '图形验证码错误或已过期，请刷新重试');
    }

    if (!username || !password) {
      throw new AppError(400, 'INVALID_PARAMS', '请输入账号和密码');
    }

    const userRow = ctx.db
      .prepare(`SELECT * FROM users WHERE username = ?`)
      .get(username) as UserRow | undefined;

    if (!userRow) {
      throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码错误');
    }

    const ok = await verifyPassword(password, String(userRow.password_hash));
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码错误');
    }

    if (Number(userRow.is_active) !== 1) {
      throw new AppError(403, 'ACCOUNT_DISABLED', '该账号已被停用，请联系管理员');
    }

    const token = signAuthToken(userRow, ctx.config);
    return {
      token,
      user: mapUserRowToAuthUser(userRow),
    };
  });

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const settings = getSystemSettings(ctx.db, ctx.config);
    return {
      user: mapUserRowToAuthUser(request.currentUser!),
      orgName: settings.orgName,
    };
  });

  app.post('/api/auth/change-password', { preHandler: [requireAuth] }, async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const oldPassword = typeof body.oldPassword === 'string' ? body.oldPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!oldPassword || !newPassword) {
      throw new AppError(400, 'INVALID_PARAMS', '请填写原密码和新密码');
    }
    if (newPassword.length < 6 || newPassword.length > 64) {
      throw new AppError(400, 'INVALID_PASSWORD', '新密码长度须在 6~64 位之间');
    }

    const user = request.currentUser!;
    const ok = await verifyPassword(oldPassword, String(user.password_hash));
    if (!ok) {
      throw new AppError(400, 'INVALID_OLD_PASSWORD', '当前原密码不正确');
    }

    const newHash = await hashPassword(newPassword, ctx.config.bcryptRounds);
    const now = new Date().toISOString();

    ctx.db
      .prepare(
        `UPDATE users
         SET password_hash = ?, must_change_password = 0, updated_at = ?
         WHERE id = ?`
      )
      .run(newHash, now, Number(user.id));

    return { ok: true };
  });
}
