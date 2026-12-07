import type { MatchRequestStatus, StaffMatchRequestItem } from '@/types';

export type StatusFilterValue = '' | MatchRequestStatus | 'deleted';

export const STATUS_FILTER_TABS: Array<{ value: StatusFilterValue; label: string }> = [
  { value: '', label: '全部' },
  { value: 'pending', label: '待受理' },
  { value: 'contacted', label: '已沟通' },
  { value: 'evaluating', label: '对方了解中' },
  { value: 'agreed', label: '双方有意向' },
  { value: 'meetup', label: '已安排约见' },
  { value: 'completed', label: '牵线成功' },
  { value: 'closed', label: '已结束' },
  { value: 'deleted', label: '🗑️ 已删方向记录' },
];

export const ALL_STATUSES: MatchRequestStatus[] = [
  'pending',
  'contacted',
  'evaluating',
  'agreed',
  'meetup',
  'completed',
  'closed',
];

export const STEP_SHORT_LABELS: Record<MatchRequestStatus, string> = {
  pending: '待受理',
  contacted: '已沟通',
  evaluating: '了解中',
  agreed: '有意向',
  meetup: '已约见',
  completed: '牵线成功',
  closed: '已结束',
};

export const STATUS_BADGE_CLASS: Record<MatchRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  contacted: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  evaluating: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  agreed: 'bg-pink-50 text-pink-700 ring-pink-600/25',
  meetup: 'bg-rose-50 text-rose-700 ring-rose-600/25',
  completed: 'bg-emerald-50 text-emerald-700 ring-emerald-600/25',
  closed: 'bg-slate-100 text-slate-600 ring-slate-500/20',
};

export const STATUS_PILL_ACTIVE_CLASS: Record<MatchRequestStatus, string> = {
  pending: 'bg-amber-500 border-amber-500 text-white shadow-2xs',
  contacted: 'bg-sky-600 border-sky-600 text-white shadow-2xs',
  evaluating: 'bg-indigo-600 border-indigo-600 text-white shadow-2xs',
  agreed: 'bg-pink-600 border-pink-600 text-white shadow-2xs',
  meetup: 'bg-rose-600 border-rose-600 text-white shadow-2xs',
  completed: 'bg-emerald-600 border-emerald-600 text-white shadow-2xs',
  closed: 'bg-slate-600 border-slate-600 text-white shadow-2xs',
};

export const STATUS_DOT_CLASS: Record<MatchRequestStatus, string> = {
  pending: 'bg-amber-500 ring-amber-100',
  contacted: 'bg-sky-500 ring-sky-100',
  evaluating: 'bg-indigo-500 ring-indigo-100',
  agreed: 'bg-pink-500 ring-pink-100',
  meetup: 'bg-rose-500 ring-rose-100',
  completed: 'bg-emerald-500 ring-emerald-100',
  closed: 'bg-slate-400 ring-slate-100',
};

export function normalizeMatchRequestItem(raw: StaffMatchRequestItem): StaffMatchRequestItem {
  return {
    ...raw,
    progressLogs: Array.isArray(raw.progressLogs) ? raw.progressLogs : [],
  };
}

export function buildMaskedPreviewLabel(fullName: string, gender: 'male' | 'female'): string {
  const surname = (fullName || '').trim().slice(0, 1) || '嘉宾';
  return `${surname}${gender === 'female' ? '女士' : '先生'}`;
}
