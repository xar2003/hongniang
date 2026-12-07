<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  QrCode,
  FileEdit,
  Eye,
  Sparkles,
  Wallet,
  AlertTriangle,
  UserPlus,
  BarChart3,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next';
import type { MatchmakerOverview } from '@/types';
import { formatMoney } from '@/api/client';

const props = defineProps<{
  displayName: string;
  overview: MatchmakerOverview | null;
  loadingOverview: boolean;
}>();

const emit = defineEmits<{
  openQuickCreate: [];
}>();

// Smart responsive default: Desktop (>=1024px) opens rich & expanded; Mobile/Tablet opens compact
const showMetrics = ref(typeof window !== 'undefined' ? window.innerWidth >= 1024 : false);

const revealQuotaTone = computed<'normal' | 'warn' | 'reached'>(() => {
  const limit = props.overview?.dailyRevealLimit ?? 0;
  const used = props.overview?.dailyRevealUsed ?? 0;
  if (limit <= 0) return 'normal';
  if (used >= limit) return 'reached';
  if (used / limit >= 0.8 || limit - used <= 3) return 'warn';
  return 'normal';
});

const kpiCards = computed(() => [
  { label: '总线索数', value: props.overview?.totalCount ?? 0, accent: 'text-slate-900', bg: 'bg-slate-50' },
  { label: '本月新增', value: props.overview?.thisMonthCount ?? 0, accent: 'text-rose-600', bg: 'bg-rose-50/70' },
  { label: '已核实有效', value: props.overview?.verifiedCount ?? 0, accent: 'text-emerald-700', bg: 'bg-emerald-50/70' },
  { label: '已成交', value: props.overview?.dealCount ?? 0, accent: 'text-amber-700', bg: 'bg-amber-50/70' },
  { label: '已结提成', value: props.overview?.settledCount ?? 0, accent: 'text-rose-700', bg: 'bg-pink-50/80' },
  { label: '撞单保护', value: props.overview?.collisionCount ?? 0, accent: 'text-orange-700', bg: 'bg-orange-50/70' },
]);
</script>

