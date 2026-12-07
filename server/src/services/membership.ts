import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { withTransaction } from '../db/index.js';
import { fenToYuan } from '../db/mappers.js';
import { getVipConfig } from '../db/settings.js';
import { getSubmissionDetailById } from '../db/submissions.js';
import type {
  MembershipLogAction,
  MembershipLogItem,
  MemberTier,
  SubmissionItem,
  SubmissionMembershipResponse,
  SubmissionRow,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { sendMembershipDealWebhook } from '../utils/webhookOps.js';
import { isValidCalendarDate } from '../utils/idcard.js';
import {
  computeMembershipState,
  DAY_MS,
  MEMBER_TIER_LABELS,
  normalizeMemberTier,
  PAID_MEMBER_TIERS,
  VALID_MEMBER_TIERS,
} from './membershipState.js';

export {
  computeMembershipState,
  getMemberTierDisplayLabel,
  MEMBER_TIER_LABELS,
  normalizeMemberTier,
  PAID_MEMBER_TIERS,
  VALID_MEMBER_TIERS,
  type ComputedMembershipState,
} from './membershipState.js';

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

const VALID_MEMBERSHIP_ACTIONS = new Set<MembershipLogAction>([
  'activate',
  'renew',
  'upgrade',
  'adjust_quota',
  'consume_quota',
  'consume_meetup',
  'cancel',
]);

const ACTION_ZH_LABELS: Record<MembershipLogAction, string> = {
  activate: '开通 VIP 会员',
  renew: '续费延期',
  upgrade: '升级/变更 VIP 等级',
  adjust_quota: '调整套餐额度',
  consume_quota: '核销 1 次人工牵线',
  consume_meetup: '核销 1 次线下约见',
  cancel: '取消 VIP 退回普通嘉宾',
};

interface MembershipLogRow {
  id: number;
  submission_id: number;
  action: MembershipLogAction;
  prev_tier: string;
  next_tier: string;
  prev_expires_at: string;
  next_expires_at: string;
  delta_days: number;
  delta_quota: number;
  delta_meetup?: number;
  amount_fen: number;
  note: string;
  operator_user_id: number | null;
  operator_name: string;
  created_at: string;
}

function mapMembershipLogRow(r: MembershipLogRow): MembershipLogItem {
  return {
    id: Number(r.id),
    submissionId: Number(r.submission_id),
    action: r.action,
    prevTier: normalizeMemberTier(r.prev_tier),
    nextTier: normalizeMemberTier(r.next_tier),
    prevExpiresAt: String(r.prev_expires_at ?? ''),
    nextExpiresAt: String(r.next_expires_at ?? ''),
    deltaDays: Number(r.delta_days ?? 0),
    deltaQuota: Number(r.delta_quota ?? 0),
    deltaMeetup: Number(r.delta_meetup ?? 0),
    amountYuan: fenToYuan(r.amount_fen),
    note: String(r.note ?? ''),
    operatorUserId:
      r.operator_user_id !== null && r.operator_user_id !== undefined
        ? Number(r.operator_user_id)
        : null,
    operatorName: String(r.operator_name ?? ''),
    createdAt: String(r.created_at),
  };
}

function parseOptionalIntRange(
  raw: unknown,
  min: number,
  max: number,
  errCode: string,
  label: string
): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const val = Number(raw);
  if (!Number.isInteger(val) || val < min || val > max) {
    throw new AppError(400, errCode, `${label}须为 ${min}~${max} 之间的整数`);
  }
  return val;
}

function parseOptionalExpiresAt(raw: unknown): string | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'INVALID_EXPIRES_AT', '到期时间格式不正确');
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const dateMatch = trimmed.match(DATE_ONLY_REGEX);
  if (dateMatch) {
    const y = Number(dateMatch[1]);
    const m = Number(dateMatch[2]);
    const d = Number(dateMatch[3]);
    if (!isValidCalendarDate(y, m, d)) {
      throw new AppError(400, 'INVALID_EXPIRES_AT', '会员到期日期不是有效的日历日期');
    }
    return `${trimmed}T23:59:59.000Z`;
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    throw new AppError(400, 'INVALID_EXPIRES_AT', '会员到期时间格式无效');
  }
  return new Date(parsedMs).toISOString();
}

