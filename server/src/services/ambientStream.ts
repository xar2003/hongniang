import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  AmbientStreamItem,
  AmbientStreamResponse,
  BoardPostCategory,
} from '../types.js';
import { formatDisplayIpRegion } from '../utils/ipRegion.js';
import { buildPublicDisplayTitle } from '../utils/soul.js';
import { generateAnonymousAlias } from './boardEligibility.js';
import { DEFAULT_OFFICIAL_ALIAS, loadPostReplyCountMap } from './boardQueries.js';

const CATEGORY_BADGES: Record<BoardPostCategory, string> = {
  treehole: '情感树洞',
  confession: '匿名喊话',
  topic: '择偶讨论',
  qa: '红娘答疑',
};

interface CelebrationRowLite {
  id: number;
  message: string;
  guest_a_label: string;
  guest_b_label: string;
  matchmaker_name: string;
  celebrated_date: string;
  created_at: string;
}

interface BoardStreamRow {
  id: number;
  submission_id: number | null;
  category: BoardPostCategory;
  is_anonymous: number;
  alias_name: string;
  content: string;
  ip_region: string;
  like_count: number;
  created_at: string;
  sub_id: number | null;
  sub_full_name: string | null;
  sub_gender: 'male' | 'female' | null;
  sub_birth_year: number | null;
  sub_city: string | null;
  sub_ip_region: string | null;
  sub_guest_nickname: string | null;
  sub_guest_display_mode: 'surname' | 'nickname' | null;
  sub_guest_honorific: string | null;
}

function summarizeText(raw: string, maxLen: number): string {
  const compact = raw.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen)}…`;
}

export function getAmbientStream(
  db: DatabaseSync,
  viewerSubmissionId?: number | null
): AmbientStreamResponse {
  const celRows = db
    .prepare(
      `SELECT id, message, guest_a_label, guest_b_label, matchmaker_name, celebrated_date, created_at
       FROM success_stories
       WHERE is_visible = 1
       ORDER BY is_pinned DESC, celebrated_date DESC, id DESC
       LIMIT 10`
    )
    .all() as unknown as CelebrationRowLite[];

  const boardWhere: string[] = [`bp.status = 'published'`];
  const boardParams: SQLInputValue[] = [];
  if (viewerSubmissionId) {
    boardWhere.push(
      `(bp.submission_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM user_blocks ub
        WHERE (ub.blocker_submission_id = ? AND ub.blocked_submission_id = bp.submission_id)
           OR (ub.blocker_submission_id = bp.submission_id AND ub.blocked_submission_id = ?)
      ))`
    );
    boardParams.push(viewerSubmissionId, viewerSubmissionId);
  }

  const boardRows = db
    .prepare(
      `SELECT
         bp.id,
         bp.submission_id,
         bp.category,
         bp.is_anonymous,
         bp.alias_name,
         bp.content,
         bp.ip_region,
         bp.like_count,
         bp.created_at,
         s.id AS sub_id,
         s.full_name AS sub_full_name,
         s.gender AS sub_gender,
         s.birth_year AS sub_birth_year,
         s.city AS sub_city,
         s.ip_region AS sub_ip_region,
         s.guest_nickname AS sub_guest_nickname,
         s.guest_display_mode AS sub_guest_display_mode,
         s.guest_honorific AS sub_guest_honorific
       FROM board_posts bp
       LEFT JOIN submissions s ON s.id = bp.submission_id
       WHERE ${boardWhere.join(' AND ')}
       ORDER BY bp.is_pinned DESC, bp.like_count DESC, bp.created_at DESC, bp.id DESC
       LIMIT 12`
    )
    .all(...boardParams) as unknown as BoardStreamRow[];

  const replyCountMap = loadPostReplyCountMap(
    db,
    boardRows.map((r) => Number(r.id)),
    false
  );

  const celItems: AmbientStreamItem[] = celRows.map((r) => {
    const labelA = String(r.guest_a_label ?? '').trim();
    const labelB = String(r.guest_b_label ?? '').trim();
    const coupleTitle =
      labelA && labelB ? `${labelA} & ${labelB}` : labelA || labelB || '良缘佳偶';
    const fullContent = String(r.message ?? '').trim();
    return {
      id: `cel-${r.id}`,
      type: 'celebration',
      summary: summarizeText(fullContent, 42),
      fullContent,
      badge: '牵手喜报',
      authorLabel: coupleTitle,
      ipRegion: '',
      celebrationId: Number(r.id),
      coupleTitle,
      pairedAtLabel: String(r.celebrated_date ?? ''),
      matchmakerName: String(r.matchmaker_name ?? ''),
      createdAt: String(r.created_at),
    };
  });

  const boardItems: AmbientStreamItem[] = boardRows.map((r) => {
    const isOfficial = r.submission_id === null;
    const isAnonymous = Number(r.is_anonymous ?? 1) === 1;
    let authorLabel = DEFAULT_OFFICIAL_ALIAS;
    if (isOfficial) {
      authorLabel = String(r.alias_name ?? '').trim() || DEFAULT_OFFICIAL_ALIAS;
    } else if (isAnonymous) {
      authorLabel =
        String(r.alias_name ?? '').trim() ||
        generateAnonymousAlias(Number(r.submission_id), r.category);
    } else if (r.sub_id !== null) {
      authorLabel = buildPublicDisplayTitle({
        full_name: String(r.sub_full_name ?? ''),
        gender: r.sub_gender === 'female' ? 'female' : 'male',
        birth_year: r.sub_birth_year,
        guest_nickname: String(r.sub_guest_nickname ?? ''),
        guest_display_mode: r.sub_guest_display_mode === 'nickname' ? 'nickname' : 'surname',
        guest_honorific: String(r.sub_guest_honorific ?? ''),
      });
    } else {
      authorLabel = String(r.alias_name ?? '').trim() || '往期嘉宾';
    }

    const fullContent = String(r.content ?? '').trim();
    const ipRegion = isOfficial
      ? String(r.ip_region ?? '').trim() || '官方认证'
      : formatDisplayIpRegion(
          r.ip_region && r.ip_region !== '本地' ? r.ip_region : r.sub_ip_region,
          r.sub_city
        );

    return {
      id: `board-${r.id}`,
      type: 'board',
      summary: summarizeText(fullContent, 42),
      fullContent,
      badge: CATEGORY_BADGES[r.category] || '缘分留言',
      authorLabel,
      ipRegion,
      likeCount: Number(r.like_count ?? 0),
      replyCount: replyCountMap.get(Number(r.id)) ?? 0,
      boardPostId: Number(r.id),
      boardCategory: r.category,
      createdAt: String(r.created_at),
    };
  });

  // Interleave celebrations & board posts cleanly (1 celebration : 1 board alternating)
  const items: AmbientStreamItem[] = [];
  const maxLen = Math.max(celItems.length, boardItems.length);
  for (let i = 0; i < maxLen; i++) {
    if (i < celItems.length) items.push(celItems[i]);
    if (i < boardItems.length) items.push(boardItems[i]);
  }

  return { items };
}
