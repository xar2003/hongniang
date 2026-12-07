import {
  STATUS_LABELS,
  AUDIT_ACTION_LABELS,
  type AuditAction,
  type MatchmakerAdminItem,
  type SubmissionItem,
  type SubmissionStatus,
} from '@/types';

export function formatMatchmakerOptionLabel(
  m: Pick<MatchmakerAdminItem, 'displayName' | 'region' | 'note'>
): string {
  const regionPart = m.region?.trim() ? ` · ${m.region.trim()}` : '';
  const noteText = m.note?.trim() || '';
  const notePart = noteText ? `（${noteText.slice(0, 14)}）` : '';
  return `${m.displayName}${regionPart}${notePart}`;
}

export interface SubmissionFilterState {
  keyword: string;
  ownerId: string;
  status: '' | SubmissionStatus;
  memberFilter: '' | 'active' | 'expiring' | 'expired' | 'free';
  isCollision: '' | 'true' | 'false';
  dateFrom: string;
  dateTo: string;
  followUpDue: boolean;
  expiringSoon: boolean;
}

export interface RevealLimitDetails {
  used?: number;
  limit?: number;
}

export type FollowUpUrgency = 'overdue' | 'today' | 'upcoming';

export interface FollowUpBadgeInfo {
  urgency: FollowUpUrgency;
  label: string;
  classes: string;
}

export const ALL_SUBMISSION_STATUSES: SubmissionStatus[] = [
  'new',
  'verified',
  'matched',
  'deal',
  'settled',
  'invalid',
];

export const MATCHMAKER_EDITABLE_STATUSES: Array<{ value: SubmissionStatus; label: string }> = [
  { value: 'new', label: STATUS_LABELS.new },
  { value: 'verified', label: STATUS_LABELS.verified },
  { value: 'matched', label: STATUS_LABELS.matched },
  { value: 'deal', label: STATUS_LABELS.deal },
  { value: 'invalid', label: STATUS_LABELS.invalid },
];

export const LOG_ACTION_STYLE: Record<AuditAction, { dotClass: string; badgeClass: string }> = {
  initial_bind: {
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  },
  collision_locked: {
    dotClass: 'bg-orange-500',
    badgeClass: 'bg-orange-50 text-orange-700 ring-orange-600/25',
  },
  expired_rebind: {
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  },
  admin_reassign: {
    dotClass: 'bg-orange-600',
    badgeClass: 'bg-orange-50 text-orange-800 ring-orange-600/25',
  },
  reveal_pii: {
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  },
  cleanup_archive: {
    dotClass: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  },
  edit_profile: {
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  },
  update_commission: {
    dotClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25',
  },
  export_data: {
    dotClass: 'bg-violet-600',
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  },
  reveal_limit_hit: {
    dotClass: 'bg-red-600',
    badgeClass: 'bg-red-100 text-red-800 ring-red-600/30',
  },
  purge_submission: {
    dotClass: 'bg-red-500',
    badgeClass: 'bg-red-50 text-red-700 ring-red-600/25',
  },
  client_pause: {
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  },
  profile_change_review: {
    dotClass: 'bg-teal-500',
    badgeClass: 'bg-teal-50 text-teal-700 ring-teal-600/25',
  },
  update_membership: {
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-500/35',
  },
  board_ban: {
    dotClass: 'bg-rose-600',
    badgeClass: 'bg-rose-100 text-rose-800 ring-rose-600/30',
  },
  board_moderate: {
    dotClass: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  },
  fingerprint_manage: {
    dotClass: 'bg-amber-600',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/30',
  },
};

export function getAuditLogMeta(action: AuditAction) {
  const style = LOG_ACTION_STYLE[action] || {
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  };
  return {
    label: AUDIT_ACTION_LABELS[action] || action,
    ...style,
  };
}

export function getTodayDateStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isFollowUpDueDate(dateStr: string | undefined, today = getTodayDateStr()): boolean {
  if (!dateStr) return false;
  return dateStr <= today;
}

export function getFollowUpBadge(
  dateStr: string | undefined | null,
  today = getTodayDateStr()
): FollowUpBadgeInfo | null {
  const v = (dateStr || '').trim();
  if (!v) return null;
  if (v < today) {
    return {
      urgency: 'overdue',
      label: `跟进逾期 ${v}`,
      classes: 'bg-amber-50 text-amber-800 ring-amber-500/35',
    };
  }
  if (v === today) {
    return {
      urgency: 'today',
      label: `今日跟进 ${v}`,
      classes: 'bg-amber-100 text-amber-900 ring-amber-500/40 font-semibold',
    };
  }
  return {
    urgency: 'upcoming',
    label: `跟进 ${v}`,
    classes: 'bg-slate-50 text-slate-600 ring-slate-300/60',
  };
}

export function isProtectionExpired(item: SubmissionItem): boolean {
  if (item.isPaired || item.status === 'invalid' || !item.lockedUntil) return false;
  const ts = new Date(item.lockedUntil).getTime();
  return !Number.isNaN(ts) && ts < Date.now();
}

export function isProtectionActive(iso: string | undefined): boolean {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return !Number.isNaN(ts) && ts > Date.now();
}

export function formatExtraAnswerValue(val: string | string[]): string {
  if (Array.isArray(val)) {
    return val.length ? val.join('、') : '-';
  }
  return val && val.trim() ? val : '-';
}

export function parseRevealLimitDetails(details: unknown): RevealLimitDetails | null {
  if (!details || typeof details !== 'object') return null;
  const obj = details as Record<string, unknown>;
  const used = typeof obj.used === 'number' ? obj.used : undefined;
  const limit = typeof obj.limit === 'number' ? obj.limit : undefined;
  if (used === undefined && limit === undefined) return null;
  return { used, limit };
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

export function unwrapSubmissionResponse(
  res: SubmissionItem | { item: SubmissionItem }
): SubmissionItem {
  return 'item' in res && res.item ? res.item : (res as SubmissionItem);
}

export function getDefaultSettlementBatch(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}月结`;
}

export function isSubmissionStatus(val: unknown): val is SubmissionStatus {
  return typeof val === 'string' && (ALL_SUBMISSION_STATUSES as string[]).includes(val);
}
