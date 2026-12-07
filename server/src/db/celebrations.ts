import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import type {
  CelebrationConfig,
  CelebrationScrollMode,
  CelebrationSortMode,
  PublicCelebrationsResponse,
  SubmissionStatus,
  SuccessStoryItem,
  SystemSettings,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import {
  ADMIN_STORY_SELECT_SQL,
  buildCouplePairKey,
  buildDesensitizedGuestLabel,
  buildSoloPairKey,
  closeDuplicateOpenMatchRequestsInTx,
  getAdminCelebrationById,
  getCelebrationConfigFromSettings,
  mapSuccessStoryRow,
  normalizeCelebratedDate,
  normalizeOptionalLabel,
  normalizeSortOrder,
  type DesensitizedGuestInput,
  type SuccessStoryRow,
} from './celebrationHelpers.js';
import { withTransaction } from './index.js';
import { getSystemSettings, updateSystemSettings } from './settings.js';
import { getShanghaiTodayDateString } from './submissions.js';

export {
  buildCouplePairKey,
  buildDesensitizedGuestLabel,
  buildSoloPairKey,
  closeDuplicateOpenMatchRequestsInTx,
  computeStoryPairType,
  countUnifiedSuccessStories,
  getAdminCelebrationById,
  getCelebrationConfigFromSettings,
  mapSuccessStoryRow,
  normalizeCelebratedDate,
  normalizeOptionalLabel,
  parseCelebrationIdParam,
  upsertAutoCelebrationForMatchRequest,
  validateCelebrationMessageInput,
  type SuccessStoryRow,
} from './celebrationHelpers.js';

interface ResolvedGuestRow extends DesensitizedGuestInput {
  id: number;
  status: SubmissionStatus;
  is_paired: number;
  paired_story_id: number | null;
  owner_matchmaker_id: number;
}

export function listPublicCelebrations(
  db: DatabaseSync,
  config: AppConfig
): PublicCelebrationsResponse {
  const settings = getSystemSettings(db, config);
  const celebrationConfig = getCelebrationConfigFromSettings(settings);

  if (!celebrationConfig.enabled) {
    return {
      config: celebrationConfig,
      items: [],
      totalVisible: 0,
    };
  }

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM success_stories WHERE is_visible = 1`)
    .get() as { cnt: number } | undefined;

  const orderBySql =
    celebrationConfig.sortMode === 'auto_first'
      ? `ORDER BY is_pinned DESC, CASE WHEN source = 'auto' THEN 0 ELSE 1 END ASC, celebrated_date DESC, id DESC`
      : `ORDER BY is_pinned DESC, sort_order DESC, celebrated_date DESC, id DESC`;

  const rows = db
    .prepare(
      `SELECT *
       FROM success_stories
       WHERE is_visible = 1
       ${orderBySql}
       LIMIT ?`
    )
    .all(celebrationConfig.limit) as unknown as SuccessStoryRow[];

  return {
    config: celebrationConfig,
    items: rows.map((r) => mapSuccessStoryRow(r, 'public')),
    totalVisible: Number(totalRow?.cnt ?? 0),
  };
}

export function listAdminCelebrations(
  db: DatabaseSync,
  config: AppConfig
): { config: CelebrationConfig; items: SuccessStoryItem[] } {
  const settings = getSystemSettings(db, config);
  const celebrationConfig = getCelebrationConfigFromSettings(settings);

  const rows = db
    .prepare(
      `${ADMIN_STORY_SELECT_SQL}
       ORDER BY ss.is_pinned DESC, ss.sort_order DESC, ss.celebrated_date DESC, ss.id DESC`
    )
    .all() as unknown as SuccessStoryRow[];

  return {
    config: celebrationConfig,
    items: rows.map((r) => mapSuccessStoryRow(r, 'admin')),
  };
}

function resolveGuestByCode(
  db: DatabaseSync,
  rawCode: unknown,
  fieldLabel: string
): ResolvedGuestRow | null {
  if (rawCode === undefined || rawCode === null || rawCode === '') return null;
  if (typeof rawCode !== 'string') {
    throw new AppError(400, 'INVALID_GUEST_CODE', `${fieldLabel}必须为文本`);
  }
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;

  const row = db
    .prepare(
      `SELECT
         id, guest_code, full_name, gender, birth_year,
         guest_nickname, guest_display_mode, guest_honorific,
         status, is_paired, paired_story_id, owner_matchmaker_id
       FROM submissions
       WHERE UPPER(guest_code) = ?
       LIMIT 1`
    )
    .get(code) as unknown as ResolvedGuestRow | undefined;

  if (!row || row.status === 'invalid') {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', `未找到编号为 ${code} 的有效${fieldLabel}档案`);
  }
  return row;
}

export function createManualCelebration(
  db: DatabaseSync,
  payload: Record<string, unknown>,
  operator?: UserRow
): SuccessStoryItem {
  let guestA = resolveGuestByCode(db, payload.guestACode, '嘉宾 A');
  let guestB = resolveGuestByCode(db, payload.guestBCode, '嘉宾 B');

  if (guestA && guestB && Number(guestA.id) === Number(guestB.id)) {
    throw new AppError(400, 'CANNOT_PAIR_SELF', '嘉宾 A 与嘉宾 B 不能是同一位嘉宾');
  }

  // Normalize single-guest reference to guestA so solo pair_key is always uniform
  let swappedSingle = false;
  if (!guestA && guestB) {
    guestA = guestB;
    guestB = null;
    swappedSingle = true;
  }

  const rawGuestALabel = normalizeOptionalLabel(payload.guestALabel, 60, '嘉宾 A 标签');
  const rawGuestBLabel = normalizeOptionalLabel(payload.guestBLabel, 60, '嘉宾 B 标签');

  let guestALabel = rawGuestALabel;
  let guestBLabel = rawGuestBLabel;
  if (swappedSingle) {
    guestALabel = rawGuestBLabel || buildDesensitizedGuestLabel(guestA!);
    guestBLabel = rawGuestALabel || '线下有缘人';
  } else {
    if (guestA && !guestALabel) {
      guestALabel = buildDesensitizedGuestLabel(guestA);
    }
    if (guestB && !guestBLabel) {
      guestBLabel = buildDesensitizedGuestLabel(guestB);
    } else if (guestA && !guestB && !guestBLabel) {
      guestBLabel = '线下有缘人';
    }
  }

  const matchmakerName =
    normalizeOptionalLabel(payload.matchmakerName, 40, '红娘姓名') ||
    (operator ? String(operator.display_name || '') : '');

  let rawMessage = typeof payload.message === 'string' ? payload.message.trim() : '';
  if (!rawMessage && guestA) {
    rawMessage = guestB
      ? `恭喜 ${guestALabel} 与 ${guestBLabel}${matchmakerName ? ` 在 ${matchmakerName} 见证下` : ''}顺利牵手！`
      : `恭喜 ${guestALabel} 与 ${guestBLabel} 顺利牵手脱单！`;
    rawMessage = rawMessage.slice(0, 160);
  }
  if (rawMessage.length < 1 || rawMessage.length > 160) {
    throw new AppError(400, 'INVALID_CELEBRATION_MESSAGE', '喜报文案长度须在 1~160 字之间');
  }

  const celebratedDate = normalizeCelebratedDate(
    payload.celebratedDate,
    getShanghaiTodayDateString()
  );
  const isVisible = payload.isVisible !== undefined ? Boolean(payload.isVisible) : true;
  const isPinned = payload.isPinned !== undefined ? Boolean(payload.isPinned) : false;
  const sortOrder = normalizeSortOrder(payload.sortOrder, 0);
  const markGuestsPaired = payload.markGuestsPaired !== false;
  const nowIso = new Date().toISOString();

  const guestAId = guestA ? Number(guestA.id) : null;
  const guestBId = guestB ? Number(guestB.id) : null;
  const pairKey =
    guestAId !== null && guestBId !== null
      ? buildCouplePairKey(guestAId, guestBId)
      : guestAId !== null
        ? buildSoloPairKey(guestAId)
        : '';

  const storyId = withTransaction(db, () => {
    const existingByKey = pairKey
      ? (db
          .prepare(`SELECT * FROM success_stories WHERE pair_key = ? LIMIT 1`)
          .get(pairKey) as unknown as SuccessStoryRow | undefined)
      : undefined;

    if (markGuestsPaired && guestA) {
      if (
        Number(guestA.is_paired) === 1 &&
        (!existingByKey || Number(guestA.paired_story_id) !== Number(existingByKey.id))
      ) {
        throw new AppError(
          409,
          'ALREADY_PAIRED',
          `嘉宾 ${guestA.guest_code} 已有其他脱单记录，请先解除原脱单状态后再关联`
        );
      }
    }
    if (markGuestsPaired && guestB) {
      if (
        Number(guestB.is_paired) === 1 &&
        (!existingByKey || Number(guestB.paired_story_id) !== Number(existingByKey.id))
      ) {
        throw new AppError(
          409,
          'PARTNER_ALREADY_PAIRED',
          `嘉宾 ${guestB.guest_code} 已有其他脱单记录，请先解除原脱单状态后再关联`
        );
      }
    }

    let id: number;
    if (existingByKey) {
      db.prepare(
        `UPDATE success_stories
         SET message = ?,
             guest_a_label = ?,
             guest_b_label = ?,
             guest_a_submission_id = ?,
             guest_b_submission_id = ?,
             matchmaker_name = ?,
             celebrated_date = ?,
             is_visible = ?,
             is_pinned = ?,
             sort_order = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        rawMessage,
        guestALabel,
        guestBLabel,
        guestAId,
        guestBId,
        matchmakerName,
        celebratedDate,
        isVisible ? 1 : 0,
        isPinned ? 1 : 0,
        sortOrder,
        nowIso,
        Number(existingByKey.id)
      );
      id = Number(existingByKey.id);
    } else {
      const res = db
        .prepare(
          `INSERT INTO success_stories (
             match_request_id, source, message, guest_a_label, guest_b_label,
             guest_a_submission_id, guest_b_submission_id, pair_key,
             matchmaker_name, celebrated_date, is_visible, is_pinned, sort_order,
             created_at, updated_at
           ) VALUES (NULL, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          rawMessage,
          guestALabel,
          guestBLabel,
          guestAId,
          guestBId,
          pairKey,
          matchmakerName,
          celebratedDate,
          isVisible ? 1 : 0,
          isPinned ? 1 : 0,
          sortOrder,
          nowIso,
          nowIso
        );
      id = Number(res.lastInsertRowid);
    }

    if (markGuestsPaired && (guestAId !== null || guestBId !== null)) {
      const linkedIds = [guestAId, guestBId].filter((v): v is number => v !== null);
      const updateSubStmt = db.prepare(
        `UPDATE submissions
         SET is_paired = 1,
             paired_at = CASE WHEN paired_at = '' THEN ? ELSE paired_at END,
             paired_story_id = ?,
             guest_public_visible = 0,
             is_featured = 0,
             updated_at = ?
         WHERE id = ?`
      );
      const insertAuditStmt = db.prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      );

      for (const sid of linkedIds) {
        updateSubStmt.run(nowIso, id, nowIso, sid);
        if (operator) {
          insertAuditStmt.run(
            sid,
            Number(operator.id),
            `管理员 ${operator.display_name} 录入牵手喜报并同步标记「已脱单」撤出大厅`,
            nowIso
          );
        }
      }

      if (guestAId !== null && guestBId !== null && operator) {
        closeDuplicateOpenMatchRequestsInTx(
          db,
          guestAId,
          guestBId,
          operator,
          nowIso,
          undefined,
          '双方已标记牵手脱单，系统已自动关闭进行中的牵线单'
        );
      }
    }

    return id;
  });

  return getAdminCelebrationById(db, storyId)!;
}

export function updateCelebration(
  db: DatabaseSync,
  id: number,
  payload: Record<string, unknown>
): SuccessStoryItem {
  const existing = db
    .prepare(`SELECT * FROM success_stories WHERE id = ?`)
    .get(id) as unknown as SuccessStoryRow | undefined;

  if (!existing) {
    throw new AppError(404, 'CELEBRATION_NOT_FOUND', '未找到指定的喜报条目');
  }

  let message = String(existing.message);
  if (payload.message !== undefined) {
    if (typeof payload.message !== 'string') {
      throw new AppError(400, 'INVALID_CELEBRATION_MESSAGE', '喜报文案必须为文本');
    }
    const trimmed = payload.message.trim();
    if (trimmed.length < 1 || trimmed.length > 160) {
      throw new AppError(400, 'INVALID_CELEBRATION_MESSAGE', '喜报文案长度须在 1~160 字之间');
    }
    message = trimmed;
  }

  const guestALabel =
    payload.guestALabel !== undefined
      ? normalizeOptionalLabel(payload.guestALabel, 60, '嘉宾 A 标签')
      : String(existing.guest_a_label ?? '');

  const guestBLabel =
    payload.guestBLabel !== undefined
      ? normalizeOptionalLabel(payload.guestBLabel, 60, '嘉宾 B 标签')
      : String(existing.guest_b_label ?? '');

  const matchmakerName =
    payload.matchmakerName !== undefined
      ? normalizeOptionalLabel(payload.matchmakerName, 40, '红娘姓名')
      : String(existing.matchmaker_name ?? '');

  const celebratedDate =
    payload.celebratedDate !== undefined
      ? normalizeCelebratedDate(payload.celebratedDate, String(existing.celebrated_date ?? ''))
      : String(existing.celebrated_date ?? '');

  const isVisible =
    payload.isVisible !== undefined ? Boolean(payload.isVisible) : Number(existing.is_visible) === 1;
  const isPinned =
    payload.isPinned !== undefined ? Boolean(payload.isPinned) : Number(existing.is_pinned) === 1;
  const sortOrder =
    payload.sortOrder !== undefined
      ? normalizeSortOrder(payload.sortOrder, Number(existing.sort_order ?? 0))
      : Number(existing.sort_order ?? 0);

  const nowIso = new Date().toISOString();

  db.prepare(
    `UPDATE success_stories
     SET message = ?,
         guest_a_label = ?,
         guest_b_label = ?,
         matchmaker_name = ?,
         celebrated_date = ?,
         is_visible = ?,
         is_pinned = ?,
         sort_order = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    message,
    guestALabel,
    guestBLabel,
    matchmakerName,
    celebratedDate,
    isVisible ? 1 : 0,
    isPinned ? 1 : 0,
    sortOrder,
    nowIso,
    id
  );

  return getAdminCelebrationById(db, id)!;
}

