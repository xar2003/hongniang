import {
  MEMBER_STATUS_LABELS,
  MEMBER_TIER_LABELS,
  type MemberStatus,
  type MemberTier,
  type MembershipLogAction,
  type SubmissionItem,
  type SubmissionMembershipResponse,
  type VipTierPresetConfig,
} from '@/types';

export type MemberFilterValue = '' | 'vip' | 'active' | 'expiring' | 'expired' | 'free';
export type PaidMemberTier = Exclude<MemberTier, 'free'>;
export type VipPresetsMap = Record<PaidMemberTier, VipTierPresetConfig>;

export const MEMBER_FILTER_OPTIONS: Array<{
  value: '' | 'active' | 'expiring' | 'expired' | 'free';
  label: string;
}> = [
  { value: '', label: '全部会员' },
  { value: 'active', label: '👑 VIP 生效中' },
  { value: 'expiring', label: '⏰ VIP 7天内到期' },
  { value: 'expired', label: '⚠️ VIP 已过期' },
  { value: 'free', label: '普通免费' },
];

export const PAID_TIER_OPTIONS: Array<{
  value: PaidMemberTier;
  label: string;
  shortLabel: string;
  defaultDays: number;
  defaultQuota: number;
  defaultMeetup: number;
  desc: string;
}> = [
  {
    value: 'vip_quarter',
    label: MEMBER_TIER_LABELS.vip_quarter,
    shortLabel: '季度VIP',
    defaultDays: 90,
    defaultQuota: 3,
    defaultMeetup: 1,
    desc: '90天红娘精选牵线权益',
  },
  {
    value: 'vip_year',
    label: MEMBER_TIER_LABELS.vip_year,
    shortLabel: '年度VIP',
    defaultDays: 365,
    defaultQuota: 12,
    defaultMeetup: 6,
    desc: '365天全年优先匹配服务',
  },
  {
    value: 'vip_exclusive',
    label: MEMBER_TIER_LABELS.vip_exclusive,
    shortLabel: '尊享VIP',
    defaultDays: 365,
    defaultQuota: 0,
    defaultMeetup: 0,
    desc: '高端定制一对一专属服务',
  },
];

export const DURATION_PRESET_DAYS: Array<{ days: number; label: string }> = [
  { days: 30, label: '+30天' },
  { days: 90, label: '+90天' },
  { days: 180, label: '+180天' },
  { days: 365, label: '+365天' },
];

export const MEMBERSHIP_LOG_ACTION_BADGE: Record<MembershipLogAction, string> = {
  activate: 'bg-amber-100 text-amber-900 ring-amber-400/50',
  renew: 'bg-emerald-50 text-emerald-700 ring-emerald-500/30',
  upgrade: 'bg-rose-50 text-rose-700 ring-rose-400/40',
  adjust_quota: 'bg-sky-50 text-sky-700 ring-sky-500/30',
  consume_quota: 'bg-violet-50 text-violet-700 ring-violet-400/40',
  consume_meetup: 'bg-orange-50 text-orange-800 ring-orange-400/45',
  cancel: 'bg-slate-100 text-slate-600 ring-slate-300/70',
};

export function getTierPresetDefaults(
  tier: PaidMemberTier,
  presets?: VipPresetsMap | null
): { days: number; quotaTotal: number; meetupTotal: number } {
  const fromAdmin = presets?.[tier];
  if (fromAdmin) {
    return {
      days: Math.max(1, Number(fromAdmin.days) || 90),
      quotaTotal: Math.max(0, Number(fromAdmin.quotaTotal) || 0),
      meetupTotal: Math.max(0, Number(fromAdmin.meetupTotal) || 0),
    };
  }
  const fallback = PAID_TIER_OPTIONS.find((item) => item.value === tier);
  return {
    days: fallback?.defaultDays ?? 90,
    quotaTotal: fallback?.defaultQuota ?? 3,
    meetupTotal: fallback?.defaultMeetup ?? 1,
  };
}

