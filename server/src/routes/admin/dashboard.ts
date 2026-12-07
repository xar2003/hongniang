import fs from 'node:fs';
import path from 'node:path';
import type { SQLInputValue } from 'node:sqlite';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { AppContext } from '../../context.js';
import { countUnifiedSuccessStories } from '../../db/celebrations.js';
import { fenToYuan } from '../../db/mappers.js';
import { countPendingMatchRequests } from '../../db/matchRequests.js';
import { countPendingProfileRequests } from '../../db/profileRequests.js';
import { getSystemSettings } from '../../db/settings.js';
import {
  countDueFollowUps,
  countExpiringSoonSubmissions,
  normalizeDateEnd,
  normalizeDateStart,
} from '../../db/submissions.js';
import { countMembershipMetrics } from '../../services/membership.js';
import { countPendingContentReports } from '../../services/reports.js';
import type {
  AdminBackupsResponse,
  AdminDashboardResponse,
  BackupFileInfo,
  FunnelStageItem,
  MatchmakerStat,
} from '../../types.js';
import { getStorageStatus } from '../../utils/storage.js';

export function getCurrentMonthRange(): {
  startIso: string;
  endIso: string;
  monthPrefix: string;
} {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const monthPrefix = `${year}-${month}`;
  const startIso = `${monthPrefix}-01T00:00:00.000Z`;
  const endOfMonth = new Date(Date.UTC(year, now.getUTCMonth() + 1, 0, 23, 59, 59, 999));
  return { startIso, endIso: endOfMonth.toISOString(), monthPrefix };
}

