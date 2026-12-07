import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { withTransaction } from '../db/index.js';
import { getSystemSettings } from '../db/settings.js';
import { getSubmissionDetailById } from '../db/submissions.js';
import {
  loadShowcasePhotosMap,
  loadViewerLikeContext,
  mapPublicGuestCard,
} from '../routes/client/helpers.js';
import type {
  BlockedGuestItem,
  BlurredViewerPreview,
  ProfileViewerItem,
  ProfileViewsResponse,
  SubmissionItem,
  SubmissionRow,
  UserRow,
  VerifiedBadgeKey,
} from '../types.js';
import {
  computeActivityState,
  parseVerifiedBadges,
  touchClientActivity,
  VALID_VERIFIED_BADGE_SET,
  VERIFIED_BADGE_LABELS,
} from '../utils/activityBadges.js';
import { AppError } from '../utils/errors.js';
import { buildPublicDisplayTitle } from '../utils/soul.js';
import { computeMembershipState } from './membershipState.js';

export { computeActivityState, parseVerifiedBadges, touchClientActivity };

export function getMutuallyBlockedIds(db: DatabaseSync, submissionId: number): Set<number> {
  const rows = db
    .prepare(
      `SELECT blocked_submission_id AS other_id
       FROM user_blocks
       WHERE blocker_submission_id = ?
       UNION
       SELECT blocker_submission_id AS other_id
       FROM user_blocks
       WHERE blocked_submission_id = ?`
    )
    .all(submissionId, submissionId) as Array<{ other_id: number }>;

  return new Set(rows.map((r) => Number(r.other_id)));
}

export function isMutuallyBlocked(db: DatabaseSync, aId: number, bId: number): boolean {
  if (aId === bId) return false;
  const row = db
    .prepare(
      `SELECT 1 FROM user_blocks
       WHERE (blocker_submission_id = ? AND blocked_submission_id = ?)
          OR (blocker_submission_id = ? AND blocked_submission_id = ?)
       LIMIT 1`
    )
    .get(aId, bId, bId, aId);
  return Boolean(row);
}

export function toggleUserBlock(
  db: DatabaseSync,
  viewer: SubmissionRow,
  targetGuestCodeRaw: string
): { ok: true; blocked: boolean } {
  const viewerId = Number(viewer.id);
  const guestCode = (targetGuestCodeRaw || '').trim().toUpperCase();
  if (!guestCode) {
    throw new AppError(400, 'INVALID_GUEST_CODE', '无效的嘉宾编号');
  }

  const target = db
    .prepare(`SELECT id, status FROM submissions WHERE UPPER(guest_code) = ? LIMIT 1`)
    .get(guestCode) as { id: number; status: string } | undefined;

  if (!target || target.status === 'invalid') {
    throw new AppError(404, 'GUEST_NOT_FOUND', '未找到该嘉宾');
  }

  const targetId = Number(target.id);
  if (targetId === viewerId) {
    throw new AppError(400, 'CANNOT_BLOCK_SELF', '不能屏蔽自己');
  }

  const nowIso = new Date().toISOString();
  const blocked = withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT id FROM user_blocks
         WHERE blocker_submission_id = ? AND blocked_submission_id = ?
         LIMIT 1`
      )
      .get(viewerId, targetId) as { id: number } | undefined;

    if (existing) {
      db.prepare(`DELETE FROM user_blocks WHERE id = ?`).run(Number(existing.id));
      return false;
    }

    db.prepare(
      `INSERT INTO user_blocks (blocker_submission_id, blocked_submission_id, created_at)
       VALUES (?, ?, ?)`
    ).run(viewerId, targetId, nowIso);
    return true;
  });

  return { ok: true, blocked };
}

export function listBlockedGuests(
  db: DatabaseSync,
  viewerSubmissionId: number
): { items: BlockedGuestItem[] } {
  const rows = db
    .prepare(
      `SELECT
         ub.created_at AS blocked_at,
         s.guest_code,
         s.full_name,
         s.gender,
         s.birth_year,
         s.age,
         s.city,
         s.guest_nickname,
         s.guest_display_mode,
         s.guest_honorific
       FROM user_blocks ub
       INNER JOIN submissions s ON s.id = ub.blocked_submission_id
       WHERE ub.blocker_submission_id = ?
         AND s.status != 'invalid'
       ORDER BY ub.created_at DESC, ub.id DESC`
    )
    .all(viewerSubmissionId) as Array<{
    blocked_at: string;
    guest_code: string;
    full_name: string;
    gender: 'male' | 'female';
    birth_year: number | null;
    age: number | null;
    city: string;
    guest_nickname: string;
    guest_display_mode: 'surname' | 'nickname';
    guest_honorific: string;
  }>;

  const items: BlockedGuestItem[] = rows.map((r) => ({
    guestCode: String(r.guest_code ?? ''),
    displayTitle: buildPublicDisplayTitle({
      full_name: String(r.full_name ?? ''),
      gender: r.gender,
      birth_year: r.birth_year,
      guest_nickname: String(r.guest_nickname ?? ''),
      guest_display_mode: r.guest_display_mode === 'nickname' ? 'nickname' : 'surname',
      guest_honorific: String(r.guest_honorific ?? ''),
    }),
    gender: r.gender,
    age: r.age !== null && r.age !== undefined ? Number(r.age) : null,
    city: String(r.city ?? ''),
    blockedAt: String(r.blocked_at),
  }));

  return { items };
}

export function recordProfileView(
  db: DatabaseSync,
  viewerSubmissionId: number,
  targetSubmissionId: number
): void {
  if (
    !Number.isInteger(viewerSubmissionId) ||
    !Number.isInteger(targetSubmissionId) ||
    viewerSubmissionId <= 0 ||
    targetSubmissionId <= 0 ||
    viewerSubmissionId === targetSubmissionId
  ) {
    return;
  }
  const nowIso = new Date().toISOString();
  try {
    db.prepare(
      `INSERT INTO profile_views (viewer_submission_id, target_submission_id, view_count, last_viewed_at)
       VALUES (?, ?, 1, ?)
       ON CONFLICT(viewer_submission_id, target_submission_id) DO UPDATE SET
         view_count = profile_views.view_count + 1,
         last_viewed_at = excluded.last_viewed_at`
    ).run(viewerSubmissionId, targetSubmissionId, nowIso);
  } catch {
    // non-fatal visitor tracking
  }
}

export function getClientProfileViews(
  db: DatabaseSync,
  config: AppConfig,
  viewer: SubmissionRow
): ProfileViewsResponse {
  const viewerId = Number(viewer.id);

  const whereSql = `
    WHERE pv.target_submission_id = ?
      AND s.status != 'invalid'
      AND s.is_paired = 0
      AND s.guest_public_visible = 1
      AND NOT EXISTS (
        SELECT 1 FROM user_blocks ub
        WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = s.id)
           OR (ub.blocker_submission_id = s.id AND ub.blocked_submission_id = ?)
      )
  `;

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM profile_views pv
       INNER JOIN submissions s ON s.id = pv.viewer_submission_id
       ${whereSql}`
    )
    .get(viewerId, viewerId, viewerId) as { cnt: number } | undefined;
  const totalViewers = Number(countRow?.cnt ?? 0);

  const rows = db
    .prepare(
      `SELECT s.*, pv.view_count AS pv_view_count, pv.last_viewed_at AS pv_last_viewed_at
       FROM profile_views pv
       INNER JOIN submissions s ON s.id = pv.viewer_submission_id
       ${whereSql}
       ORDER BY pv.last_viewed_at DESC, pv.id DESC
       LIMIT 30`
    )
    .all(viewerId, viewerId, viewerId) as unknown as Array<
    SubmissionRow & { pv_view_count: number; pv_last_viewed_at: string }
  >;

  const settings = getSystemSettings(db, config);
  const membership = computeMembershipState(viewer);
  const locked = (settings.vipRequireForViewedMe ?? true) && !membership.isActiveVip;

  if (locked) {
    const blurredPreviews: BlurredViewerPreview[] = rows.slice(0, 6).map((r) => {
      const birthYear =
        r.birth_year !== null && r.birth_year !== undefined ? Number(r.birth_year) : null;
      return {
        hintGender: r.gender,
        hintAgeGroup: birthYear ? `${String(birthYear).slice(2, 3)}0后` : '优质嘉宾',
        hintCity: String(r.city ?? '').trim() || '同城',
        viewedAt: String(r.pv_last_viewed_at),
      };
    });
    return {
      viewers: [],
      totalViewers,
      locked: true,
      blurredPreviews,
    };
  }

  const viewerCtx = loadViewerLikeContext(db, viewer);
  const photoMap = loadShowcasePhotosMap(
    db,
    rows.map((r) => Number(r.id))
  );

  const viewers: ProfileViewerItem[] = rows.map((r) => ({
    guest: mapPublicGuestCard(r, photoMap.get(Number(r.id)) ?? [], viewerCtx),
    viewedAt: String(r.pv_last_viewed_at),
    viewCount: Number(r.pv_view_count ?? 1),
  }));

  return {
    viewers,
    totalViewers,
    locked: false,
    blurredPreviews: [],
  };
}

