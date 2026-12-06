import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';
import { withTransaction } from '../db/index.js';
import { getSystemSettings } from '../db/settings.js';
import type { ExtraAnswerItem, PublicFormResponse, PublicSubmitResponse, UserRow } from '../types.js';
import { encryptPii, hmacHash, maskIdCard, maskPhone } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { parseFormConfig } from '../utils/formConfig.js';
import { calculateAge, isValidCalendarDate, validateChineseIdCard } from '../utils/idcard.js';
import { cleanupOrphanedUploads, processUploadedPhoto } from '../utils/image.js';
import { getStorageStatus } from '../utils/storage.js';
import { sendNewSubmissionWebhook } from '../utils/webhook.js';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PHONE_REGEX = /^1[3-9]\d{9}$/;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseOptionalInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n)) return Number.NaN;
  return n;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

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
    const rl = ctx.rateLimiters.publicSubmit.consume(request.ip);
    if (!rl.allowed) {
      throw new AppError(
        429,
        'TOO_MANY_SUBMISSIONS',
        `提交过于频繁，请 ${rl.retryAfterSec} 秒后再试`
      );
    }

    const code = (request.params.code || '').trim();
    const scannedMatchmaker = ctx.db
      .prepare(`SELECT * FROM users WHERE qr_code = ?`)
      .get(code) as UserRow | undefined;

    if (!scannedMatchmaker) {
      throw new AppError(404, 'QR_NOT_FOUND', '该红娘二维码不存在或已失效');
    }

    const settings = getSystemSettings(ctx.db, ctx.config);

    let targetMatchmaker: UserRow = scannedMatchmaker;
    let fallbackNote = '';

    if (Number(scannedMatchmaker.is_active) !== 1) {
      if (settings.disabledQrPolicy === 'reject') {
        throw new AppError(403, 'QR_DISABLED', '该红娘二维码已停用，请联系客服');
      }
      const fallbackAdmin = ctx.db
        .prepare(`SELECT * FROM users WHERE role = 'admin' AND is_active = 1 ORDER BY id ASC LIMIT 1`)
        .get() as UserRow | undefined;
      if (!fallbackAdmin) {
        throw new AppError(403, 'QR_DISABLED', '该红娘二维码已停用，当前无可用公海接收账号');
      }
      targetMatchmaker = fallbackAdmin;
      fallbackNote = '原红娘已停用，自动转入公海';
    }

    const body = (request.body ?? {}) as Record<string, unknown>;

    // 1. Captcha check
    const captchaId = typeof body.captchaId === 'string' ? body.captchaId : '';
    const captchaCode = typeof body.captchaCode === 'string' ? body.captchaCode : '';
    if (!ctx.captcha.verify(captchaId, captchaCode)) {
      throw new AppError(400, 'CAPTCHA_INVALID', '图形验证码错误或已过期，请刷新后重试');
    }

    // 2. Privacy agreement check
    if (body.privacyAccepted !== true) {
      throw new AppError(400, 'PRIVACY_NOT_ACCEPTED', '请先阅读并勾选同意隐私保护告知条款');
    }

    // 3. Core field validation
    const fullName = sanitizeText(body.fullName, 30);
    if (fullName.length < 2 || fullName.length > 30) {
      throw new AppError(400, 'INVALID_FULL_NAME', '请输入真实姓名（2~30个字符）');
    }

    const gender = body.gender;
    if (gender !== 'male' && gender !== 'female') {
      throw new AppError(400, 'INVALID_GENDER', '请选择有效的性别');
    }

    const rawPhone = typeof body.phone === 'string' ? body.phone.replace(/\s+/g, '') : '';
    if (!PHONE_REGEX.test(rawPhone)) {
      throw new AppError(400, 'INVALID_PHONE', '请输入正确的11位中国大陆手机号');
    }

    const currentYear = new Date().getFullYear();
    let birthYear = parseOptionalInt(body.birthYear);
    if (Number.isNaN(birthYear)) {
      throw new AppError(400, 'INVALID_BIRTH_YEAR', '出生年份格式不正确');
    }

    let birthDate = typeof body.birthDate === 'string' ? body.birthDate.trim() : '';
    let age: number | null = null;

    let idCardNormalized = '';
    let idCardVerifiedFormat = 0;
    let idCardRegion = '';

    const rawIdCard = typeof body.idCard === 'string' ? body.idCard.trim() : '';
    if (rawIdCard.length > 0) {
      const check = validateChineseIdCard(rawIdCard);
      if (!check.valid) {
        throw new AppError(400, 'INVALID_ID_CARD', check.error);
      }
      idCardNormalized = check.normalized;
      idCardVerifiedFormat = 1;
      idCardRegion = check.region;
      if (!birthDate) {
        birthDate = check.birthDate;
      }
      if (birthYear === null) {
        birthYear = check.birthYear;
      }
      age = check.age;
    }

    if (birthDate) {
      const m = birthDate.match(DATE_REGEX);
      if (!m) {
        throw new AppError(400, 'INVALID_BIRTH_DATE', '出生日期格式须为 YYYY-MM-DD');
      }
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (!isValidCalendarDate(y, mo, d)) {
        throw new AppError(400, 'INVALID_BIRTH_DATE', '出生日期不是有效的日历日期');
      }
      const computedAge = calculateAge(y, mo, d);
      if (computedAge < 18 || computedAge > 100) {
        throw new AppError(400, 'INVALID_AGE', '登记人年龄须在 18~100 周岁之间');
      }
      if (birthYear === null) {
        birthYear = y;
      }
      if (age === null) {
        age = computedAge;
      }
    } else if (birthYear !== null) {
      if (birthYear < 1940 || birthYear > currentYear - 18) {
        throw new AppError(
          400,
          'INVALID_BIRTH_YEAR',
          `出生年份须在 1940~${currentYear - 18} 之间（须年满18周岁）`
        );
      }
      if (age === null) {
        age = currentYear - birthYear;
      }
    }

    const heightCm = parseOptionalInt(body.heightCm);
    if (Number.isNaN(heightCm) || (heightCm !== null && (heightCm < 120 || heightCm > 230))) {
      throw new AppError(400, 'INVALID_HEIGHT', '身高须为 120~230 cm 之间的整数');
    }

    const weightKg = parseOptionalInt(body.weightKg);
    if (Number.isNaN(weightKg) || (weightKg !== null && (weightKg < 30 || weightKg > 200))) {
      throw new AppError(400, 'INVALID_WEIGHT', '体重须为 30~200 kg 之间的整数');
    }

    const wechat = sanitizeText(body.wechat, 64);
    const education = sanitizeText(body.education, 32);
    const occupation = sanitizeText(body.occupation, 64);
    const annualIncome = sanitizeText(body.annualIncome, 32);
    const maritalStatus = sanitizeText(body.maritalStatus, 32);
    const city = sanitizeText(body.city, 64);
    const partnerExpectation = sanitizeText(body.partnerExpectation, 1000);

    // 4. Validate extraAnswers against target matchmaker's formConfig
    const targetFormConfig = parseFormConfig(
      targetMatchmaker.form_config_json,
      targetMatchmaker.display_name
    );
    const rawAnswers = Array.isArray(body.extraAnswers) ? body.extraAnswers : [];
    const answerById = new Map<string, ExtraAnswerItem>();
    for (const item of rawAnswers) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim() : '';
      if (!id) continue;
      const value: string | string[] = Array.isArray(rec.value)
        ? rec.value.map((v) => String(v ?? '').trim()).filter(Boolean)
        : typeof rec.value === 'string'
          ? rec.value.trim().slice(0, 1000)
          : '';
      answerById.set(id, {
        id,
        label: typeof rec.label === 'string' ? rec.label.trim().slice(0, 40) : id,
        type: typeof rec.type === 'string' ? rec.type.trim() : 'text',
        value,
      });
    }

    const normalizedExtraAnswers: ExtraAnswerItem[] = [];
    for (const field of targetFormConfig.extraFields) {
      const provided = answerById.get(field.id);
      const val = provided?.value ?? (field.type === 'multiselect' ? [] : '');
      const isEmpty = Array.isArray(val) ? val.length === 0 : val.trim().length === 0;
      if (field.required && isEmpty) {
        throw new AppError(400, 'REQUIRED_EXTRA_FIELD', `请填写必填项「${field.label}」`);
      }
      if (!isEmpty) {
        normalizedExtraAnswers.push({
          id: field.id,
          label: field.label,
          type: field.type,
          value: val,
        });
      }
    }

    // 5. Validate photos references
    const rawPhotos = Array.isArray(body.photos) ? body.photos : [];
    if (rawPhotos.length > settings.maxPhotos) {
      throw new AppError(
        400,
        'TOO_MANY_PHOTOS',
        `最多只能上传 ${settings.maxPhotos} 张生活照`
      );
    }

    const photoRefs: Array<{ photoId: string; uploadToken: string }> = [];
    const seenPhotoIds = new Set<string>();
    for (const p of rawPhotos) {
      if (!p || typeof p !== 'object') {
        throw new AppError(400, 'INVALID_PHOTO_REF', '照片引用格式不正确');
      }
      const rec = p as Record<string, unknown>;
      const photoId = typeof rec.photoId === 'string' ? rec.photoId.trim() : '';
      const uploadToken = typeof rec.uploadToken === 'string' ? rec.uploadToken.trim() : '';
      if (!photoId || !uploadToken) {
        throw new AppError(400, 'INVALID_PHOTO_REF', '照片引用缺少有效凭证');
      }
      if (seenPhotoIds.has(photoId)) continue;
      seenPhotoIds.add(photoId);
      photoRefs.push({ photoId, uploadToken });
    }

    // 6. Encrypt & hash PII
    const phoneEnc = encryptPii(rawPhone, ctx.config.dataEncryptionKey);
    const phoneMasked = maskPhone(rawPhone);
    const phoneHash = hmacHash(rawPhone, ctx.config.dataHashPepper, 'phone');

    const idCardEnc = idCardNormalized
      ? encryptPii(idCardNormalized, ctx.config.dataEncryptionKey)
      : '';
    const idCardMasked = idCardNormalized ? maskIdCard(idCardNormalized) : '';
    const idCardHash = idCardNormalized
      ? hmacHash(idCardNormalized, ctx.config.dataHashPepper, 'idcard')
      : '';

    const submitIp = request.ip || '';
    const userAgent = sanitizeText(request.headers['user-agent'], 300);

    // 7. 90-day Protection Period Collision Engine inside SQLite transaction
    const submitResult = withTransaction(ctx.db, () => {
      // Verify all photo refs exist and are unbound
      const checkPhotoStmt = ctx.db.prepare(
        `SELECT id FROM submission_photos
         WHERE id = ? AND submission_id IS NULL AND upload_token = ?`
      );
      for (const ref of photoRefs) {
        const found = checkPhotoStmt.get(ref.photoId, ref.uploadToken);
        if (!found) {
          throw new AppError(400, 'INVALID_PHOTO_REF', '部分照片已失效或已绑定，请重新上传后再提交');
        }
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const newLockedUntil = new Date(
        nowMs + settings.protectionDays * 24 * 60 * 60 * 1000
      ).toISOString();

      const existingFp = ctx.db
        .prepare(
          `SELECT * FROM attribution_fingerprints
           WHERE phone_hash = ?
              OR (? != '' AND id_card_hash = ?)
           ORDER BY CASE WHEN locked_until >= ? THEN 0 ELSE 1 END, locked_until DESC
           LIMIT 1`
        )
        .get(phoneHash, idCardHash, idCardHash, nowIso) as
        | {
            id: number;
            phone_hash: string;
            id_card_hash: string | null;
            owner_matchmaker_id: number;
            first_submission_at: string;
            locked_until: string;
            updated_at: string;
          }
        | undefined;

      let ownerMatchmakerId: number;
      let ownerMatchmakerName = String(targetMatchmaker.display_name);
      let lockedUntil: string;
      let isCollision = 0;
      let collisionNote = fallbackNote;
      let logAction: 'initial_bind' | 'collision_locked' | 'expired_rebind' = 'initial_bind';
      let logFromMatchmakerId: number | null = null;
      let logReason = fallbackNote || '首次扫码登记归属';

      if (!existingFp) {
        // Case 1: New client -> initial bind
        ownerMatchmakerId = Number(targetMatchmaker.id);
        lockedUntil = newLockedUntil;
        ctx.db
          .prepare(
            `INSERT INTO attribution_fingerprints (
               phone_hash, id_card_hash, owner_matchmaker_id,
               first_submission_at, locked_until, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?)`
          )
          .run(phoneHash, idCardHash, ownerMatchmakerId, nowIso, lockedUntil, nowIso);
      } else if (nowIso <= String(existingFp.locked_until)) {
        // Case 2: Within protection period -> collision locked to original owner!
        isCollision = 1;
        ownerMatchmakerId = Number(existingFp.owner_matchmaker_id);
        lockedUntil = String(existingFp.locked_until);

        const origOwner = ctx.db
          .prepare(`SELECT display_name FROM users WHERE id = ?`)
          .get(ownerMatchmakerId) as { display_name: string } | undefined;
        const origOwnerName = origOwner?.display_name ?? `ID:${ownerMatchmakerId}`;
        ownerMatchmakerName = origOwnerName;

        // Enrich fingerprint with id_card_hash if previously absent
        if ((!existingFp.id_card_hash || existingFp.id_card_hash === '') && idCardHash !== '') {
          ctx.db
            .prepare(
              `UPDATE attribution_fingerprints SET id_card_hash = ?, updated_at = ? WHERE id = ?`
            )
            .run(idCardHash, nowIso, Number(existingFp.id));
        }

        // If collision was detected via id_card_hash with a new phone, lock the new phone too
        if (String(existingFp.phone_hash) !== phoneHash) {
          ctx.db
            .prepare(
              `INSERT INTO attribution_fingerprints (
                 phone_hash, id_card_hash, owner_matchmaker_id,
                 first_submission_at, locked_until, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(phone_hash) DO UPDATE SET
                 owner_matchmaker_id = excluded.owner_matchmaker_id,
                 id_card_hash = CASE
                   WHEN COALESCE(attribution_fingerprints.id_card_hash, '') = '' AND excluded.id_card_hash != ''
                   THEN excluded.id_card_hash
                   ELSE attribution_fingerprints.id_card_hash
                 END,
                 locked_until = excluded.locked_until,
                 updated_at = excluded.updated_at`
            )
            .run(
              phoneHash,
              idCardHash,
              ownerMatchmakerId,
              String(existingFp.first_submission_at),
              lockedUntil,
              nowIso
            );
        }

        const baseNote =
          ownerMatchmakerId === Number(targetMatchmaker.id)
            ? `命中${settings.protectionDays}天保护期，客户重复提交，归属维持原红娘 ${origOwnerName}`
            : `命中${settings.protectionDays}天保护期，归属锁定为原红娘 ${origOwnerName}`;
        collisionNote = fallbackNote ? `${baseNote}（${fallbackNote}）` : baseNote;
        logAction = 'collision_locked';
        logFromMatchmakerId = Number(scannedMatchmaker.id);
        logReason = collisionNote;
      } else {
        // Case 3: Protection period expired -> allow rebind to new target matchmaker
        const oldOwnerId = Number(existingFp.owner_matchmaker_id);
        ownerMatchmakerId = Number(targetMatchmaker.id);
        lockedUntil = newLockedUntil;
        isCollision = 0;
        collisionNote = fallbackNote;
        logAction = 'expired_rebind';
        logFromMatchmakerId = oldOwnerId;
        logReason = fallbackNote
          ? `原保护期已届满，重新归属（${fallbackNote}）`
          : '原保护期已届满，重新归属给当前红娘';

        ctx.db
          .prepare(
            `UPDATE attribution_fingerprints
             SET owner_matchmaker_id = ?,
                 locked_until = ?,
                 id_card_hash = CASE
                   WHEN COALESCE(id_card_hash, '') = '' AND ? != '' THEN ?
                   ELSE id_card_hash
                 END,
                 updated_at = ?
             WHERE id = ?`
          )
          .run(ownerMatchmakerId, lockedUntil, idCardHash, idCardHash, nowIso, Number(existingFp.id));

        if (String(existingFp.phone_hash) !== phoneHash) {
          ctx.db
            .prepare(
              `INSERT INTO attribution_fingerprints (
                 phone_hash, id_card_hash, owner_matchmaker_id,
                 first_submission_at, locked_until, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(phone_hash) DO UPDATE SET
                 owner_matchmaker_id = excluded.owner_matchmaker_id,
                 id_card_hash = CASE
                   WHEN COALESCE(attribution_fingerprints.id_card_hash, '') = '' AND excluded.id_card_hash != ''
                   THEN excluded.id_card_hash
                   ELSE attribution_fingerprints.id_card_hash
                 END,
                 locked_until = excluded.locked_until,
                 updated_at = excluded.updated_at`
            )
            .run(phoneHash, idCardHash, ownerMatchmakerId, nowIso, lockedUntil, nowIso);
        }
      }

      const insertRes = ctx.db
        .prepare(
          `INSERT INTO submissions (
             owner_matchmaker_id, source_matchmaker_id, status,
             is_collision, collision_note, locked_until,
             full_name, gender, birth_year, birth_date, age,
             phone_enc, phone_masked, phone_hash, wechat,
             id_card_enc, id_card_masked, id_card_hash, id_card_verified_format, id_card_region,
             height_cm, weight_kg, education, occupation, annual_income,
             marital_status, city, partner_expectation, extra_answers_json,
             matchmaker_note, admin_note, submit_ip, user_agent, created_at, updated_at
           ) VALUES (
             ?, ?, 'new',
             ?, ?, ?,
             ?, ?, ?, ?, ?,
             ?, ?, ?, ?,
             ?, ?, ?, ?, ?,
             ?, ?, ?, ?, ?,
             ?, ?, ?, ?,
             '', '', ?, ?, ?, ?
           )`
        )
        .run(
          ownerMatchmakerId,
          Number(scannedMatchmaker.id),
          isCollision,
          collisionNote,
          lockedUntil,
          fullName,
          gender,
          birthYear,
          birthDate,
          age,
          phoneEnc,
          phoneMasked,
          phoneHash,
          wechat,
          idCardEnc,
          idCardMasked,
          idCardHash,
          idCardVerifiedFormat,
          idCardRegion,
          heightCm,
          weightKg,
          education,
          occupation,
          annualIncome,
          maritalStatus,
          city,
          partnerExpectation,
          JSON.stringify(normalizedExtraAnswers),
          submitIp,
          userAgent,
          nowIso,
          nowIso
        );

      const newSubId = Number(insertRes.lastInsertRowid);

      // Record audit log
      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(newSubId, logAction, logFromMatchmakerId, ownerMatchmakerId, logReason, nowIso);

      // Attach uploaded photos and clear one-time upload tokens
      const bindPhotoStmt = ctx.db.prepare(
        `UPDATE submission_photos
         SET submission_id = ?, upload_token = NULL, sort_order = ?
         WHERE id = ? AND submission_id IS NULL AND upload_token = ?`
      );
      for (let i = 0; i < photoRefs.length; i++) {
        bindPhotoStmt.run(newSubId, i, photoRefs[i].photoId, photoRefs[i].uploadToken);
      }

      return {
        submissionId: newSubId,
        ownerMatchmakerName,
        isCollision: isCollision === 1,
        collisionNote,
        createdAt: nowIso,
      };
    });

    // Fire asynchronous non-blocking Webhook notification if configured
    if (
      settings.webhookEnabled &&
      settings.webhookUrl &&
      (!submitResult.isCollision || settings.webhookNotifyCollision)
    ) {
      void sendNewSubmissionWebhook(
        {
          webhookType: settings.webhookType,
          webhookUrl: settings.webhookUrl,
          allowTestLoopback: ctx.config.nodeEnv === 'test',
        },
        {
          orgName: settings.orgName,
          submissionId: submitResult.submissionId,
          fullName,
          gender,
          age,
          city,
          phoneMasked,
          ownerMatchmakerName: submitResult.ownerMatchmakerName,
          isCollision: submitResult.isCollision,
          collisionNote: submitResult.collisionNote,
          createdAt: submitResult.createdAt,
          adminUrl: `${ctx.config.publicBaseUrl}/admin/submissions`,
        }
      ).catch((err) => {
        app.log.warn(
          { err, submissionId: submitResult.submissionId },
          'Failed to deliver new submission webhook'
        );
      });
    }

    const response: PublicSubmitResponse = {
      ok: true,
      submissionId: submitResult.submissionId,
      matchmakerName: String(targetMatchmaker.display_name),
      contactWechat: targetFormConfig.contactWechat,
      message: '您的资料已加密提交成功，红娘老师将尽快与您联系！',
    };

    return reply.code(201).send(response);
  });
}