export function deleteCelebration(
  db: DatabaseSync,
  id: number,
  options?: { restoreSingle?: boolean; operator?: UserRow }
): { restoredSubmissionIds: number[] } {
  const existing = db
    .prepare(
      `SELECT id, guest_a_submission_id, guest_b_submission_id
       FROM success_stories
       WHERE id = ?`
    )
    .get(id) as
    | {
        id: number;
        guest_a_submission_id: number | null;
        guest_b_submission_id: number | null;
      }
    | undefined;

  if (!existing) {
    throw new AppError(404, 'CELEBRATION_NOT_FOUND', '未找到指定的喜报条目');
  }

  const restoreSingle = options?.restoreSingle === true;
  const nowIso = new Date().toISOString();

  const restoredSubmissionIds = withTransaction(db, () => {
    const linkedIdSet = new Set<number>();
    if (existing.guest_a_submission_id !== null && existing.guest_a_submission_id !== undefined) {
      linkedIdSet.add(Number(existing.guest_a_submission_id));
    }
    if (existing.guest_b_submission_id !== null && existing.guest_b_submission_id !== undefined) {
      linkedIdSet.add(Number(existing.guest_b_submission_id));
    }
    const pointingRows = db
      .prepare(`SELECT id FROM submissions WHERE paired_story_id = ?`)
      .all(id) as Array<{ id: number }>;
    for (const r of pointingRows) {
      linkedIdSet.add(Number(r.id));
    }

    const restored: number[] = [];
    if (restoreSingle && linkedIdSet.size > 0) {
      const restoreStmt = db.prepare(
        `UPDATE submissions
         SET is_paired = 0, paired_at = '', paired_story_id = NULL, updated_at = ?
         WHERE id = ?`
      );
      const insertAuditStmt = db.prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      );
      for (const sid of linkedIdSet) {
        restoreStmt.run(nowIso, sid);
        restored.push(sid);
        if (options?.operator) {
          insertAuditStmt.run(
            sid,
            Number(options.operator.id),
            `管理员 ${options.operator.display_name} 删除喜报记录并同步恢复单身状态`,
            nowIso
          );
        }
      }
    } else {
      // Clear any dangling paired_story_id pointers without altering is_paired
      db.prepare(`UPDATE submissions SET paired_story_id = NULL WHERE paired_story_id = ?`).run(id);
    }

    db.prepare(`DELETE FROM success_stories WHERE id = ?`).run(id);
    return restored;
  });

  return { restoredSubmissionIds };
}

