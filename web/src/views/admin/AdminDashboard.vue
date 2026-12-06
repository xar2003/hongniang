<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Users,
  UserPlus,
  CheckCircle2,
  Award,
  ShieldAlert,
  UserCheck,
  HardDrive,
  Database,
  Image as ImageIcon,
  RefreshCw,
  ArrowRight,
  Calendar,
  ExternalLink,
  AlertCircle,
  Fingerprint,
} from 'lucide-vue-next';
import { apiGet, ApiError, formatBytes } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import type { AdminDashboardResponse, MatchmakerStat, StorageAlertLevel } from '@/types';

type DatePreset = 'this_month' | 'last_month' | 'last_90d' | 'all' | 'custom';

const authStore = useAuthStore();

const loading = ref(false);
const errorMsg = ref('');
const dashboard = ref<AdminDashboardResponse | null>(null);

const activePreset = ref<DatePreset>('this_month');
const dateFrom = ref('');
const dateTo = ref('');

function toLocalDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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

const summary = computed(() => dashboard.value?.summary ?? null);
const storage = computed(() => dashboard.value?.storage ?? authStore.adminStorage);
const stats = computed<MatchmakerStat[]>(() => dashboard.value?.matchmakerStats ?? []);

const verifiedRate = computed(() => {
  if (!summary.value || summary.value.periodSubmissions <= 0) return '0%';
  return `${Math.round((summary.value.verifiedCount / summary.value.periodSubmissions) * 100)}%`;
});

const dateRangeLabel = computed(() => {
  if (activePreset.value === 'all' || (!dateFrom.value && !dateTo.value)) return '全部历史';
  if (dateFrom.value && dateTo.value) return `${dateFrom.value} 至 ${dateTo.value}`;
  if (dateFrom.value) return `${dateFrom.value} 起`;
  return `截至 ${dateTo.value}`;
});

const totalsRow = computed(() => {
  return stats.value.reduce(
    (acc, row) => {
      acc.totalCount += row.totalCount;
      acc.verifiedCount += row.verifiedCount;
      acc.matchedCount += row.matchedCount;
      acc.dealCount += row.dealCount;
      acc.settledCount += row.settledCount;
      acc.invalidCount += row.invalidCount;
      acc.collisionCount += row.collisionCount;
      return acc;
    },
    {
      totalCount: 0,
      verifiedCount: 0,
      matchedCount: 0,
      dealCount: 0,
      settledCount: 0,
      invalidCount: 0,
      collisionCount: 0,
    }
  );
});

