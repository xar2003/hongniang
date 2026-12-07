import type { ProfileChangePayload, ProfileChangeRequestStatus } from '@/types';

export interface ReadableFieldItem {
  key: string;
  label: string;
  value: string;
  chips?: string[];
}

export type StatusFilter = '' | ProfileChangeRequestStatus;

export const PROFILE_REVIEW_STATUS_TABS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'pending', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '已驳回' },
  { value: '', label: '全部' },
];

export const PROFILE_REVIEW_STATUS_LABELS: Record<ProfileChangeRequestStatus, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已驳回',
};

export const PROFILE_REVIEW_STATUS_BADGE_CLASS: Record<ProfileChangeRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  approved: 'bg-emerald-50 text-emerald-700 ring-emerald-600/25',
  rejected: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

export function extractReadableFields(
  payload: ProfileChangePayload | null | undefined
): ReadableFieldItem[] {
  if (!payload || typeof payload !== 'object') return [];
  const out: ReadableFieldItem[] = [];

  if (payload.heightCm !== undefined) {
    out.push({
      key: 'heightCm',
      label: '身高',
      value: payload.heightCm != null ? `${payload.heightCm} cm` : '（清空）',
    });
  }
  if (payload.weightKg !== undefined) {
    out.push({
      key: 'weightKg',
      label: '体重',
      value: payload.weightKg != null ? `${payload.weightKg} kg` : '（清空）',
    });
  }
  if (payload.city !== undefined) {
    out.push({ key: 'city', label: '城市', value: payload.city || '（清空）' });
  }
  if (payload.education !== undefined) {
    out.push({ key: 'education', label: '学历', value: payload.education || '（清空）' });
  }
  if (payload.occupation !== undefined) {
    out.push({ key: 'occupation', label: '职业', value: payload.occupation || '（清空）' });
  }
  if (payload.annualIncome !== undefined) {
    out.push({ key: 'annualIncome', label: '年收入', value: payload.annualIncome || '（清空）' });
  }
  if (payload.maritalStatus !== undefined) {
    out.push({
      key: 'maritalStatus',
      label: '婚姻状况',
      value: payload.maritalStatus || '（清空）',
    });
  }
  if (payload.housingStatus !== undefined) {
    out.push({ key: 'housingStatus', label: '购房', value: payload.housingStatus || '（清空）' });
  }
  if (payload.carStatus !== undefined) {
    out.push({ key: 'carStatus', label: '购车', value: payload.carStatus || '（清空）' });
  }
  if (payload.guestDisplayMode !== undefined) {
    out.push({
      key: 'guestDisplayMode',
      label: '称呼展示模式',
      value: payload.guestDisplayMode === 'nickname' ? '自定义昵称' : '姓氏 + 称呼',
    });
  }
  if (payload.guestHonorific !== undefined) {
    out.push({
      key: 'guestHonorific',
      label: '称呼后缀',
      value: payload.guestHonorific || '（默认）',
    });
  }
  if (payload.guestNickname !== undefined) {
    out.push({ key: 'guestNickname', label: '昵称', value: payload.guestNickname || '（清空）' });
  }
  if (payload.partnerExpectation !== undefined) {
    out.push({
      key: 'partnerExpectation',
      label: '择偶期望',
      value: payload.partnerExpectation || '（清空）',
    });
  }
  if (Array.isArray(payload.guestTags)) {
    out.push({
      key: 'guestTags',
      label: '个性标签',
      value: payload.guestTags.length ? '' : '（清空标签）',
      chips: payload.guestTags,
    });
  }
  if (payload.soulProfile && typeof payload.soulProfile === 'object') {
    const sp = payload.soulProfile;
    const parts: string[] = [];
    if (sp.mbti) parts.push(`MBTI：${sp.mbti}`);
    if (sp.lovePace) parts.push(`恋爱节奏：${sp.lovePace}`);
    if (Array.isArray(sp.hobbies) && sp.hobbies.length) {
      parts.push(`兴趣爱好：${sp.hobbies.join('、')}`);
    }
    if (Array.isArray(sp.lifestyle) && sp.lifestyle.length) {
      parts.push(`生活习惯：${sp.lifestyle.join('、')}`);
    }
    if (sp.bio) parts.push(`个人简介：${sp.bio}`);
    if (parts.length) {
      out.push({
        key: 'soulProfile',
        label: '灵魂画像',
        value: parts.join('\n'),
      });
    }
  }

  return out;
}
