import type { DatabaseSync } from 'node:sqlite';
import type { AppContext } from '../context.js';
import type {
  MarkPairedResponse,
  SubmissionRow,
  UnpairResponse,
  UserRow,
} from '../types.js';
import { AppError } from '../utils/errors.js';
import { sendCelebrationPairedWebhook } from '../utils/webhookOps.js';
import {
  buildCouplePairKey,
  buildDesensitizedGuestLabel,
  buildSoloPairKey,
  closeDuplicateOpenMatchRequestsInTx,
  getAdminCelebrationById,
  normalizeCelebratedDate,
  normalizeOptionalLabel,
  type SuccessStoryRow,
  validateCelebrationMessageInput,
} from './celebrations.js';
import { withTransaction } from './index.js';
import { getShanghaiTodayDateString, getSubmissionDetailById } from './submissions.js';

/**
 * Creates or reuses a quiet internal solo archive story (is_visible = 0) when a submission
 * is marked paired directly via profileEdit without specifying a partner.
 * Safe to call inside an active transaction.
 */
export function upsertQuietSoloArchiveInTx(
  db: DatabaseSync,
  subRow: SubmissionRow,
  operator: UserRow,
  nowIso: string
): number {
  const subId = Number(subRow.id);
  const pairKey = buildSoloPairKey(subId);

  const existing = db
    .prepare(`SELECT id FROM success_stories WHERE pair_key = ? LIMIT 1`)
    .get(pairKey) as { id: number } | undefined;

  if (existing) {
    return Number(existing.id);
  }

  const labelA = buildDesensitizedGuestLabel(subRow);
  const labelB = '线下有缘人';
  const handlerName = String(operator.display_name || operator.username || '专属红娘');
  const message = `恭喜 ${labelA} 顺利牵手脱单！`.slice(0, 160);
  const celebratedDate = getShanghaiTodayDateString();

  const res = db
    .prepare(
      `INSERT INTO success_stories (
         match_request_id, source, message, guest_a_label, guest_b_label,
         guest_a_submission_id, guest_b_submission_id, pair_key,
         matchmaker_name, celebrated_date, is_visible, is_pinned, sort_order,
         created_at, updated_at
       ) VALUES (NULL, 'manual', ?, ?, ?, ?, NULL, ?, ?, ?, 0, 0, 0, ?, ?)`
    )
    .run(message, labelA, labelB, subId, pairKey, handlerName, celebratedDate, nowIso, nowIso);

  return Number(res.lastInsertRowid);
}

/**
 * Unpairs a submission (and optionally its linked couple partner) and deletes the unified
 * success_stories row inside an active transaction.
 * Never sets guest_public_visible = 1 automatically.
 */
