import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { fenToYuan } from '../db/mappers.js';
import { getSystemSettings } from '../db/settings.js';
import { countDueFollowUps, countExpiringSoonSubmissions } from '../db/submissions.js';
import { countMembershipMetrics } from '../services/membership.js';
import type {
  DailyDigestSummary,
  SystemSettings,
  WebhookType,
} from '../types.js';
import { AppError } from './errors.js';
import { getStorageStatus } from './storage.js';
import {
  SHANGHAI_OFFSET_MS,
  buildDailyDigestWebhookBody,
  buildMatchEventWebhookBody,
  buildSubmissionWebhookBody,
  type DailyDigestSnapshot,
  type DueMatchmakerCount,
  type MatchEventWebhookPayload,
  type SubmissionWebhookPayload,
} from './webhookFormatters.js';

export {
  VALID_WEBHOOK_TYPES,
  buildDailyDigestWebhookBody,
  buildMatchEventWebhookBody,
  buildSubmissionWebhookBody,
  buildTestWebhookBody,
  type DailyDigestSnapshot,
  type DueMatchmakerCount,
  type MatchEventWebhookPayload,
  type SubmissionWebhookPayload,
} from './webhookFormatters.js';

function isBlockedIpv4(host: string, allowTestLoopback: boolean): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;

  if (a === 127) {
    return !allowTestLoopback;
  }
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT / internal cloud
  return false;
}

export function validateWebhookUrl(rawUrl: string, allowTestLoopback = false): URL {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new AppError(400, 'INVALID_WEBHOOK_URL', '请填写 Webhook 接收地址');
  }
  if (trimmed.length > 500) {
    throw new AppError(400, 'INVALID_WEBHOOK_URL', 'Webhook 地址长度不能超过 500 个字符');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError(
      400,
      'INVALID_WEBHOOK_URL',
      'Webhook 地址格式无效，请输入完整的 http:// 或 https:// 地址'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(400, 'INVALID_WEBHOOK_URL', 'Webhook 仅支持 http:// 或 https:// 协议');
  }

  let host = parsed.hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) {
    host = host.slice(1, -1);
  }

  if (!host) {
    throw new AppError(400, 'INVALID_WEBHOOK_URL', 'Webhook 地址缺少有效主机名');
  }

  // Block localhost / local domains
  if (host === 'localhost' || host.endsWith('.localhost')) {
    if (!allowTestLoopback) {
      throw new AppError(400, 'WEBHOOK_SSRF_BLOCKED', '安全限制：禁止向本机或内网地址发送 Webhook');
    }
    return parsed;
  }

  if (host.endsWith('.local') || host.endsWith('.internal')) {
    throw new AppError(400, 'WEBHOOK_SSRF_BLOCKED', '安全限制：禁止向内网域名发送 Webhook');
  }

  // Block IPv6 loopback / unspecified / link-local / ULA / IPv4-mapped private addresses
  if (host.includes(':')) {
    if (host === '::1' || host === '0:0:0:0:0:0:0:1') {
      if (!allowTestLoopback) {
        throw new AppError(
          400,
          'WEBHOOK_SSRF_BLOCKED',
          '安全限制：禁止向本机或内网地址发送 Webhook'
        );
      }
      return parsed;
    }
    if (
      host === '::' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd')
    ) {
      throw new AppError(400, 'WEBHOOK_SSRF_BLOCKED', '安全限制：禁止向本机或内网地址发送 Webhook');
    }
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      // Node normalizes ::ffff:127.0.0.1 to ::ffff:7f00:1 in URL.hostname; block all mapped loopback/private
      if (isBlockedIpv4(mapped, allowTestLoopback)) {
        throw new AppError(
          400,
          'WEBHOOK_SSRF_BLOCKED',
          '安全限制：禁止向本机或内网地址发送 Webhook'
        );
      }
      const hexMatch = mapped.match(/^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
      if (hexMatch) {
        const hi = Number.parseInt(hexMatch[1], 16);
        const lo = Number.parseInt(hexMatch[2], 16);
        const ip = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        if (isBlockedIpv4(ip, allowTestLoopback)) {
          throw new AppError(
            400,
            'WEBHOOK_SSRF_BLOCKED',
            '安全限制：禁止向本机或内网地址发送 Webhook'
          );
        }
      }
    }
  }

  if (isBlockedIpv4(host, allowTestLoopback)) {
    throw new AppError(400, 'WEBHOOK_SSRF_BLOCKED', '安全限制：禁止向本机或内网地址发送 Webhook');
  }

  return parsed;
}

