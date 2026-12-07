<script setup lang="ts">
import { computed } from 'vue';
import { Crown, CalendarClock, ArrowUpRight } from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import {
  getFullTierLabel,
  getMemberStatusLabel,
  formatExpiryDate,
  formatDaysLeftText,
  formatCompactQuotaPill,
  isActiveVipStatus,
} from './membershipHelpers';

const props = defineProps<{
  detail: SubmissionItem;
}>();

const emit = defineEmits<{
  openMembership: [];
}>();

const status = computed(() => props.detail.memberStatus || 'free');
const tier = computed(() => props.detail.memberTier || 'free');
const isVipActive = computed(() => isActiveVipStatus(status.value));

const containerClass = computed(() => {
  if (status.value === 'active') {
    return 'bg-gradient-to-r from-[#fffbeb] via-[#fef3c7]/60 to-[#fff1f2]/70 border-amber-300/80';
  }
  if (status.value === 'expiring_soon') {
    return 'bg-gradient-to-r from-amber-50 via-orange-50/70 to-rose-50/50 border-amber-400/80';
  }
  if (status.value === 'expired') {
    return 'bg-slate-50 border-slate-200/90';
  }
  return 'bg-white border-slate-200/80';
});

const statusPillClass = computed(() => {
  if (status.value === 'active') return 'bg-amber-500 text-white';
  if (status.value === 'expiring_soon') return 'bg-orange-500 text-white';
  if (status.value === 'expired') return 'bg-slate-200 text-slate-600';
  return 'bg-slate-100 text-slate-500';
});
</script>

<template>
  <div class="rounded-2xl border p-3.5 sm:p-4 transition" :class="containerClass">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="space-y-1.5 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span
            class="inline-flex items-center gap-1 text-sm font-bold"
            :class="isVipActive ? 'text-amber-950' : 'text-slate-800'"
          >
            <Crown
              class="w-4 h-4 shrink-0"
              :class="
                isVipActive
                  ? 'text-amber-500'
                  : status === 'expired'
                    ? 'text-slate-400'
                    : 'text-amber-400'
              "
            />
            <span>{{ tier === 'free' ? '普通嘉宾（未开通 VIP）' : getFullTierLabel(tier) }}</span>
          </span>
          <span
            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold"
            :class="statusPillClass"
          >
            {{ getMemberStatusLabel(status) }}
          </span>
        </div>

        <div
          v-if="tier !== 'free' || status !== 'free'"
          class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs"
          :class="status === 'expired' ? 'text-slate-500' : 'text-amber-900/85'"
        >
          <span class="inline-flex items-center gap-1 tabular-nums">
            <CalendarClock class="w-3.5 h-3.5 shrink-0 opacity-75" />
            到期：<strong>{{ formatExpiryDate(detail.memberExpiresAt) }}</strong>
            <span class="ml-0.5 font-semibold">
              ({{ formatDaysLeftText(status, detail.memberDaysLeft) }})
            </span>
          </span>
          <span
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/85 border border-rose-200/70 text-rose-800 text-[11px] font-semibold tabular-nums"
          >
            💌 牵线 {{ formatCompactQuotaPill(detail.memberQuotaUsed, detail.memberQuotaTotal) }}
          </span>
          <span
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/85 border border-amber-300/70 text-amber-900 text-[11px] font-semibold tabular-nums"
          >
            ☕ 约见 {{ formatCompactQuotaPill(detail.memberMeetupUsed, detail.memberMeetupTotal) }}
          </span>
        </div>

        <p
          v-else
          class="text-xs text-slate-500"
        >
          可为嘉宾开通季度/年度/尊享 VIP 套餐，自动追踪有效期、续费台账与人工牵线核销次数。
        </p>

        <p
          v-if="detail.memberNote"
          class="text-[11px] text-slate-600 bg-white/75 rounded-lg px-2.5 py-1 border border-amber-200/50 truncate"
          :title="detail.memberNote"
        >
          权益备注：{{ detail.memberNote }}
        </p>
      </div>

      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 cursor-pointer shadow-2xs"
        :class="
          isVipActive
            ? 'bg-gradient-to-r from-[#9f1239] to-[#c41010] hover:opacity-95 text-white'
            : status === 'expired'
              ? 'bg-amber-500 hover:bg-amber-600 text-white'
              : 'bg-gradient-to-r from-amber-500 to-amber-600 hover:opacity-95 text-white'
        "
        @click="emit('openMembership')"
      >
        <Crown class="w-3.5 h-3.5" />
        <span>{{ tier === 'free' ? '开通 VIP 会员' : '管理/续费 VIP' }}</span>
        <ArrowUpRight class="w-3.5 h-3.5 opacity-80" />
      </button>
    </div>
  </div>
</template>
