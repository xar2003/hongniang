import type { DatabaseSync } from 'node:sqlite';
import type {
  MatchRequestStatus,
  RecommendationCandidate,
  SubmissionRow,
  UserRow,
} from '../types.js';
import { computeMembershipState } from '../services/membershipState.js';
import { AppError } from '../utils/errors.js';
import { buildPublicDisplayTitle, computeSoulCompatibility } from '../utils/soul.js';
import { MATCH_REQUEST_STATUS_LABELS } from './matchRequests.js';

const VERIFIED_STATUSES = new Set(['verified', 'matched', 'deal', 'settled']);

const EDUCATION_RANK: Record<string, number> = {
  '高中及以下': 1,
  '大专': 2,
  '本科': 3,
  '硕士': 4,
  '博士及以上': 5,
};

function normalizeCity(raw: string | null | undefined): string {
  return String(raw ?? '')
    .trim()
    .replace(/(省|市|自治区|特别行政区)$/g, '')
    .toLowerCase();
}

function resolveAge(row: Pick<SubmissionRow, 'age' | 'birth_year'>): number | null {
  if (row.age !== null && row.age !== undefined && Number.isFinite(Number(row.age))) {
    return Number(row.age);
  }
  if (row.birth_year !== null && row.birth_year !== undefined && Number.isFinite(Number(row.birth_year))) {
    return new Date().getFullYear() - Number(row.birth_year);
  }
  return null;
}

interface PriorMatchRow {
  from_submission_id: number;
  to_submission_id: number;
  status: MatchRequestStatus;
  is_deleted: number;
  updated_at: string;
}

