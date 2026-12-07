<script setup lang="ts">
import { History, ArrowRight, User } from 'lucide-vue-next';
import { MEMBERSHIP_LOG_ACTION_LABELS, type MembershipLogItem } from '@/types';
import { formatDateTime, formatMoney } from '@/api/client';
import {
  MEMBERSHIP_LOG_ACTION_BADGE,
  getFullTierLabel,
  formatExpiryDate,
} from './membershipHelpers';

defineProps<{
  logs: MembershipLogItem[];
  loading: boolean;
}>();

function formatSignedDays(days: number): string {
  if (days > 0) return `+${days}天`;
  if (days < 0) return `${days}天`;
  return '';
}

function formatSignedQuota(quota: number): string {
  if (quota > 0) return `+${quota}次`;
  if (quota < 0) return `${quota}次`;
  return '';
}
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <History class="w-4 h-4 text-rose-500" />
        <h4 class="text-sm font-bold text-slate-900">会员变动台账</h4>
        <span class="text-xs text-slate-400">共 {{ logs.length }} 条</span>
      </div>
      <span class="text-[11px] text-slate-400">全量留痕 · 财务可追溯</span>
    </div>

    <div v-if="loading && !logs.length" class="py-6 text-center text-xs text-slate-400">
      正在加载会员台账...
    </div>

    <div
      v-else-if="!logs.length"
      class="py-6 text-center text-xs text-slate-400 bg-slate-50/70 rounded-xl border border-dashed border-slate-200"
    >
      暂无会员开通、续费或额度核销记录
    </div>

    <div v-else class="max-h-56 overflow-y-auto pr-1 space-y-2.5">
      <div
        v-for="log in logs"
        :key="log.id"
        class="rounded-xl border border-slate-100 bg-slate-50/70 p-3 space-y-1.5 text-xs"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset"
              :class="MEMBERSHIP_LOG_ACTION_BADGE[log.action] || 'bg-slate-100 text-slate-600 ring-slate-300'"
            >
              {{ MEMBERSHIP_LOG_ACTION_LABELS[log.action] || log.action }}
            </span>

            <span
              v-if="formatSignedDays(log.deltaDays)"
              class="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold tabular-nums text-[11px]"
            >
              {{ formatSignedDays(log.deltaDays) }}
            </span>

            <span
              v-if="formatSignedQuota(log.deltaQuota)"
              class="inline-flex items-center px-1.5 py-0.5 rounded font-semibold tabular-nums text-[11px]"
              :class="
                log.deltaQuota > 0
                  ? 'bg-sky-50 text-sky-700'
                  : 'bg-violet-50 text-violet-700'
              "
            >
              牵线 {{ formatSignedQuota(log.deltaQuota) }}
            </span>

            <span
              v-if="log.deltaMeetup && formatSignedQuota(log.deltaMeetup)"
              class="inline-flex items-center px-1.5 py-0.5 rounded font-semibold tabular-nums text-[11px]"
              :class="
                log.deltaMeetup > 0
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-orange-50 text-orange-800'
              "
            >
              约见 {{ formatSignedQuota(log.deltaMeetup) }}
            </span>

            <span
              v-if="log.amountYuan > 0"
              class="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold tabular-nums text-[11px]"
            >
              {{ formatMoney(log.amountYuan) }}
            </span>
          </div>

          <span class="text-[11px] text-slate-400 tabular-nums">
            {{ formatDateTime(log.createdAt) }}
          </span>
        </div>

        <div class="flex items-center gap-1.5 text-[11px] text-slate-600 flex-wrap">
          <span class="font-medium text-slate-700">{{ getFullTierLabel(log.prevTier) }}</span>
          <ArrowRight class="w-3 h-3 text-slate-400 shrink-0" />
          <span class="font-semibold text-slate-900">{{ getFullTierLabel(log.nextTier) }}</span>
          <span
            v-if="log.prevExpiresAt || log.nextExpiresAt"
            class="text-slate-400 ml-1 tabular-nums"
          >
            (有效期：{{ log.prevExpiresAt ? formatExpiryDate(log.prevExpiresAt) : '无' }} →
            {{ log.nextExpiresAt ? formatExpiryDate(log.nextExpiresAt) : '无' }})
          </span>
        </div>

        <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <p v-if="log.note" class="text-slate-700 leading-relaxed">{{ log.note }}</p>
          <span v-else class="text-slate-400">无备注</span>
          <span class="inline-flex items-center gap-1 text-slate-400 shrink-0">
            <User class="w-3 h-3" />
            {{ log.operatorName || '系统' }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
