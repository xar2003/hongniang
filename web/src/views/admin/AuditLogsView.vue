<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  ShieldAlert,
  ShieldCheck,
  Search,
  RotateCcw,
  RefreshCw,
  Settings,
  AlertTriangle,
  AlertCircle,
  Eye,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ExternalLink,
  UserCheck,
  Clock,
  SlidersHorizontal,
} from 'lucide-vue-next';
import { apiGet, ApiError, formatDateTime } from '@/api/client';
import {
  AUDIT_ACTION_LABELS,
  type AuditAction,
  type AuditLogItem,
  type AuditLogsResponse,
  type MatchmakerAdminItem,
  type TodayRevealUsageItem,
} from '@/types';

const ALL_ACTIONS: AuditAction[] = [
  'reveal_limit_hit',
  'reveal_pii',
  'export_data',
  'cleanup_archive',
  'admin_reassign',
  'collision_locked',
  'edit_profile',
  'update_commission',
  'initial_bind',
  'expired_rebind',
];

const ACTION_BADGE_CLASS: Record<AuditAction, string> = {
  reveal_limit_hit: 'bg-red-100 text-red-800 ring-red-600/30',
  reveal_pii: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  export_data: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  cleanup_archive: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  admin_reassign: 'bg-orange-50 text-orange-800 ring-orange-600/25',
  collision_locked: 'bg-orange-50 text-orange-800 ring-orange-600/25',
  edit_profile: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  update_commission: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  initial_bind: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  expired_rebind: 'bg-sky-50 text-sky-700 ring-sky-600/20',
};

const matchmakers = ref<MatchmakerAdminItem[]>([]);

const filters = ref({
  action: '' as '' | AuditAction,
  operatorId: '',
  keyword: '',
  dateFrom: '',
  dateTo: '',
});

const page = ref(1);
const pageSize = ref(30);
const total = ref(0);
const items = ref<AuditLogItem[]>([]);
const todayRevealUsage = ref<TodayRevealUsageItem[]>([]);
const dailyRevealLimit = ref(30);
const loading = ref(false);
const errorMsg = ref('');

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));

const sortedRevealUsage = computed(() => {
  return [...todayRevealUsage.value].sort((a, b) => {
    if (b.hitLimitToday !== a.hitLimitToday) return b.hitLimitToday - a.hitLimitToday;
    const ratioA = a.limit > 0 ? a.usedToday / a.limit : a.usedToday;
    const ratioB = b.limit > 0 ? b.usedToday / b.limit : b.usedToday;
    if (ratioB !== ratioA) return ratioB - ratioA;
    return b.usedToday - a.usedToday;
  });
});

const todayTotalReveals = computed(() =>
  todayRevealUsage.value.reduce((sum, row) => sum + row.usedToday, 0)
);

const highRiskCount = computed(() =>
  todayRevealUsage.value.filter((row) => isHighRiskUsage(row)).length
);

const hitLimitAccountsCount = computed(() =>
  todayRevealUsage.value.filter((row) => row.hitLimitToday > 0).length
);

function getUsagePercent(row: TodayRevealUsageItem): number {
  if (row.limit <= 0) return 0;
  return Math.min(100, Math.round((row.usedToday / row.limit) * 100));
}

function isHighRiskUsage(row: TodayRevealUsageItem): boolean {
  if (row.hitLimitToday > 0) return true;
  return row.limit > 0 && row.usedToday / row.limit >= 0.8;
}

function getActionBadgeClass(action: AuditAction): string {
  return ACTION_BADGE_CLASS[action] || 'bg-slate-100 text-slate-700 ring-slate-500/20';
}

function getActionLabel(action: AuditAction): string {
  return AUDIT_ACTION_LABELS[action] || action;
}

function getRoleLabel(role: AuditLogItem['operatorRole']): string {
  if (role === 'admin') return '总管理员';
  if (role === 'matchmaker') return '红娘';
  return '';
}

async function loadMatchmakers() {
  try {
    const res = await apiGet<{ items: MatchmakerAdminItem[] }>('/api/admin/matchmakers');
    matchmakers.value = res.items || [];
  } catch {
    // ignore silently
  }
}