const storageMeta = computed(() => {
  const level: StorageAlertLevel = storage.value?.level || 'ok';
  const map: Record<
    StorageAlertLevel,
    { label: string; badgeClass: string; barClass: string; textClass: string }
  > = {
    ok: {
      label: '状态健康',
      badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-700',
    },
    warn: {
      label: '预警 · 建议清理',
      badgeClass: 'bg-amber-50 text-amber-700 ring-amber-600/25',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-700',
    },
    critical: {
      label: '告急 · 尽快清理',
      badgeClass: 'bg-red-50 text-red-700 ring-red-600/25',
      barClass: 'bg-red-500',
      textClass: 'text-red-700',
    },
    blocked: {
      label: '已熔断 · 暂停传图',
      badgeClass: 'bg-rose-100 text-rose-800 ring-rose-700/30',
      barClass: 'bg-rose-700',
      textClass: 'text-rose-800',
    },
  };
  return map[level];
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
    <!-- Page Header & Filter Bar -->
    <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
      <div>
        <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">总览与业绩统计</h1>
        <p class="text-sm text-slate-500 mt-1">
          实时掌握红娘团队获客转化、提成核算明细与服务器磁盘健康状态
        </p>
      </div>

      <!-- Date Range Filter -->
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

    <!-- KPI Summary Cards (6 Cards) -->
    <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5 sm:gap-4">
      <!-- 1. 区间新增客户 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">区间新增客户</span>
          <div class="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <UserPlus class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-slate-900 tabular-nums">
            {{ summary ? summary.periodSubmissions : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1 truncate" :title="dateRangeLabel">
            {{ dateRangeLabel }}
          </div>
        </div>
      </div>

      <!-- 2. 累计总客户 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">累计总客户</span>
          <div class="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Users class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-slate-900 tabular-nums">
            {{ summary ? summary.totalSubmissions : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1">系统全量有效沉淀</div>
        </div>
      </div>

      <!-- 3. 已核实有效 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">已核实有效</span>
          <div class="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-emerald-700 tabular-nums">
            {{ summary ? summary.verifiedCount : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1">区间核实率 {{ verifiedRate }}</div>
        </div>
      </div>

      <!-- 4. 已成交 / 已结提成 -->
      <div
        class="bg-linear-to-br from-rose-50/80 to-amber-50/50 rounded-2xl border border-rose-200/80 shadow-2xs p-4 flex flex-col justify-between"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-rose-700">已成交 / 已结提成</span>
          <div class="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center">
            <Award class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="flex items-baseline gap-1.5 tabular-nums">
            <span class="text-2xl font-bold text-amber-700">
              {{ summary ? summary.dealCount : '-' }}
            </span>
            <span class="text-slate-400 text-sm">/</span>
            <span class="text-2xl font-bold text-rose-600">
              {{ summary ? summary.settledCount : '-' }}
            </span>
          </div>
          <div class="text-[11px] text-rose-700/80 mt-1">待结算与已结单数</div>
        </div>
      </div>

      <!-- 5. 撞单拦截数 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">撞单拦截数</span>
          <div class="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
            <ShieldAlert class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-orange-600 tabular-nums">
            {{ summary ? summary.collisionCount : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1">保护期内归属锁定</div>
        </div>
      </div>

      <!-- 6. 在职红娘数 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">在职红娘数</span>
          <div class="w-8 h-8 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
            <UserCheck class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="flex items-baseline gap-1 tabular-nums">
            <span class="text-2xl font-bold text-slate-900">
              {{ summary ? summary.activeMatchmakers : '-' }}
            </span>
            <span class="text-xs text-slate-400">
              / {{ summary ? summary.totalMatchmakers : '-' }}
            </span>
          </div>
          <div class="text-[11px] text-slate-400 mt-1">启用账号 / 团队总数</div>
        </div>
      </div>
    </div>

    <!-- 40G Disk Capacity Monitoring Card -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <HardDrive class="w-5 h-5" />
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base font-semibold text-slate-900">40G 服务器磁盘容量监控</h2>
              <span
                v-if="storage"
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
                :class="storageMeta.badgeClass"
              >
                {{ storageMeta.label }}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              达到 {{ storage?.warnPercent ?? 70 }}% 提醒 · {{ storage?.criticalPercent ?? 85 }}% 红色预警 ·
              {{ storage?.blockPercent ?? 95 }}% 自动熔断暂停传图
            </p>
          </div>
        </div>

        <RouterLink
          to="/admin/storage"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition shrink-0"
          :class="
            storage && storage.level !== 'ok'
              ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
              : 'bg-slate-900 hover:bg-slate-800 text-white'
          "
        >
          导出与清理
          <ArrowRight class="w-3.5 h-3.5" />
        </RouterLink>
      </div>

      <div v-if="storage" class="space-y-4">
        <!-- Progress Bar -->
        <div>
          <div class="flex items-baseline justify-between text-sm mb-1.5">
            <span class="font-medium text-slate-700">
              已用 <strong class="text-slate-900 tabular-nums">{{ formatBytes(storage.usedBytes) }}</strong>
              <span class="text-slate-400 mx-1">/</span>
              配额 <span class="tabular-nums">{{ formatBytes(storage.quotaBytes) }}</span>
            </span>
            <span class="font-bold tabular-nums" :class="storageMeta.textClass">
              {{ storage.usagePercent.toFixed(1) }}%
              <span class="text-xs font-normal text-slate-500 ml-1">
                （剩余 {{ formatBytes(storage.freeBytes) }}）
              </span>
            </span>
          </div>

          <div class="relative w-full h-3.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
            <div
              class="h-full rounded-full transition-all duration-500"
              :class="storageMeta.barClass"
              :style="{ width: `${Math.min(100, Math.max(1.5, storage.usagePercent))}%` }"
            />
            <!-- Threshold markers -->
            <div
              class="absolute top-0 bottom-0 w-px bg-amber-500/60"
              :style="{ left: `${storage.warnPercent}%` }"
              :title="`提醒线 ${storage.warnPercent}%`"
            />
            <div
              class="absolute top-0 bottom-0 w-px bg-red-500/70"
              :style="{ left: `${storage.criticalPercent}%` }"
              :title="`预警线 ${storage.criticalPercent}%`"
            />
          </div>
        </div>

        <!-- Storage Breakdown -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="rounded-xl bg-slate-50 border border-slate-200/60 px-4 py-3 flex items-center gap-3">
            <div class="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <ImageIcon class="w-4 h-4" />
            </div>
            <div class="min-w-0">
              <div class="text-xs text-slate-500">上传照片占用</div>
              <div class="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                {{ formatBytes(storage.uploadsBytes) }}
                <span class="text-xs font-normal text-slate-500">({{ storage.totalPhotos }} 张)</span>
              </div>
            </div>
          </div>

          <div class="rounded-xl bg-slate-50 border border-slate-200/60 px-4 py-3 flex items-center gap-3">
            <div class="w-9 h-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Database class="w-4 h-4" />
            </div>
            <div class="min-w-0">
              <div class="text-xs text-slate-500">SQLite 数据库占用</div>
              <div class="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                {{ formatBytes(storage.dbBytes) }}
                <span class="text-xs font-normal text-slate-500">({{ storage.totalSubmissions }} 条档案)</span>
              </div>
            </div>
          </div>

          <div class="rounded-xl bg-slate-50 border border-slate-200/60 px-4 py-3 flex items-center gap-3">
            <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Fingerprint class="w-4 h-4" />
            </div>
            <div class="min-w-0">
              <div class="text-xs text-slate-500">防撞单归属指纹</div>
              <div class="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                {{ storage.totalFingerprints }} 条
                <span class="text-xs font-normal text-emerald-600">（清理不丢失）</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="py-6 text-center text-sm text-slate-400">正在获取磁盘容量数据...</div>
    </section>

    <!-- Matchmaker Performance & Commission Table -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 class="text-base font-semibold text-slate-900">红娘业绩与提成统计表</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            统计口径：按提成归属红娘（{{ dateRangeLabel }}），便于每月直观核对成交与已结提成单数
          </p>
        </div>
        <RouterLink
          to="/admin/submissions"
          class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
        >
          进入全量客户明细
          <ExternalLink class="w-3.5 h-3.5" />
        </RouterLink>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[820px] text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
              <th class="py-3 pl-5 pr-3">红娘姓名</th>
              <th class="py-3 px-3">账号状态</th>
              <th class="py-3 px-3 text-right">区间线索数</th>
              <th class="py-3 px-3 text-right">已核实</th>
              <th class="py-3 px-3 text-right">跟进中</th>
              <th class="py-3 px-3 text-right text-amber-700">已成交</th>
              <th class="py-3 px-3 text-right text-rose-700">已结提成</th>
              <th class="py-3 px-3 text-right">无效数</th>
              <th class="py-3 px-3 text-right">撞单数</th>
              <th class="py-3 pl-3 pr-5 text-right">快捷查看</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-sm">
            <tr v-if="loading && !stats.length">
              <td colspan="10" class="py-10 text-center text-slate-400">正在加载业绩统计...</td>
            </tr>
            <tr v-else-if="!stats.length">
              <td colspan="10" class="py-10 text-center text-slate-400">暂无红娘业绩统计数据</td>
            </tr>
            <tr
              v-for="row in stats"
              :key="row.matchmakerId"
              class="hover:bg-rose-50/30 transition-colors"
            >
              <td class="py-3.5 pl-5 pr-3">
                <div class="font-medium text-slate-900">{{ row.displayName }}</div>
                <div class="text-xs text-slate-400">@{{ row.username }}</div>
              </td>
              <td class="py-3.5 px-3">
                <span
                  class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
                  :class="
                    row.isActive
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                      : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                  "
                >
                  {{ row.isActive ? '启用中' : '已停用' }}
                </span>
              </td>
              <td class="py-3.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                {{ row.totalCount }}
              </td>
              <td class="py-3.5 px-3 text-right text-emerald-700 tabular-nums">
                {{ row.verifiedCount }}
              </td>
              <td class="py-3.5 px-3 text-right text-violet-700 tabular-nums">
                {{ row.matchedCount }}
              </td>
              <td class="py-3.5 px-3 text-right font-bold text-amber-700 tabular-nums">
                {{ row.dealCount }}
              </td>
              <td class="py-3.5 px-3 text-right font-bold text-rose-600 tabular-nums">
                {{ row.settledCount }}
              </td>
              <td class="py-3.5 px-3 text-right text-slate-500 tabular-nums">
                {{ row.invalidCount }}
              </td>
              <td class="py-3.5 px-3 text-right tabular-nums">
                <span
                  v-if="row.collisionCount > 0"
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700"
                >
                  {{ row.collisionCount }}
                </span>
                <span v-else class="text-slate-400">0</span>
              </td>
              <td class="py-3.5 pl-3 pr-5 text-right">
                <RouterLink
                  :to="{ path: '/admin/submissions', query: { ownerId: String(row.matchmakerId) } }"
                  class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
                >
                  查看客户
                </RouterLink>
              </td>
            </tr>
          </tbody>
          <tfoot v-if="stats.length" class="bg-slate-50/90 border-t-2 border-slate-200/80 text-sm font-semibold">
            <tr>
              <td class="py-3 pl-5 pr-3 text-slate-900" colspan="2">
                合计（{{ stats.length }} 个账号）
              </td>
              <td class="py-3 px-3 text-right text-slate-900 tabular-nums">{{ totalsRow.totalCount }}</td>
              <td class="py-3 px-3 text-right text-emerald-700 tabular-nums">{{ totalsRow.verifiedCount }}</td>
              <td class="py-3 px-3 text-right text-violet-700 tabular-nums">{{ totalsRow.matchedCount }}</td>
              <td class="py-3 px-3 text-right text-amber-700 tabular-nums">{{ totalsRow.dealCount }}</td>
              <td class="py-3 px-3 text-right text-rose-600 tabular-nums">{{ totalsRow.settledCount }}</td>
              <td class="py-3 px-3 text-right text-slate-600 tabular-nums">{{ totalsRow.invalidCount }}</td>
              <td class="py-3 px-3 text-right text-orange-700 tabular-nums">{{ totalsRow.collisionCount }}</td>
              <td class="py-3 pl-3 pr-5" />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  </div>
</template>
