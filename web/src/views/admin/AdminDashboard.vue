<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  CheckCircle2,
  RefreshCw,
  Calendar,
  AlertCircle,
  FileSpreadsheet,
  Loader2,
} from 'lucide-vue-next';
import { apiGet, apiFetchBlob, ApiError } from '@/api/client';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import DashboardKpiGrid from '@/features/admin/dashboard/DashboardKpiGrid.vue';
import ConversionFunnelCard from '@/features/admin/dashboard/ConversionFunnelCard.vue';
import DashboardCommissionCard from '@/features/admin/dashboard/DashboardCommissionCard.vue';
import DashboardStorageCard from '@/features/admin/dashboard/DashboardStorageCard.vue';
import MatchmakerLeaderboard from '@/features/admin/dashboard/MatchmakerLeaderboard.vue';
import type { AdminDashboardResponse, FunnelStageItem, MatchmakerStat } from '@/types';

type DatePreset = 'this_month' | 'last_month' | 'last_90d' | 'all' | 'custom';

const authStore = useAuthStore();
const { toastMsg, toastTone, showToast } = useToast(3600);

const loading = ref(false);
const errorMsg = ref('');
const dashboard = ref<AdminDashboardResponse | null>(null);

const activePreset = ref<DatePreset>('this_month');
const dateFrom = ref('');
const dateTo = ref('');
const exportingCommissions = ref(false);

function toLocalDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildTodayCompact(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function applyPreset(preset: Exclude<DatePreset, 'custom'>) {
  activePreset.value = preset;
  const now = new Date();
  if (preset === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    dateFrom.value = toLocalDateStr(start);
    dateTo.value = toLocalDateStr(now);
  } else if (preset === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    dateFrom.value = toLocalDateStr(start);
    dateTo.value = toLocalDateStr(end);
  } else if (preset === 'last_90d') {
    const start = new Date(now);
    start.setDate(start.getDate() - 89);
    dateFrom.value = toLocalDateStr(start);
    dateTo.value = toLocalDateStr(now);
  } else {
    dateFrom.value = '';
    dateTo.value = '';
  }
  void loadDashboard();
}

function handleCustomDateChange() {
  activePreset.value = 'custom';
}

async function loadDashboard() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const queryDateFrom =
      activePreset.value === 'all' ? '2000-01-01' : dateFrom.value || undefined;
    const queryDateTo =
      activePreset.value === 'all' ? undefined : dateTo.value || undefined;
    const data = await apiGet<AdminDashboardResponse>('/api/admin/dashboard', {
      dateFrom: queryDateFrom,
      dateTo: queryDateTo,
    });
    dashboard.value = data;
    if (data.storage) {
      authStore.adminStorage = data.storage;
    }
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载总览数据失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

async function handleExportCommissions() {
  if (exportingCommissions.value) return;
  exportingCommissions.value = true;
  errorMsg.value = '';
  try {
    const queryDateFrom = activePreset.value === 'all' ? undefined : dateFrom.value || undefined;
    const queryDateTo = activePreset.value === 'all' ? undefined : dateTo.value || undefined;
    const { blob, filename } = await apiFetchBlob('/api/admin/export/commissions', {
      dateFrom: queryDateFrom,
      dateTo: queryDateTo,
    });
    const downloadName = filename || `hongniang-commissions-${buildTodayCompact()}.xlsx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`财务提成对账单「${downloadName}」已开始下载`);
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : '导出财务提成对账单失败，请稍后重试';
    errorMsg.value = msg;
    showToast(msg, 'error');
  } finally {
    exportingCommissions.value = false;
  }
}

const summary = computed(() => dashboard.value?.summary ?? null);
const storage = computed(() => dashboard.value?.storage ?? authStore.adminStorage);
const stats = computed<MatchmakerStat[]>(() => dashboard.value?.matchmakerStats ?? []);
const funnelStages = computed<FunnelStageItem[]>(() => dashboard.value?.funnel ?? []);

const dateRangeLabel = computed(() => {
  if (activePreset.value === 'all' || (!dateFrom.value && !dateTo.value)) return '全部历史';
  if (dateFrom.value && dateTo.value) return `${dateFrom.value} 至 ${dateTo.value}`;
  if (dateFrom.value) return `${dateFrom.value} 起`;
  return `截至 ${dateTo.value}`;
});

const presetButtons: Array<{ key: Exclude<DatePreset, 'custom'>; label: string }> = [
  { key: 'this_month', label: '本月' },
  { key: 'last_month', label: '上月' },
  { key: 'last_90d', label: '近90天' },
  { key: 'all', label: '全部' },
];

onMounted(() => {
  applyPreset('this_month');
});
</script>

<template>
  <div class="space-y-6">
    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed top-5 right-5 z-60 max-w-sm rounded-xl px-4 py-3 shadow-lg border text-sm font-medium flex items-center gap-2"
        :class="
          toastTone === 'error'
            ? 'bg-rose-600 text-white border-rose-700'
            : 'bg-slate-900 text-white border-slate-800'
        "
      >
        <AlertCircle v-if="toastTone === 'error'" class="w-4 h-4 text-rose-100 shrink-0" />
        <CheckCircle2 v-else class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Page Header & Filter Bar -->
    <div class="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
      <div>
        <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">总览与业绩统计</h1>
        <p class="text-sm text-slate-500 mt-1">
          实时掌握红娘团队获客转化、成交提成财务核算与服务器磁盘健康状态
        </p>
      </div>

      <!-- Date Range Filter & Export Action -->
      <div class="flex flex-wrap items-center gap-2.5">
        <div
          class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-2.5 flex flex-wrap items-center gap-2"
        >
          <div class="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              v-for="preset in presetButtons"
              :key="preset.key"
              type="button"
              class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
              :class="
                activePreset === preset.key
                  ? 'bg-white text-rose-600 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
              @click="applyPreset(preset.key)"
            >
              {{ preset.label }}
            </button>
          </div>

          <div class="flex items-center gap-1.5 text-xs text-slate-500">
            <Calendar class="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            <input
              v-model="dateFrom"
              type="date"
              aria-label="开始日期"
              class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:border-rose-500"
              @change="handleCustomDateChange"
            />
            <span class="text-slate-400">至</span>
            <input
              v-model="dateTo"
              type="date"
              aria-label="结束日期"
              class="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:border-rose-500"
              @change="handleCustomDateChange"
            />
          </div>

          <button
            type="button"
            :disabled="loading"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-medium transition"
            @click="loadDashboard"
          >
            <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
            查询
          </button>
        </div>

        <button
          type="button"
          :disabled="exportingCommissions"
          class="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition"
          @click="handleExportCommissions"
        >
          <Loader2 v-if="exportingCommissions" class="w-4 h-4 animate-spin" />
          <FileSpreadsheet v-else class="w-4 h-4" />
          <span>
            {{ exportingCommissions ? '正在生成对账单...' : '一键导出财务提成对账单 (.xlsx)' }}
          </span>
        </button>
      </div>
    </div>

    <!-- Error Alert -->
    <div
      v-if="errorMsg"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3"
    >
      <div class="flex items-center gap-2">
        <AlertCircle class="w-4 h-4 shrink-0" />
        <span>{{ errorMsg }}</span>
      </div>
      <button
        type="button"
        class="text-xs font-semibold underline hover:text-rose-900 shrink-0"
        @click="loadDashboard"
      >
        重试
      </button>
    </div>

    <!-- Attention Alerts + 7 KPI Summary Cards -->
    <DashboardKpiGrid :summary="summary" :date-range-label="dateRangeLabel" />

    <!-- 7-Stage Conversion Funnel Visualization Card -->
    <ConversionFunnelCard
      :stages="funnelStages"
      :loading="loading"
      :date-range-label="dateRangeLabel"
    />

    <!-- Financial Commission Summary Section -->
    <DashboardCommissionCard :summary="summary" :date-range-label="dateRangeLabel" />

    <!-- 40G Disk Capacity Monitoring Card -->
    <DashboardStorageCard :storage="storage" />

    <!-- Matchmaker Performance & Commission Table / Mobile Cards -->
    <MatchmakerLeaderboard
      :stats="stats"
      :loading="loading"
      :date-range-label="dateRangeLabel"
    />
  </div>
</template>