export function updateSubmissionVerifiedBadges(
  db: DatabaseSync,
  submissionId: number,
  operator: UserRow,
  body: Record<string, unknown>,
  restrictToOwner: boolean
): { ok: true; verifiedBadges: VerifiedBadgeKey[]; item: SubmissionItem } {
  const existing = db
    .prepare(`SELECT id, owner_matchmaker_id FROM submissions WHERE id = ? LIMIT 1`)
    .get(submissionId) as { id: number; owner_matchmaker_id: number } | undefined;

  if (!existing) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户档案');
  }

  if (restrictToOwner && Number(existing.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '仅可修改归属于您本人的客户核验金标');
  }

  if (!Array.isArray(body.verifiedBadges)) {
    throw new AppError(400, 'INVALID_VERIFIED_BADGES', '核验金标参数必须为数组');
  }

  const seen = new Set<string>();
  const verifiedBadges: VerifiedBadgeKey[] = [];
  for (const rawItem of body.verifiedBadges) {
    const key = String(rawItem ?? '').trim();
    if (VALID_VERIFIED_BADGE_SET.has(key) && !seen.has(key)) {
      seen.add(key);
      verifiedBadges.push(key as VerifiedBadgeKey);
    }
  }

  const nowIso = new Date().toISOString();
  const labelsText = verifiedBadges.map((k) => VERIFIED_BADGE_LABELS[k]).join('、');
  const reason = labelsText ? `更新人工多维核验金标：${labelsText}` : '更新人工多维核验金标（清空）';

  withTransaction(db, () => {
    db.prepare(
      `UPDATE submissions
       SET verified_badges_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(JSON.stringify(verifiedBadges), nowIso, submissionId);

    db.prepare(
      `INSERT INTO ownership_logs (
         submission_id, action, from_matchmaker_id, to_matchmaker_id,
         operator_user_id, reason, created_at
       ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
    ).run(submissionId, Number(operator.id), reason, nowIso);
  });

  const detail = getSubmissionDetailById(db, submissionId, true);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户档案');
  }

  return {
    ok: true,
    verifiedBadges,
    item: detail.item,
  };
}
