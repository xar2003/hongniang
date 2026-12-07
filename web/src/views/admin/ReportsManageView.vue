<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  UserX,
  EyeOff,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ExternalLink,
  MessageSquare,
  User,
  Clock,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Ban,
} from 'lucide-vue-next';
import { apiGet, apiPost, ApiError, formatDateTime } from '@/api/client';
import { useToast } from '@/composables/useToast';
import BoardBanModal from '@/features/admin/BoardBanModal.vue';
import {
  REPORT_REASON_LABELS,
  type BoardBanDuration,
  type ContentReportItem,
  type ReportStatus,
} from '@/types';

type ReportStatusFilter = ReportStatus | '';
type ReportHandleAction = 'unlist_guest' | 'hide_post' | 'resolve_only' | 'dismiss';

interface AdminReportsResponse {
  items: ContentReportItem[];
  total?: number;
  pendingCount?: number;
  page?: number;
  pageSize?: number;
}

const { toastMsg, toastTone, showToast } = useToast(3200);

const STATUS_TABS: Array<{ key: ReportStatusFilter; label: string }> = [
  { key: 'pending', label: '待处置' },
  { key: 'resolved', label: '已处置' },
  { key: 'dismissed', label: '已驳回' },
  { key: '', label: '全部' },
];

const statusFilter = ref<ReportStatusFilter>('pending');
const page = ref(1);
const pageSize = 20;
const total = ref(0);
const pendingCount = ref(0);
const items = ref<ContentReportItem[]>([]);
const loading = ref(false);
const errorMsg = ref('');
const busyReportId = ref<number | null>(null);
const handleNotes = ref<Record<number, string>>({});

const banModal = ref<{
  open: boolean;
  submissionId: number | null;
  guestName: string;
  guestCode?: string;
}>({
  open: false,
  submissionId: null,
  guestName: '',
});

function openBanForReport(report: ContentReportItem) {
  if (!report.targetSubmissionId) return;
  banModal.value = {
    open: true,
    submissionId: report.targetSubmissionId,
    guestName: report.targetFullName || report.targetGuestCode || '被举报嘉宾',
    guestCode: report.targetGuestCode || undefined,
  };
}

async function handleBanUpdated(payload: { duration: BoardBanDuration; message: string }) {
  showToast(payload.message);
  await loadReports(false);
}

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

