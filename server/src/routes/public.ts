import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { getSystemSettings } from '../db/settings.js';
import { handlePublicSubmission } from '../services/publicSubmit.js';
import type { PublicFormResponse, UserRow } from '../types.js';
import { AppError } from '../utils/errors.js';
import { parseFormConfig } from '../utils/formConfig.js';
import { cleanupOrphanedUploads, processUploadedPhoto } from '../utils/image.js';
import { getStorageStatus } from '../utils/storage.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function registerPublicRoutes(app: FastifyInstance, ctx: AppContext): void {
  let lastOrphanCleanupMs = 0;

  function maybeCleanupOrphans(): void {
    const now = Date.now();
    if (now - lastOrphanCleanupMs > 30 * 60 * 1000) {
      lastOrphanCleanupMs = now;
      try {
        cleanupOrphanedUploads(ctx.db, ctx.config.uploadsDir);
      } catch {
        // non-fatal background hygiene
      }
    }
  }

  app.get<{ Params: { code: string } }>('/api/public/form/:code', async (request) => {
    const code = (request.params.code || '').trim();
    const user = ctx.db
      .prepare(`SELECT * FROM users WHERE qr_code = ?`)
      .get(code) as UserRow | undefined;

    if (!user) {
      throw new AppError(404, 'QR_NOT_FOUND', '未找到对应的登记表单链接，请核对二维码是否有效');
    }

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
    const uploadBlocked = storage.level === 'blocked';

    if (Number(user.is_active) !== 1) {
      if (settings.disabledQrPolicy === 'reject') {
        const res: PublicFormResponse = {
          available: false,
          reason: '该红娘二维码已停用，请联系客服',
          orgName: settings.orgName,
          matchmaker: {
            displayName: String(user.display_name),
            qrCode: String(user.qr_code),
          },
          formConfig: parseFormConfig(user.form_config_json, user.display_name),
          maxPhotos: settings.maxPhotos,
          uploadBlocked,
        };
        return res;
      }

      const fallbackAdmin = ctx.db
        .prepare(`SELECT * FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1`)
        .get() as UserRow | undefined;

      if (!fallbackAdmin) {
        const res: PublicFormResponse = {
          available: false,
          reason: '当前登记通道暂不可用，请联系客服',
          orgName: settings.orgName,
          matchmaker: {
            displayName: String(user.display_name),
            qrCode: String(user.qr_code),
          },
          formConfig: parseFormConfig(user.form_config_json, user.display_name),
          maxPhotos: settings.maxPhotos,
          uploadBlocked,
        };
        return res;
      }

      const res: PublicFormResponse = {
        available: true,
        orgName: settings.orgName,
        matchmaker: {
          displayName: String(fallbackAdmin.display_name),
          qrCode: String(user.qr_code),
        },
        formConfig: parseFormConfig(fallbackAdmin.form_config_json, fallbackAdmin.display_name),
        maxPhotos: settings.maxPhotos,
        uploadBlocked,
      };
      return res;
    }

    const res: PublicFormResponse = {
      available: true,
      orgName: settings.orgName,
      matchmaker: {
        displayName: String(user.display_name),
        qrCode: String(user.qr_code),
      },
      formConfig: parseFormConfig(user.form_config_json, user.display_name),
      maxPhotos: settings.maxPhotos,
      uploadBlocked,
    };
    return res;
  });

  app.get('/api/public/captcha', async () => {
    return ctx.captcha.generate();
  });

  app.post('/api/public/upload-photo', async (request) => {
    const rl = ctx.rateLimiters.publicUpload.consume(request.ip);
    if (!rl.allowed) {
      throw new AppError(
        429,
        'TOO_MANY_UPLOADS',
        `上传图片过于频繁，请 ${rl.retryAfterSec} 秒后再试`
      );
    }

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
    if (storage.level === 'blocked') {
      throw new AppError(
        507,
        'STORAGE_FULL_BLOCKED',
        '服务器存储空间已达熔断阈值，暂停上传新图片，请联系管理员清理存储'
      );
    }

    maybeCleanupOrphans();

    const file = await request.file();
    if (!file) {
      throw new AppError(400, 'NO_FILE', '请选择要上传的图片文件');
    }

    const buffer = await file.toBuffer();
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new AppError(400, 'FILE_TOO_LARGE', '单张图片大小不能超过 10MB');
    }

    const processed = await processUploadedPhoto(buffer, ctx.config.uploadsDir);
    const uploadToken = crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();

    ctx.db
      .prepare(
        `INSERT INTO submission_photos (
           id, submission_id, upload_token, orig_path, thumb_path,
           size_bytes, mime_type, sort_order, created_at
         ) VALUES (?, NULL, ?, ?, ?, ?, 'image/webp', 0, ?)`
      )
      .run(
        processed.photoId,
        uploadToken,
        processed.origRelPath,
        processed.thumbRelPath,
        processed.sizeBytes,
        now
      );

    return {
      photoId: processed.photoId,
      uploadToken,
      previewDataUrl: processed.previewDataUrl,
      sizeBytes: processed.sizeBytes,
    };
  });

  app.post<{ Params: { code: string } }>('/api/public/submit/:code', async (request, reply) => {
    return handlePublicSubmission(app, ctx, request, reply);
  });
}
