import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type {
  CelebrationScrollMode,
  CelebrationSortMode,
  SystemSettings,
  VipConfigResponse,
  WebhookType,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { VALID_WEBHOOK_TYPES, validateWebhookUrl } from '../utils/webhook.js';

export const DEFAULT_ORG_NAME = '非诚勿扰婚恋';
export const LEGACY_DEFAULT_ORG_NAME = '良缘婚恋工作室';

export interface BoardPolicySettings {
  boardRequireVerifiedId: boolean;
  freeDailyBoardPostLimit: number;
  vipDailyBoardPostLimit: number;
  freeDailyBoardReplyLimit: number;
  vipDailyBoardReplyLimit: number;
  freePostReplyCapacity: number;
  vipPostReplyCapacity: number;
}

export function getBoardPolicySettings(db: DatabaseSync): BoardPolicySettings {
  const rows = db
    .prepare(
      `SELECT key, value FROM system_settings
       WHERE key IN (
         'board_require_verified_id',
         'free_daily_board_post_limit',
         'vip_daily_board_post_limit',
         'free_daily_board_reply_limit',
         'vip_daily_board_reply_limit',
         'free_post_reply_capacity',
         'vip_post_reply_capacity'
       )`
    )
    .all() as Array<{ key: string; value: string }>;
  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(String(row.key), String(row.value));
  }
  const parseClamped = (key: string, fallback: number, min: number, max: number): number => {
    const raw = map.get(key);
    if (raw === undefined) return fallback;
    const val = Math.floor(Number(raw));
    return Number.isFinite(val) && val >= min && val <= max ? val : fallback;
  };
  return {
    boardRequireVerifiedId: map.get('board_require_verified_id') !== '0',
    freeDailyBoardPostLimit: parseClamped('free_daily_board_post_limit', 5, 0, 200),
    vipDailyBoardPostLimit: parseClamped('vip_daily_board_post_limit', 40, 0, 500),
    freeDailyBoardReplyLimit: parseClamped('free_daily_board_reply_limit', 30, 0, 500),
    vipDailyBoardReplyLimit: parseClamped('vip_daily_board_reply_limit', 200, 0, 1000),
    freePostReplyCapacity: parseClamped('free_post_reply_capacity', 5, 0, 500),
    vipPostReplyCapacity: parseClamped('vip_post_reply_capacity', 50, 0, 1000),
  };
}

export function seedDefaultSettings(db: DatabaseSync, config: AppConfig): void {
  const now = new Date().toISOString();
  const defaults: Array<[string, string]> = [
    ['org_name', DEFAULT_ORG_NAME],
    ['protection_days', '90'],
    ['disabled_qr_policy', 'fallback_admin'],
    ['max_photos', '5'],
    ['storage_warn_percent', String(config.storageWarnPercent)],
    ['storage_critical_percent', String(config.storageCriticalPercent)],
    ['storage_block_percent', String(config.storageBlockPercent)],
    ['webhook_enabled', '0'],
    ['webhook_type', 'wecom'],
    ['webhook_url', ''],
    ['webhook_notify_collision', '1'],
    ['webhook_notify_profile_request', '1'],
    ['webhook_notify_wechat_copy', '1'],
    ['webhook_notify_board_qa', '1'],
    ['webhook_notify_report', '1'],
    ['webhook_notify_risk_intercept', '1'],
    ['webhook_notify_client_pause', '1'],
    ['webhook_notify_celebration', '1'],
    ['webhook_notify_membership', '1'],
    ['webhook_notify_membership_amount', '0'],
    ['webhook_notify_security_audit', '1'],
    ['daily_reveal_limit', '30'],
    ['daily_digest_enabled', '0'],
    ['daily_digest_hour', '9'],
    ['daily_digest_last_sent_date', ''],
    ['celebration_enabled', '1'],
    ['celebration_limit', '10'],
    ['celebration_mode', 'continuous'],
    ['celebration_sort_mode', 'auto_first'],
    ['vip_require_for_match_request', '1'],
    ['free_match_request_quota', '0'],
    ['vip_require_for_liked_me', '1'],
    ['vip_require_for_viewed_me', '1'],
    ['guest_preview_limit', '6'],
    ['board_require_verified_id', '1'],
    ['free_daily_board_post_limit', '5'],
    ['vip_daily_board_post_limit', '40'],
    ['free_daily_board_reply_limit', '30'],
    ['vip_daily_board_reply_limit', '200'],
    ['free_post_reply_capacity', '5'],
    ['vip_post_reply_capacity', '50'],
    ['vip_quarter_days', '90'],
    ['vip_quarter_quota', '3'],
    ['vip_quarter_meetup', '1'],
    ['vip_year_days', '365'],
    ['vip_year_quota', '12'],
    ['vip_year_meetup', '4'],
    ['vip_exclusive_days', '365'],
    ['vip_exclusive_quota', '0'],
    ['vip_exclusive_meetup', '10'],
    ['board_banned_words', ''],
  ];

  const stmt = db.prepare(
    `INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)`
  );
  for (const [k, v] of defaults) {
    stmt.run(k, v, now);
  }
}

