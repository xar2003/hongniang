import type { DatabaseSync } from 'node:sqlite';
import { withTransaction } from '../db/index.js';
import type { MemberTier, SystemSettings, UserRow } from '../types.js';

interface ActiveVipRow {
  id: number;
  member_tier: string;
  member_expires_at: string;
  member_quota_total: number;
  member_quota_used: number;
  member_meetup_total: number;
  member_meetup_used: number;
}

const SYNCABLE_TIERS: Array<{
  tier: Exclude<MemberTier, 'free'>;
  quotaKey: 'vipQuarterQuota' | 'vipYearQuota' | 'vipExclusiveQuota';
  meetupKey: 'vipQuarterMeetup' | 'vipYearMeetup' | 'vipExclusiveMeetup';
}> = [
  { tier: 'vip_quarter', quotaKey: 'vipQuarterQuota', meetupKey: 'vipQuarterMeetup' },
  { tier: 'vip_year', quotaKey: 'vipYearQuota', meetupKey: 'vipYearMeetup' },
  { tier: 'vip_exclusive', quotaKey: 'vipExclusiveQuota', meetupKey: 'vipExclusiveMeetup' },
];

/**
 * Syncs per-tier match-request and offline-meetup quotas from SystemSettings
 * onto all currently active VIP members of each matching tier.
 * Preserves used counts and expiry dates; never shrinks below already-used counts
 * (0 denotes unlimited). Records an audit row in membership_logs for each updated member.
 */
export function syncActiveVipTierQuotas(
  db: DatabaseSync,
  settings: SystemSettings,
  operator: UserRow
): number {
  const nowIso = new Date().toISOString();
  const operatorId = Number(operator.id);
  const operatorName = String(operator.display_name || operator.username || '总管理员');

  return withTransaction(db, () => {
    let syncedCount = 0;

    for (const cfg of SYNCABLE_TIERS) {
      const targetQuota = Math.max(0, Math.floor(Number(settings[cfg.quotaKey] ?? 0)));
      const targetMeetup = Math.max(0, Math.floor(Number(settings[cfg.meetupKey] ?? 0)));

      const rows = db
        .prepare(
          `SELECT id, member_tier, member_expires_at,
                  member_quota_total, member_quota_used,
                  member_meetup_total, member_meetup_used
           FROM submissions
           WHERE member_tier = ?
             AND status != 'invalid'
             AND (COALESCE(member_expires_at, '') = '' OR member_expires_at > ?)`
        )
        .all(cfg.tier, nowIso) as unknown as ActiveVipRow[];

      for (const r of rows) {
        const prevQuota = Number(r.member_quota_total ?? 0);
        const usedQuota = Number(r.member_quota_used ?? 0);
        const prevMeetup = Number(r.member_meetup_total ?? 0);
        const usedMeetup = Number(r.member_meetup_used ?? 0);

        const nextQuota = targetQuota === 0 ? 0 : Math.max(usedQuota, targetQuota);
        const nextMeetup = targetMeetup === 0 ? 0 : Math.max(usedMeetup, targetMeetup);

        if (nextQuota === prevQuota && nextMeetup === prevMeetup) {
          continue;
        }

        db.prepare(
          `UPDATE submissions
           SET member_quota_total = ?,
               member_meetup_total = ?,
               updated_at = ?
           WHERE id = ?`
        ).run(nextQuota, nextMeetup, nowIso, Number(r.id));

        db.prepare(
          `INSERT INTO membership_logs (
             submission_id, action, prev_tier, next_tier,
             prev_expires_at, next_expires_at,
             delta_days, delta_quota, delta_meetup, amount_fen,
             note, operator_user_id, operator_name, created_at
           ) VALUES (?, 'adjust_quota', ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?)`
        ).run(
          Number(r.id),
          cfg.tier,
          cfg.tier,
          String(r.member_expires_at ?? ''),
          String(r.member_expires_at ?? ''),
          nextQuota - prevQuota,
          nextMeetup - prevMeetup,
          '总管理员批量同步三档 VIP 模板配额',
          operatorId,
          operatorName,
          nowIso
        );

        syncedCount += 1;
      }
    }

    return syncedCount;
  });
}