async function loadReports(resetPage = false) {
  if (resetPage) page.value = 1;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<AdminReportsResponse>('/api/admin/reports', {
      page: page.value,
      pageSize,
      status: statusFilter.value || undefined,
    });
    items.value = res.items || [];
    total.value = Number(res.total ?? items.value.length);
    if (typeof res.pendingCount === 'number') {
      pendingCount.value = res.pendingCount;
    } else if (statusFilter.value === 'pending') {
      pendingCount.value = total.value;
    }
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载风控举报列表失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function selectStatus(next: ReportStatusFilter) {
  if (statusFilter.value === next) return;
  statusFilter.value = next;
  void loadReports(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadReports(false);
}

const ACTION_SUCCESS_TIPS: Record<ReportHandleAction, string> = {
  unlist_guest: '已下架该嘉宾档案并完成风控处置',
  hide_post: '已隐藏该留言帖并完成风控处置',
  resolve_only: '已标记该举报为已处理',
  dismiss: '已驳回该条误报',
};

async function handleReport(report: ContentReportItem, action: ReportHandleAction) {
  if (busyReportId.value !== null) return;
  busyReportId.value = report.id;
  const handleNote = (handleNotes.value[report.id] || '').trim();
  try {
    await apiPost(`/api/admin/reports/${report.id}/handle`, {
      action,
      handleNote: handleNote || undefined,
    });
    delete handleNotes.value[report.id];
    showToast(ACTION_SUCCESS_TIPS[action]);
    window.dispatchEvent(new Event('hn-reports-updated'));
    await loadReports(false);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '风控处置操作失败，请重试', 'error');
  } finally {
    busyReportId.value = null;
  }
}

function getStatusBadgeMeta(status: ReportStatus): { label: string; badgeClass: string } {
  if (status === 'pending') {
    return {
      label: '待处置',
      badgeClass: 'bg-red-100 text-red-800 ring-red-600/30',
    };
  }
  if (status === 'resolved') {
    return {
      label: '已处置',
      badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    };
  }
  return {
    label: '已驳回',
    badgeClass: 'bg-slate-100 text-slate-600 ring-slate-400/30',
  };
}

onMounted(() => {
  void loadReports(true);
});
</script>

<template>
  <div class="space-y-5">
    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed top-5 right-5 z-60 max-w-sm rounded-xl px-4 py-3 shadow-lg border text-sm font-medium flex items-center gap-2"
        :class="toastTone === 'error' ? 'bg-rose-600 text-white border-rose-700' : 'bg-slate-900 text-white border-slate-800'"
      >
        <AlertCircle v-if="toastTone === 'error'" class="w-4 h-4 text-rose-100 shrink-0" />
        <CheckCircle2 v-else class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Page Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2.5 flex-wrap">
          <div class="w-9 h-9 rounded-xl bg-linear-to-br from-[#C41010] to-[#9F0D0D] text-white flex items-center justify-center shadow-xs">
            <ShieldAlert class="w-5 h-5" />
          </div>
          <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">内容举报与风控处置</h1>
          <span
            v-if="pendingCount > 0"
            class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 ring-1 ring-inset ring-red-600/30 text-xs font-semibold tabular-nums"
          >
            {{ pendingCount }} 条待处置
          </span>
        </div>
        <p class="text-sm text-slate-500 mt-1">
          及时核查嘉宾档案与留言墙违规举报，一键联动下架违规嘉宾、隐藏违规帖子并留痕风控处置记录
        </p>
      </div>

      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition self-start sm:self-auto shrink-0"
        @click="loadReports(false)"
      >
        <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
        刷新列表
      </button>
    </div>

    <!-- Status Filter Bar -->
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="inline-flex rounded-xl bg-slate-100 p-1 self-start flex-wrap">
        <button
          v-for="tab in STATUS_TABS"
          :key="tab.key || 'all'"
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition"
          :class="statusFilter === tab.key ? 'bg-white text-[#C41010] shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          @click="selectStatus(tab.key)"
        >
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.key === 'pending' && pendingCount > 0"
            class="inline-flex items-center justify-center min-w-[18px] h-4.5 px-1 rounded-full text-[10px] font-bold tabular-nums"
            :class="statusFilter === 'pending' ? 'bg-red-600 text-white' : 'bg-red-100 text-red-700'"
          >
            {{ pendingCount > 99 ? '99+' : pendingCount }}
          </span>
        </button>
      </div>

      <span class="text-xs text-slate-500 tabular-nums">
        当前视图共 <strong class="text-slate-900">{{ total }}</strong> 条举报记录
      </span>
    </div>

    <!-- Error Alert -->
    <div
      v-if="errorMsg"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3"
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="text-xs font-semibold underline shrink-0" @click="loadReports(false)">重试</button>
    </div>

    <!-- Empty / Loading States -->
    <div v-if="loading && !items.length" class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center text-sm text-slate-400">
      正在加载风控举报记录...
    </div>

    <div
      v-else-if="!items.length"
      class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center space-y-2"
    >
      <div class="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
        <ShieldCheck class="w-6 h-6" />
      </div>
      <p class="text-sm font-medium text-slate-700">
        {{ statusFilter === 'pending' ? '太棒了，当前暂无待处置的风控举报' : '当前筛选状态下暂无举报记录' }}
      </p>
      <p class="text-xs text-slate-400">平台社区环境健康稳定，所有举报都会实时汇聚至此</p>
    </div>

    <!-- Moderation Cards -->
    <div v-else class="space-y-4">
      <article
        v-for="r in items"
        :key="r.id"
        class="rounded-2xl border shadow-2xs p-4 sm:p-5 space-y-3.5 transition"
        :class="
          r.status === 'pending'
            ? 'bg-white border-red-200/90 ring-1 ring-red-100/80'
            : 'bg-white border-slate-200/80'
        "
      >
        <!-- Card Header: Type, Reason, Status, Timestamp -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1 ring-inset"
              :class="
                r.targetType === 'submission'
                  ? 'bg-[#FEF2F2] text-[#9F0D0D] ring-[#FECACA]'
                  : 'bg-violet-50 text-violet-700 ring-violet-600/20'
              "
            >
              <User v-if="r.targetType === 'submission'" class="w-3.5 h-3.5" />
              <MessageSquare v-else class="w-3.5 h-3.5" />
              {{ r.targetType === 'submission' ? '举报嘉宾档案' : '举报留言墙帖子' }}
            </span>

            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25 text-xs font-semibold">
              <AlertTriangle class="w-3.5 h-3.5 text-amber-600" />
              {{ REPORT_REASON_LABELS[r.reason] || r.reason }}
            </span>

            <span
              class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ring-1 ring-inset"
              :class="getStatusBadgeMeta(r.status).badgeClass"
            >
              {{ getStatusBadgeMeta(r.status).label }}
            </span>
          </div>

          <div class="flex items-center gap-2.5 text-xs text-slate-500 tabular-nums shrink-0">
            <span class="font-mono text-slate-400">举报 #{{ r.id }}</span>
            <span class="inline-flex items-center gap-1">
              <Clock class="w-3.5 h-3.5 text-slate-400" />
              {{ formatDateTime(r.createdAt) }}
            </span>
          </div>
        </div>

        <!-- Reporter & Target Info Grid -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <!-- Reporter -->
          <div class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 space-y-1">
            <div class="text-slate-400 font-medium">举报人（内部实名溯源）</div>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="text-slate-900 font-semibold">
                {{ r.reporterFullName || '未命名嘉宾' }}
                <code class="font-mono text-slate-500 font-normal ml-1">({{ r.reporterGuestCode || '-' }})</code>
              </span>
              <RouterLink
                v-if="r.reporterSubmissionId"
                :to="{ path: '/admin/submissions', query: { submissionId: String(r.reporterSubmissionId) } }"
                class="inline-flex items-center gap-1 font-semibold text-rose-600 hover:underline shrink-0"
              >
                查看档案 <ExternalLink class="w-3 h-3" />
              </RouterLink>
            </div>
          </div>

          <!-- Target -->
          <div class="rounded-xl bg-amber-50/55 border border-amber-200/75 px-3.5 py-2.5 space-y-1">
            <div class="text-amber-800/80 font-medium">
              {{ r.targetType === 'submission' ? '被举报嘉宾' : '被举报留言内容' }}
            </div>
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span v-if="r.targetType === 'submission'" class="text-slate-900 font-semibold">
                {{ r.targetFullName || '嘉宾档案' }}
                <code class="font-mono text-amber-800 font-normal ml-1">({{ r.targetGuestCode || '-' }})</code>
              </span>
              <span v-else class="text-slate-900 font-semibold">
                留言帖 #{{ r.targetBoardPostId ?? '-' }}
                <span v-if="r.targetFullName || r.targetGuestCode" class="font-normal text-slate-600 ml-1">
                  · {{ r.targetFullName || '' }}
                  <code v-if="r.targetGuestCode" class="font-mono text-amber-800">({{ r.targetGuestCode }})</code>
                </span>
              </span>

              <RouterLink
                v-if="r.targetType === 'submission' && r.targetSubmissionId"
                :to="{ path: '/admin/submissions', query: { submissionId: String(r.targetSubmissionId) } }"
                class="inline-flex items-center gap-1 font-semibold text-[#C41010] hover:underline shrink-0"
              >
                查看被举报档案 <ExternalLink class="w-3 h-3" />
              </RouterLink>
              <RouterLink
                v-else-if="r.targetType === 'board_post'"
                to="/admin/board"
                class="inline-flex items-center gap-1 font-semibold text-[#C41010] hover:underline shrink-0"
              >
                前往留言墙 <ExternalLink class="w-3 h-3" />
              </RouterLink>
            </div>
            <p v-if="r.targetPreviewText" class="text-slate-600 leading-relaxed line-clamp-2 pt-0.5">
              「{{ r.targetPreviewText }}」
            </p>
          </div>
        </div>

        <!-- Report Detail -->
        <div class="rounded-xl bg-[#FBF8F5] border border-slate-200/70 px-3.5 py-2.5 text-sm">
          <div class="text-xs font-medium text-slate-500 mb-1">举报详细说明</div>
          <p class="text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
            {{ r.detail || '举报人未填写额外补充说明' }}
          </p>
        </div>

        <!-- Pending Disposition Controls -->
        <div
          v-if="r.status === 'pending'"
          class="pt-3 border-t border-slate-100 space-y-3"
        >
          <div class="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <label class="text-xs font-medium text-slate-600 shrink-0">处置备注（选填）</label>
            <input
              v-model="handleNotes[r.id]"
              type="text"
              maxlength="300"
              placeholder="可填写核实结论或处理说明，如：核实为营销引流，已下架/隐藏"
              class="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 bg-white focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div class="flex items-center justify-end gap-2 flex-wrap">
            <button
              v-if="r.targetSubmissionId"
              type="button"
              :disabled="busyReportId === r.id"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300/80 disabled:opacity-50 text-amber-900 text-xs font-semibold transition cursor-pointer"
              @click="openBanForReport(r)"
            >
              <Ban class="w-3.5 h-3.5 text-amber-700" />
              禁言被举报人
            </button>

            <button
              v-if="r.targetType === 'submission'"
              type="button"
              :disabled="busyReportId === r.id"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition"
              @click="handleReport(r, 'unlist_guest')"
            >
              <Loader2 v-if="busyReportId === r.id" class="w-3.5 h-3.5 animate-spin" />
              <UserX v-else class="w-3.5 h-3.5" />
              下架该嘉宾并处置
            </button>

            <button
              v-else-if="r.targetType === 'board_post'"
              type="button"
              :disabled="busyReportId === r.id"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition"
              @click="handleReport(r, 'hide_post')"
            >
              <Loader2 v-if="busyReportId === r.id" class="w-3.5 h-3.5 animate-spin" />
              <EyeOff v-else class="w-3.5 h-3.5" />
              隐藏该留言帖并处置
            </button>

            <button
              type="button"
              :disabled="busyReportId === r.id"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-50 text-emerald-700 text-xs font-semibold transition"
              @click="handleReport(r, 'resolve_only')"
            >
              <CheckCircle2 class="w-3.5 h-3.5" />
              标记已处理
            </button>

            <button
              type="button"
              :disabled="busyReportId === r.id"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 disabled:opacity-50 text-slate-600 text-xs font-semibold transition"
              @click="handleReport(r, 'dismiss')"
            >
              <XCircle class="w-3.5 h-3.5" />
              驳回误报
            </button>
          </div>
        </div>

        <!-- Handled Record Summary -->
        <div
          v-else
          class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500"
        >
          <div class="flex items-center gap-3 flex-wrap">
            <span>
              处置人：<strong class="text-slate-800">{{ r.handledByName || '系统管理员' }}</strong>
            </span>
            <span class="tabular-nums">
              处置时间：{{ formatDateTime(r.handledAt) }}
            </span>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <div v-if="r.handleNote" class="text-slate-700 bg-slate-50 border border-slate-200/70 rounded-lg px-2.5 py-1">
              备注：{{ r.handleNote }}
            </div>
            <button
              v-if="r.targetSubmissionId"
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300/80 text-amber-900 text-xs font-semibold transition cursor-pointer"
              @click="openBanForReport(r)"
            >
              <Ban class="w-3 h-3 text-amber-700" />
              禁言被举报人
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- Shared Board Ban Modal -->
    <BoardBanModal
      :open="banModal.open"
      :submission-id="banModal.submissionId"
      :guest-name="banModal.guestName"
      :guest-code="banModal.guestCode"
      @close="banModal.open = false"
      @updated="handleBanUpdated"
    />

    <!-- Pagination -->
    <div
      v-if="total > pageSize"
      class="bg-white rounded-2xl border border-slate-200/80 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600"
    >
      <div>第 <strong class="text-slate-900">{{ page }}</strong> / {{ totalPages }} 页 · 共 <strong class="text-slate-900">{{ total }}</strong> 条举报</div>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="page <= 1 || loading"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
          @click="goToPage(page - 1)"
        >
          <ChevronLeft class="w-3.5 h-3.5" /> 上一页
        </button>
        <button
          type="button"
          :disabled="page >= totalPages || loading"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
          @click="goToPage(page + 1)"
        >
          下一页 <ChevronRight class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>