export async function postWebhookJson(
  url: string,
  body: Record<string, unknown>,
  allowTestLoopback = false
): Promise<{ statusCode: number }> {
  const validated = validateWebhookUrl(url, allowTestLoopback);

  let response: Response;
  try {
    response = await fetch(validated.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'User-Agent': 'Hongniang-CRM-Webhook/1.1',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络请求异常';
    throw new AppError(502, 'WEBHOOK_REQUEST_FAILED', `Webhook 请求失败或超时：${msg}`);
  }

  if (!response.ok) {
    throw new AppError(
      502,
      'WEBHOOK_HTTP_ERROR',
      `Webhook 目标返回异常状态码 HTTP ${response.status}`,
      { statusCode: response.status }
    );
  }

  // DingTalk / WeCom / Feishu return HTTP 200 even on business errors (e.g. wrong format, IP whitelist, keyword mismatch)
  let rawText = '';
  try {
    rawText = (await response.text()).trim();
  } catch {
    rawText = '';
  }

  if (rawText.startsWith('{')) {
    try {
      const json = JSON.parse(rawText) as Record<string, unknown>;
      if (typeof json.errcode === 'number' && json.errcode !== 0) {
        const errmsg = typeof json.errmsg === 'string' ? json.errmsg : '未知错误';
        throw new AppError(
          502,
          'WEBHOOK_PROVIDER_ERROR',
          `机器人拒收消息（errcode=${json.errcode}）：${errmsg}`,
          { statusCode: response.status, errcode: json.errcode, errmsg }
        );
      }
      if (typeof json.StatusCode === 'number' && json.StatusCode !== 0) {
        const msg = typeof json.StatusMessage === 'string' ? json.StatusMessage : '未知错误';
        throw new AppError(
          502,
          'WEBHOOK_PROVIDER_ERROR',
          `飞书机器人拒收消息（StatusCode=${json.StatusCode}）：${msg}`,
          { statusCode: response.status, providerCode: json.StatusCode, providerMessage: msg }
        );
      }
      if (typeof json.code === 'number' && json.code !== 0) {
        const msg = typeof json.msg === 'string' ? json.msg : '未知错误';
        throw new AppError(
          502,
          'WEBHOOK_PROVIDER_ERROR',
          `机器人拒收消息（code=${json.code}）：${msg}`,
          { statusCode: response.status, providerCode: json.code, providerMessage: msg }
        );
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
      // Ignore non-JSON response bodies for custom webhooks
    }
  }

  return { statusCode: response.status };
}

export async function sendNewSubmissionWebhook(
  opts: {
    webhookType: WebhookType;
    webhookUrl: string;
    allowTestLoopback?: boolean;
  },
  payload: SubmissionWebhookPayload
): Promise<void> {
  const body = buildSubmissionWebhookBody(opts.webhookType, payload);
  await postWebhookJson(opts.webhookUrl, body, Boolean(opts.allowTestLoopback));
}

export async function sendMatchEventWebhook(
  opts: {
    webhookType: WebhookType;
    webhookUrl: string;
    allowTestLoopback?: boolean;
  },
  payload: MatchEventWebhookPayload
): Promise<void> {
  const body = buildMatchEventWebhookBody(opts.webhookType, payload);
  await postWebhookJson(opts.webhookUrl, body, Boolean(opts.allowTestLoopback));
}

// ============================================================================
// V1.2 Daily Operational Digest Webhook & Scheduler
// ============================================================================

export interface DigestLogger {
  info?: (obj: Record<string, unknown>, msg?: string) => void;
  warn?: (obj: Record<string, unknown>, msg?: string) => void;
}

export interface DailyDigestScheduleResult {
  triggered: boolean;
  reason?: 'disabled' | 'before_hour' | 'already_sent' | 'in_flight' | 'retry_throttled' | 'send_failed';
  statusCode?: number;
  summary?: DailyDigestSummary;
  error?: string;
}

function getShanghaiDateParts(nowMs = Date.now()): {
  dateStr: string;
  hour: number;
  yesterdayStartIso: string;
  yesterdayEndIso: string;
} {
  const sh = new Date(nowMs + SHANGHAI_OFFSET_MS);
  const year = sh.getUTCFullYear();
  const month = sh.getUTCMonth();
  const day = sh.getUTCDate();
  const hour = sh.getUTCHours();

  const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  const todayStartUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - SHANGHAI_OFFSET_MS;
  const yesterdayStartUtcMs = todayStartUtcMs - 24 * 60 * 60 * 1000;
  const yesterdayEndUtcMs = todayStartUtcMs - 1;

  return {
    dateStr,
    hour,
    yesterdayStartIso: new Date(yesterdayStartUtcMs).toISOString(),
    yesterdayEndIso: new Date(yesterdayEndUtcMs).toISOString(),
  };
}

export function buildDailyDigestSnapshot(
  db: DatabaseSync,
  config: AppConfig,
  settings: SystemSettings,
  nowMs = Date.now()
): DailyDigestSnapshot {
  const { dateStr, yesterdayStartIso, yesterdayEndIso } = getShanghaiDateParts(nowMs);

  const yesterdayRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total_cnt,
         COALESCE(SUM(CASE WHEN is_collision = 1 THEN 1 ELSE 0 END), 0) AS collision_cnt
       FROM submissions
       WHERE created_at >= ? AND created_at <= ?`
    )
    .get(yesterdayStartIso, yesterdayEndIso) as
    | { total_cnt: number; collision_cnt: number | null }
    | undefined;

  const dueFollowUpCount = countDueFollowUps(db, undefined, nowMs);
  const expiringSoonCount = countExpiringSoonSubmissions(db, undefined, 7, nowMs);
  const memberMetrics = countMembershipMetrics(db, undefined, nowMs);

  const topDueRows = db
    .prepare(
      `SELECT
         u.display_name,
         COUNT(s.id) AS cnt
       FROM submissions s
       INNER JOIN users u ON u.id = s.owner_matchmaker_id
       WHERE s.next_follow_up_at != ''
         AND s.next_follow_up_at <= ?
         AND s.status NOT IN ('settled', 'invalid')
       GROUP BY s.owner_matchmaker_id, u.display_name
       ORDER BY cnt DESC, u.id ASC
       LIMIT 5`
    )
    .all(dateStr) as Array<{ display_name: string; cnt: number }>;

  const topDueMatchmakers: DueMatchmakerCount[] = topDueRows.map((r) => ({
    displayName: String(r.display_name),
    count: Number(r.cnt ?? 0),
  }));

  const pendingRow = db
    .prepare(
      `SELECT COALESCE(SUM(commission_amount_fen), 0) AS pending_fen
       FROM submissions
       WHERE status NOT IN ('settled', 'invalid')`
    )
    .get() as { pending_fen: number | null } | undefined;

  const storage = getStorageStatus(db, config, settings, false);

  const summary: DailyDigestSummary = {
    dateLabel: dateStr,
    yesterdayNewCount: Number(yesterdayRow?.total_cnt ?? 0),
    yesterdayCollisionCount: Number(yesterdayRow?.collision_cnt ?? 0),
    dueFollowUpCount,
    pendingCommissionAmount: fenToYuan(pendingRow?.pending_fen),
    storageUsagePercent: storage.usagePercent,
    storageLevel: storage.level,
    expiringSoonCount,
    memberExpiringSoonCount: memberMetrics.memberExpiringSoonCount,
  };

  return {
    summary,
    topDueMatchmakers,
  };
}

export async function sendDailyDigestWebhook(
  opts: {
    webhookType: WebhookType;
    webhookUrl: string;
    orgName: string;
    adminUrl: string;
    allowTestLoopback?: boolean;
  },
  summary: DailyDigestSummary,
  topDueMatchmakers: DueMatchmakerCount[]
): Promise<{ statusCode: number }> {
  const body = buildDailyDigestWebhookBody(
    opts.webhookType,
    opts.orgName,
    opts.adminUrl,
    summary,
    topDueMatchmakers
  );
  return postWebhookJson(opts.webhookUrl, body, Boolean(opts.allowTestLoopback));
}

interface DigestRunState {
  inFlight: boolean;
  lastFailedDateHour: string;
}

const digestRunStates = new WeakMap<DatabaseSync, DigestRunState>();

function getDigestRunState(db: DatabaseSync): DigestRunState {
  let state = digestRunStates.get(db);
  if (!state) {
    state = { inFlight: false, lastFailedDateHour: '' };
    digestRunStates.set(db, state);
  }
  return state;
}

export async function maybeRunScheduledDailyDigest(
  db: DatabaseSync,
  config: AppConfig,
  logger?: DigestLogger,
  nowMs = Date.now()
): Promise<DailyDigestScheduleResult> {
  const settings = getSystemSettings(db, config);
  if (!settings.webhookEnabled || !settings.webhookUrl || !settings.dailyDigestEnabled) {
    return { triggered: false, reason: 'disabled' };
  }

  const { dateStr: todayShanghai, hour } = getShanghaiDateParts(nowMs);
  if (hour < settings.dailyDigestHour) {
    return { triggered: false, reason: 'before_hour' };
  }

  const lastRow = db
    .prepare(`SELECT value FROM system_settings WHERE key = 'daily_digest_last_sent_date'`)
    .get() as { value?: string } | undefined;
  const lastSentDate = String(lastRow?.value ?? '').trim();
  if (lastSentDate === todayShanghai) {
    return { triggered: false, reason: 'already_sent' };
  }

  const state = getDigestRunState(db);
  if (state.inFlight) {
    return { triggered: false, reason: 'in_flight' };
  }

  const dateHourKey = `${todayShanghai}-${hour}`;
  if (state.lastFailedDateHour === dateHourKey) {
    return { triggered: false, reason: 'retry_throttled' };
  }

  state.inFlight = true;
  try {
    const { summary, topDueMatchmakers } = buildDailyDigestSnapshot(db, config, settings, nowMs);
    const { statusCode } = await sendDailyDigestWebhook(
      {
        webhookType: settings.webhookType,
        webhookUrl: settings.webhookUrl,
        orgName: settings.orgName,
        adminUrl: `${config.publicBaseUrl}/admin/dashboard`,
        allowTestLoopback: config.nodeEnv === 'test',
      },
      summary,
      topDueMatchmakers
    );

    const nowIso = new Date(nowMs).toISOString();
    db.prepare(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES ('daily_digest_last_sent_date', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(todayShanghai, nowIso);

    state.lastFailedDateHour = '';
    logger?.info?.({ date: todayShanghai, statusCode, summary }, 'Scheduled daily digest sent');

    return {
      triggered: true,
      statusCode,
      summary,
    };
  } catch (err) {
    state.lastFailedDateHour = dateHourKey;
    const errMsg = err instanceof Error ? err.message : String(err);
    logger?.warn?.(
      { date: todayShanghai, hour, err: errMsg },
      'Scheduled daily digest delivery failed; will retry next hour'
    );
    return {
      triggered: false,
      reason: 'send_failed',
      error: errMsg,
    };
  } finally {
    state.inFlight = false;
  }
}