export function registerAdminDashboardRoutes(
  app: FastifyInstance,
  ctx: AppContext,
  requireAdmin: preHandlerHookHandler
): void {
  // 1. Dashboard summary + matchmaker stats + storage status
  app.get('/api/admin/dashboard', { preHandler: [requireAdmin] }, async (request) => {
    const query = (request.query ?? {}) as Record<string, string | undefined>;
    const currentMonth = getCurrentMonthRange();

    const dateFromIso = query.dateFrom?.trim()
      ? normalizeDateStart(query.dateFrom)
      : !query.dateTo?.trim()
        ? currentMonth.startIso
        : undefined;
    const dateToIso = query.dateTo?.trim()
      ? normalizeDateEnd(query.dateTo)
      : !query.dateFrom?.trim()
        ? currentMonth.endIso
        : undefined;

    const whereParts: string[] = [];
    const params: SQLInputValue[] = [];
    if (dateFromIso) {
      whereParts.push('created_at >= ?');
      params.push(dateFromIso);
    }
    if (dateToIso) {
      whereParts.push('created_at <= ?');
      params.push(dateToIso);
    }
    const periodWhere = whereParts.length > 0 ? `WHERE ${whereParts.join(' AND ')}` : '';

    const totalAllRow = ctx.db
      .prepare(`SELECT COUNT(*) AS cnt FROM submissions`)
      .get() as { cnt: number };

    const periodAgg = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS period_submissions,
           SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN status = 'settled' THEN 1 ELSE 0 END) AS settled_count,
           SUM(CASE WHEN is_collision = 1 THEN 1 ELSE 0 END) AS collision_count,
           COALESCE(SUM(CASE WHEN status != 'invalid' THEN deal_amount_fen ELSE 0 END), 0) AS total_deal_fen,
           COALESCE(SUM(CASE WHEN status != 'invalid' THEN commission_amount_fen ELSE 0 END), 0) AS total_commission_fen,
           COALESCE(SUM(CASE WHEN status = 'settled' THEN commission_amount_fen ELSE 0 END), 0) AS settled_commission_fen,
           COALESCE(SUM(CASE WHEN status != 'settled' AND status != 'invalid' THEN commission_amount_fen ELSE 0 END), 0) AS pending_commission_fen
         FROM submissions
         ${periodWhere}`
      )
      .get(...params) as {
      period_submissions: number;
      verified_count: number | null;
      deal_count: number | null;
      settled_count: number | null;
      collision_count: number | null;
      total_deal_fen: number | null;
      total_commission_fen: number | null;
      settled_commission_fen: number | null;
      pending_commission_fen: number | null;
    };

    const mmCountRow = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS total_mm,
           SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_mm
         FROM users
         WHERE role = 'matchmaker'`
      )
      .get() as { total_mm: number; active_mm: number | null };

    const joinConds: string[] = ['s.owner_matchmaker_id = u.id'];
    const statParams: SQLInputValue[] = [];
    if (dateFromIso) {
      joinConds.push('s.created_at >= ?');
      statParams.push(dateFromIso);
    }
    if (dateToIso) {
      joinConds.push('s.created_at <= ?');
      statParams.push(dateToIso);
    }

    const statRows = ctx.db
      .prepare(
        `SELECT
           u.id AS matchmaker_id,
           u.display_name,
           u.username,
           u.role,
           u.is_active,
           COUNT(s.id) AS total_count,
           SUM(CASE WHEN s.status = 'verified' THEN 1 ELSE 0 END) AS verified_count,
           SUM(CASE WHEN s.status = 'matched' THEN 1 ELSE 0 END) AS matched_count,
           SUM(CASE WHEN s.status = 'deal' THEN 1 ELSE 0 END) AS deal_count,
           SUM(CASE WHEN s.status = 'settled' THEN 1 ELSE 0 END) AS settled_count,
           SUM(CASE WHEN s.status = 'invalid' THEN 1 ELSE 0 END) AS invalid_count,
           SUM(CASE WHEN s.is_collision = 1 THEN 1 ELSE 0 END) AS collision_count,
           SUM(CASE WHEN s.is_paired = 1 AND s.status != 'invalid' THEN 1 ELSE 0 END) AS paired_count,
           (SELECT COUNT(*) FROM match_requests mr WHERE mr.handler_matchmaker_id = u.id AND mr.is_deleted = 0) AS match_request_count,
           COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND s.status != 'invalid' THEN s.deal_amount_fen ELSE 0 END), 0) AS deal_amount_fen,
           COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND s.status != 'invalid' THEN s.commission_amount_fen ELSE 0 END), 0) AS total_commission_fen,
           COALESCE(SUM(CASE WHEN s.status = 'settled' THEN s.commission_amount_fen ELSE 0 END), 0) AS settled_commission_fen,
           COALESCE(SUM(CASE WHEN s.id IS NOT NULL AND s.status != 'settled' AND s.status != 'invalid' THEN s.commission_amount_fen ELSE 0 END), 0) AS pending_commission_fen
         FROM users u
         LEFT JOIN submissions s ON ${joinConds.join(' AND ')}
         GROUP BY u.id
         HAVING u.role = 'matchmaker' OR COUNT(s.id) > 0
         ORDER BY (COALESCE(SUM(CASE WHEN s.status IN ('deal','settled') THEN 1 ELSE 0 END), 0)) DESC,
                  COUNT(s.id) DESC,
                  u.id ASC`
      )
      .all(...statParams) as Array<{
      matchmaker_id: number;
      display_name: string;
      username: string;
      role: string;
      is_active: number;
      total_count: number;
      verified_count: number | null;
      matched_count: number | null;
      deal_count: number | null;
      settled_count: number | null;
      invalid_count: number | null;
      collision_count: number | null;
      paired_count: number | null;
      match_request_count: number | null;
      deal_amount_fen: number | null;
      total_commission_fen: number | null;
      settled_commission_fen: number | null;
      pending_commission_fen: number | null;
    }>;

    const matchmakerStats: MatchmakerStat[] = statRows.map((r) => {
      const totalCount = Number(r.total_count ?? 0);
      const pairedCount = Number(r.paired_count ?? 0);
      const pairRate =
        totalCount > 0 ? Math.round((pairedCount / totalCount) * 1000) / 10 : 0;
      return {
        matchmakerId: Number(r.matchmaker_id),
        displayName: String(r.display_name),
        username: String(r.username),
        isActive: Number(r.is_active) === 1,
        totalCount,
        verifiedCount: Number(r.verified_count ?? 0),
        matchedCount: Number(r.matched_count ?? 0),
        dealCount: Number(r.deal_count ?? 0),
        settledCount: Number(r.settled_count ?? 0),
        invalidCount: Number(r.invalid_count ?? 0),
        collisionCount: Number(r.collision_count ?? 0),
        dealAmount: fenToYuan(r.deal_amount_fen),
        totalCommission: fenToYuan(r.total_commission_fen),
        settledCommission: fenToYuan(r.settled_commission_fen),
        pendingCommission: fenToYuan(r.pending_commission_fen),
        matchRequestCount: Number(r.match_request_count ?? 0),
        pairedCount,
        pairRate,
      };
    });

    const settings = getSystemSettings(ctx.db, ctx.config);
    const storage = getStorageStatus(ctx.db, ctx.config, settings, false);
    const dueFollowUpCount = countDueFollowUps(ctx.db);
    const pendingMatchRequestCount = countPendingMatchRequests(ctx.db);
    const pairedCoupleCount = countUnifiedSuccessStories(ctx.db);
    const expiringSoonCount = countExpiringSoonSubmissions(ctx.db, undefined, 7);
    const pendingProfileRequestCount = countPendingProfileRequests(ctx.db);
    const pendingReportCount = countPendingContentReports(ctx.db);
    const memberMetrics = countMembershipMetrics(ctx.db);

    // V3.0: 7-stage global conversion funnel across non-invalid submissions
    const funnelSubRow = ctx.db
      .prepare(
        `SELECT
           COUNT(*) AS total_cnt,
           COALESCE(SUM(CASE WHEN status IN ('verified','matched','deal','settled') THEN 1 ELSE 0 END), 0) AS verified_cnt,
           COALESCE(SUM(CASE WHEN guest_public_visible = 1 OR is_paired = 1 THEN 1 ELSE 0 END), 0) AS public_cnt,
           COALESCE(SUM(CASE WHEN is_paired = 1 THEN 1 ELSE 0 END), 0) AS paired_cnt,
           COALESCE(SUM(CASE WHEN status IN ('deal','settled') THEN 1 ELSE 0 END), 0) AS deal_cnt
         FROM submissions
         WHERE status != 'invalid'`
      )
      .get() as {
      total_cnt: number;
      verified_cnt: number | null;
      public_cnt: number | null;
      paired_cnt: number | null;
      deal_cnt: number | null;
    };

    const funnelMatchedRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM (
           SELECT mr.from_submission_id AS sid
           FROM match_requests mr
           INNER JOIN submissions s ON s.id = mr.from_submission_id AND s.status != 'invalid'
           WHERE mr.is_deleted = 0
           UNION
           SELECT mr.to_submission_id AS sid
           FROM match_requests mr
           INNER JOIN submissions s ON s.id = mr.to_submission_id AND s.status != 'invalid'
           WHERE mr.is_deleted = 0
         )`
      )
      .get() as { cnt: number };

    const funnelMeetupRow = ctx.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM (
           SELECT mr.from_submission_id AS sid
           FROM match_requests mr
           INNER JOIN submissions s ON s.id = mr.from_submission_id AND s.status != 'invalid'
           WHERE mr.status IN ('meetup', 'completed')
           UNION
           SELECT mr.to_submission_id AS sid
           FROM match_requests mr
           INNER JOIN submissions s ON s.id = mr.to_submission_id AND s.status != 'invalid'
           WHERE mr.status IN ('meetup', 'completed')
         )`
      )
      .get() as { cnt: number };

    const rawFunnel: Array<{ key: string; label: string; count: number }> = [
      { key: 'total', label: '建档总数', count: Number(funnelSubRow?.total_cnt ?? 0) },
      { key: 'verified', label: '有效核实', count: Number(funnelSubRow?.verified_cnt ?? 0) },
      { key: 'public', label: '上墙公开', count: Number(funnelSubRow?.public_cnt ?? 0) },
      { key: 'matched', label: '参与牵线', count: Number(funnelMatchedRow?.cnt ?? 0) },
      { key: 'meetup', label: '安排约见', count: Number(funnelMeetupRow?.cnt ?? 0) },
      { key: 'paired', label: '牵手脱单', count: Number(funnelSubRow?.paired_cnt ?? 0) },
      { key: 'deal', label: '签约成交', count: Number(funnelSubRow?.deal_cnt ?? 0) },
    ];

    const funnelTotal = rawFunnel[0].count;
    const funnel: FunnelStageItem[] = rawFunnel.map((stage, idx) => {
      const prevCount = idx === 0 ? funnelTotal : rawFunnel[idx - 1].count;
      const rateFromPrev =
        idx === 0
          ? funnelTotal > 0
            ? 100
            : 0
          : prevCount > 0
            ? Math.round((stage.count / prevCount) * 1000) / 10
            : 0;
      const rateFromTotal =
        funnelTotal > 0 ? Math.round((stage.count / funnelTotal) * 1000) / 10 : 0;
      return {
        ...stage,
        rateFromPrev,
        rateFromTotal,
      };
    });

    const response: AdminDashboardResponse = {
      summary: {
        totalSubmissions: Number(totalAllRow?.cnt ?? 0),
        periodSubmissions: Number(periodAgg?.period_submissions ?? 0),
        verifiedCount: Number(periodAgg?.verified_count ?? 0),
        dealCount: Number(periodAgg?.deal_count ?? 0),
        settledCount: Number(periodAgg?.settled_count ?? 0),
        collisionCount: Number(periodAgg?.collision_count ?? 0),
        activeMatchmakers: Number(mmCountRow?.active_mm ?? 0),
        totalMatchmakers: Number(mmCountRow?.total_mm ?? 0),
        totalDealAmount: fenToYuan(periodAgg?.total_deal_fen),
        totalCommissionAmount: fenToYuan(periodAgg?.total_commission_fen),
        settledCommissionAmount: fenToYuan(periodAgg?.settled_commission_fen),
        pendingCommissionAmount: fenToYuan(periodAgg?.pending_commission_fen),
        dueFollowUpCount,
        pendingMatchRequestCount,
        pairedCoupleCount,
        expiringSoonCount,
        pendingProfileRequestCount,
        pendingReportCount,
        activeVipCount: memberMetrics.activeVipCount,
        memberExpiringSoonCount: memberMetrics.memberExpiringSoonCount,
        expiredVipCount: memberMetrics.expiredVipCount,
        membershipRevenueAmount: memberMetrics.membershipRevenueAmount,
      },
      matchmakerStats,
      funnel,
      storage,
    };

    return response;
  });

  // V3.0: Database backup directory inspector
  app.get('/api/admin/backups', { preHandler: [requireAdmin] }, async () => {
    const backupDir =
      (process.env.BACKUP_DIR || '').trim() ||
      path.resolve(path.dirname(ctx.config.dbPath), '../backups');

    if (!fs.existsSync(backupDir)) {
      const empty: AdminBackupsResponse = { backupDir, items: [], totalBytes: 0 };
      return empty;
    }

    const entries = fs.readdirSync(backupDir, { withFileTypes: true });
    const items: BackupFileInfo[] = [];
    let totalBytes = 0;

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const lower = entry.name.toLowerCase();
      if (!lower.endsWith('.db.gz') && !lower.endsWith('.db')) continue;
      try {
        const stat = fs.statSync(path.join(backupDir, entry.name));
        items.push({
          filename: entry.name,
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
        totalBytes += stat.size;
      } catch {
        // skip unreadable file
      }
    }

    items.sort(
      (a, b) =>
        b.modifiedAt.localeCompare(a.modifiedAt) || b.filename.localeCompare(a.filename)
    );

    const res: AdminBackupsResponse = {
      backupDir,
      items,
      totalBytes,
    };
    return res;
  });
}
