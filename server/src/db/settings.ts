import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type { SystemSettings, WebhookType } from '../types.js';
import { AppError } from '../utils/errors.js';
import { VALID_WEBHOOK_TYPES, validateWebhookUrl } from '../utils/webhook.js';

export const DEFAULT_ORG_NAME = '非诚勿扰婚恋';
export const LEGACY_DEFAULT_ORG_NAME = '良缘婚恋工作室';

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
    ['daily_reveal_limit', '30'],
    ['daily_digest_enabled', '0'],
    ['daily_digest_hour', '9'],
    ['daily_digest_last_sent_date', ''],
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
    dailyRevealLimit: Math.max(0, Math.floor(parseNum('daily_reveal_limit', 30))),
    dailyDigestEnabled: map.get('daily_digest_enabled') === '1',
    dailyDigestHour,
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
    ['daily_reveal_limit', String(dailyRevealLimit)],
    ['daily_digest_enabled', dailyDigestEnabled ? '1' : '0'],
    ['daily_digest_hour', String(dailyDigestHour)],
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