export function unpairSubmissionInTx(
  db: DatabaseSync,
  subId: number,
  operator: UserRow,
  nowIso: string,
  options?: { syncPartner?: boolean; skipSelfAuditLog?: boolean }
): { restoredSubmissionIds: number[]; deletedStoryId: number | null } {
  const syncPartner = options?.syncPartner !== false;

  const sub = db
    .prepare(`SELECT id, paired_story_id, is_paired FROM submissions WHERE id = ?`)
    .get(subId) as
    | { id: number; paired_story_id: number | null; is_paired: number }
    | undefined;

  if (!sub) {
    return { restoredSubmissionIds: [], deletedStoryId: null };
  }

  let story:
    | {
        id: number;
        guest_a_submission_id: number | null;
        guest_b_submission_id: number | null;
      }
    | undefined;

  if (sub.paired_story_id !== null && sub.paired_story_id !== undefined) {
    story = db
      .prepare(
        `SELECT id, guest_a_submission_id, guest_b_submission_id
         FROM success_stories
         WHERE id = ?`
      )
      .get(Number(sub.paired_story_id)) as typeof story;
  }

  if (!story) {
    story = db
      .prepare(
        `SELECT id, guest_a_submission_id, guest_b_submission_id
         FROM success_stories
         WHERE guest_a_submission_id = ? OR guest_b_submission_id = ?
         ORDER BY id DESC
         LIMIT 1`
      )
      .get(subId, subId) as typeof story;
  }

  const affectedIds = new Set<number>([subId]);

  if (story && syncPartner) {
    if (story.guest_a_submission_id !== null && story.guest_a_submission_id !== undefined) {
      affectedIds.add(Number(story.guest_a_submission_id));
    }
    if (story.guest_b_submission_id !== null && story.guest_b_submission_id !== undefined) {
      affectedIds.add(Number(story.guest_b_submission_id));
    }
    const alsoPointing = db
      .prepare(`SELECT id FROM submissions WHERE paired_story_id = ?`)
      .all(Number(story.id)) as Array<{ id: number }>;
    for (const r of alsoPointing) {
      affectedIds.add(Number(r.id));
    }
  }

  const resetSubStmt = db.prepare(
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

  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';
  const reason = `${roleLabel} ${operator.display_name} 解除脱单状态，恢复单身档案（未自动上架大厅）`;

  for (const sid of affectedIds) {
    resetSubStmt.run(nowIso, sid);
    if (options?.skipSelfAuditLog && sid === subId) {
      continue;
    }
    insertAuditStmt.run(sid, Number(operator.id), reason, nowIso);
  }

  let deletedStoryId: number | null = null;
  if (story) {
    const storyId = Number(story.id);
    if (!syncPartner) {
      // Clear any dangling paired_story_id on the un-synced partner before deleting the story
      db.prepare(`UPDATE submissions SET paired_story_id = NULL WHERE paired_story_id = ?`).run(
        storyId
      );
    }
    db.prepare(`DELETE FROM success_stories WHERE id = ?`).run(storyId);
    deletedStoryId = storyId;
  }

  return {
    restoredSubmissionIds: Array.from(affectedIds),
    deletedStoryId,
  };
}

export function markSubmissionPaired(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  payload: Record<string, unknown>,
  requireOwnership: boolean
): MarkPairedResponse {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail || detail.row.status === 'invalid') {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到有效的客户记录（或已作废）');
  }
  if (requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权操作其他红娘名下的客户档案');
  }

  const rawMode =
    payload.partnerMode === undefined || payload.partnerMode === null || payload.partnerMode === ''
      ? 'external'
      : String(payload.partnerMode).trim();
  if (rawMode !== 'internal' && rawMode !== 'external') {
    throw new AppError(400, 'INVALID_PARTNER_MODE', '配对模式仅支持 internal 或 external');
  }

  const celebratedDate = normalizeCelebratedDate(
    payload.celebratedDate,
    getShanghaiTodayDateString()
  );
  const publishToBanner =
    payload.publishToBanner !== undefined ? Boolean(payload.publishToBanner) : true;
  const customMessage = validateCelebrationMessageInput(payload.message) ?? '';

  const nowIso = new Date().toISOString();
  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';
  const handlerName = String(operator.display_name || operator.username || '专属红娘');

  if (rawMode === 'internal') {
    const rawPartnerCode =
      typeof payload.partnerGuestCode === 'string'
        ? payload.partnerGuestCode.trim().toUpperCase()
        : '';
    if (!rawPartnerCode) {
      throw new AppError(400, 'INVALID_GUEST_CODE', '站内牵手配对必须指定配对嘉宾编号');
    }

    const partnerRow = ctx.db
      .prepare(`SELECT * FROM submissions WHERE UPPER(guest_code) = ? LIMIT 1`)
      .get(rawPartnerCode) as unknown as SubmissionRow | undefined;

    if (!partnerRow || partnerRow.status === 'invalid') {
      throw new AppError(
        404,
        'PARTNER_NOT_FOUND',
        `未找到编号为 ${rawPartnerCode} 的有效配对嘉宾档案`
      );
    }

    const partnerId = Number(partnerRow.id);
    if (partnerId === subId) {
      throw new AppError(400, 'CANNOT_PAIR_SELF', '不能将嘉宾与自己配对');
    }

    const pairKey = buildCouplePairKey(subId, partnerId);

    const storyId = withTransaction(ctx.db, () => {
      const freshSub = ctx.db
        .prepare(`SELECT * FROM submissions WHERE id = ?`)
        .get(subId) as unknown as SubmissionRow;
      const freshPartner = ctx.db
        .prepare(`SELECT * FROM submissions WHERE id = ?`)
        .get(partnerId) as unknown as SubmissionRow;

      const existingStory = ctx.db
        .prepare(`SELECT * FROM success_stories WHERE pair_key = ? LIMIT 1`)
        .get(pairKey) as unknown as SuccessStoryRow | undefined;

      if (
        Number(freshSub.is_paired ?? 0) === 1 &&
        (!existingStory || Number(freshSub.paired_story_id) !== Number(existingStory.id))
      ) {
        throw new AppError(
          409,
          'ALREADY_PAIRED',
          '当前嘉宾已有其他脱单记录，请先解除原脱单状态后再重新配对'
        );
      }

      if (
        Number(freshPartner.is_paired ?? 0) === 1 &&
        (!existingStory || Number(freshPartner.paired_story_id) !== Number(existingStory.id))
      ) {
        throw new AppError(
          409,
          'PARTNER_ALREADY_PAIRED',
          '该配对嘉宾已处于脱单状态，请先核实或解除原脱单记录'
        );
      }

      const labelA = buildDesensitizedGuestLabel(freshSub);
      const labelB = buildDesensitizedGuestLabel(freshPartner);
      const defaultMsg = `恭喜 ${labelA} 与 ${labelB} 在 ${handlerName} 见证下顺利牵手！`;

      let id: number;
      if (existingStory) {
        const nextMessage = customMessage ? customMessage.slice(0, 160) : String(existingStory.message);
        const hasBothIds =
          existingStory.guest_a_submission_id !== null &&
          existingStory.guest_b_submission_id !== null;
        const nextGuestAId = hasBothIds ? Number(existingStory.guest_a_submission_id) : subId;
        const nextGuestBId = hasBothIds ? Number(existingStory.guest_b_submission_id) : partnerId;
        const nextLabelA = hasBothIds ? String(existingStory.guest_a_label || labelA) : labelA;
        const nextLabelB = hasBothIds ? String(existingStory.guest_b_label || labelB) : labelB;

        ctx.db
          .prepare(
            `UPDATE success_stories
             SET message = ?,
                 guest_a_label = ?,
                 guest_b_label = ?,
                 guest_a_submission_id = ?,
                 guest_b_submission_id = ?,
                 celebrated_date = ?,
                 is_visible = ?,
                 updated_at = ?
             WHERE id = ?`
          )
          .run(
            nextMessage,
            nextLabelA,
            nextLabelB,
            nextGuestAId,
            nextGuestBId,
            celebratedDate,
            publishToBanner ? 1 : 0,
            nowIso,
            Number(existingStory.id)
          );
        id = Number(existingStory.id);
      } else {
        const finalMsg = (customMessage || defaultMsg).slice(0, 160);
        const ins = ctx.db
          .prepare(
            `INSERT INTO success_stories (
               match_request_id, source, message, guest_a_label, guest_b_label,
               guest_a_submission_id, guest_b_submission_id, pair_key,
               matchmaker_name, celebrated_date, is_visible, is_pinned, sort_order,
               created_at, updated_at
             ) VALUES (NULL, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`
          )
          .run(
            finalMsg,
            labelA,
            labelB,
            subId,
            partnerId,
            pairKey,
            handlerName,
            celebratedDate,
            publishToBanner ? 1 : 0,
            nowIso,
            nowIso
          );
        id = Number(ins.lastInsertRowid);
      }

      ctx.db
        .prepare(
          `UPDATE submissions
           SET is_paired = 1,
               paired_at = CASE WHEN paired_at = '' THEN ? ELSE paired_at END,
               paired_story_id = ?,
               guest_public_visible = 0,
               is_featured = 0,
               updated_at = ?
           WHERE id IN (?, ?)`
        )
        .run(nowIso, id, nowIso, subId, partnerId);

      closeDuplicateOpenMatchRequestsInTx(
        ctx.db,
        subId,
        partnerId,
        operator,
        nowIso,
        undefined,
        '双方已标记牵手脱单，系统已自动关闭进行中的牵线单'
      );

      const insertAudit = ctx.db.prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      );
      const reason = `${roleLabel} ${operator.display_name} 手动登记站内牵手脱单（${freshSub.guest_code} × ${freshPartner.guest_code}），同步撤出交友圈大厅`;
      insertAudit.run(subId, Number(operator.id), reason, nowIso);
      insertAudit.run(partnerId, Number(operator.id), reason, nowIso);

      return id;
    });

    const story = getAdminCelebrationById(ctx.db, storyId)!;
    const submission = getSubmissionDetailById(ctx.db, subId, !requireOwnership)!.item;
    const partnerSubmission = getSubmissionDetailById(ctx.db, partnerId, !requireOwnership)!.item;

    sendCelebrationPairedWebhook(ctx.db, ctx.config, {
      storyMessage: story.message,
      guestA: {
        fullName: submission.fullName,
        guestCode: submission.guestCode,
        ownerMatchmakerId: submission.ownerMatchmakerId,
      },
      guestB: {
        fullName: partnerSubmission.fullName,
        guestCode: partnerSubmission.guestCode,
        ownerMatchmakerId: partnerSubmission.ownerMatchmakerId,
      },
      operator,
      createdAt: nowIso,
    });

    return {
      ok: true,
      story,
      submission,
      partnerSubmission,
    };
  }

  // partnerMode === 'external'
  const partnerLabel =
    normalizeOptionalLabel(payload.partnerLabel, 60, '配对对象称呼') || '线下有缘人';
  const pairKey = buildSoloPairKey(subId);

  const storyId = withTransaction(ctx.db, () => {
    const freshSub = ctx.db
      .prepare(`SELECT * FROM submissions WHERE id = ?`)
      .get(subId) as unknown as SubmissionRow;

    if (Number(freshSub.is_paired ?? 0) === 1 && freshSub.paired_story_id) {
      const linked = ctx.db
        .prepare(
          `SELECT id, guest_a_submission_id, guest_b_submission_id
           FROM success_stories
           WHERE id = ?`
        )
        .get(Number(freshSub.paired_story_id)) as
        | { id: number; guest_a_submission_id: number | null; guest_b_submission_id: number | null }
        | undefined;
      if (linked && linked.guest_b_submission_id !== null) {
        throw new AppError(
          409,
          'ALREADY_PAIRED',
          '当前嘉宾已有站内配对脱单记录，请先解除原脱单状态后再操作'
        );
      }
    }

    const existingSolo = ctx.db
      .prepare(`SELECT * FROM success_stories WHERE pair_key = ? LIMIT 1`)
      .get(pairKey) as unknown as SuccessStoryRow | undefined;

    const labelA = buildDesensitizedGuestLabel(freshSub);
    const defaultMsg = `恭喜 ${labelA} 与 ${partnerLabel} 顺利牵手脱单！`;
    const finalMsg = (customMessage || defaultMsg).slice(0, 160);

    let id: number;
    if (existingSolo) {
      ctx.db
        .prepare(
          `UPDATE success_stories
           SET message = ?,
               guest_a_label = ?,
               guest_b_label = ?,
               celebrated_date = ?,
               is_visible = ?,
               updated_at = ?
           WHERE id = ?`
        )
        .run(
          finalMsg,
          labelA,
          partnerLabel,
          celebratedDate,
          publishToBanner ? 1 : 0,
          nowIso,
          Number(existingSolo.id)
        );
      id = Number(existingSolo.id);
    } else {
      const ins = ctx.db
        .prepare(
          `INSERT INTO success_stories (
             match_request_id, source, message, guest_a_label, guest_b_label,
             guest_a_submission_id, guest_b_submission_id, pair_key,
             matchmaker_name, celebrated_date, is_visible, is_pinned, sort_order,
             created_at, updated_at
           ) VALUES (NULL, 'manual', ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, 0, ?, ?)`
        )
        .run(
          finalMsg,
          labelA,
          partnerLabel,
          subId,
          pairKey,
          handlerName,
          celebratedDate,
          publishToBanner ? 1 : 0,
          nowIso,
          nowIso
        );
      id = Number(ins.lastInsertRowid);
    }

    ctx.db
      .prepare(
        `UPDATE submissions
         SET is_paired = 1,
             paired_at = CASE WHEN paired_at = '' THEN ? ELSE paired_at END,
             paired_story_id = ?,
             guest_public_visible = 0,
             is_featured = 0,
             updated_at = ?
         WHERE id = ?`
      )
      .run(nowIso, id, nowIso, subId);

    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      )
      .run(
        subId,
        Number(operator.id),
        `${roleLabel} ${operator.display_name} 手动标记站外/线下脱单（对象：${partnerLabel}）并撤出交友圈大厅`,
        nowIso
      );

    return id;
  });

  const story = getAdminCelebrationById(ctx.db, storyId)!;
  const submission = getSubmissionDetailById(ctx.db, subId, !requireOwnership)!.item;

  sendCelebrationPairedWebhook(ctx.db, ctx.config, {
    storyMessage: story.message,
    guestA: {
      fullName: submission.fullName,
      guestCode: submission.guestCode,
      ownerMatchmakerId: submission.ownerMatchmakerId,
    },
    externalPartnerLabel: partnerLabel,
    operator,
    createdAt: nowIso,
  });

  return {
    ok: true,
    story,
    submission,
    partnerSubmission: null,
  };
}

export function unpairSubmission(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  options: { requireOwnership: boolean; syncPartner?: boolean }
): UnpairResponse {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  if (options.requireOwnership && Number(detail.row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权操作其他红娘名下的客户档案');
  }

  const nowIso = new Date().toISOString();
  const res = withTransaction(ctx.db, () =>
    unpairSubmissionInTx(ctx.db, subId, operator, nowIso, {
      syncPartner: options.syncPartner !== false,
    })
  );

  const submission = getSubmissionDetailById(ctx.db, subId, !options.requireOwnership)!.item;

  return {
    ok: true,
    restoredSubmissionIds: res.restoredSubmissionIds,
    deletedStoryId: res.deletedStoryId,
    submission,
  };
}