async function loadAuditLogs(resetPage = false) {
  if (resetPage) page.value = 1;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<AuditLogsResponse>('/api/admin/audit-logs', {
      page: page.value,
      pageSize: pageSize.value,
      action: filters.value.action || undefined,
      operatorId: filters.value.operatorId || undefined,
      keyword: filters.value.keyword.trim() || undefined,
      dateFrom: filters.value.dateFrom || undefined,
      dateTo: filters.value.dateTo || undefined,
    });
    items.value = res.items || [];
    total.value = res.total || 0;
    todayRevealUsage.value = res.todayRevealUsage || [];
    dailyRevealLimit.value = Number.isFinite(res.dailyRevealLimit) ? res.dailyRevealLimit : 0;
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载安全审计日志失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  void loadAuditLogs(true);
}

function handleResetFilters() {
  filters.value = {
    action: '',
    operatorId: '',
    keyword: '',
    dateFrom: '',
    dateTo: '',
  };
  void loadAuditLogs(true);
}

function applyQuickAction(action: '' | AuditAction) {
  filters.value.action = action;
  void loadAuditLogs(true);
}

function filterByOperator(userId: number) {
  const target = String(userId);
  if (filters.value.operatorId === target) {
    filters.value.operatorId = '';
  } else {
    filters.value.operatorId = target;
  }
  void loadAuditLogs(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadAuditLogs(false);
}

const quickActionTabs: Array<{ key: '' | AuditAction; label: string }> = [
  { key: '', label: '全部操作' },
  { key: 'reveal_limit_hit', label: '触发上限告警' },
  { key: 'reveal_pii', label: '查看明文' },
  { key: 'export_data', label: '导出数据' },
  { key: 'admin_reassign', label: '归属改派' },
  { key: 'update_commission', label: '提成变更' },
];

onMounted(() => {
  void Promise.all([loadMatchmakers(), loadAuditLogs(true)]);
});
</script>

<template>
  <div class="space-y-6">
    <!-- Page Header -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div>
        <div class="flex items-center gap-2.5">
          <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            防飞单安全审计中心
          </h1>
          <span
            v-if="hitLimitAccountsCount > 0"
            class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 ring-1 ring-inset ring-red-600/30 text-xs font-semibold animate-pulse"
          >
            <ShieldAlert class="w-3.5 h-3.5" />
            今日 {{ hitLimitAccountsCount }} 人触发拦截
          </span>
        </div>
        <p class="text-sm text-slate-500 mt-1">
          全量追踪敏感手机号/身份证查看、数据导出、档案修改、提成变更与归属改派记录，防止客户资料异常流失
        </p>
      </div>

      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium shadow-2xs transition self-start sm:self-auto"
        @click="loadAuditLogs(false)"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
        刷新实时审计数据
      </button>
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
        @click="loadAuditLogs(false)"
      >
        重试
      </button>
    </div>

    <!-- ==================== Top Anti-Poaching Panel ==================== -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div
        class="px-5 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3"
      >
        <div class="flex items-start sm:items-center gap-3">
          <div
            class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            :class="
              highRiskCount > 0
                ? 'bg-red-600 text-white shadow-xs shadow-red-900/20'
                : 'bg-slate-900 text-white'
            "
          >
            <ShieldAlert v-if="highRiskCount > 0" class="w-5 h-5" />
            <ShieldCheck v-else class="w-5 h-5" />
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base font-semibold text-slate-900">今日红娘查看明文监控</h2>
              <span
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset"
                :class="
                  dailyRevealLimit === 0
                    ? 'bg-amber-50 text-amber-800 ring-amber-600/25'
                    : 'bg-slate-100 text-slate-700 ring-slate-500/20'
                "
              >
                {{ dailyRevealLimit === 0 ? '当前策略：不限制' : `当前策略：每日上限 ${dailyRevealLimit} 次` }}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              按北京时间自然日统计红娘查看客户明文联系方式次数（总管理员豁免）；达到 80% 或触发拦截将标红告警
            </p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 tabular-nums">
            <span>
              今日累计查看：<strong class="text-slate-900">{{ todayTotalReveals }}</strong> 次
            </span>
            <span class="text-slate-300">|</span>
            <span>
              高风险预警：
              <strong :class="highRiskCount > 0 ? 'text-red-600' : 'text-emerald-700'">
                {{ highRiskCount }}
              </strong>
              人
            </span>
          </div>

          <RouterLink
            to="/admin/storage"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shrink-0"
          >
            <Settings class="w-3.5 h-3.5" />
            调整查看上限
          </RouterLink>
        </div>
      </div>

      <div class="p-5">
        <div
          v-if="loading && !todayRevealUsage.length"
          class="py-8 text-center text-sm text-slate-400"
        >
          正在加载今日红娘明文查看统计...
        </div>
        <div
          v-else-if="!sortedRevealUsage.length"
          class="py-8 text-center text-sm text-slate-400"
        >
          今日暂无红娘明文查看统计数据
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <button
            v-for="row in sortedRevealUsage"
            :key="row.userId"
            type="button"
            class="text-left rounded-2xl border p-4 transition relative group"
            :class="[
              isHighRiskUsage(row)
                ? 'bg-red-50/70 border-red-200 hover:border-red-400'
                : 'bg-slate-50/60 border-slate-200/80 hover:border-rose-300 hover:bg-white',
              filters.operatorId === String(row.userId)
                ? 'ring-2 ring-rose-500 border-rose-500'
                : '',
            ]"
            @click="filterByOperator(row.userId)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <UserCheck
                    class="w-4 h-4 shrink-0"
                    :class="isHighRiskUsage(row) ? 'text-red-600' : 'text-slate-500'"
                  />
                  <span class="font-semibold text-sm text-slate-900 truncate">
                    {{ row.displayName }}
                  </span>
                </div>
                <div class="text-[11px] text-slate-400 mt-0.5 truncate">@{{ row.username }}</div>
              </div>

              <!-- Alert Status Chip -->
              <span
                v-if="row.hitLimitToday > 0"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold shrink-0 shadow-2xs"
              >
                <AlertTriangle class="w-3 h-3" />
                拦截 {{ row.hitLimitToday }} 次
              </span>
              <span
                v-else-if="isHighRiskUsage(row)"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 ring-1 ring-inset ring-red-600/25 text-[10px] font-semibold shrink-0"
              >
                接近上限 {{ getUsagePercent(row) }}%
              </span>
              <span
                v-else-if="row.usedToday > 0"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[10px] font-medium shrink-0"
              >
                正常
              </span>
              <span
                v-else
                class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[10px] shrink-0"
              >
                今日未查看
              </span>
            </div>

            <!-- Usage Numbers & Bar -->
            <div class="mt-3.5 space-y-1.5">
              <div class="flex items-baseline justify-between text-xs tabular-nums">
                <span class="text-slate-500 flex items-center gap-1">
                  <Eye class="w-3.5 h-3.5" />
                  今日查看次数
                </span>
                <span class="font-bold" :class="isHighRiskUsage(row) ? 'text-red-700' : 'text-slate-900'">
                  {{ row.usedToday }}
                  <span class="font-normal text-slate-400">
                    / {{ row.limit > 0 ? `${row.limit} 次` : '不限' }}
                  </span>
                </span>
              </div>

              <div
                v-if="row.limit > 0"
                class="w-full h-2 rounded-full overflow-hidden"
                :class="isHighRiskUsage(row) ? 'bg-red-200/70' : 'bg-slate-200/80'"
              >
                <div
                  class="h-full rounded-full transition-all duration-500"
                  :class="
                    isHighRiskUsage(row)
                      ? 'bg-red-600'
                      : getUsagePercent(row) >= 50
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                  "
                  :style="{ width: `${row.usedToday > 0 ? Math.max(4, getUsagePercent(row)) : 0}%` }"
                />
              </div>
              <div v-else class="text-[11px] text-slate-400">
                未配置单日硬上限（建议前往系统设置开启防飞单限额）
              </div>
            </div>

            <div class="mt-2.5 flex items-center justify-between text-[11px]">
              <span
                :class="
                  filters.operatorId === String(row.userId)
                    ? 'text-rose-600 font-semibold'
                    : 'text-slate-400 group-hover:text-rose-600'
                "
              >
                {{
                  filters.operatorId === String(row.userId)
                    ? '已筛选该操作人日志（点击取消）'
                    : '点击筛选该红娘审计日志'
                }}
              </span>
            </div>
          </button>
        </div>
      </div>
    </section>

    <!-- ==================== Audit Log Filters ==================== -->
    <form
      class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 space-y-3.5"
      @submit.prevent="handleSearch"
    >
      <!-- Quick Filter Tabs -->
      <div class="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-100">
        <span class="inline-flex items-center gap-1 text-xs font-medium text-slate-400 mr-1">
          <SlidersHorizontal class="w-3.5 h-3.5" />
          快捷视图：
        </span>
        <button
          v-for="tab in quickActionTabs"
          :key="tab.key || 'all'"
          type="button"
          class="px-2.5 py-1 rounded-lg text-xs font-medium transition"
          :class="
            filters.action === tab.key
              ? tab.key === 'reveal_limit_hit'
                ? 'bg-red-600 text-white shadow-2xs'
                : 'bg-rose-600 text-white shadow-2xs'
              : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
          "
          @click="applyQuickAction(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <!-- Keyword -->
        <div class="sm:col-span-2">
          <label class="block text-xs font-medium text-slate-500 mb-1">关键词检索</label>
          <div class="relative">
            <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              v-model="filters.keyword"
              type="text"
              placeholder="客户姓名 / 审计详情 / 操作原因"
              class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>
        </div>

        <!-- Action Dropdown -->
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">审计操作类型</label>
          <select
            v-model="filters.action"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
          >
            <option value="">全部操作类型</option>
            <option v-for="act in ALL_ACTIONS" :key="act" :value="act">
              {{ AUDIT_ACTION_LABELS[act] }}
            </option>
          </select>
        </div>

        <!-- Operator Dropdown -->
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">操作人筛选</label>
          <select
            v-model="filters.operatorId"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
          >
            <option value="">全部操作人</option>
            <option v-for="m in matchmakers" :key="m.id" :value="String(m.id)">
              {{ m.displayName }} (@{{ m.username }}){{ m.role === 'admin' ? ' [管理员]' : '' }}
            </option>
          </select>
        </div>

        <!-- Date Range -->
        <div class="sm:col-span-2">
          <label class="block text-xs font-medium text-slate-500 mb-1">操作日期范围</label>
          <div class="flex items-center gap-1.5">
            <input
              v-model="filters.dateFrom"
              type="date"
              aria-label="开始日期"
              class="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700 bg-white focus:border-rose-500"
            />
            <span class="text-xs text-slate-400 shrink-0">至</span>
            <input
              v-model="filters.dateTo"
              type="date"
              aria-label="结束日期"
              class="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700 bg-white focus:border-rose-500"
            />
          </div>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div class="flex items-center gap-2 text-xs text-slate-500">
          <span>每页显示：</span>
          <select
            v-model.number="pageSize"
            class="rounded-lg border border-slate-200 px-2.5 py-1 text-xs bg-white focus:border-rose-500"
            @change="handleSearch"
          >
            <option :value="30">30 条</option>
            <option :value="50">50 条</option>
            <option :value="100">100 条</option>
          </select>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium transition"
            @click="handleResetFilters"
          >
            <RotateCcw class="w-3.5 h-3.5" />
            重置筛选
          </button>
          <button
            type="submit"
            :disabled="loading"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition"
          >
            <Search class="w-3.5 h-3.5" />
            查询审计日志
          </button>
        </div>
      </div>
    </form>

    <!-- ==================== Audit Log Stream Table ==================== -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
        <div class="flex items-center gap-2">
          <Clock class="w-4 h-4 text-slate-400" />
          <span>
            共查询到 <strong class="text-slate-900">{{ total }}</strong> 条审计日志记录
          </span>
        </div>
        <span class="hidden sm:inline">点击关联客户可直接跳转查看客户详情档案</span>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[960px] text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
              <th class="py-3 pl-5 pr-3 whitespace-nowrap">发生时间</th>
              <th class="py-3 px-3 whitespace-nowrap">安全动作</th>
              <th class="py-3 px-3 whitespace-nowrap">操作人</th>
              <th class="py-3 px-3 whitespace-nowrap">目标客户</th>
              <th class="py-3 px-3 whitespace-nowrap">归属变动</th>
              <th class="py-3 pl-3 pr-5">操作详情与原因</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-sm">
            <tr v-if="loading && !items.length">
              <td colspan="6" class="py-12 text-center text-slate-400">正在加载安全审计日志...</td>
            </tr>
            <tr v-else-if="!items.length">
              <td colspan="6" class="py-12 text-center text-slate-400">暂无符合条件的安全审计记录</td>
            </tr>
            <tr
              v-for="log in items"
              :key="log.id"
              class="transition-colors"
              :class="
                log.action === 'reveal_limit_hit'
                  ? 'bg-red-50/45 hover:bg-red-50/80'
                  : 'hover:bg-slate-50/80'
              "
            >
              <!-- Timestamp -->
              <td class="py-3.5 pl-5 pr-3 text-xs text-slate-600 tabular-nums whitespace-nowrap align-top">
                {{ formatDateTime(log.createdAt) }}
              </td>

              <!-- Action Badge -->
              <td class="py-3.5 px-3 whitespace-nowrap align-top">
                <span
                  class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset"
                  :class="getActionBadgeClass(log.action)"
                >
                  <ShieldAlert v-if="log.action === 'reveal_limit_hit'" class="w-3.5 h-3.5 shrink-0" />
                  {{ getActionLabel(log.action) }}
                </span>
              </td>

              <!-- Operator -->
              <td class="py-3.5 px-3 whitespace-nowrap align-top">
                <div class="flex items-center gap-1.5">
                  <span class="font-medium text-slate-900 text-xs sm:text-sm">
                    {{ log.operatorName || '系统自动引擎' }}
                  </span>
                  <span
                    v-if="log.operatorRole"
                    class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium"
                    :class="
                      log.operatorRole === 'admin'
                        ? 'bg-slate-900 text-white'
                        : 'bg-rose-50 text-rose-700'
                    "
                  >
                    {{ getRoleLabel(log.operatorRole) }}
                  </span>
                </div>
              </td>

              <!-- Target Customer -->
              <td class="py-3.5 px-3 whitespace-nowrap align-top">
                <RouterLink
                  v-if="log.submissionId"
                  :to="{
                    path: '/admin/submissions',
                    query: { submissionId: String(log.submissionId) },
                  }"
                  class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
                >
                  <span class="font-mono text-slate-400">#{{ log.submissionId }}</span>
                  <span>{{ log.submissionFullName || '查看客户' }}</span>
                  <ExternalLink class="w-3 h-3" />
                </RouterLink>
                <span v-else class="text-xs text-slate-400">-</span>
              </td>

              <!-- Ownership Flow -->
              <td class="py-3.5 px-3 whitespace-nowrap align-top">
                <div
                  v-if="log.fromMatchmakerName || log.toMatchmakerName"
                  class="inline-flex items-center gap-1 text-xs text-slate-700"
                >
                  <span v-if="log.fromMatchmakerName" class="text-slate-600">
                    {{ log.fromMatchmakerName }}
                  </span>
                  <ArrowRight
                    v-if="log.fromMatchmakerName && log.toMatchmakerName"
                    class="w-3.5 h-3.5 text-slate-400 shrink-0"
                  />
                  <span v-if="log.toMatchmakerName" class="font-semibold text-slate-900">
                    {{ log.toMatchmakerName }}
                  </span>
                </div>
                <span v-else class="text-xs text-slate-400">-</span>
              </td>

              <!-- Reason / Details -->
              <td class="py-3.5 pl-3 pr-5 align-top">
                <p
                  class="text-xs leading-relaxed break-words max-w-md"
                  :class="
                    log.action === 'reveal_limit_hit'
                      ? 'text-red-800 font-medium'
                      : 'text-slate-600'
                  "
                >
                  {{ log.reason || '-' }}
                </p>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Pagination Footer -->
      <div
        v-if="total > 0"
        class="px-5 py-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600"
      >
        <div>
          第 <strong class="text-slate-900">{{ page }}</strong> / {{ totalPages }} 页 · 共
          <strong class="text-slate-900">{{ total }}</strong> 条审计日志
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="page <= 1 || loading"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
            @click="goToPage(page - 1)"
          >
            <ChevronLeft class="w-3.5 h-3.5" />
            上一页
          </button>
          <button
            type="button"
            :disabled="page >= totalPages || loading"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
            @click="goToPage(page + 1)"
          >
            下一页
            <ChevronRight class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
