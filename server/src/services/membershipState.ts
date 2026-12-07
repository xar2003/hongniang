import type { MemberStatus, MemberTier, SubmissionRow } from '../types.js';

export const DAY_MS = 24 * 60 * 60 * 1000;

export const VALID_MEMBER_TIERS = new Set<MemberTier>([
  'free',
  'vip_quarter',
  'vip_year',
  'vip_exclusive',
]);

export const PAID_MEMBER_TIERS = new Set<Exclude<MemberTier, 'free'>>([
  'vip_quarter',
  'vip_year',
  'vip_exclusive',
]);

export const MEMBER_TIER_LABELS: Record<MemberTier, string> = {
  free: '普通嘉宾',
  vip_quarter: '季度 VIP',
  vip_year: '年度 VIP',
  vip_exclusive: '尊享一对一 VIP',
};

export interface ComputedMembershipState {
  memberTier: MemberTier;
  memberStatus: MemberStatus;
  memberDaysLeft: number | null;
  isActiveVip: boolean;
  memberTierLabel: string;
}

export function normalizeMemberTier(raw: unknown): MemberTier {
  if (typeof raw === 'string' && VALID_MEMBER_TIERS.has(raw as MemberTier)) {
    return raw as MemberTier;
  }
  return 'free';
}

export function getMemberTierDisplayLabel(raw: unknown): string {
  return MEMBER_TIER_LABELS[normalizeMemberTier(raw)];
}

export function computeMembershipState(
  row: Pick<SubmissionRow, 'member_tier' | 'member_expires_at'>,
  nowMs = Date.now()
): ComputedMembershipState {
  const memberTier = normalizeMemberTier(row.member_tier);
  if (memberTier === 'free') {
    return {
      memberTier: 'free',
      memberStatus: 'free',
      memberDaysLeft: null,
      isActiveVip: false,
      memberTierLabel: '',
    };
  }

  const expiresRaw = String(row.member_expires_at ?? '').trim();
  if (!expiresRaw) {
    return {
      memberTier,
      memberStatus: 'active',
      memberDaysLeft: null,
      isActiveVip: true,
      memberTierLabel: MEMBER_TIER_LABELS[memberTier],
    };
  }

  const expiresMs = Date.parse(expiresRaw);
  if (!Number.isFinite(expiresMs)) {
    return {
      memberTier,
      memberStatus: 'active',
      memberDaysLeft: null,
      isActiveVip: true,
      memberTierLabel: MEMBER_TIER_LABELS[memberTier],
    };
  }

  if (expiresMs < nowMs) {
    const negDays = Math.min(-1, Math.floor((expiresMs - nowMs) / DAY_MS));
    return {
      memberTier,
      memberStatus: 'expired',
      memberDaysLeft: negDays,
      isActiveVip: false,
      memberTierLabel: '',
    };
  }

  if (expiresMs <= nowMs + 7 * DAY_MS) {
    const daysLeft = Math.max(0, Math.ceil((expiresMs - nowMs) / DAY_MS));
    return {
      memberTier,
      memberStatus: 'expiring_soon',
      memberDaysLeft: daysLeft,
      isActiveVip: true,
      memberTierLabel: MEMBER_TIER_LABELS[memberTier],
    };
  }

  const daysLeft = Math.max(1, Math.ceil((expiresMs - nowMs) / DAY_MS));
  return {
    memberTier,
    memberStatus: 'active',
    memberDaysLeft: daysLeft,
    isActiveVip: true,
    memberTierLabel: MEMBER_TIER_LABELS[memberTier],
  };
}