function applyQuotaTarget(target: number, used: number): number {
  return target === 0 ? 0 : Math.max(used, target);
}

export function getSubmissionMembership(
  db: DatabaseSync,
  submissionId: number,
  currentUser: UserRow,
  requireOwnership: boolean
): SubmissionMembershipResponse {
  const row = db
    .prepare(`SELECT * FROM submissions WHERE id = ?`)
    .get(submissionId) as unknown as SubmissionRow | undefined;

  if (!row) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(row.owner_matchmaker_id) !== Number(currentUser.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权查看其他红娘名下客户的会员权益信息');
  }

  const state = computeMembershipState(row);
  const logRows = db
    .prepare(
      `SELECT *
       FROM membership_logs
       WHERE submission_id = ?
       ORDER BY created_at DESC, id DESC`
    )
    .all(submissionId) as unknown as MembershipLogRow[];

  return {
    submissionId: Number(row.id),
    guestCode: String(row.guest_code ?? ''),
    fullName: String(row.full_name ?? ''),
    memberTier: state.memberTier,
    memberStatus: state.memberStatus,
    memberStartedAt: String(row.member_started_at ?? ''),
    memberExpiresAt: String(row.member_expires_at ?? ''),
    memberDaysLeft: state.memberDaysLeft,
    memberQuotaTotal: Number(row.member_quota_total ?? 0),
    memberQuotaUsed: Number(row.member_quota_used ?? 0),
    memberMeetupTotal: Number(row.member_meetup_total ?? 0),
    memberMeetupUsed: Number(row.member_meetup_used ?? 0),
    memberNote: String(row.member_note ?? ''),
    logs: logRows.map(mapMembershipLogRow),
  };
}