export function getSubmissionRecommendations(
  db: DatabaseSync,
  submissionId: number,
  operator: UserRow,
  requireOwnership: boolean
): { items: RecommendationCandidate[] } {
  const source = db
    .prepare(`SELECT * FROM submissions WHERE id = ?`)
    .get(submissionId) as unknown as SubmissionRow | undefined;

  if (!source || source.status === 'invalid') {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', '未找到有效的客户档案');
  }

  if (requireOwnership && Number(source.owner_matchmaker_id) !== Number(operator.id)) {
    throw new AppError(403, 'FORBIDDEN', '无权查看其他红娘名下客户的智能推荐');
  }

  const targetGender = source.gender === 'male' ? 'female' : 'male';
  const candidates = db
    .prepare(
      `SELECT
         s.*,
         ou.display_name AS owner_display_name
       FROM submissions s
       LEFT JOIN users ou ON ou.id = s.owner_matchmaker_id
       WHERE s.id != ?
         AND s.gender = ?
         AND s.is_paired = 0
         AND s.status != 'invalid'`
    )
    .all(submissionId, targetGender) as unknown as SubmissionRow[];

  if (candidates.length === 0) {
    return { items: [] };
  }

  const candidateIds = candidates.map((c) => Number(c.id));
  const placeholders = candidateIds.map(() => '?').join(',');

  // Batch load cover photo (prefer showcase, fallback raw; exclude pending_showcase)
  const photoRows = db
    .prepare(
      `SELECT id, submission_id, photo_type, sort_order, created_at
       FROM submission_photos
       WHERE submission_id IN (${placeholders})
         AND photo_type IN ('showcase', 'raw')
       ORDER BY
         submission_id ASC,
         CASE WHEN photo_type = 'showcase' THEN 0 ELSE 1 END ASC,
         sort_order ASC,
         created_at ASC`
    )
    .all(...candidateIds) as Array<{ id: string; submission_id: number }>;

  const coverMap = new Map<number, string>();
  for (const pr of photoRows) {
    const sid = Number(pr.submission_id);
    if (!coverMap.has(sid)) {
      coverMap.set(sid, String(pr.id));
    }
  }

  // Batch load ALL match requests (including soft-deleted!) involving sourceId <-> any candidate
  const priorRows = db
    .prepare(
      `SELECT from_submission_id, to_submission_id, status, is_deleted, updated_at
       FROM match_requests
       WHERE (from_submission_id = ? AND to_submission_id IN (${placeholders}))
          OR (to_submission_id = ? AND from_submission_id IN (${placeholders}))
       ORDER BY is_deleted ASC, updated_at DESC, id DESC`
    )
    .all(submissionId, ...candidateIds, submissionId, ...candidateIds) as unknown as PriorMatchRow[];

  const priorByCandidate = new Map<number, PriorMatchRow>();
  for (const mr of priorRows) {
    const otherId =
      Number(mr.from_submission_id) === submissionId
        ? Number(mr.to_submission_id)
        : Number(mr.from_submission_id);
    if (!priorByCandidate.has(otherId)) {
      priorByCandidate.set(otherId, mr);
    }
  }

  const srcCityNorm = normalizeCity(source.city);
  const srcAge = resolveAge(source);
  const srcEduRank = EDUCATION_RANK[String(source.education ?? '').trim()] ?? 0;

  const scored: RecommendationCandidate[] = candidates.map((cand) => {
    const candId = Number(cand.id);
    const compat = computeSoulCompatibility(source, cand);
    let score = compat.score;
    const reasons: string[] = [];
    const seenReasons = new Set<string>();
    const addReason = (r: string) => {
      if (r && !seenReasons.has(r)) {
        seenReasons.add(r);
        reasons.push(r);
      }
    };

    // Hard-condition bonuses
    const candCityNorm = normalizeCity(cand.city);
    if (
      srcCityNorm.length >= 2 &&
      candCityNorm.length >= 2 &&
      (srcCityNorm === candCityNorm ||
        srcCityNorm.includes(candCityNorm) ||
        candCityNorm.includes(srcCityNorm))
    ) {
      score += 15;
      addReason(`同城${String(cand.city).trim()}`);
    }

    const candAge = resolveAge(cand);
    if (srcAge !== null && candAge !== null) {
      const maleAge = source.gender === 'male' ? srcAge : candAge;
      const femaleAge = source.gender === 'female' ? srcAge : candAge;
      const diff = Math.abs(srcAge - candAge);
      if ((maleAge >= femaleAge && maleAge - femaleAge <= 6) || diff <= 4) {
        score += 12;
        addReason('年龄高度匹配');
      } else if (diff <= 7) {
        score += 6;
        addReason('年龄差适中');
      }
    }

    const candEduRank = EDUCATION_RANK[String(cand.education ?? '').trim()] ?? 0;
    if (srcEduRank > 0 && candEduRank > 0 && Math.abs(srcEduRank - candEduRank) <= 1) {
      score += 8;
      addReason(`学历相当（${String(cand.education).trim()}）`);
    }

    const housing = String(cand.housing_status ?? '');
    const car = String(cand.car_status ?? '');
    if (housing.startsWith('已购房') || car === '已购车') {
      score += 5;
      addReason(housing.startsWith('已购房') && car === '已购车' ? '有房有车基础佳' : '房/车基础条件佳');
    }

    if (Number(cand.is_featured ?? 0) === 1 || VERIFIED_STATUSES.has(cand.status)) {
      score += 5;
      addReason(Number(cand.is_featured ?? 0) === 1 ? '红娘精选优质嘉宾' : '已核实有效档案');
    }

    if (computeMembershipState(cand).isActiveVip) {
      score += 4;
      addReason('尊享 VIP 会员');
    }

    // Merge soul reasons (skipping generic fallback if we already have real reasons)
    for (const sr of compat.reasons) {
      if (sr === '优质实名嘉宾，值得深入了解' && reasons.length > 0) continue;
      if (sr.startsWith('同城') && reasons.some((x) => x.startsWith('同城'))) continue;
      if (sr.startsWith('年龄') && reasons.some((x) => x.startsWith('年龄'))) continue;
      addReason(sr);
    }

    const finalScore = Math.max(0, Math.min(99, Math.round(score)));
    const finalReasons =
      reasons.length > 0 ? reasons.slice(0, 5) : ['优质单身嘉宾，建议深入沟通'];

    const prior = priorByCandidate.get(candId);
    let hasPriorMatchDirection = false;
    let priorDirectionLabel = '';
    if (prior) {
      hasPriorMatchDirection = true;
      const initiatedBySource = Number(prior.from_submission_id) === submissionId;
      if (Number(prior.is_deleted ?? 0) === 1) {
        priorDirectionLabel = initiatedBySource
          ? '曾向 TA 发起意向 (已删除)'
          : 'TA 曾发起意向 (已删除)';
      } else {
        const statusLabel = MATCH_REQUEST_STATUS_LABELS[prior.status] ?? prior.status;
        priorDirectionLabel = initiatedBySource
          ? `已有牵线单 (${statusLabel})`
          : `对方曾申请牵线 (${statusLabel})`;
      }
    }

    return {
      id: candId,
      guestCode: String(cand.guest_code ?? ''),
      fullName: String(cand.full_name ?? ''),
      displayTitle: buildPublicDisplayTitle(cand),
      gender: cand.gender,
      age: candAge,
      birthYear:
        cand.birth_year !== null && cand.birth_year !== undefined ? Number(cand.birth_year) : null,
      heightCm:
        cand.height_cm !== null && cand.height_cm !== undefined ? Number(cand.height_cm) : null,
      education: String(cand.education ?? ''),
      occupation: String(cand.occupation ?? ''),
      annualIncome: String(cand.annual_income ?? ''),
      city: String(cand.city ?? ''),
      housingStatus: housing,
      carStatus: car,
      maritalStatus: String(cand.marital_status ?? ''),
      guestPublicVisible: Number(cand.guest_public_visible ?? 0) === 1,
      isFeatured: Number(cand.is_featured ?? 0) === 1,
      ownerMatchmakerId: Number(cand.owner_matchmaker_id),
      ownerMatchmakerName: String(cand.owner_display_name ?? ''),
      coverPhotoId: coverMap.get(candId) ?? null,
      matchScore: finalScore,
      matchReasons: finalReasons,
      hasPriorMatchDirection,
      priorDirectionLabel,
    };
  });

  scored.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      Number(b.isFeatured) - Number(a.isFeatured) ||
      b.id - a.id
  );

  return { items: scored.slice(0, 15) };
}