<template>
  <div class="space-y-3">
    <!-- Compact 1-Line Top Bar -->
    <section
      class="bg-white rounded-2xl shadow-xs border border-slate-100 px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5"
    >
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
        <div class="flex items-center gap-1.5 min-w-0">
          <Sparkles class="w-4 h-4 text-rose-500 shrink-0" />
          <h2 class="text-sm sm:text-base font-bold text-slate-900 truncate">
            你好，{{ displayName || '专属红娘' }}
          </h2>
        </div>
        <span class="text-xs text-slate-500 tabular-nums whitespace-nowrap">
          共
          <strong class="text-slate-800">{{ loadingOverview && !overview ? '…' : overview?.totalCount ?? 0 }}</strong>
          客 · 待结
          <strong class="text-amber-700">{{ loadingOverview && !overview ? '…' : formatMoney(overview?.pendingCommission) }}</strong>
        </span>
      </div>

      <div class="flex items-center gap-2 shrink-0 flex-wrap">
        <button
          type="button"
          class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#9f1239] to-[#c41010] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-xs transition min-h-[40px] cursor-pointer"
          @click="emit('openQuickCreate')"
        >
          <UserPlus class="w-4 h-4 text-amber-200 shrink-0" />
          <span>➕ 快速录客</span>
        </button>

        <button
          type="button"
          :aria-expanded="showMetrics"
          class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition min-h-[40px] cursor-pointer"
          :class="
            showMetrics
              ? 'border-rose-300 bg-rose-50 text-rose-700'
              : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
          "
          @click="showMetrics = !showMetrics"
        >
          <BarChart3 class="w-3.5 h-3.5 text-rose-500 shrink-0" />
          <span>📊 业绩与提成</span>
          <ChevronUp v-if="showMetrics" class="w-3.5 h-3.5 shrink-0" />
          <ChevronDown v-else class="w-3.5 h-3.5 shrink-0" />
        </button>

        <!-- Desktop-only Quick Shortcuts (mobile uses bottom nav & compact top header) -->
        <router-link
          to="/m/qrcode"
          class="hidden lg:inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold transition min-h-[40px]"
        >
          <QrCode class="w-3.5 h-3.5" />
          二维码海报
        </router-link>
        <router-link
          to="/m/form"
          class="hidden lg:inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition min-h-[40px]"
        >
          <FileEdit class="w-3.5 h-3.5" />
          编辑表单
        </router-link>
      </div>
    </section>

    <!-- Collapsible KPI + Personal Commission Overview -->
    <div v-if="showMetrics" class="space-y-3">
      <!-- KPI Cards -->
      <section class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
        <div
          v-for="card in kpiCards"
          :key="card.label"
          class="bg-white rounded-2xl shadow-xs border border-slate-100 p-3.5 flex flex-col justify-between"
        >
          <span class="text-xs text-slate-500 font-medium">{{ card.label }}</span>
          <div class="mt-1.5 flex items-baseline justify-between">
            <span class="text-xl sm:text-2xl font-bold tracking-tight tabular-nums" :class="card.accent">
              {{ loadingOverview && !overview ? '…' : card.value }}
            </span>
            <span class="w-2 h-2 rounded-full" :class="card.bg" />
          </div>
        </div>
      </section>

      <!-- Personal Commission Overview & Daily Reveal Quota -->
      <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-4 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Wallet class="w-4 h-4 text-rose-500" />
            <h3 class="text-sm font-bold text-slate-900">个人提成财务概览</h3>
            <span class="text-[11px] text-slate-400">由总管理员统一核算结算</span>
          </div>

          <div
            v-if="overview && overview.dailyRevealLimit > 0"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium self-start sm:self-auto"
            :class="
              revealQuotaTone === 'reached'
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : revealQuotaTone === 'warn'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
            "
          >
            <AlertTriangle
              v-if="revealQuotaTone !== 'normal'"
              class="w-3.5 h-3.5 shrink-0"
              :class="revealQuotaTone === 'reached' ? 'text-rose-600' : 'text-amber-600'"
            />
            <Eye v-else class="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span>
              今日查看明文：
              <strong class="font-semibold tabular-nums">
                {{ overview.dailyRevealUsed }} / {{ overview.dailyRevealLimit }}
              </strong>
              次
            </span>
            <span v-if="revealQuotaTone === 'reached'" class="ml-0.5 rounded bg-rose-600 text-white px-1.5 py-0.5 text-[10px]">
              已达上限
            </span>
            <span v-else-if="revealQuotaTone === 'warn'" class="ml-0.5 rounded bg-amber-500 text-white px-1.5 py-0.5 text-[10px]">
              接近上限
            </span>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div class="rounded-xl bg-slate-50/80 border border-slate-100 px-3.5 py-2.5">
            <span class="text-[11px] text-slate-500 block">累计成交额</span>
            <span class="text-base font-bold text-slate-900 tabular-nums mt-0.5 block">
              {{ loadingOverview && !overview ? '…' : formatMoney(overview?.dealAmount) }}
            </span>
          </div>
          <div class="rounded-xl bg-rose-50/50 border border-rose-100/80 px-3.5 py-2.5">
            <span class="text-[11px] text-rose-600/90 block">应发提成总额</span>
            <span class="text-base font-bold text-rose-700 tabular-nums mt-0.5 block">
              {{ loadingOverview && !overview ? '…' : formatMoney(overview?.totalCommission) }}
            </span>
          </div>
          <div class="rounded-xl bg-emerald-50/60 border border-emerald-100/80 px-3.5 py-2.5">
            <span class="text-[11px] text-emerald-700/90 block">已结提成</span>
            <span class="text-base font-bold text-emerald-700 tabular-nums mt-0.5 block">
              {{ loadingOverview && !overview ? '…' : formatMoney(overview?.settledCommission) }}
            </span>
          </div>
          <div class="rounded-xl bg-amber-50/70 border border-amber-100/80 px-3.5 py-2.5">
            <span class="text-[11px] text-amber-700/90 block">待结提成</span>
            <span class="text-base font-bold text-amber-700 tabular-nums mt-0.5 block">
              {{ loadingOverview && !overview ? '…' : formatMoney(overview?.pendingCommission) }}
            </span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