export function getSystemSettings(db: DatabaseSync, config: AppConfig): SystemSettings {
  const rows = db.prepare(`SELECT key, value FROM system_settings`).all() as Array<{
    key: string;
    value: string;
  }>;

  const map = new Map<string, string>();
  for (const row of rows) {
    map.set(String(row.key), String(row.value));
  }

  const parseNum = (key: string, fallback: number): number => {
    const raw = map.get(key);
    if (raw === undefined) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const rawPolicy = map.get('disabled_qr_policy');
  const disabledQrPolicy: 'reject' | 'fallback_admin' =
    rawPolicy === 'reject' ? 'reject' : 'fallback_admin';

  const rawWebhookType = map.get('webhook_type') as WebhookType | undefined;
  const webhookType: WebhookType =
    rawWebhookType && VALID_WEBHOOK_TYPES.has(rawWebhookType) ? rawWebhookType : 'wecom';

  const rawDigestHour = Math.floor(parseNum('daily_digest_hour', 9));
  const dailyDigestHour = rawDigestHour >= 0 && rawDigestHour <= 23 ? rawDigestHour : 9;

  const rawCelebrationLimit = Math.floor(parseNum('celebration_limit', 10));
  const celebrationLimit =
    rawCelebrationLimit >= 1 && rawCelebrationLimit <= 50 ? rawCelebrationLimit : 10;

  const rawCelebrationMode = map.get('celebration_mode');
  const celebrationMode: CelebrationScrollMode =
    rawCelebrationMode === 'step' ? 'step' : 'continuous';

  const rawCelebrationSortMode = map.get('celebration_sort_mode');
  const celebrationSortMode: CelebrationSortMode =
    rawCelebrationSortMode === 'pinned_first' ? 'pinned_first' : 'auto_first';

  const parseIntClamped = (key: string, fallback: number, min: number, max: number): number => {
    const val = Math.floor(parseNum(key, fallback));
    return val >= min && val <= max ? val : fallback;
  };

  return {
    orgName: map.get('org_name') || DEFAULT_ORG_NAME,
    protectionDays: parseNum('protection_days', 90),
    disabledQrPolicy,
    maxPhotos: parseNum('max_photos', 5),
    storageWarnPercent: parseNum('storage_warn_percent', config.storageWarnPercent),
    storageCriticalPercent: parseNum('storage_critical_percent', config.storageCriticalPercent),
    storageBlockPercent: parseNum('storage_block_percent', config.storageBlockPercent),
    webhookEnabled: map.get('webhook_enabled') === '1',
    webhookType,
    webhookUrl: map.get('webhook_url') || '',
    webhookNotifyCollision: map.get('webhook_notify_collision') !== '0',
    webhookNotifyProfileRequest: map.get('webhook_notify_profile_request') !== '0',
    webhookNotifyWechatCopy: map.get('webhook_notify_wechat_copy') !== '0',
    webhookNotifyBoardQa: map.get('webhook_notify_board_qa') !== '0',
    webhookNotifyReport: map.get('webhook_notify_report') !== '0',
    webhookNotifyRiskIntercept: map.get('webhook_notify_risk_intercept') !== '0',
    webhookNotifyClientPause: map.get('webhook_notify_client_pause') !== '0',
    webhookNotifyCelebration: map.get('webhook_notify_celebration') !== '0',
    webhookNotifyMembership: map.get('webhook_notify_membership') !== '0',
    webhookNotifyMembershipAmount: map.get('webhook_notify_membership_amount') === '1',
    webhookNotifySecurityAudit: map.get('webhook_notify_security_audit') !== '0',
    dailyRevealLimit: Math.max(0, Math.floor(parseNum('daily_reveal_limit', 30))),
    dailyDigestEnabled: map.get('daily_digest_enabled') === '1',
    dailyDigestHour,
    celebrationEnabled: map.get('celebration_enabled') !== '0',
    celebrationLimit,
    celebrationMode,
    celebrationSortMode,
    vipRequireForMatchRequest: map.get('vip_require_for_match_request') !== '0',
    freeMatchRequestQuota: parseIntClamped('free_match_request_quota', 0, 0, 99),
    vipRequireForLikedMe: map.get('vip_require_for_liked_me') !== '0',
    vipRequireForViewedMe: map.get('vip_require_for_viewed_me') !== '0',
    guestPreviewLimit: parseIntClamped('guest_preview_limit', 6, 1, 100),
    boardRequireVerifiedId: map.get('board_require_verified_id') !== '0',
    freeDailyBoardPostLimit: parseIntClamped('free_daily_board_post_limit', 5, 0, 200),
    vipDailyBoardPostLimit: parseIntClamped('vip_daily_board_post_limit', 40, 0, 500),
    freeDailyBoardReplyLimit: parseIntClamped('free_daily_board_reply_limit', 30, 0, 500),
    vipDailyBoardReplyLimit: parseIntClamped('vip_daily_board_reply_limit', 200, 0, 1000),
    freePostReplyCapacity: parseIntClamped('free_post_reply_capacity', 5, 0, 500),
    vipPostReplyCapacity: parseIntClamped('vip_post_reply_capacity', 50, 0, 1000),
    vipQuarterDays: parseIntClamped('vip_quarter_days', 90, 1, 3650),
    vipQuarterQuota: parseIntClamped('vip_quarter_quota', 3, 0, 999),
    vipQuarterMeetup: parseIntClamped('vip_quarter_meetup', 1, 0, 999),
    vipYearDays: parseIntClamped('vip_year_days', 365, 1, 3650),
    vipYearQuota: parseIntClamped('vip_year_quota', 12, 0, 999),
    vipYearMeetup: parseIntClamped('vip_year_meetup', 4, 0, 999),
    vipExclusiveDays: parseIntClamped('vip_exclusive_days', 365, 1, 3650),
    vipExclusiveQuota: parseIntClamped('vip_exclusive_quota', 0, 0, 999),
    vipExclusiveMeetup: parseIntClamped('vip_exclusive_meetup', 10, 0, 999),
    boardBannedWords: map.get('board_banned_words') || '',
  };
}

export function getVipConfig(db: DatabaseSync, config: AppConfig): VipConfigResponse {
  const s = getSystemSettings(db, config);
  return {
    vipRequireForMatchRequest: s.vipRequireForMatchRequest,
    freeMatchRequestQuota: s.freeMatchRequestQuota,
    vipRequireForLikedMe: s.vipRequireForLikedMe,
    presets: {
      vip_quarter: {
        tier: 'vip_quarter',
        days: s.vipQuarterDays,
        quotaTotal: s.vipQuarterQuota,
        meetupTotal: s.vipQuarterMeetup,
      },
      vip_year: {
        tier: 'vip_year',
        days: s.vipYearDays,
        quotaTotal: s.vipYearQuota,
        meetupTotal: s.vipYearMeetup,
      },
      vip_exclusive: {
        tier: 'vip_exclusive',
        days: s.vipExclusiveDays,
        quotaTotal: s.vipExclusiveQuota,
        meetupTotal: s.vipExclusiveMeetup,
      },
    },
  };
}

export function updateSystemSettings(
  db: DatabaseSync,
  config: AppConfig,
  input: Partial<SystemSettings>
): SystemSettings {
  const current = getSystemSettings(db, config);

  const orgName =
    input.orgName !== undefined ? String(input.orgName).trim() : current.orgName;
  if (orgName.length < 1 || orgName.length > 50) {
    throw new AppError(400, 'INVALID_SETTINGS', '机构名称长度须在 1~50 字之间');
  }

  const protectionDays =
    input.protectionDays !== undefined ? Number(input.protectionDays) : current.protectionDays;
  if (!Number.isInteger(protectionDays) || protectionDays < 1 || protectionDays > 3650) {
    throw new AppError(400, 'INVALID_SETTINGS', '保护期天数须为 1~3650 之间的整数');
  }

  const disabledQrPolicy =
    input.disabledQrPolicy !== undefined ? input.disabledQrPolicy : current.disabledQrPolicy;
  if (disabledQrPolicy !== 'reject' && disabledQrPolicy !== 'fallback_admin') {
    throw new AppError(400, 'INVALID_SETTINGS', '停用二维码兜底策略仅支持 reject 或 fallback_admin');
  }

  const maxPhotos =
    input.maxPhotos !== undefined ? Number(input.maxPhotos) : current.maxPhotos;
  if (!Number.isInteger(maxPhotos) || maxPhotos < 1 || maxPhotos > 10) {
    throw new AppError(400, 'INVALID_SETTINGS', '最多允许上传照片数须为 1~10 之间的整数');
  }

  const storageWarnPercent =
    input.storageWarnPercent !== undefined
      ? Number(input.storageWarnPercent)
      : current.storageWarnPercent;
  const storageCriticalPercent =
    input.storageCriticalPercent !== undefined
      ? Number(input.storageCriticalPercent)
      : current.storageCriticalPercent;
  const storageBlockPercent =
    input.storageBlockPercent !== undefined
      ? Number(input.storageBlockPercent)
      : current.storageBlockPercent;

  if (
    !Number.isInteger(storageWarnPercent) ||
    !Number.isInteger(storageCriticalPercent) ||
    !Number.isInteger(storageBlockPercent) ||
    storageWarnPercent < 10 ||
    storageBlockPercent > 99 ||
    !(storageWarnPercent < storageCriticalPercent && storageCriticalPercent < storageBlockPercent)
  ) {
    throw new AppError(
      400,
      'INVALID_SETTINGS',
      '磁盘阈值须满足：10 ≤ 警告阈值 < 严重阈值 < 熔断阈值 ≤ 99'
    );
  }

  const webhookEnabled =
    input.webhookEnabled !== undefined ? Boolean(input.webhookEnabled) : current.webhookEnabled;

  const webhookType =
    input.webhookType !== undefined ? input.webhookType : current.webhookType;
  if (!VALID_WEBHOOK_TYPES.has(webhookType)) {
    throw new AppError(
      400,
      'INVALID_SETTINGS',
      'Webhook 类型仅支持 wecom、dingtalk、feishu 或 custom'
    );
  }

  const webhookUrl =
    input.webhookUrl !== undefined ? String(input.webhookUrl).trim() : current.webhookUrl;
  if (webhookEnabled && !webhookUrl) {
    throw new AppError(400, 'INVALID_SETTINGS', '开启 Webhook 通知时必须填写 Webhook 地址');
  }
  if (webhookUrl !== '') {
    validateWebhookUrl(webhookUrl, config.nodeEnv === 'test');
  }

  const webhookNotifyCollision =
    input.webhookNotifyCollision !== undefined
      ? Boolean(input.webhookNotifyCollision)
      : current.webhookNotifyCollision;

  const parseNotifyFlag = (val: boolean | undefined, fallback: boolean | undefined): boolean =>
    val !== undefined ? Boolean(val) : Boolean(fallback);

  const webhookNotifyProfileRequest = parseNotifyFlag(
    input.webhookNotifyProfileRequest,
    current.webhookNotifyProfileRequest
  );
  const webhookNotifyWechatCopy = parseNotifyFlag(
    input.webhookNotifyWechatCopy,
    current.webhookNotifyWechatCopy
  );
  const webhookNotifyBoardQa = parseNotifyFlag(
    input.webhookNotifyBoardQa,
    current.webhookNotifyBoardQa
  );
  const webhookNotifyReport = parseNotifyFlag(
    input.webhookNotifyReport,
    current.webhookNotifyReport
  );
  const webhookNotifyRiskIntercept = parseNotifyFlag(
    input.webhookNotifyRiskIntercept,
    current.webhookNotifyRiskIntercept
  );
  const webhookNotifyClientPause = parseNotifyFlag(
    input.webhookNotifyClientPause,
    current.webhookNotifyClientPause
  );
  const webhookNotifyCelebration = parseNotifyFlag(
    input.webhookNotifyCelebration,
    current.webhookNotifyCelebration
  );
  const webhookNotifyMembership = parseNotifyFlag(
    input.webhookNotifyMembership,
    current.webhookNotifyMembership
  );
  const webhookNotifyMembershipAmount = parseNotifyFlag(
    input.webhookNotifyMembershipAmount,
    current.webhookNotifyMembershipAmount
  );
  const webhookNotifySecurityAudit = parseNotifyFlag(
    input.webhookNotifySecurityAudit,
    current.webhookNotifySecurityAudit
  );

  const dailyRevealLimit =
    input.dailyRevealLimit !== undefined
      ? Number(input.dailyRevealLimit)
      : current.dailyRevealLimit;
  if (!Number.isInteger(dailyRevealLimit) || dailyRevealLimit < 0 || dailyRevealLimit > 5000) {
    throw new AppError(
      400,
      'INVALID_SETTINGS',
      '红娘单日明文查看上限须为 0~5000 之间的整数（0 表示不限制）'
    );
  }

  const dailyDigestEnabled =
    input.dailyDigestEnabled !== undefined
      ? Boolean(input.dailyDigestEnabled)
      : current.dailyDigestEnabled;

  const dailyDigestHour =
    input.dailyDigestHour !== undefined
      ? Number(input.dailyDigestHour)
      : current.dailyDigestHour;
  if (!Number.isInteger(dailyDigestHour) || dailyDigestHour < 0 || dailyDigestHour > 23) {
    throw new AppError(
      400,
      'INVALID_SETTINGS',
      '每日运营早报推送时间须为 0~23 之间的整点小时'
    );
  }

  const celebrationEnabled =
    input.celebrationEnabled !== undefined
      ? Boolean(input.celebrationEnabled)
      : current.celebrationEnabled;

  const celebrationLimit =
    input.celebrationLimit !== undefined
      ? Number(input.celebrationLimit)
      : current.celebrationLimit;
  if (!Number.isInteger(celebrationLimit) || celebrationLimit < 1 || celebrationLimit > 50) {
    throw new AppError(400, 'INVALID_SETTINGS', '喜报展示条数上限须为 1~50 之间的整数');
  }

  const celebrationMode =
    input.celebrationMode !== undefined ? input.celebrationMode : current.celebrationMode;
  if (celebrationMode !== 'continuous' && celebrationMode !== 'step') {
    throw new AppError(400, 'INVALID_SETTINGS', '喜报滚动模式仅支持 continuous 或 step');
  }

  const celebrationSortMode =
    input.celebrationSortMode !== undefined
      ? input.celebrationSortMode
      : current.celebrationSortMode;
  if (celebrationSortMode !== 'auto_first' && celebrationSortMode !== 'pinned_first') {
    throw new AppError(400, 'INVALID_SETTINGS', '喜报排序模式仅支持 auto_first 或 pinned_first');
  }

  const parseSettingInt = (
    raw: unknown,
    fallback: number,
    min: number,
    max: number,
    label: string
  ): number => {
    const val = raw !== undefined ? Number(raw) : fallback;
    if (!Number.isInteger(val) || val < min || val > max) {
      throw new AppError(400, 'INVALID_SETTINGS', `${label}须为 ${min}~${max} 之间的整数`);
    }
    return val;
  };

  const vipRequireForMatchRequest =
    input.vipRequireForMatchRequest !== undefined
      ? Boolean(input.vipRequireForMatchRequest)
      : current.vipRequireForMatchRequest;
  const freeMatchRequestQuota = parseSettingInt(
    input.freeMatchRequestQuota,
    current.freeMatchRequestQuota,
    0,
    99,
    '普通嘉宾免费牵线额度'
  );
  const vipRequireForLikedMe =
    input.vipRequireForLikedMe !== undefined
      ? Boolean(input.vipRequireForLikedMe)
      : current.vipRequireForLikedMe;
  const vipRequireForViewedMe = parseNotifyFlag(
    input.vipRequireForViewedMe,
    current.vipRequireForViewedMe
  );
  const guestPreviewLimit = parseSettingInt(
    input.guestPreviewLimit,
    current.guestPreviewLimit ?? 6,
    1,
    100,
    '游客广场可预览人数'
  );
  const boardRequireVerifiedId = parseNotifyFlag(
    input.boardRequireVerifiedId,
    current.boardRequireVerifiedId
  );
  const freeDailyBoardPostLimit = parseSettingInt(
    input.freeDailyBoardPostLimit,
    current.freeDailyBoardPostLimit ?? 5,
    0,
    200,
    '普通嘉宾每日发帖上限'
  );
  const vipDailyBoardPostLimit = parseSettingInt(
    input.vipDailyBoardPostLimit,
    current.vipDailyBoardPostLimit ?? 40,
    0,
    500,
    'VIP 嘉宾每日发帖上限'
  );
  const freeDailyBoardReplyLimit = parseSettingInt(
    input.freeDailyBoardReplyLimit,
    current.freeDailyBoardReplyLimit ?? 30,
    0,
    500,
    '普通嘉宾每日回复上限'
  );
  const vipDailyBoardReplyLimit = parseSettingInt(
    input.vipDailyBoardReplyLimit,
    current.vipDailyBoardReplyLimit ?? 200,
    0,
    1000,
    'VIP 嘉宾每日回复上限'
  );
  const freePostReplyCapacity = parseSettingInt(
    input.freePostReplyCapacity,
    current.freePostReplyCapacity ?? 5,
    0,
    500,
    '普通嘉宾单帖回复容量上限'
  );
  const vipPostReplyCapacity = parseSettingInt(
    input.vipPostReplyCapacity,
    current.vipPostReplyCapacity ?? 50,
    0,
    1000,
    'VIP 嘉宾单帖回复容量上限'
  );

  const vipQuarterDays = parseSettingInt(
    input.vipQuarterDays,
    current.vipQuarterDays,
    1,
    3650,
    '季度 VIP 默认天数'
  );
  const vipQuarterQuota = parseSettingInt(
    input.vipQuarterQuota,
    current.vipQuarterQuota,
    0,
    999,
    '季度 VIP 默认人工牵线次数'
  );
  const vipQuarterMeetup = parseSettingInt(
    input.vipQuarterMeetup,
    current.vipQuarterMeetup,
    0,
    999,
    '季度 VIP 默认线下约见次数'
  );
  const vipYearDays = parseSettingInt(
    input.vipYearDays,
    current.vipYearDays,
    1,
    3650,
    '年度 VIP 默认天数'
  );
  const vipYearQuota = parseSettingInt(
    input.vipYearQuota,
    current.vipYearQuota,
    0,
    999,
    '年度 VIP 默认人工牵线次数'
  );
  const vipYearMeetup = parseSettingInt(
    input.vipYearMeetup,
    current.vipYearMeetup,
    0,
    999,
    '年度 VIP 默认线下约见次数'
  );
  const vipExclusiveDays = parseSettingInt(
    input.vipExclusiveDays,
    current.vipExclusiveDays,
    1,
    3650,
    '尊享一对一 VIP 默认天数'
  );
  const vipExclusiveQuota = parseSettingInt(
    input.vipExclusiveQuota,
    current.vipExclusiveQuota,
    0,
    999,
    '尊享一对一 VIP 默认人工牵线次数'
  );
  const vipExclusiveMeetup = parseSettingInt(
    input.vipExclusiveMeetup,
    current.vipExclusiveMeetup,
    0,
    999,
    '尊享一对一 VIP 默认线下约见次数'
  );

  let boardBannedWords = current.boardBannedWords ?? '';
  if (input.boardBannedWords !== undefined) {
    if (typeof input.boardBannedWords !== 'string') {
      throw new AppError(400, 'INVALID_SETTINGS', '留言墙敏感词库必须为文本');
    }
    const trimmedWords = input.boardBannedWords.trim();
    if (trimmedWords.length > 4000) {
      throw new AppError(400, 'INVALID_SETTINGS', '留言墙敏感词库长度不能超过 4000 字');
    }
    boardBannedWords = trimmedWords;
  }

  const now = new Date().toISOString();
  const pairs: Array<[string, string]> = [
    ['org_name', orgName],
    ['protection_days', String(protectionDays)],
    ['disabled_qr_policy', disabledQrPolicy],
    ['max_photos', String(maxPhotos)],
    ['storage_warn_percent', String(storageWarnPercent)],
    ['storage_critical_percent', String(storageCriticalPercent)],
    ['storage_block_percent', String(storageBlockPercent)],
    ['webhook_enabled', webhookEnabled ? '1' : '0'],
    ['webhook_type', webhookType],
    ['webhook_url', webhookUrl],
    ['webhook_notify_collision', webhookNotifyCollision ? '1' : '0'],
    ['webhook_notify_profile_request', webhookNotifyProfileRequest ? '1' : '0'],
    ['webhook_notify_wechat_copy', webhookNotifyWechatCopy ? '1' : '0'],
    ['webhook_notify_board_qa', webhookNotifyBoardQa ? '1' : '0'],
    ['webhook_notify_report', webhookNotifyReport ? '1' : '0'],
    ['webhook_notify_risk_intercept', webhookNotifyRiskIntercept ? '1' : '0'],
    ['webhook_notify_client_pause', webhookNotifyClientPause ? '1' : '0'],
    ['webhook_notify_celebration', webhookNotifyCelebration ? '1' : '0'],
    ['webhook_notify_membership', webhookNotifyMembership ? '1' : '0'],
    ['webhook_notify_membership_amount', webhookNotifyMembershipAmount ? '1' : '0'],
    ['webhook_notify_security_audit', webhookNotifySecurityAudit ? '1' : '0'],
    ['daily_reveal_limit', String(dailyRevealLimit)],
    ['daily_digest_enabled', dailyDigestEnabled ? '1' : '0'],
    ['daily_digest_hour', String(dailyDigestHour)],
    ['celebration_enabled', celebrationEnabled ? '1' : '0'],
    ['celebration_limit', String(celebrationLimit)],
    ['celebration_mode', celebrationMode],
    ['celebration_sort_mode', celebrationSortMode],
    ['vip_require_for_match_request', vipRequireForMatchRequest ? '1' : '0'],
    ['free_match_request_quota', String(freeMatchRequestQuota)],
    ['vip_require_for_liked_me', vipRequireForLikedMe ? '1' : '0'],
    ['vip_require_for_viewed_me', vipRequireForViewedMe ? '1' : '0'],
    ['guest_preview_limit', String(guestPreviewLimit)],
    ['board_require_verified_id', boardRequireVerifiedId ? '1' : '0'],
    ['free_daily_board_post_limit', String(freeDailyBoardPostLimit)],
    ['vip_daily_board_post_limit', String(vipDailyBoardPostLimit)],
    ['free_daily_board_reply_limit', String(freeDailyBoardReplyLimit)],
    ['vip_daily_board_reply_limit', String(vipDailyBoardReplyLimit)],
    ['free_post_reply_capacity', String(freePostReplyCapacity)],
    ['vip_post_reply_capacity', String(vipPostReplyCapacity)],
    ['vip_quarter_days', String(vipQuarterDays)],
    ['vip_quarter_quota', String(vipQuarterQuota)],
    ['vip_quarter_meetup', String(vipQuarterMeetup)],
    ['vip_year_days', String(vipYearDays)],
    ['vip_year_quota', String(vipYearQuota)],
    ['vip_year_meetup', String(vipYearMeetup)],
    ['vip_exclusive_days', String(vipExclusiveDays)],
    ['vip_exclusive_quota', String(vipExclusiveQuota)],
    ['vip_exclusive_meetup', String(vipExclusiveMeetup)],
    ['board_banned_words', boardBannedWords],
  ];

  const stmt = db.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );
  for (const [k, v] of pairs) {
    stmt.run(k, v, now);
  }

  return getSystemSettings(db, config);
}