export function isMemberFilterValue(val: unknown): val is '' | 'active' | 'expiring' | 'expired' | 'free' {
  return val === '' || val === 'active' || val === 'expiring' || val === 'expired' || val === 'free';
}

export function normalizeMemberFilterQuery(val: unknown): '' | 'active' | 'expiring' | 'expired' | 'free' {
  if (val === 'vip' || val === 'active') return 'active';
  if (val === 'expiring' || val === 'expiring_soon') return 'expiring';
  if (val === 'expired') return 'expired';
  if (val === 'free') return 'free';
  return '';
}

export function getShortTierLabel(tier: MemberTier | undefined): string {
  switch (tier) {
    case 'vip_quarter':
      return '季度VIP';
    case 'vip_year':
      return '年度VIP';
    case 'vip_exclusive':
      return '尊享VIP';
    default:
      return '普通嘉宾';
  }
}

export function getFullTierLabel(tier: MemberTier | undefined): string {
  return MEMBER_TIER_LABELS[tier || 'free'] || '普通嘉宾';
}

export function getMemberStatusLabel(status: MemberStatus | undefined): string {
  return MEMBER_STATUS_LABELS[status || 'free'] || '普通免费';
}

export function isActiveVipStatus(status: MemberStatus | undefined): boolean {
  return status === 'active' || status === 'expiring_soon';
}

export function formatExpiryDate(iso: string | undefined | null): string {
  if (!iso) return '未设置';
  const trimmed = iso.trim();
  if (!trimmed) return '未设置';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDaysLeftText(
  status: MemberStatus | undefined,
  daysLeft: number | null | undefined
): string {
  if (status === 'free') return '未开通付费会员';
  if (daysLeft === null || daysLeft === undefined) {
    return status === 'expired' ? '已过期' : '有效期内';
  }
  if (daysLeft > 0) return `剩余 ${daysLeft} 天`;
  if (daysLeft === 0) return '今日到期';
  return `已过期 ${Math.abs(daysLeft)} 天`;
}

export function formatQuotaSummary(used: number | undefined, total: number | undefined): string {
  const u = Math.max(0, Number(used || 0));
  const t = Math.max(0, Number(total || 0));
  if (t === 0) return u > 0 ? `不限次（已用 ${u} 次）` : '不限次';
  return `已用 ${u} / 总 ${t} 次`;
}

export function formatCompactQuotaPill(used: number | undefined, total: number | undefined): string {
  const u = Math.max(0, Number(used || 0));
  const t = Math.max(0, Number(total || 0));
  if (t === 0) return u > 0 ? `不限(已${u})` : '不限次';
  return `${u}/${t}`;
}

export function getQuotaRemaining(used: number | undefined, total: number | undefined): number | null {
  const t = Math.max(0, Number(total || 0));
  if (t === 0) return null; // unlimited
  return Math.max(0, t - Math.max(0, Number(used || 0)));
}

export function canConsumeVipQuota(
  status: MemberStatus | undefined,
  used: number | undefined,
  total: number | undefined
): boolean {
  if (!isActiveVipStatus(status)) return false;
  const remaining = getQuotaRemaining(used, total);
  return remaining === null || remaining > 0;
}

export function applyMembershipToSubmission(
  base: SubmissionItem,
  membership: SubmissionMembershipResponse
): SubmissionItem {
  return {
    ...base,
    memberTier: membership.memberTier,
    memberStatus: membership.memberStatus,
    memberStartedAt: membership.memberStartedAt,
    memberExpiresAt: membership.memberExpiresAt,
    memberDaysLeft: membership.memberDaysLeft,
    memberQuotaTotal: membership.memberQuotaTotal,
    memberQuotaUsed: membership.memberQuotaUsed,
    memberMeetupTotal: membership.memberMeetupTotal ?? base.memberMeetupTotal ?? 0,
    memberMeetupUsed: membership.memberMeetupUsed ?? base.memberMeetupUsed ?? 0,
    memberNote: membership.memberNote,
  };
}
