import type { DatabaseSync } from 'node:sqlite';
import type { ActivityStatusKey, VerifiedBadgeKey } from '../types.js';

export const ALL_VERIFIED_BADGES: readonly VerifiedBadgeKey[] = [
  'real_name',
  'education',
  'housing',
  'car',
  'income',
  'single',
];

export const VALID_VERIFIED_BADGE_SET = new Set<string>(ALL_VERIFIED_BADGES);

export const VERIFIED_BADGE_LABELS: Record<VerifiedBadgeKey, string> = {
  real_name: '实名已核',
  education: '学历已核',
  housing: '房产已核',
  car: '购车已核',
  income: '收入已核',
  single: '单身承诺',
};

export interface ActivityState {
  activityStatus: ActivityStatusKey;
  activityLabel: string;
}

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export function computeActivityState(
  lastActiveAt: string | null | undefined,
  nowMs = Date.now()
): ActivityState {
  const raw = String(lastActiveAt ?? '').trim();
  if (!raw) {
    return { activityStatus: 'inactive', activityLabel: '' };
  }
  const ts = Date.parse(raw);
  if (!Number.isFinite(ts)) {
    return { activityStatus: 'inactive', activityLabel: '' };
  }
  const diffMs = Math.max(0, nowMs - ts);
  if (diffMs <= 30 * MINUTE_MS) {
    return { activityStatus: 'just_now', activityLabel: '刚刚活跃' };
  }
  if (diffMs <= 24 * HOUR_MS) {
    return { activityStatus: 'today', activityLabel: '今日活跃' };
  }
  if (diffMs <= 3 * DAY_MS) {
    return { activityStatus: 'recent_3d', activityLabel: '3天内活跃' };
  }
  if (diffMs <= 7 * DAY_MS) {
    return { activityStatus: 'recent_7d', activityLabel: '近期活跃' };
  }
  return { activityStatus: 'inactive', activityLabel: '' };
}

export function touchClientActivity(db: DatabaseSync, submissionId: number): string {
  const nowIso = new Date().toISOString();
  if (!Number.isInteger(submissionId) || submissionId <= 0) {
    return nowIso;
  }
  try {
    db.prepare(`UPDATE submissions SET last_active_at = ? WHERE id = ?`).run(
      nowIso,
      submissionId
    );
  } catch {
    // non-fatal best-effort heartbeat
  }
  return nowIso;
}

export function parseVerifiedBadges(raw: string | null | undefined): VerifiedBadgeKey[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: VerifiedBadgeKey[] = [];
    for (const item of parsed) {
      const key = String(item ?? '').trim();
      if (VALID_VERIFIED_BADGE_SET.has(key) && !seen.has(key)) {
        seen.add(key);
        out.push(key as VerifiedBadgeKey);
      }
    }
    return out;
  } catch {
    return [];
  }
}
