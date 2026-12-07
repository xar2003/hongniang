import type { AppContext } from '../context.js';
import type { SubmissionItem, UserRow } from '../types.js';
import { AppError } from '../utils/errors.js';
import { withTransaction } from './index.js';
import { unpairSubmissionInTx, upsertQuietSoloArchiveInTx } from './pairing.js';
import { validateProfileEditFields } from './profileEditValidators.js';
import { getSubmissionDetailById } from './submissions.js';

export { parseSubmissionIdParam } from './profileEditValidators.js';
export {
  createSubmissionFollowup,
  deleteSubmissionPhoto,
  listSubmissionFollowups,
  resetSubmissionClientPassword,
  uploadSubmissionPhoto,
} from './profileMediaFollowups.js';

export interface ProfileEditOptions {
  requireOwnership: boolean;
  includeOwnershipLogs: boolean;
}

export function updateSubmissionProfile(
  ctx: AppContext,
  subId: number,
  operator: UserRow,
  payload: Record<string, unknown>,
  options: ProfileEditOptions
): SubmissionItem {
  const detail = getSubmissionDetailById(ctx.db, subId, false);
  if (!detail) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到该客户记录');
  }
  const row = detail.row;

  if (options.requireOwnership && Number(row.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权编辑其他红娘名下的客户资料');
  }

  const nowIso = new Date().toISOString();
  const v = validateProfileEditFields(row, payload, ctx.config, nowIso);

  const roleLabel = operator.role === 'admin' ? '管理员' : '红娘';
  const reason =
    v.changedLabels.length > 0
      ? `${roleLabel} ${operator.display_name} 补录/修改档案：${v.changedLabels.join('、')}`
      : `${roleLabel} ${operator.display_name} 保存客户档案`;

  withTransaction(ctx.db, () => {
    let nextPairedStoryId: number | null =
      row.paired_story_id !== null && row.paired_story_id !== undefined
        ? Number(row.paired_story_id)
        : null;

    if (v.oldIsPaired === 0 && v.nextIsPaired === 1) {
      if (nextPairedStoryId === null) {
        nextPairedStoryId = upsertQuietSoloArchiveInTx(
          ctx.db,
          {
            ...row,
            full_name: v.nextFullName,
            gender: v.nextGender,
            birth_year: v.nextBirthYear,
            guest_nickname: v.nextGuestNickname,
            guest_display_mode: v.nextGuestDisplayMode,
            guest_honorific: v.nextGuestHonorific,
          },
          operator,
          nowIso
        );
      }
    } else if (v.oldIsPaired === 1 && v.nextIsPaired === 0) {
      unpairSubmissionInTx(ctx.db, subId, operator, nowIso, {
        syncPartner: true,
        skipSelfAuditLog: true,
      });
      nextPairedStoryId = null;
    }

    ctx.db
      .prepare(
        `UPDATE submissions
         SET full_name = ?,
             gender = ?,
             birth_year = ?,
             birth_date = ?,
             age = ?,
             phone_enc = ?,
             phone_masked = ?,
             phone_hash = ?,
             wechat = ?,
             id_card_enc = ?,
             id_card_masked = ?,
             id_card_hash = ?,
             id_card_verified_format = ?,
             id_card_region = ?,
             height_cm = ?,
             weight_kg = ?,
             education = ?,
             occupation = ?,
             annual_income = ?,
             marital_status = ?,
             city = ?,
             housing_status = ?,
             car_status = ?,
             guest_public_visible = ?,
             is_featured = ?,
             is_paired = ?,
             paired_at = ?,
             paired_story_id = ?,
             guest_nickname = ?,
             guest_display_mode = ?,
             guest_honorific = ?,
             guest_tags_json = ?,
             client_email = ?,
             soul_profile_json = ?,
             next_follow_up_at = ?,
             partner_expectation = ?,
             updated_at = ?
         WHERE id = ?`
      )
      .run(
        v.nextFullName,
        v.nextGender,
        v.nextBirthYear,
        v.nextBirthDate,
        v.nextAge,
        v.nextPhoneEnc,
        v.nextPhoneMasked,
        v.nextPhoneHash,
        v.nextWechat,
        v.nextIdCardEnc,
        v.nextIdCardMasked,
        v.nextIdCardHash,
        v.nextIdCardVerified,
        v.nextIdCardRegion,
        v.nextHeightCm,
        v.nextWeightKg,
        v.nextEducation,
        v.nextOccupation,
        v.nextAnnualIncome,
        v.nextMaritalStatus,
        v.nextCity,
        v.nextHousingStatus,
        v.nextCarStatus,
        v.nextGuestPublicVisible,
        v.nextIsFeatured,
        v.nextIsPaired,
        v.nextPairedAt,
        nextPairedStoryId,
        v.nextGuestNickname,
        v.nextGuestDisplayMode,
        v.nextGuestHonorific,
        v.nextGuestTagsJson,
        v.nextClientEmail,
        v.nextSoulProfileJson,
        v.nextFollowUpAt,
        v.nextPartnerExpectation,
        nowIso,
        subId
      );

    // Safely sync attribution_fingerprints without breaking existing locks or unique constraints
    const guestNameHint = v.nextFullName.slice(0, 12);
    if (v.phoneChanged) {
      const existingNewFp = ctx.db
        .prepare(`SELECT id FROM attribution_fingerprints WHERE phone_hash = ?`)
        .get(v.nextPhoneHash) as { id: number } | undefined;

      if (!existingNewFp) {
        const otherUsingOld = ctx.db
          .prepare(`SELECT 1 FROM submissions WHERE phone_hash = ? AND id != ? LIMIT 1`)
          .get(v.oldPhoneHash, subId);

        const oldFp = ctx.db
          .prepare(`SELECT id, owner_matchmaker_id FROM attribution_fingerprints WHERE phone_hash = ?`)
          .get(v.oldPhoneHash) as { id: number; owner_matchmaker_id: number } | undefined;

        if (
          !otherUsingOld &&
          oldFp &&
          Number(oldFp.owner_matchmaker_id) === Number(row.owner_matchmaker_id)
        ) {
          ctx.db
            .prepare(
              `UPDATE attribution_fingerprints
               SET phone_hash = ?,
                   phone_masked = ?,
                   guest_name_hint = ?,
                   id_card_hash = CASE WHEN COALESCE(id_card_hash, '') = '' AND ? != '' THEN ? ELSE id_card_hash END,
                   updated_at = ?
               WHERE id = ?`
            )
            .run(
              v.nextPhoneHash,
              v.nextPhoneMasked,
              guestNameHint,
              v.nextIdCardHash,
              v.nextIdCardHash,
              nowIso,
              Number(oldFp.id)
            );
        } else {
          ctx.db
            .prepare(
              `INSERT OR IGNORE INTO attribution_fingerprints (
                 phone_hash, id_card_hash, phone_masked, guest_name_hint, owner_matchmaker_id,
                 first_submission_at, locked_until, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              v.nextPhoneHash,
              v.nextIdCardHash,
              v.nextPhoneMasked,
              guestNameHint,
              Number(row.owner_matchmaker_id),
              String(row.created_at),
              String(row.locked_until),
              nowIso
            );
        }
      }
    }

    if (v.idCardUpdated && v.nextIdCardHash !== '') {
      ctx.db
        .prepare(
          `UPDATE attribution_fingerprints
           SET id_card_hash = ?, updated_at = ?
           WHERE phone_hash = ? AND COALESCE(id_card_hash, '') = ''`
        )
        .run(v.nextIdCardHash, nowIso, v.nextPhoneHash);
    }

    ctx.db
      .prepare(
        `UPDATE attribution_fingerprints
         SET phone_masked = CASE WHEN COALESCE(phone_masked, '') = '' THEN ? ELSE phone_masked END,
             guest_name_hint = ?,
             updated_at = ?
         WHERE phone_hash = ?`
      )
      .run(v.nextPhoneMasked, guestNameHint, nowIso, v.nextPhoneHash);

    ctx.db
      .prepare(
        `INSERT INTO ownership_logs (
           submission_id, action, from_matchmaker_id, to_matchmaker_id,
           operator_user_id, reason, created_at
         ) VALUES (?, 'edit_profile', NULL, NULL, ?, ?, ?)`
      )
      .run(subId, Number(operator.id), reason, nowIso);
  });

  const updated = getSubmissionDetailById(ctx.db, subId, options.includeOwnershipLogs)!;
  return updated.item;
}