export function updateCelebrationConfig(
  db: DatabaseSync,
  config: AppConfig,
  payload: Record<string, unknown>
): CelebrationConfig {
  const patch: Partial<SystemSettings> = {};

  if (payload.enabled !== undefined) {
    patch.celebrationEnabled = Boolean(payload.enabled);
  } else if (payload.celebrationEnabled !== undefined) {
    patch.celebrationEnabled = Boolean(payload.celebrationEnabled);
  }

  if (payload.limit !== undefined) {
    patch.celebrationLimit = Number(payload.limit);
  } else if (payload.celebrationLimit !== undefined) {
    patch.celebrationLimit = Number(payload.celebrationLimit);
  }

  if (payload.mode !== undefined) {
    patch.celebrationMode = String(payload.mode) as CelebrationScrollMode;
  } else if (payload.celebrationMode !== undefined) {
    patch.celebrationMode = String(payload.celebrationMode) as CelebrationScrollMode;
  }

  if (payload.sortMode !== undefined) {
    patch.celebrationSortMode = String(payload.sortMode) as CelebrationSortMode;
  } else if (payload.celebrationSortMode !== undefined) {
    patch.celebrationSortMode = String(payload.celebrationSortMode) as CelebrationSortMode;
  }

  const updatedSettings = updateSystemSettings(db, config, patch);
  return getCelebrationConfigFromSettings(updatedSettings);
}
