<script setup lang="ts">
import { computed } from 'vue';
import { Crown, CalendarClock, Loader2, MinusCircle } from 'lucide-vue-next';
import type { MemberStatus, MemberTier } from '@/types';
import {
  getFullTierLabel,
  getMemberStatusLabel,
  isActiveVipStatus,
  formatExpiryDate,
  formatDaysLeftText,
  formatQuotaSummary,
  getQuotaRemaining,
  canConsumeVipQuota,
} from './membershipHelpers';

const props = defineProps<{
  tier: MemberTier;
  status: MemberStatus;
  expiresAt: string;
  daysLeft: number | null;
  quotaTotal: number;
  quotaUsed: number;
  meetupTotal: number;
  meetupUsed: number;
  memberNote: string;
  submitting: boolean;
}>();

const emit = defineEmits<{
  consumeOneQuota: [];
  consumeOneMeetup: [];
}>();

const isPaidTier = computed(() => props.tier !== 'free');
const isVipActive = computed(() => isActiveVipStatus(props.status));

const quotaProgressPercent = computed(() => {
  if (props.quotaTotal <= 0) return 0;
  return Math.min(100, Math.round((props.quotaUsed / props.quotaTotal) * 100));
});

const meetupProgressPercent = computed(() => {
  if (props.meetupTotal <= 0) return 0;
  return Math.min(100, Math.round((props.meetupUsed / props.meetupTotal) * 100));
});

const canConsumeMatch = computed(() =>
  canConsumeVipQuota(props.status, props.quotaUsed, props.quotaTotal)
);
const canConsumeMeetup = computed(() =>
  canConsumeVipQuota(props.status, props.meetupUsed, props.meetupTotal)
);

const quotaRemainingText = computed(() => {
  const rem = getQuotaRemaining(props.quotaUsed, props.quotaTotal);
  return rem === null ? '不限次' : `剩余 ${rem} 次`;
});

const meetupRemainingText = computed(() => {
  const rem = getQuotaRemaining(props.meetupUsed, props.meetupTotal);
  return rem === null ? '不限次' : `剩余 ${rem} 次`;
});
</script>

<template>
  <div
    class="rounded-2xl border p-4 space-y-3 shadow-2xs"
    :class="
      isVipActive
        ? 'bg-gradient-to-br from-[#fffbeb] via-white to-[#fff1f2] border-amber-300/80'
        : 'bg-white border-slate-200/80'
    "
  >
    <!-- Tier + Expiry Header Row -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div class="flex items-center gap-2 flex-wrap">
        <span
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold"
          :class="
            isVipActive
              ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-white shadow-2xs'
              : 'bg-slate-100 text-slate-700'
          "
        >
          <Crown v-if="isPaidTier" class="w-3.5 h-3.5" />
          {{ isPaidTier ? `👑 ${getFullTierLabel(tier)}` : '普通嘉宾' }}
        </span>
        <span
          class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold"
          :class="
            status === 'active'
              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-500/30'
              : status === 'expiring_soon'
                ? 'bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-500/40'
                : status === 'expired'
                  ? 'bg-slate-200 text-slate-600'
                  : 'bg-slate-100 text-slate-500'
          "
        >
          {{ getMemberStatusLabel(status) }}
        </span>
      </div>

      <div class="inline-flex items-center gap-1.5 text-xs tabular-nums flex-wrap">
        <CalendarClock class="w-3.5 h-3.5 text-amber-500 shrink-0" />
        <span class="text-slate-500">有效期：</span>
        <strong class="text-slate-900">{{ isPaidTier ? formatExpiryDate(expiresAt) : '未开通' }}</strong>
        <span
          class="font-semibold"
          :class="
            status === 'expiring_soon'
              ? 'text-orange-600'
              : status === 'expired'
                ? 'text-rose-600'
                : 'text-emerald-700'
          "
        >
          ({{ formatDaysLeftText(status, daysLeft) }})
        </span>
      </div>
    </div>

    <!-- Dual Quota Bars Side-by-Side -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
      <!-- Quota 1: 人工牵线 -->
      <div class="rounded-xl bg-white/90 border border-rose-200/60 p-3 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-slate-800">💌 人工牵线</span>
          <span class="font-semibold text-rose-700 tabular-nums">{{ quotaRemainingText }}</span>
        </div>
        <div class="font-semibold text-slate-700 tabular-nums">
          {{ formatQuotaSummary(quotaUsed, quotaTotal) }}
        </div>
        <div v-if="quotaTotal > 0" class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            class="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400 transition-all"
            :style="{ width: `${quotaProgressPercent}%` }"
          />
        </div>
        <button
          v-if="canConsumeMatch"
          type="button"
          :disabled="submitting"
          class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition cursor-pointer min-h-[38px]"
          @click="emit('consumeOneQuota')"
        >
          <Loader2 v-if="submitting" class="w-3.5 h-3.5 animate-spin" />
          <MinusCircle v-else class="w-3.5 h-3.5" />
          核销 1 次牵线
        </button>
      </div>

      <!-- Quota 2: 线下约见 -->
      <div class="rounded-xl bg-white/90 border border-amber-200/70 p-3 space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-slate-800">☕ 线下约见</span>
          <span class="font-semibold text-amber-800 tabular-nums">{{ meetupRemainingText }}</span>
        </div>
        <div class="font-semibold text-slate-700 tabular-nums">
          {{ formatQuotaSummary(meetupUsed, meetupTotal) }}
        </div>
        <div v-if="meetupTotal > 0" class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div
            class="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all"
            :style="{ width: `${meetupProgressPercent}%` }"
          />
        </div>
        <button
          v-if="canConsumeMeetup"
          type="button"
          :disabled="submitting"
          class="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition cursor-pointer min-h-[38px]"
          @click="emit('consumeOneMeetup')"
        >
          <Loader2 v-if="submitting" class="w-3.5 h-3.5 animate-spin" />
          <MinusCircle v-else class="w-3.5 h-3.5" />
          核销 1 次约见
        </button>
      </div>
    </div>

    <p v-if="memberNote" class="text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
      <span class="text-slate-400">当前权益备注：</span>{{ memberNote }}
    </p>
  </div>
</template>
