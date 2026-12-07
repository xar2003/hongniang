<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Wallet, Coins, BadgeCheck, Clock, ArrowRight } from 'lucide-vue-next';
import { formatMoney } from '@/api/client';
import type { AdminDashboardResponse } from '@/types';

defineProps<{
  summary: AdminDashboardResponse['summary'] | null;
  dateRangeLabel: string;
}>();
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
          <Wallet class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">提成财务核算汇总</h2>
            <span
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600"
            >
              {{ dateRangeLabel }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            精确按分核算成交合同额与红娘提成发放进度，点击顶部按钮可一键导出双 Sheet Excel 对账单
          </p>
        </div>
      </div>

      <RouterLink
        :to="{ path: '/admin/submissions', query: { status: 'deal' } }"
        class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 shrink-0"
      >
        查看待结算成交客户
        <ArrowRight class="w-3.5 h-3.5" />
      </RouterLink>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
      <!-- 1. 区间总成交额 -->
      <div class="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">区间总成交额</span>
          <div class="w-8 h-8 rounded-xl bg-slate-900 text-white flex items-center justify-center">
            <Wallet class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
            {{ summary ? formatMoney(summary.totalDealAmount) : '-' }}
          </div>
          <div class="text-[11px] text-slate-500 mt-1">
            区间成交签约合同总金额
          </div>
        </div>
      </div>

      <!-- 2. 区间应发提成 -->
      <div class="rounded-2xl bg-sky-50/50 border border-sky-200/70 p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-sky-700">区间应发提成</span>
          <div class="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
            <Coins class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-sky-900 tabular-nums tracking-tight">
            {{ summary ? formatMoney(summary.totalCommissionAmount) : '-' }}
          </div>
          <div class="text-[11px] text-sky-700/80 mt-1">
            含已结提成与待结提成总额
          </div>
        </div>
      </div>

      <!-- 3. 已结提成 -->
      <div class="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-emerald-700">已结提成</span>
          <div class="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <BadgeCheck class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-emerald-700 tabular-nums tracking-tight">
            {{ summary ? formatMoney(summary.settledCommissionAmount) : '-' }}
          </div>
          <div class="text-[11px] text-emerald-700/80 mt-1">
            已完成结算打款实发金额
          </div>
        </div>
      </div>

      <!-- 4. 待结提成 -->
      <div
        class="rounded-2xl bg-linear-to-br from-amber-50 via-rose-50/80 to-rose-100/60 border border-rose-200/90 shadow-2xs p-4 flex flex-col justify-between"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-rose-800">待结提成</span>
          <div class="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
            <Clock class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-extrabold text-rose-700 tabular-nums tracking-tight">
            {{ summary ? formatMoney(summary.pendingCommissionAmount) : '-' }}
          </div>
          <div class="text-[11px] text-amber-800 font-medium mt-1">
            待财务审核并结算发放金额
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
