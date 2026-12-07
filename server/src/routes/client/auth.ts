import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { getSystemSettings } from '../../db/settings.js';
import { signClientToken } from '../../middleware/clientAuth.js';
import type {
  ClientBootstrapResponse,
  ForgotPasswordGuideResponse,
  SubmissionRow,
} from '../../types.js';
import { hashPassword, hmacHash, verifyPassword } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { parseFormConfig } from '../../utils/formConfig.js';
import { touchClientActivity } from '../../utils/activityBadges.js';
import {
  extractClientIp,
  isPrivateOrLocalIp,
  recordSubmissionIpBestEffort,
} from '../../utils/ipRegion.js';
import { GUEST_CODE_REGEX, mapClientSelfProfile, PHONE_REGEX } from './helpers.js';

export function registerClientAuthRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireClientAuth: preHandlerHookHandler
): void {
  // 1. Bootstrap (public)
  app.get('/api/client/bootstrap', async () => {
    const settings = getSystemSettings(ctx.db, ctx.config);

    // Organic web registrations (no ?ref= matchmaker code) route into the Admin public pool first
    const activeAdmin = ctx.db
      .prepare(
        `SELECT qr_code FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1`
      )
      .get() as { qr_code: string } | undefined;

    const fallbackMm = !activeAdmin
      ? (ctx.db
          .prepare(
            `SELECT qr_code FROM users WHERE role = 'matchmaker' AND is_active = 1 ORDER BY id ASC LIMIT 1`
          )
          .get() as { qr_code: string } | undefined)
      : undefined;

    const counts = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS public_cnt,
           COALESCE(SUM(CASE WHEN status IN ('verified','matched','deal','settled') THEN 1 ELSE 0 END), 0) AS verified_cnt
         FROM submissions
         WHERE guest_public_visible = 1 AND status != 'invalid' AND is_paired = 0`
      )
      .get() as { public_cnt: number; verified_cnt: number | null } | undefined;

    const res: ClientBootstrapResponse = {
      orgName: settings.orgName,
      defaultQrCode: String(activeAdmin?.qr_code ?? fallbackMm?.qr_code ?? ''),
      publicGuestCount: Number(counts?.public_cnt ?? 0),
      verifiedGuestCount: Number(counts?.verified_cnt ?? 0),
      vipRequireForMatchRequest: settings.vipRequireForMatchRequest,
      freeMatchRequestQuota: settings.freeMatchRequestQuota,
      vipRequireForLikedMe: settings.vipRequireForLikedMe,
      vipRequireForViewedMe: settings.vipRequireForViewedMe ?? true,
      guestPreviewLimit: settings.guestPreviewLimit ?? 6,
      boardRequireVerifiedId: settings.boardRequireVerifiedId ?? true,
      freeDailyBoardPostLimit: settings.freeDailyBoardPostLimit ?? 5,
      vipDailyBoardPostLimit: settings.vipDailyBoardPostLimit ?? 40,
      freeDailyBoardReplyLimit: settings.freeDailyBoardReplyLimit ?? 30,
      vipDailyBoardReplyLimit: settings.vipDailyBoardReplyLimit ?? 200,
      freePostReplyCapacity: settings.freePostReplyCapacity ?? 5,
      vipPostReplyCapacity: settings.vipPostReplyCapacity ?? 50,
    };
    return res;
  });

  // 1d. V3.0 Forgot Password Guide (public, IP rate-limited, strictly zero customer PII!)
  app.post('/api/client/forgot-password-guide', async (request) => {
    const rl = ctx.rateLimiters.clientForgotGuide.consume(request.ip);
    if (!rl.allowed) {
      throw new AppError(
        429,
        'TOO_MANY_REQUESTS',
        `查询过于频繁，请 ${rl.retryAfterSec} 秒后再试`
      );
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const rawAccount = typeof body.account === 'string' ? body.account.replace(/\s+/g, '') : '';
    if (!rawAccount) {
      const res: ForgotPasswordGuideResponse = {
        found: false,
        matchmakerName: '',
        contactWechat: '',
        message: '请输入您登记的 11 位手机号或嘉宾编号（如 FC-XXXXXX）',
      };
      return res;
    }

    let ownerId: number | null = null;
    if (GUEST_CODE_REGEX.test(rawAccount)) {
      const found = ctx.db
        .prepare(
          `SELECT owner_matchmaker_id FROM submissions
           WHERE UPPER(guest_code) = ? AND status != 'invalid'
           LIMIT 1`
        )
        .get(rawAccount.toUpperCase()) as { owner_matchmaker_id: number } | undefined;
      if (found) ownerId = Number(found.owner_matchmaker_id);
    } else if (PHONE_REGEX.test(rawAccount)) {
      const phoneHash = hmacHash(rawAccount, ctx.config.dataHashPepper, 'phone');
      const found = ctx.db
        .prepare(
          `SELECT owner_matchmaker_id FROM submissions
           WHERE phone_hash = ? AND status != 'invalid'
           ORDER BY created_at DESC, id DESC
           LIMIT 1`
        )
        .get(phoneHash) as { owner_matchmaker_id: number } | undefined;
      if (found) ownerId = Number(found.owner_matchmaker_id);
    }

    if (ownerId === null) {
      const res: ForgotPasswordGuideResponse = {
        found: false,
        matchmakerName: '',
        contactWechat: '',
        message: '未查询到该手机号或嘉宾编号，请核对后重试或直接联系您的专属红娘',
      };
      return res;
    }

    const ownerUser = ctx.db
      .prepare(`SELECT display_name, form_config_json FROM users WHERE id = ?`)
      .get(ownerId) as { display_name: string; form_config_json: string } | undefined;

    const matchmakerName = ownerUser ? String(ownerUser.display_name) : '专属红娘';
    const contactWechat = ownerUser
      ? parseFormConfig(ownerUser.form_config_json, matchmakerName).contactWechat
      : '';

    const res: ForgotPasswordGuideResponse = {
      found: true,
      matchmakerName,
      contactWechat,
      message: contactWechat
        ? `已匹配到您的专属红娘「${matchmakerName}」，请添加微信 ${contactWechat} 协助为您一键重置交友圈登录密码。`
        : `已匹配到您的专属红娘「${matchmakerName}」，请联系红娘协助为您重置交友圈登录密码。`,
    };
    return res;
  });

  // 2. Captcha (public)
  app.get('/api/client/captcha', async () => {
    return ctx.captcha.generate();
  });

  // 3. Client Login (guestCode or 11-digit phone + password + captcha)
  app.post('/api/client/auth/login', async (request) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const account = typeof body.account === 'string' ? body.account.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const captchaId = typeof body.captchaId === 'string' ? body.captchaId : '';
    const captchaCode = typeof body.captchaCode === 'string' ? body.captchaCode : '';

    const rlKey = `${request.ip}:${account.toLowerCase()}`;
    const rl = ctx.rateLimiters.clientLogin.consume(rlKey);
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

    if (!account || !password) {
      throw new AppError(400, 'INVALID_PARAMS', '请输入嘉宾编号/手机号和密码');
    }

    let row: SubmissionRow | undefined;
    const compactAccount = account.replace(/\s+/g, '');

    if (GUEST_CODE_REGEX.test(compactAccount)) {
      row = ctx.db
        .prepare(
          `SELECT * FROM submissions
           WHERE UPPER(guest_code) = ? AND status != 'invalid'
           LIMIT 1`
        )
        .get(compactAccount.toUpperCase()) as unknown as SubmissionRow | undefined;
    } else if (PHONE_REGEX.test(compactAccount)) {
      const phoneHash = hmacHash(compactAccount, ctx.config.dataHashPepper, 'phone');
      row = ctx.db
        .prepare(
          `SELECT * FROM submissions
           WHERE phone_hash = ?
             AND status != 'invalid'
             AND client_password_hash != ''
           ORDER BY created_at DESC, id DESC
           LIMIT 1`
        )
        .get(phoneHash) as unknown as SubmissionRow | undefined;
    } else {
      throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码错误');
    }

    if (!row || !row.client_password_hash) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        '账号或密码错误（如尚未设置密码请联系专属红娘开通）'
      );
    }

    const ok = await verifyPassword(password, String(row.client_password_hash));
    if (!ok) {
      throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码错误');
    }

    const loginIp = extractClientIp(request);
    recordSubmissionIpBestEffort(ctx.db, Number(row.id), loginIp);
    const activeAt = touchClientActivity(ctx.db, Number(row.id));
    const effectiveRow: SubmissionRow =
      isPrivateOrLocalIp(loginIp) && !String(row.ip_region ?? '').trim()
        ? { ...row, last_ip: loginIp, ip_region: '本地', last_active_at: activeAt }
        : { ...row, last_ip: loginIp, last_active_at: activeAt };

    const token = signClientToken(Number(row.id), String(row.guest_code), ctx.config);
    return {
      token,
      profile: mapClientSelfProfile(ctx.db, effectiveRow),
    };
  });

  // 6. Client change password
  app.post('/api/client/auth/change-password', { preHandler: [requireClientAuth] }, async (request) => {
    const me = request.currentClient!;
    const body = (request.body ?? {}) as Record<string, unknown>;
    const oldPassword = typeof body.oldPassword === 'string' ? body.oldPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!oldPassword || !newPassword) {
      throw new AppError(400, 'INVALID_PARAMS', '请填写原密码和新密码');
    }
    if (newPassword.length < 6 || newPassword.length > 64) {
      throw new AppError(400, 'INVALID_PASSWORD', '新密码长度须在 6~64 位之间');
    }

    const ok = await verifyPassword(oldPassword, String(me.client_password_hash ?? ''));
    if (!ok) {
      throw new AppError(400, 'INVALID_OLD_PASSWORD', '当前原密码不正确');
    }

    const newHash = await hashPassword(newPassword, ctx.config.bcryptRounds);
    const nowIso = new Date().toISOString();

    ctx.db
      .prepare(`UPDATE submissions SET client_password_hash = ?, updated_at = ? WHERE id = ?`)
      .run(newHash, nowIso, Number(me.id));

    return { ok: true };
  });
}