export function updateSubmissionMembership(
  db: DatabaseSync,
  config: AppConfig,
  submissionId: number,
  currentUser: UserRow,
  payload: Record<string, unknown>,
  requireOwnership: boolean
): { ok: true; submission: SubmissionItem; log: MembershipLogItem } {
  const row = db
    .prepare(`SELECT * FROM submissions WHERE id = ?`)
    .get(submissionId) as unknown as SubmissionRow | undefined;

  if (!row) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (requireOwnership && Number(row.owner_matchmaker_id) !== Number(currentUser.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权管理其他红娘名下客户的会员权益');
  }

  const rawAction = typeof payload.action === 'string' ? payload.action.trim() : '';
  if (!VALID_MEMBERSHIP_ACTIONS.has(rawAction as MembershipLogAction)) {
    throw new AppError(
      400,
      'INVALID_ACTION',
      '会员变更动作仅支持 activate、renew、upgrade、adjust_quota、consume_quota、consume_meetup 或 cancel'
    );
  }
  const action = rawAction as MembershipLogAction;

  let requestedTier: MemberTier | undefined;
  if (payload.tier !== undefined && payload.tier !== null && payload.tier !== '') {
    if (typeof payload.tier !== 'string' || !VALID_MEMBER_TIERS.has(payload.tier.trim() as MemberTier)) {
      throw new AppError(
        400,
        'INVALID_MEMBER_TIER',
        '会员等级仅支持 free、vip_quarter、vip_year 或 vip_exclusive'
      );
    }
    requestedTier = payload.tier.trim() as MemberTier;
  }

  const addDays = parseOptionalIntRange(payload.addDays, 1, 3650, 'INVALID_DAYS', '增加天数');
  const explicitExpiresAt = parseOptionalExpiresAt(payload.expiresAt);
  const quotaTotal = parseOptionalIntRange(payload.quotaTotal, 0, 999, 'INVALID_QUOTA', '牵线总次数');
  const deltaQuota = parseOptionalIntRange(payload.deltaQuota, -999, 999, 'INVALID_QUOTA', '牵线次数变动');
  const meetupTotal = parseOptionalIntRange(payload.meetupTotal, 0, 999, 'INVALID_QUOTA', '线下约见总次数');
  const deltaMeetup = parseOptionalIntRange(payload.deltaMeetup, -999, 999, 'INVALID_QUOTA', '线下约见次数变动');

  let amountFen = 0;
  if (payload.amountYuan !== undefined && payload.amountYuan !== null && payload.amountYuan !== '') {
    const val = Number(payload.amountYuan);
    if (!Number.isFinite(val) || val < 0 || val > 1_000_000) {
      throw new AppError(400, 'INVALID_AMOUNT', '实收金额须在 0~1000000 元之间');
    }
    amountFen = Math.round(val * 100);
  }

  let note = '';
  if (payload.note !== undefined && payload.note !== null) {
    if (typeof payload.note !== 'string') {
      throw new AppError(400, 'INVALID_NOTE', '备注必须为文本');
    }
    note = payload.note.trim();
    if (note.length > 300) {
      throw new AppError(400, 'INVALID_NOTE', '备注长度不能超过 300 字');
    }
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const vipConfig = getVipConfig(db, config);

  const prevTier = normalizeMemberTier(row.member_tier);
  const prevStartedAt = String(row.member_started_at ?? '');
  const prevExpiresAt = String(row.member_expires_at ?? '');
  const prevExpiresMsRaw = prevExpiresAt ? Date.parse(prevExpiresAt) : Number.NaN;
  const prevExpiresMs = Number.isFinite(prevExpiresMsRaw) ? prevExpiresMsRaw : 0;
  const prevQuotaTotal = Math.max(0, Number(row.member_quota_total ?? 0));
  const prevQuotaUsed = Math.max(0, Number(row.member_quota_used ?? 0));
  const prevMeetupTotal = Math.max(0, Number(row.member_meetup_total ?? 0));
  const prevMeetupUsed = Math.max(0, Number(row.member_meetup_used ?? 0));
  const prevMemberNote = String(row.member_note ?? '');

  let nextTier: MemberTier = prevTier;
  let nextStartedAt = prevStartedAt;
  let nextExpiresAt = prevExpiresAt;
  let nextQuotaTotal = prevQuotaTotal;
  let nextQuotaUsed = prevQuotaUsed;
  let nextMeetupTotal = prevMeetupTotal;
  let nextMeetupUsed = prevMeetupUsed;
  const nextMemberNote = note ? note : prevMemberNote;
  let logDeltaDays = 0;
  let logDeltaQuota = 0;
  let logDeltaMeetup = 0;

  if (action === 'activate' || action === 'upgrade') {
    if (!requestedTier || !PAID_MEMBER_TIERS.has(requestedTier as Exclude<MemberTier, 'free'>)) {
      throw new AppError(
        400,
        'INVALID_MEMBER_TIER',
        '开通或升级会员必须选择有效的 VIP 套餐（vip_quarter / vip_year / vip_exclusive）'
      );
    }
    const paidTier = requestedTier as Exclude<MemberTier, 'free'>;
    const preset = vipConfig.presets[paidTier];
    nextTier = paidTier;
    if (!nextStartedAt) {
      nextStartedAt = nowIso;
    }

    const activeBaseMs = prevExpiresMs > nowMs ? prevExpiresMs : nowMs;
    if (explicitExpiresAt) {
      nextExpiresAt = explicitExpiresAt;
      logDeltaDays = Math.round((Date.parse(nextExpiresAt) - activeBaseMs) / DAY_MS);
    } else if (addDays !== undefined) {
      nextExpiresAt = new Date(activeBaseMs + addDays * DAY_MS).toISOString();
      logDeltaDays = addDays;
    } else {
      const targetMs = Math.max(prevExpiresMs, nowMs + preset.days * DAY_MS);
      nextExpiresAt = new Date(targetMs).toISOString();
      logDeltaDays = Math.max(0, Math.round((targetMs - activeBaseMs) / DAY_MS));
    }

    if (quotaTotal !== undefined) {
      nextQuotaTotal = applyQuotaTarget(quotaTotal, prevQuotaUsed);
    } else if (deltaQuota !== undefined) {
      nextQuotaTotal = Math.max(prevQuotaUsed, prevQuotaTotal + deltaQuota);
    } else {
      nextQuotaTotal = applyQuotaTarget(preset.quotaTotal, prevQuotaUsed);
    }
    logDeltaQuota = nextQuotaTotal - prevQuotaTotal;

    if (meetupTotal !== undefined) {
      nextMeetupTotal = applyQuotaTarget(meetupTotal, prevMeetupUsed);
    } else if (deltaMeetup !== undefined) {
      nextMeetupTotal = Math.max(prevMeetupUsed, prevMeetupTotal + deltaMeetup);
    } else {
      nextMeetupTotal = applyQuotaTarget(preset.meetupTotal, prevMeetupUsed);
    }
    logDeltaMeetup = nextMeetupTotal - prevMeetupTotal;
  } else if (action === 'renew') {
    const candidateTier =
      requestedTier && PAID_MEMBER_TIERS.has(requestedTier as Exclude<MemberTier, 'free'>)
        ? requestedTier
        : prevTier;
    if (!PAID_MEMBER_TIERS.has(candidateTier as Exclude<MemberTier, 'free'>)) {
      throw new AppError(
        400,
        'INVALID_MEMBER_TIER',
        '当前嘉宾尚未开通 VIP，续费请先选择有效的 VIP 套餐等级'
      );
    }
    const paidTier = candidateTier as Exclude<MemberTier, 'free'>;
    nextTier = paidTier;
    if (!nextStartedAt) {
      nextStartedAt = nowIso;
    }

    const baseMs = prevExpiresMs > nowMs ? prevExpiresMs : nowMs;
    if (explicitExpiresAt) {
      nextExpiresAt = explicitExpiresAt;
      logDeltaDays = Math.round((Date.parse(nextExpiresAt) - baseMs) / DAY_MS);
    } else {
      const days = addDays ?? 90;
      nextExpiresAt = new Date(baseMs + days * DAY_MS).toISOString();
      logDeltaDays = days;
    }

    if (deltaQuota !== undefined) {
      nextQuotaTotal = Math.max(prevQuotaUsed, prevQuotaTotal + deltaQuota);
      logDeltaQuota = nextQuotaTotal - prevQuotaTotal;
    } else if (quotaTotal !== undefined) {
      nextQuotaTotal = applyQuotaTarget(quotaTotal, prevQuotaUsed);
      logDeltaQuota = nextQuotaTotal - prevQuotaTotal;
    }

    if (deltaMeetup !== undefined) {
      nextMeetupTotal = Math.max(prevMeetupUsed, prevMeetupTotal + deltaMeetup);
      logDeltaMeetup = nextMeetupTotal - prevMeetupTotal;
    } else if (meetupTotal !== undefined) {
      nextMeetupTotal = applyQuotaTarget(meetupTotal, prevMeetupUsed);
      logDeltaMeetup = nextMeetupTotal - prevMeetupTotal;
    }
  } else if (action === 'adjust_quota') {
    if (
      quotaTotal === undefined &&
      deltaQuota === undefined &&
      meetupTotal === undefined &&
      deltaMeetup === undefined
    ) {
      throw new AppError(400, 'INVALID_QUOTA', '调整套餐额度请至少指定牵线或约见目标次数/变动次数');
    }
    if (quotaTotal !== undefined) {
      nextQuotaTotal = applyQuotaTarget(quotaTotal, prevQuotaUsed);
      logDeltaQuota = nextQuotaTotal - prevQuotaTotal;
    } else if (deltaQuota !== undefined) {
      nextQuotaTotal = Math.max(prevQuotaUsed, prevQuotaTotal + deltaQuota);
      logDeltaQuota = nextQuotaTotal - prevQuotaTotal;
    }
    if (meetupTotal !== undefined) {
      nextMeetupTotal = applyQuotaTarget(meetupTotal, prevMeetupUsed);
      logDeltaMeetup = nextMeetupTotal - prevMeetupTotal;
    } else if (deltaMeetup !== undefined) {
      nextMeetupTotal = Math.max(prevMeetupUsed, prevMeetupTotal + deltaMeetup);
      logDeltaMeetup = nextMeetupTotal - prevMeetupTotal;
    }
  } else if (action === 'consume_quota') {
    if (prevQuotaTotal > 0 && prevQuotaUsed >= prevQuotaTotal) {
      throw new AppError(
        400,
        'QUOTA_EXHAUSTED',
        '该嘉宾套餐牵线次数已用完，请先续费或增加额度'
      );
    }
    nextQuotaUsed = prevQuotaUsed + 1;
    logDeltaQuota = -1;
  } else if (action === 'consume_meetup') {
    if (prevMeetupTotal > 0 && prevMeetupUsed >= prevMeetupTotal) {
      throw new AppError(
        400,
        'MEETUP_QUOTA_EXHAUSTED',
        '该嘉宾套餐线下约见次数已用完，请先续费或增加约见次数'
      );
    }
    nextMeetupUsed = prevMeetupUsed + 1;
    logDeltaMeetup = -1;
  } else if (action === 'cancel') {
    nextTier = 'free';
    nextExpiresAt = '';
    nextQuotaTotal = 0;
    nextQuotaUsed = 0;
    nextMeetupTotal = 0;
    nextMeetupUsed = 0;
    logDeltaQuota = -prevQuotaTotal;
    logDeltaMeetup = -prevMeetupTotal;
  }

  const operatorName = String(currentUser.display_name || currentUser.username || '');
  const roleLabel = currentUser.role === 'admin' ? '管理员' : '红娘';
  const auditParts: string[] = [
    `${roleLabel} ${operatorName} ${ACTION_ZH_LABELS[action]}`,
    `${MEMBER_TIER_LABELS[prevTier]}→${MEMBER_TIER_LABELS[nextTier]}`,
  ];
  if (nextExpiresAt) auditParts.push(`有效期至 ${nextExpiresAt.slice(0, 10)}`);
  if (action === 'consume_quota' || logDeltaQuota !== 0 || quotaTotal !== undefined) {
    auditParts.push(`牵线 ${nextQuotaUsed}/${nextQuotaTotal}`);
  }
  if (action === 'consume_meetup' || logDeltaMeetup !== 0 || meetupTotal !== undefined) {
    auditParts.push(`约见 ${nextMeetupUsed}/${nextMeetupTotal}`);
  }
  if (amountFen > 0) auditParts.push(`实收 ¥${fenToYuan(amountFen).toFixed(2)}`);
  if (note) auditParts.push(`备注：${note}`);
  const auditReason = auditParts.join('；').slice(0, 500);

  const createdLogId = withTransaction(db, () => {
    db.prepare(
      `UPDATE submissions
       SET member_tier = ?,
           member_started_at = ?,
           member_expires_at = ?,
           member_quota_total = ?,
           member_quota_used = ?,
           member_meetup_total = ?,
           member_meetup_used = ?,
           member_note = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      nextTier,
      nextStartedAt,
      nextExpiresAt,
      nextQuotaTotal,
      nextQuotaUsed,
      nextMeetupTotal,
      nextMeetupUsed,
      nextMemberNote,
      nowIso,
      submissionId
    );

    const logRes = db
      .prepare(
        `INSERT INTO membership_logs (
           submission_id, action, prev_tier, next_tier,
           prev_expires_at, next_expires_at,
           delta_days, delta_quota, delta_meetup, amount_fen,
           note, operator_user_id, operator_name, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        submissionId,
        action,
        prevTier,
        nextTier,
        prevExpiresAt,
        nextExpiresAt,
        logDeltaDays,
        logDeltaQuota,
        logDeltaMeetup,
        amountFen,
        note,
        Number(currentUser.id),
        operatorName,
        nowIso
      );

    db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'update_membership', NULL, NULL, ?, ?, ?)`
    ).run(submissionId, Number(currentUser.id), auditReason, nowIso);

    return Number(logRes.lastInsertRowid);
  });

  const logRow = db
    .prepare(`SELECT * FROM membership_logs WHERE id = ?`)
    .get(createdLogId) as unknown as MembershipLogRow;

  const updated = getSubmissionDetailById(db, submissionId, !requireOwnership)!;

  if (action === 'activate' || action === 'renew' || action === 'upgrade') {
    sendMembershipDealWebhook(db, config, {
      submission: {
        id: submissionId,
        fullName: updated.item.fullName,
        guestCode: updated.item.guestCode,
        ownerMatchmakerId: updated.item.ownerMatchmakerId,
      },
      action,
      prevTier,
      nextTier,
      nextExpiresAt,
      deltaDays: logDeltaDays,
      quotaTotal: nextQuotaTotal,
      meetupTotal: nextMeetupTotal,
      operator: currentUser,
      createdAt: nowIso,
    });
  }

  return {
    ok: true,
    submission: updated.item,
    log: mapMembershipLogRow(logRow),
  };
}

export interface MembershipMetrics {
  activeVipCount: number;
  memberExpiringSoonCount: number;
  expiredVipCount: number;
  membershipRevenueAmount: number;
}

export function countMembershipMetrics(
  db: DatabaseSync,
  ownerMatchmakerId?: number,
  nowMs = Date.now()
): MembershipMetrics {
  const nowIso = new Date(nowMs).toISOString();
  const plus7Iso = new Date(nowMs + 7 * DAY_MS).toISOString();
  const scoped = ownerMatchmakerId !== undefined && Number.isInteger(ownerMatchmakerId);

  const subSql = `
    SELECT
      COALESCE(SUM(CASE
        WHEN member_tier != 'free' AND (member_expires_at = '' OR member_expires_at >= ?)
         AND is_paired = 0 AND status != 'invalid' THEN 1 ELSE 0 END), 0) AS active_vip_cnt,
      COALESCE(SUM(CASE
        WHEN member_tier != 'free' AND member_expires_at != ''
         AND member_expires_at >= ? AND member_expires_at <= ?
         AND is_paired = 0 AND status != 'invalid' THEN 1 ELSE 0 END), 0) AS expiring_vip_cnt,
      COALESCE(SUM(CASE
        WHEN member_tier != 'free' AND member_expires_at != ''
         AND member_expires_at < ? AND status != 'invalid' THEN 1 ELSE 0 END), 0) AS expired_vip_cnt
    FROM submissions
    ${scoped ? 'WHERE owner_matchmaker_id = ?' : ''}
  `;

  const subRow = (
    scoped
      ? db.prepare(subSql).get(nowIso, nowIso, plus7Iso, nowIso, ownerMatchmakerId!)
      : db.prepare(subSql).get(nowIso, nowIso, plus7Iso, nowIso)
  ) as {
    active_vip_cnt: number | null;
    expiring_vip_cnt: number | null;
    expired_vip_cnt: number | null;
  };

  const revRow = (
    scoped
      ? db
          .prepare(
            `SELECT COALESCE(SUM(ml.amount_fen), 0) AS revenue_fen
             FROM membership_logs ml
             INNER JOIN submissions s ON s.id = ml.submission_id
             WHERE s.owner_matchmaker_id = ?`
          )
          .get(ownerMatchmakerId!)
      : db.prepare(`SELECT COALESCE(SUM(amount_fen), 0) AS revenue_fen FROM membership_logs`).get()
  ) as { revenue_fen: number | null } | undefined;

  return {
    activeVipCount: Number(subRow?.active_vip_cnt ?? 0),
    memberExpiringSoonCount: Number(subRow?.expiring_vip_cnt ?? 0),
    expiredVipCount: Number(subRow?.expired_vip_cnt ?? 0),
    membershipRevenueAmount: fenToYuan(revRow?.revenue_fen),
  };
}
