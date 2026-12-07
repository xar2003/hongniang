import type { AppContext } from '../context.js';
import { generateUniqueGuestCode, withTransaction } from '../db/index.js';
import { fenToYuan } from '../db/mappers.js';
import { getSystemSettings, getVipConfig } from '../db/settings.js';
import { getSubmissionDetailById } from '../db/submissions.js';
import type { MemberTier, SubmissionItem, UserRow } from '../types.js';
import { encryptPii, hashPassword, hmacHash, maskIdCard, maskPhone } from '../utils/crypto.js';
import { AppError } from '../utils/errors.js';
import { validateChineseIdCard } from '../utils/idcard.js';
import {
  DAY_MS,
  MEMBER_TIER_LABELS,
  PAID_MEMBER_TIERS,
  VALID_MEMBER_TIERS,
} from './membershipState.js';

const PHONE_REGEX = /^1[3-9]\d{9}$/;

const DEFAULT_VIP_DAYS: Record<Exclude<MemberTier, 'free'>, number> = {
  vip_quarter: 90,
  vip_year: 365,
  vip_exclusive: 365,
};

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function parseOptionalInt(val: unknown): number | null {
  if (val === undefined || val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isInteger(n)) return Number.NaN;
  return n;
}

export interface QuickCreateGuestResult {
  ok: true;
  isCollision: boolean;
  collisionMessage: string;
  submission: SubmissionItem;
}

