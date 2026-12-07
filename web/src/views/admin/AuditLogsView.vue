<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import {
  ShieldAlert,
  Search,
  RotateCcw,
  RefreshCw,
  AlertCircle,
  SlidersHorizontal,
  Fingerprint,
  ClipboardList,
} from 'lucide-vue-next';
import { apiGet, ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import TodayRevealUsageCard from '@/features/admin/audit/TodayRevealUsageCard.vue';
import AuditLogTable from '@/features/admin/audit/AuditLogTable.vue';
import AttributionFingerprintsTab from '@/features/admin/audit/AttributionFingerprintsTab.vue';
import {
  AUDIT_ACTION_LABELS,
  type AuditAction,
  type AuditLogItem,
  type AuditLogsResponse,
  type MatchmakerAdminItem,
  type TodayRevealUsageItem,
} from '@/types';

const route = useRoute();
const authStore = useAuthStore();
const activeTab = ref<'logs' | 'fingerprints'>(
  route.query.tab === 'fingerprints' ? 'fingerprints' : 'logs'
);

const ALL_ACTIONS: AuditAction[] = [
  'reveal_limit_hit',
  'purge_submission',
  'reveal_pii',
  'export_data',
  'cleanup_archive',
  'admin_reassign',
  'collision_locked',
  'profile_change_review',
  'client_pause',
  'edit_profile',
  'update_commission',
  'update_membership',
  'board_ban',
  'board_moderate',
  'fingerprint_manage',
  'initial_bind',
  'expired_rebind',
];

const quickActionTabs: Array<{ key: '' | AuditAction; label: string }> = [
  { key: '', label: '全部操作' },
  { key: 'reveal_limit_hit', label: '触发上限告警' },
  { key: 'reveal_pii', label: '查看明文' },
  { key: 'export_data', label: '导出数据' },
  { key: 'admin_reassign', label: '归属改派' },
  { key: 'update_commission', label: '提成变更' },
  { key: 'update_membership', label: 'VIP会员变更' },
  { key: 'fingerprint_manage', label: '防撞单指纹管理' },
];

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

const hitLimitAccountsCount = computed(() =>
  todayRevealUsage.value.filter((row) => row.hitLimitToday > 0).length
);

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
  filters.value.operatorId = filters.value.operatorId === target ? '' : target;
  void loadAuditLogs(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadAuditLogs(false);
}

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
        v-if="activeTab === 'logs'"
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium shadow-2xs transition self-start sm:self-auto cursor-pointer"
        @click="loadAuditLogs(false)"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
        刷新实时审计数据
      </button>
    </div>

    <!-- 2-Tab Pill Switcher -->
    <div class="inline-flex rounded-2xl bg-slate-100 p-1 gap-1 border border-slate-200/70">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer"
        :class="
          activeTab === 'logs'
            ? 'bg-white text-[#C41010] shadow-2xs'
            : 'text-slate-600 hover:text-slate-900'
        "
        @click="activeTab = 'logs'"
      >
        <ClipboardList class="w-4 h-4" />
        安全审计日志
      </button>
      <button
        v-if="authStore.isAdmin"
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer"
        :class="
          activeTab === 'fingerprints'
            ? 'bg-white text-[#C41010] shadow-2xs'
            : 'text-slate-600 hover:text-slate-900'
        "
        @click="activeTab = 'fingerprints'"
      >
        <Fingerprint class="w-4 h-4" />
        防撞单指纹管理
      </button>
    </div>

    <!-- Tab 2: Admin-Only Attribution Fingerprints (lazy mounted) -->
    <AttributionFingerprintsTab
      v-if="activeTab === 'fingerprints' && authStore.isAdmin"
      :matchmakers="matchmakers"
    />

    <!-- Tab 1: Audit Logs -->
    <template v-else>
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

    <!-- Top Anti-Poaching Panel -->
    <TodayRevealUsageCard
      :usage="todayRevealUsage"
      :daily-reveal-limit="dailyRevealLimit"
      :loading="loading"
      :selected-operator-id="filters.operatorId"
      @select-operator="filterByOperator"
    />

    <!-- Audit Log Filters -->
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

    <!-- Audit Log Stream Table / Mobile Cards -->
    <AuditLogTable
      :items="items"
      :total="total"
      :page="page"
      :total-pages="totalPages"
      :loading="loading"
      @page-change="goToPage"
    />
    </template>
  </div>
</template>