export async function quickCreateSubmission(
  ctx: AppContext,
  operator: UserRow,
  body: Record<string, unknown>,
  isAdmin: boolean
): Promise<QuickCreateGuestResult> {
  // 1. Required fields
  const fullName = sanitizeText(body.fullName, 50);
  if (fullName.length < 1 || fullName.length > 50) {
    throw new AppError(400, 'INVALID_FULL_NAME', '请输入客户姓名（1~50个字符）');
  }

  const gender = body.gender;
  if (gender !== 'male' && gender !== 'female') {
    throw new AppError(400, 'INVALID_GENDER', '请选择有效的性别（male 或 female）');
  }

  const rawPhone = typeof body.phone === 'string' ? body.phone.replace(/\s+/g, '') : '';
  if (!PHONE_REGEX.test(rawPhone)) {
    throw new AppError(400, 'INVALID_PHONE', '请输入正确的11位中国大陆手机号');
  }

  // 2. Optional target owner (admin only)
  let targetOwner: UserRow = operator;
  if (
    isAdmin &&
    body.ownerMatchmakerId !== undefined &&
    body.ownerMatchmakerId !== null &&
    body.ownerMatchmakerId !== ''
  ) {
    const ownerId = Number(body.ownerMatchmakerId);
    if (!Number.isInteger(ownerId) || ownerId <= 0) {
      throw new AppError(400, 'INVALID_OWNER', '指定的归属红娘 ID 无效');
    }
    const foundOwner = ctx.db
      .prepare(`SELECT * FROM users WHERE id = ? AND is_active = 1`)
      .get(ownerId) as unknown as UserRow | undefined;
    if (!foundOwner) {
      throw new AppError(400, 'INVALID_OWNER', '指定的归属红娘不存在或已停用');
    }
    targetOwner = foundOwner;
  }

  // 3. Optional demographics & ID card
  const currentYear = new Date().getFullYear();
  let birthYear = parseOptionalInt(body.birthYear);
  if (Number.isNaN(birthYear) || (birthYear !== null && (birthYear < 1940 || birthYear > 2010))) {
    throw new AppError(400, 'INVALID_BIRTH_YEAR', '出生年份须在 1940~2010 之间');
  }

  let birthDate = '';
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
    birthDate = check.birthDate;
    if (birthYear === null) {
      birthYear = check.birthYear;
    }
    age = check.age;
  }

  if (age === null && birthYear !== null) {
    age = currentYear - birthYear;
  }

  const heightCm = parseOptionalInt(body.heightCm);
  if (Number.isNaN(heightCm) || (heightCm !== null && (heightCm < 120 || heightCm > 240))) {
    throw new AppError(400, 'INVALID_HEIGHT', '身高须为 120~240 cm 之间的整数');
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
  const housingStatus = sanitizeText(body.housingStatus, 32);
  const carStatus = sanitizeText(body.carStatus, 32);
  const partnerExpectation = sanitizeText(body.partnerExpectation, 1000);
  const matchmakerNote = sanitizeText(body.matchmakerNote, 1000);

  // 4. Optional client portal password
  let clientPasswordHash = '';
  if (
    body.clientPassword !== undefined &&
    body.clientPassword !== null &&
    body.clientPassword !== ''
  ) {
    if (typeof body.clientPassword !== 'string') {
      throw new AppError(400, 'INVALID_PASSWORD', '交友圈登录密码必须为文本');
    }
    if (body.clientPassword.length < 6 || body.clientPassword.length > 64) {
      throw new AppError(400, 'INVALID_PASSWORD', '交友圈登录密码长度须在 6~64 位之间');
    }
    clientPasswordHash = await hashPassword(body.clientPassword, ctx.config.bcryptRounds);
  }

  // 5. Optional initial VIP activation (defaults to admin tier preset when omitted)
  let initialPaidTier: Exclude<MemberTier, 'free'> | null = null;
  let vipDays = 0;
  let vipQuota = 0;
  let vipMeetup = 0;
  let vipAmountFen = 0;
  let vipNote = '';

  if (
    body.initialMemberTier !== undefined &&
    body.initialMemberTier !== null &&
    body.initialMemberTier !== ''
  ) {
    const rawTier = String(body.initialMemberTier).trim() as MemberTier;
    if (!VALID_MEMBER_TIERS.has(rawTier)) {
      throw new AppError(
        400,
        'INVALID_MEMBER_TIER',
        '初始会员等级仅支持 free、vip_quarter、vip_year 或 vip_exclusive'
      );
    }
    if (PAID_MEMBER_TIERS.has(rawTier as Exclude<MemberTier, 'free'>)) {
      initialPaidTier = rawTier as Exclude<MemberTier, 'free'>;
      const vipConfig = getVipConfig(ctx.db, ctx.config);
      const preset = vipConfig.presets[initialPaidTier];

      const parsedDays = parseOptionalInt(body.initialMemberDays);
      if (Number.isNaN(parsedDays) || (parsedDays !== null && (parsedDays < 1 || parsedDays > 3650))) {
        throw new AppError(400, 'INVALID_DAYS', '初始会员天数须为 1~3650 之间的整数');
      }
      vipDays = parsedDays ?? preset.days ?? DEFAULT_VIP_DAYS[initialPaidTier];

      const parsedQuota = parseOptionalInt(body.initialMemberQuota);
      if (Number.isNaN(parsedQuota) || (parsedQuota !== null && (parsedQuota < 0 || parsedQuota > 999))) {
        throw new AppError(400, 'INVALID_QUOTA', '初始牵线次数须为 0~999 之间的整数');
      }
      vipQuota = parsedQuota ?? preset.quotaTotal;

      const parsedMeetup = parseOptionalInt(body.initialMemberMeetup);
      if (Number.isNaN(parsedMeetup) || (parsedMeetup !== null && (parsedMeetup < 0 || parsedMeetup > 999))) {
        throw new AppError(400, 'INVALID_QUOTA', '初始线下约见次数须为 0~999 之间的整数');
      }
      vipMeetup = parsedMeetup ?? preset.meetupTotal;

      if (
        body.initialMemberAmountYuan !== undefined &&
        body.initialMemberAmountYuan !== null &&
        body.initialMemberAmountYuan !== ''
      ) {
        const val = Number(body.initialMemberAmountYuan);
        if (!Number.isFinite(val) || val < 0 || val > 1_000_000) {
          throw new AppError(400, 'INVALID_AMOUNT', '实收金额须在 0~1000000 元之间');
        }
        vipAmountFen = Math.round(val * 100);
      }

      if (body.initialMemberNote !== undefined && body.initialMemberNote !== null) {
        if (typeof body.initialMemberNote !== 'string') {
          throw new AppError(400, 'INVALID_NOTE', '会员备注必须为文本');
        }
        vipNote = body.initialMemberNote.trim().slice(0, 300);
      }
    }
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

  const settings = getSystemSettings(ctx.db, ctx.config);
  const requestedOwnerId = Number(targetOwner.id);
  const operatorId = Number(operator.id);
  const operatorName = String(operator.display_name || operator.username || '');
  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';

  // 7. 90-day Protection Period Collision Engine + Optional Initial VIP inside single transaction
  const txResult = withTransaction(ctx.db, () => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const newLockedUntil = new Date(nowMs + settings.protectionDays * DAY_MS).toISOString();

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
        }
      | undefined;

    let ownerMatchmakerId: number;
    let lockedUntil: string;
    let isCollision = 0;
    let collisionNote = '';
    let logAction: 'initial_bind' | 'collision_locked' | 'expired_rebind' = 'initial_bind';
    let logFromMatchmakerId: number | null = null;
    let logReason = `${roleLabel} ${operatorName} 快速建档归属`;

    const guestNameHint = fullName.slice(0, 12);

    if (!existingFp) {
      ownerMatchmakerId = requestedOwnerId;
      lockedUntil = newLockedUntil;
      ctx.db
        .prepare(
          `INSERT INTO attribution_fingerprints (
             phone_hash, id_card_hash, phone_masked, guest_name_hint, owner_matchmaker_id,
             first_submission_at, locked_until, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(phoneHash, idCardHash, phoneMasked, guestNameHint, ownerMatchmakerId, nowIso, lockedUntil, nowIso);
    } else if (nowIso <= String(existingFp.locked_until)) {
      isCollision = 1;
      ownerMatchmakerId = Number(existingFp.owner_matchmaker_id);
      lockedUntil = String(existingFp.locked_until);

      const origOwner = ctx.db
        .prepare(`SELECT display_name FROM users WHERE id = ?`)
        .get(ownerMatchmakerId) as { display_name: string } | undefined;
      const origOwnerName = origOwner?.display_name ?? `ID:${ownerMatchmakerId}`;

      ctx.db
        .prepare(
          `UPDATE attribution_fingerprints
           SET id_card_hash = CASE WHEN COALESCE(id_card_hash, '') = '' AND ? != '' THEN ? ELSE id_card_hash END,
               phone_masked = CASE WHEN COALESCE(phone_masked, '') = '' THEN ? ELSE phone_masked END,
               guest_name_hint = CASE WHEN COALESCE(guest_name_hint, '') = '' THEN ? ELSE guest_name_hint END,
               updated_at = ?
           WHERE id = ?`
        )
        .run(idCardHash, idCardHash, phoneMasked, guestNameHint, nowIso, Number(existingFp.id));

      if (String(existingFp.phone_hash) !== phoneHash) {
        ctx.db
          .prepare(
            `INSERT INTO attribution_fingerprints (
               phone_hash, id_card_hash, phone_masked, guest_name_hint, owner_matchmaker_id,
               first_submission_at, locked_until, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(phone_hash) DO UPDATE SET
               owner_matchmaker_id = excluded.owner_matchmaker_id,
               id_card_hash = CASE
                 WHEN COALESCE(attribution_fingerprints.id_card_hash, '') = '' AND excluded.id_card_hash != ''
                 THEN excluded.id_card_hash
                 ELSE attribution_fingerprints.id_card_hash
               END,
               phone_masked = CASE WHEN COALESCE(attribution_fingerprints.phone_masked, '') = '' THEN excluded.phone_masked ELSE attribution_fingerprints.phone_masked END,
               guest_name_hint = CASE WHEN COALESCE(attribution_fingerprints.guest_name_hint, '') = '' THEN excluded.guest_name_hint ELSE attribution_fingerprints.guest_name_hint END,
               locked_until = excluded.locked_until,
               updated_at = excluded.updated_at`
          )
          .run(
            phoneHash,
            idCardHash,
            phoneMasked,
            guestNameHint,
            ownerMatchmakerId,
            String(existingFp.first_submission_at),
            lockedUntil,
            nowIso
          );
      }

      collisionNote =
        ownerMatchmakerId === requestedOwnerId
          ? `命中${settings.protectionDays}天保护期，客户重复建档，归属维持原红娘 ${origOwnerName}`
          : `命中${settings.protectionDays}天保护期，归属锁定为原红娘 ${origOwnerName}`;
      logAction = 'collision_locked';
      logFromMatchmakerId = requestedOwnerId;
      logReason = collisionNote;
    } else {
      const oldOwnerId = Number(existingFp.owner_matchmaker_id);
      ownerMatchmakerId = requestedOwnerId;
      lockedUntil = newLockedUntil;
      isCollision = 0;
      logAction = 'expired_rebind';
      logFromMatchmakerId = oldOwnerId;
      logReason = `原保护期已届满，${roleLabel} ${operatorName} 快速建档重新归属`;

      ctx.db
        .prepare(
          `UPDATE attribution_fingerprints
           SET owner_matchmaker_id = ?,
               locked_until = ?,
               phone_masked = CASE WHEN COALESCE(phone_masked, '') = '' THEN ? ELSE phone_masked END,
               guest_name_hint = ?,
               id_card_hash = CASE
                 WHEN COALESCE(id_card_hash, '') = '' AND ? != '' THEN ?
                 ELSE id_card_hash
               END,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          ownerMatchmakerId,
          lockedUntil,
          phoneMasked,
          guestNameHint,
          idCardHash,
          idCardHash,
          nowIso,
          Number(existingFp.id)
        );

      if (String(existingFp.phone_hash) !== phoneHash) {
        ctx.db
          .prepare(
            `INSERT INTO attribution_fingerprints (
               phone_hash, id_card_hash, phone_masked, guest_name_hint, owner_matchmaker_id,
               first_submission_at, locked_until, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(phone_hash) DO UPDATE SET
               owner_matchmaker_id = excluded.owner_matchmaker_id,
               phone_masked = excluded.phone_masked,
               guest_name_hint = excluded.guest_name_hint,
               id_card_hash = CASE
                 WHEN COALESCE(attribution_fingerprints.id_card_hash, '') = '' AND excluded.id_card_hash != ''
                 THEN excluded.id_card_hash
                 ELSE attribution_fingerprints.id_card_hash
               END,
               locked_until = excluded.locked_until,
               updated_at = excluded.updated_at`
          )
          .run(phoneHash, idCardHash, phoneMasked, guestNameHint, ownerMatchmakerId, nowIso, lockedUntil, nowIso);
      }
    }

    const collidedToOther = isCollision === 1 && ownerMatchmakerId !== requestedOwnerId;
    const applyInitialVip = initialPaidTier !== null && (!collidedToOther || isAdmin);

    const memberTier: MemberTier = applyInitialVip ? initialPaidTier! : 'free';
    const memberStartedAt = applyInitialVip ? nowIso : '';
    const memberExpiresAt = applyInitialVip
      ? new Date(nowMs + vipDays * DAY_MS).toISOString()
      : '';
    const memberQuotaTotal = applyInitialVip ? vipQuota : 0;
    const memberMeetupTotal = applyInitialVip ? vipMeetup : 0;
    const memberNote = applyInitialVip ? vipNote : '';

    const guestCode = generateUniqueGuestCode(ctx.db);
    const insertRes = ctx.db
      .prepare(
        `INSERT INTO submissions (
           guest_code, client_password_hash, client_email, soul_profile_json,
           guest_display_mode, guest_honorific,
           owner_matchmaker_id, source_matchmaker_id, status,
           is_collision, collision_note, locked_until,
           full_name, gender, birth_year, birth_date, age,
           phone_enc, phone_masked, phone_hash, wechat,
           id_card_enc, id_card_masked, id_card_hash, id_card_verified_format, id_card_region,
           height_cm, weight_kg, education, occupation, annual_income,
           marital_status, city, housing_status, car_status,
           member_tier, member_started_at, member_expires_at,
           member_quota_total, member_quota_used,
           member_meetup_total, member_meetup_used, member_note,
           partner_expectation, extra_answers_json,
           matchmaker_note, admin_note, submit_ip, user_agent, created_at, updated_at
         ) VALUES (
           ?, ?, '', '{}',
           'surname', '',
           ?, ?, 'verified',
           ?, ?, ?,
           ?, ?, ?, ?, ?,
           ?, ?, ?, ?,
           ?, ?, ?, ?, ?,
           ?, ?, ?, ?, ?,
           ?, ?, ?, ?,
           ?, ?, ?,
           ?, 0,
           ?, 0, ?,
           ?, '[]',
           ?, '', '', 'staff-quick-create', ?, ?
         )`
      )
      .run(
        guestCode,
        clientPasswordHash,
        ownerMatchmakerId,
        requestedOwnerId,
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
        housingStatus,
        carStatus,
        memberTier,
        memberStartedAt,
        memberExpiresAt,
        memberQuotaTotal,
        memberMeetupTotal,
        memberNote,
        partnerExpectation,
        matchmakerNote,
        nowIso,
        nowIso
      );

    const newSubId = Number(insertRes.lastInsertRowid);

    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(newSubId, logAction, logFromMatchmakerId, ownerMatchmakerId, operatorId, logReason, nowIso);

    if (applyInitialVip && initialPaidTier) {
      ctx.db
        .prepare(
          `INSERT INTO membership_logs (
             submission_id, action, prev_tier, next_tier,
             prev_expires_at, next_expires_at,
             delta_days, delta_quota, delta_meetup, amount_fen,
             note, operator_user_id, operator_name, created_at
           ) VALUES (?, 'activate', 'free', ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          newSubId,
          initialPaidTier,
          memberExpiresAt,
          vipDays,
          vipQuota,
          vipMeetup,
          vipAmountFen,
          vipNote,
          operatorId,
          operatorName,
          nowIso
        );

      const vipAuditParts = [
        `${roleLabel} ${operatorName} 快速建档并开通 VIP 会员`,
        `普通嘉宾→${MEMBER_TIER_LABELS[initialPaidTier]}`,
        `有效期至 ${memberExpiresAt.slice(0, 10)}`,
      ];
      if (vipQuota > 0) {
        vipAuditParts.push(`牵线额度 0/${vipQuota}`);
      }
      if (vipAmountFen > 0) {
        vipAuditParts.push(`实收 ¥${fenToYuan(vipAmountFen).toFixed(2)}`);
      }
      if (vipNote) {
        vipAuditParts.push(`备注：${vipNote}`);
      }

      ctx.db
        .prepare(
          `INSERT INTO ownership_logs (
             submission_id, action, from_matchmaker_id, to_matchmaker_id,
             operator_user_id, reason, created_at
           ) VALUES (?, 'update_membership', NULL, NULL, ?, ?, ?)`
        )
        .run(newSubId, operatorId, vipAuditParts.join('；').slice(0, 500), nowIso);
    }

    return {
      submissionId: newSubId,
      isCollision: isCollision === 1,
      collisionNote,
    };
  });

  const detail = getSubmissionDetailById(ctx.db, txResult.submissionId, isAdmin)!;
  return {
    ok: true,
    isCollision: txResult.isCollision,
    collisionMessage: txResult.collisionNote,
    submission: detail.item,
  };
}
