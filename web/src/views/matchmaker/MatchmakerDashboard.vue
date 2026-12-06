<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import {
  Search,
  RotateCcw,
  QrCode,
  FileEdit,
  Eye,
  Copy,
  Check,
  X,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Image as ImageIcon,
  Calendar,
  MapPin,
  Phone,
  ChevronLeft,
  ChevronRight,
  Save,
  Lock,
  Users,
  Sparkles,
  Wallet,
  AlertTriangle,
  Pencil,
  Tag,
  Globe,
  EyeOff,
  Home,
  Car,
  Coins,
  CalendarClock,
  Share2,
  Layers,
} from 'lucide-vue-next';
import {
  STATUS_LABELS,
  type MatchmakerOverview,
  type MatchmakerFormConfigResponse,
  type SubmissionItem,
  type SubmissionStatus,
  type PaginatedResponse,
  type FollowupItem,
} from '@/types';
import {
  apiGet,
  apiPost,
  apiPatch,
  ApiError,
  formatDateTime,
  formatMoney,
} from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import StatusBadge from '@/components/StatusBadge.vue';
import PhotoLightbox from '@/components/PhotoLightbox.vue';
import ProfileEditModal from '@/components/ProfileEditModal.vue';
import FollowupTimeline from '@/components/FollowupTimeline.vue';
import GuestCardModal from '@/components/GuestCardModal.vue';
import BatchGuestExportModal from '@/components/BatchGuestExportModal.vue';

interface RevealResponse {
  phone: string;
  idCard: string;
  dailyRevealUsed?: number;
  dailyRevealLimit?: number;
}

interface RevealLimitDetails {
  used?: number;
  limit?: number;
}

function parseRevealLimitDetails(details: unknown): RevealLimitDetails | null {
  if (!details || typeof details !== 'object') return null;
  const obj = details as Record<string, unknown>;
  const used = typeof obj.used === 'number' ? obj.used : undefined;
  const limit = typeof obj.limit === 'number' ? obj.limit : undefined;
  if (used === undefined && limit === undefined) return null;
  return { used, limit };
}

const authStore = useAuthStore();

// Overview KPIs
const overview = ref<MatchmakerOverview | null>(null);
const loadingOverview = ref(false);

// List & Filters
const filters = reactive({
  keyword: '',
  status: '' as '' | SubmissionStatus,
  dateFrom: '',
  dateTo: '',
  followUpDue: false,
});
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const items = ref<SubmissionItem[]>([]);
const loadingList = ref(false);
const listError = ref('');

// Multi-guest selection for batch recommendation export (max 12)
const MAX_BATCH_SELECT = 12;
const selectedIds = ref<number[]>([]);

// Guest Recommendation Card & Batch Export Modals
const guestCardOpen = ref(false);
const batchExportOpen = ref(false);
const matchmakerWechat = ref('');
const loadedFormConfig = ref(false);

// Detail Drawer
const drawerOpen = ref(false);
const loadingDetail = ref(false);
const detailError = ref('');
const detail = ref<SubmissionItem | null>(null);
const revealedPii = ref<{ phone: string; idCard: string } | null>(null);
const revealing = ref(false);
const revealLimitAlert = ref('');

// Profile Edit Modal
const profileEditOpen = ref(false);

// Follow-up status & note editor inside detail drawer
const editStatus = ref<SubmissionStatus>('new');
const editNote = ref('');
const savingFollowup = ref(false);
const followupFeedback = ref('');

// Toast message
const toastMsg = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(msg: string) {
  toastMsg.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg.value = '';
  }, 2600);
}

const MATCHMAKER_EDITABLE_STATUSES: Array<{ value: SubmissionStatus; label: string }> = [
  { value: 'new', label: STATUS_LABELS.new },
  { value: 'verified', label: STATUS_LABELS.verified },
  { value: 'matched', label: STATUS_LABELS.matched },
  { value: 'deal', label: STATUS_LABELS.deal },
  { value: 'invalid', label: STATUS_LABELS.invalid },
];

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));

const todayStr = computed(() => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
});

type FollowUpUrgency = 'overdue' | 'today' | 'upcoming';

function getFollowUpBadge(dateStr: string | undefined | null): {
  urgency: FollowUpUrgency;
  label: string;
  classes: string;
} | null {
  const v = (dateStr || '').trim();
  if (!v) return null;
  if (v < todayStr.value) {
    return {
      urgency: 'overdue',
      label: `跟进逾期 ${v}`,
      classes: 'bg-amber-50 text-amber-800 ring-amber-500/35',
    };
  }
  if (v === todayStr.value) {
    return {
      urgency: 'today',
      label: `今日跟进 ${v}`,
      classes: 'bg-amber-100 text-amber-900 ring-amber-500/40 font-semibold',
    };
  }
  return {
    urgency: 'upcoming',
    label: `跟进 ${v}`,
    classes: 'bg-slate-50 text-slate-600 ring-slate-300/60',
  };
}

// Daily reveal quota visual tone
const revealQuotaTone = computed<'normal' | 'warn' | 'reached'>(() => {
  const limit = overview.value?.dailyRevealLimit ?? 0;
  const used = overview.value?.dailyRevealUsed ?? 0;
  if (limit <= 0) return 'normal';
  if (used >= limit) return 'reached';
  if (used / limit >= 0.8 || limit - used <= 3) return 'warn';
  return 'normal';
});

const hasCommissionInfo = computed(() => {
  if (!detail.value) return false;
  return (
    detail.value.dealAmount > 0 ||
    detail.value.commissionAmount > 0 ||
    Boolean(detail.value.settlementBatch)
  );
});

const kpiCards = computed(() => [
  {
    label: '总线索数',
    value: overview.value?.totalCount ?? 0,
    accent: 'text-slate-900',
    bg: 'bg-slate-50',
  },
  {
    label: '本月新增',
    value: overview.value?.thisMonthCount ?? 0,
    accent: 'text-rose-600',
    bg: 'bg-rose-50/70',
  },
  {
    label: '已核实有效',
    value: overview.value?.verifiedCount ?? 0,
    accent: 'text-emerald-700',
    bg: 'bg-emerald-50/70',
  },
  {
    label: '已成交',
    value: overview.value?.dealCount ?? 0,
    accent: 'text-amber-700',
    bg: 'bg-amber-50/70',
  },
  {
    label: '已结提成',
    value: overview.value?.settledCount ?? 0,
    accent: 'text-rose-700',
    bg: 'bg-pink-50/80',
  },
  {
    label: '撞单保护',
    value: overview.value?.collisionCount ?? 0,
    accent: 'text-orange-700',
    bg: 'bg-orange-50/70',
  },
]);

const guestCardQrUrl = computed(() => {
  const formUrl = overview.value?.formUrl?.trim();
  if (formUrl) {
    if (/^https?:\/\//i.test(formUrl)) return formUrl;
    const normalized = formUrl.startsWith('/') ? formUrl : `/${formUrl}`;
    return `${window.location.origin}${normalized}`;
  }
  const code = overview.value?.qrCode || authStore.user?.qrCode || '';
  return code ? `${window.location.origin}/f/${code}` : window.location.origin;
});

const guestCardOrgName = computed(
  () => overview.value?.orgName || authStore.orgName || '非诚勿扰婚恋'
);

const guestCardMatchmakerName = computed(
  () => authStore.user?.displayName || '专属红娘'
);

const dueFollowUpCount = computed(() => overview.value?.dueFollowUpCount ?? 0);

const selectedIdSet = computed(() => new Set(selectedIds.value));

const allCurrentPageSelected = computed(() => {
  if (!items.value.length) return false;
  return items.value.every((it) => selectedIdSet.value.has(it.id));
});

function isSelected(id: number): boolean {
  return selectedIdSet.value.has(id);
}

function toggleSelect(id: number): void {
  if (selectedIdSet.value.has(id)) {
    selectedIds.value = selectedIds.value.filter((itemId) => itemId !== id);
    return;
  }
  if (selectedIds.value.length >= MAX_BATCH_SELECT) {
    showToast(`单次导出最多支持选择 ${MAX_BATCH_SELECT} 位嘉宾`);
    return;
  }
  selectedIds.value = [...selectedIds.value, id];
}

function toggleSelectAllCurrentPage(): void {
  if (!items.value.length) return;
  const pageIds = items.value.map((it) => it.id);
  if (allCurrentPageSelected.value) {
    const pageSet = new Set(pageIds);
    selectedIds.value = selectedIds.value.filter((id) => !pageSet.has(id));
    return;
  }

  const next = [...selectedIds.value];
  let capped = false;
  for (const id of pageIds) {
    if (next.includes(id)) continue;
    if (next.length >= MAX_BATCH_SELECT) {
      capped = true;
      break;
    }
    next.push(id);
  }
  selectedIds.value = next;
  if (capped) {
    showToast(`已自动勾选前 ${MAX_BATCH_SELECT} 位嘉宾（单次导出上限 ${MAX_BATCH_SELECT} 位）`);
  }
}

function clearSelection(): void {
  selectedIds.value = [];
}

async function ensureMatchmakerFormConfig(): Promise<void> {
  if (loadedFormConfig.value) return;
  try {
    const res = await apiGet<MatchmakerFormConfigResponse>('/api/matchmaker/form-config');
    matchmakerWechat.value = res.formConfig?.contactWechat?.trim() || '';
    loadedFormConfig.value = true;
  } catch {
    // Non-fatal: modal works smoothly without contactWechat
  }
}

function openGuestCardModal(): void {
  if (!detail.value) return;
  guestCardOpen.value = true;
  void ensureMatchmakerFormConfig();
}

function openBatchExportModal(): void {
  if (!selectedIds.value.length) return;
  batchExportOpen.value = true;
  void ensureMatchmakerFormConfig();
}

async function fetchOverview() {
  loadingOverview.value = true;
  try {
    overview.value = await apiGet<MatchmakerOverview>('/api/matchmaker/overview');
  } catch {
    // non-fatal; keep previous value
  } finally {
    loadingOverview.value = false;
  }
}

async function fetchSubmissions() {
  loadingList.value = true;
  listError.value = '';
  try {
    const res = await apiGet<PaginatedResponse<SubmissionItem>>('/api/matchmaker/submissions', {
      page: page.value,
      pageSize: pageSize.value,
      keyword: filters.keyword.trim() || undefined,
      status: filters.status || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      followUpDue: filters.followUpDue ? 'true' : undefined,
    });
    items.value = res.items;
    total.value = res.total;
  } catch (err) {
    listError.value = err instanceof ApiError ? err.message : '加载客户列表失败，请稍后重试';
  } finally {
    loadingList.value = false;
  }
}

function handleSearch() {
  page.value = 1;
  void fetchSubmissions();
}

function toggleFollowUpDue() {
  filters.followUpDue = !filters.followUpDue;
  page.value = 1;
  void fetchSubmissions();
}

function handleResetFilters() {
  filters.keyword = '';
  filters.status = '';
  filters.dateFrom = '';
  filters.dateTo = '';
  filters.followUpDue = false;
  page.value = 1;
  void fetchSubmissions();
}

function goPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void fetchSubmissions();
}

async function openCustomerDetail(id: number) {
  drawerOpen.value = true;
  loadingDetail.value = true;
  detailError.value = '';
  detail.value = null;
  revealedPii.value = null;
  revealLimitAlert.value = '';
  followupFeedback.value = '';

  try {
    const res = await apiGet<SubmissionItem>(`/api/matchmaker/submissions/${id}`);
    detail.value = res;
    editStatus.value = res.status;
    editNote.value = res.matchmakerNote || '';
  } catch (err) {
    detailError.value = err instanceof ApiError ? err.message : '加载客户详情失败';
  } finally {
    loadingDetail.value = false;
  }
}

function closeDrawer() {
  drawerOpen.value = false;
  profileEditOpen.value = false;
  guestCardOpen.value = false;
}

async function revealSensitiveInfo(): Promise<{ phone: string; idCard: string } | null> {
  if (!detail.value) return null;
  if (revealedPii.value) return revealedPii.value;

  revealing.value = true;
  revealLimitAlert.value = '';
  try {
    const data = await apiPost<RevealResponse>(
      `/api/matchmaker/submissions/${detail.value.id}/reveal`
    );
    revealedPii.value = { phone: data.phone, idCard: data.idCard };

    // Live-update daily reveal usage in overview bar
    if (overview.value) {
      if (typeof data.dailyRevealUsed === 'number') {
        overview.value.dailyRevealUsed = data.dailyRevealUsed;
      }
      if (typeof data.dailyRevealLimit === 'number') {
        overview.value.dailyRevealLimit = data.dailyRevealLimit;
      }
    }

    showToast('已显示完整联系方式（系统已记录查看日志）');
    return revealedPii.value;
  } catch (err) {
    if (
      err instanceof ApiError &&
      (err.status === 429 || err.code === 'DAILY_REVEAL_LIMIT_EXCEEDED')
    ) {
      const parsed = parseRevealLimitDetails(err.details);
      if (overview.value && parsed) {
        if (parsed.used !== undefined) overview.value.dailyRevealUsed = parsed.used;
        if (parsed.limit !== undefined) overview.value.dailyRevealLimit = parsed.limit;
      }
      revealLimitAlert.value =
        err.message ||
        '今日查看客户明文联系方式次数已达上限，系统已触发防飞单保护并记录审计日志，请明日再试或联系管理员调整额度。';
      showToast('今日明文查看次数已达上限');
      return null;
    }
    showToast(err instanceof ApiError ? err.message : '获取明文失败');
    return null;
  } finally {
    revealing.value = false;
  }
}

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyPhone() {
  if (!detail.value) return;
  const pii = revealedPii.value || (await revealSensitiveInfo());
  if (!pii?.phone) return;
  const ok = await copyText(pii.phone);
  showToast(ok ? '已复制完整手机号' : '复制失败，请手动长按复制');
}

async function handleCopyWechat() {
  if (!detail.value?.wechat) return;
  const ok = await copyText(detail.value.wechat);
  showToast(ok ? '已复制微信号' : '复制失败，请手动长按复制');
}

async function handleSaveFollowup() {
  if (!detail.value) return;
  savingFollowup.value = true;
  followupFeedback.value = '';

  try {
    const payload: { status?: SubmissionStatus; matchmakerNote: string } = {
      matchmakerNote: editNote.value.trim(),
    };
    // Matchmaker cannot set status to 'settled'; preserve locked state when already settled
    if (detail.value.status !== 'settled' && editStatus.value !== 'settled') {
      payload.status = editStatus.value;
    }

    const res = await apiPatch<{ ok: boolean; item?: SubmissionItem }>(
      `/api/matchmaker/submissions/${detail.value.id}`,
      payload
    );

    if (res.item) {
      detail.value = {
        ...detail.value,
        ...res.item,
        photos: detail.value.photos,
        extraAnswers: res.item.extraAnswers ?? detail.value.extraAnswers,
      };
      editStatus.value = detail.value.status;
      editNote.value = detail.value.matchmakerNote || '';
    } else {
      if (payload.status) detail.value.status = payload.status;
      detail.value.matchmakerNote = payload.matchmakerNote;
    }

    // Sync row in current list
    const idx = items.value.findIndex((it) => it.id === detail.value?.id);
    if (idx >= 0 && detail.value) {
      items.value[idx] = {
        ...items.value[idx],
        status: detail.value.status,
        matchmakerNote: detail.value.matchmakerNote,
      };
    }

    followupFeedback.value = '跟进状态与备注已保存';
    showToast('已更新客户跟进记录');
    void fetchOverview();
  } catch (err) {
    followupFeedback.value =
      err instanceof ApiError ? err.message : '保存失败，请稍后重试';
  } finally {
    savingFollowup.value = false;
  }
}

function handleProfileSaved(updated: SubmissionItem) {
  if (detail.value && detail.value.id === updated.id) {
    detail.value = {
      ...detail.value,
      ...updated,
      photos: updated.photos ?? detail.value.photos,
      extraAnswers: updated.extraAnswers ?? detail.value.extraAnswers,
    };
    editStatus.value = detail.value.status;
    editNote.value = detail.value.matchmakerNote || '';
    // Clear previously revealed PII in case phone or idCard was modified
    revealedPii.value = null;
  }

  const idx = items.value.findIndex((it) => it.id === updated.id);
  if (idx >= 0) {
    items.value[idx] = {
      ...items.value[idx],
      ...updated,
    };
  }

  showToast('客户档案资料已更新');
  void fetchSubmissions();
  void fetchOverview();
}

function handleFollowupAdded(item: FollowupItem) {
  if (item.nextFollowUpAt && detail.value && detail.value.id === item.submissionId) {
    detail.value = {
      ...detail.value,
      nextFollowUpAt: item.nextFollowUpAt,
    };
    const idx = items.value.findIndex((it) => it.id === item.submissionId);
    if (idx >= 0) {
      items.value[idx] = {
        ...items.value[idx],
        nextFollowUpAt: item.nextFollowUpAt,
      };
    }
  }
  showToast('已添加跟进记录');
  void fetchOverview();
  if (filters.followUpDue) {
    void fetchSubmissions();
  }
}

function formatExtraValue(val: string | string[]): string {
  if (Array.isArray(val)) {
    return val.length ? val.join('、') : '-';
  }
  return val && val.trim() ? val : '-';
}

onMounted(() => {
  void fetchOverview();
  void fetchSubmissions();
});
</script>

<template>
  <div class="space-y-5">
    <!-- Greeting & Quick Shortcuts -->
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        <div class="flex items-center gap-2">
          <Sparkles class="w-4 h-4 text-rose-500" />
          <h2 class="text-lg font-bold text-slate-900">
            你好，{{ authStore.user?.displayName || '专属红娘' }}
          </h2>
        </div>
        <p class="text-xs text-slate-500 mt-1">
          名下所有客户均受保护期归属锁定，随时补录资料、沉淀跟进时间线，助力高转化成交。
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <router-link
          to="/m/qrcode"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium shadow-2xs transition min-h-[44px]"
        >
          <QrCode class="w-4 h-4" />
          下载我的二维码海报
        </router-link>
        <router-link
          to="/m/form"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-50 text-rose-700 text-sm font-medium transition min-h-[44px]"
        >
          <FileEdit class="w-4 h-4" />
          编辑我的表单
        </router-link>
      </div>
    </section>

    <!-- KPI Cards -->
    <section class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
      <div
        v-for="card in kpiCards"
        :key="card.label"
        class="bg-white rounded-2xl shadow-xs border border-slate-100 p-4 flex flex-col justify-between"
      >
        <span class="text-xs text-slate-500 font-medium">{{ card.label }}</span>
        <div class="mt-2 flex items-baseline justify-between">
          <span class="text-2xl font-bold tracking-tight" :class="card.accent">
            {{ loadingOverview && !overview ? '…' : card.value }}
          </span>
          <span class="w-2 h-2 rounded-full" :class="card.bg" />
        </div>
      </div>
    </section>

    <!-- Personal Commission Financial Overview Bar & Daily Reveal Quota -->
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-4 sm:p-5 space-y-3.5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div class="flex items-center gap-2">
          <Wallet class="w-4 h-4 text-rose-500" />
          <h3 class="text-sm font-bold text-slate-900">个人提成财务概览</h3>
          <span class="text-[11px] text-slate-400">由总管理员统一核算结算</span>
        </div>

        <!-- Daily Reveal Quota Indicator -->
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
          <span
            v-if="revealQuotaTone === 'reached'"
            class="ml-0.5 rounded bg-rose-600 text-white px-1.5 py-0.5 text-[10px]"
          >
            已达上限
          </span>
          <span
            v-else-if="revealQuotaTone === 'warn'"
            class="ml-0.5 rounded bg-amber-500 text-white px-1.5 py-0.5 text-[10px]"
          >
            接近上限
          </span>
        </div>
      </div>

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="rounded-xl bg-slate-50/80 border border-slate-100 px-3.5 py-3">
          <span class="text-[11px] text-slate-500 block">累计成交额</span>
          <span class="text-base sm:text-lg font-bold text-slate-900 tabular-nums mt-1 block">
            {{ loadingOverview && !overview ? '…' : formatMoney(overview?.dealAmount) }}
          </span>
        </div>
        <div class="rounded-xl bg-rose-50/50 border border-rose-100/80 px-3.5 py-3">
          <span class="text-[11px] text-rose-600/90 block">应发提成总额</span>
          <span class="text-base sm:text-lg font-bold text-rose-700 tabular-nums mt-1 block">
            {{ loadingOverview && !overview ? '…' : formatMoney(overview?.totalCommission) }}
          </span>
        </div>
        <div class="rounded-xl bg-emerald-50/60 border border-emerald-100/80 px-3.5 py-3">
          <span class="text-[11px] text-emerald-700/90 block">已结提成</span>
          <span class="text-base sm:text-lg font-bold text-emerald-700 tabular-nums mt-1 block">
            {{ loadingOverview && !overview ? '…' : formatMoney(overview?.settledCommission) }}
          </span>
        </div>
        <div class="rounded-xl bg-amber-50/70 border border-amber-100/80 px-3.5 py-3">
          <span class="text-[11px] text-amber-700/90 block">待结提成</span>
          <span class="text-base sm:text-lg font-bold text-amber-700 tabular-nums mt-1 block">
            {{ loadingOverview && !overview ? '…' : formatMoney(overview?.pendingCommission) }}
          </span>
        </div>
      </div>
    </section>

    <!-- Search & Filter Bar -->
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-4 space-y-3">
      <form class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3" @submit.prevent="handleSearch">
        <div class="lg:col-span-4 relative">
          <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="filters.keyword"
            type="text"
            placeholder="搜索姓名 / 城市 / 手机号 / 微信号"
            class="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
          />
        </div>

        <div class="lg:col-span-2">
          <select
            v-model="filters.status"
            class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
            @change="handleSearch"
          >
            <option value="">全部状态</option>
            <option v-for="(label, key) in STATUS_LABELS" :key="key" :value="key">
              {{ label }}
            </option>
          </select>
        </div>

        <div class="lg:col-span-2">
          <input
            v-model="filters.dateFrom"
            type="date"
            aria-label="开始日期"
            class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
            @change="handleSearch"
          />
        </div>

        <div class="lg:col-span-2">
          <input
            v-model="filters.dateTo"
            type="date"
            aria-label="结束日期"
            class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
            @change="handleSearch"
          />
        </div>

        <div class="lg:col-span-2 flex items-center gap-2">
          <button
            type="submit"
            class="flex-1 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-medium transition min-h-[44px]"
          >
            查询
          </button>
          <button
            type="button"
            title="重置筛选"
            class="p-2.5 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50 transition min-h-[44px] min-w-[44px] flex items-center justify-center"
            @click="handleResetFilters"
          >
            <RotateCcw class="w-4 h-4" />
          </button>
        </div>
      </form>

      <!-- Actionable Follow-up Due Quick Filter Pill -->
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition min-h-[38px]"
            :class="
              filters.followUpDue
                ? 'bg-amber-500 border-amber-500 text-white shadow-xs hover:bg-amber-600'
                : dueFollowUpCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
            "
            @click="toggleFollowUpDue"
          >
            <CalendarClock
              class="w-3.5 h-3.5 shrink-0"
              :class="
                filters.followUpDue
                  ? 'text-white'
                  : dueFollowUpCount > 0
                    ? 'text-amber-600'
                    : 'text-slate-400'
              "
            />
            <span>今日/逾期需跟进 ({{ dueFollowUpCount }})</span>
            <span
              v-if="filters.followUpDue"
              class="ml-0.5 inline-flex items-center rounded-full bg-white/20 px-1.5 py-0.5 text-[10px]"
            >
              筛选中
            </span>
          </button>

          <span
            v-if="filters.followUpDue"
            class="text-[11px] text-amber-700"
          >
            当前按最逾期优先展示未结需跟进客户，再次点击恢复全部
          </span>
        </div>

        <span class="text-[11px] text-slate-400">
          勾选下方客户可批量生成脱敏推荐合集长图 / 单卡 / 微信文案（最多 {{ MAX_BATCH_SELECT }} 位）
        </span>
      </div>
    </section>

    <!-- Batch Selection Action Bar -->
    <section
      v-if="selectedIds.length > 0"
      class="bg-rose-50/95 border border-rose-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs"
    >
      <div class="flex items-center gap-2.5 flex-wrap">
        <span
          class="inline-flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3 py-1 text-xs font-bold tabular-nums"
        >
          <Layers class="w-3.5 h-3.5" />
          已选 {{ selectedIds.length }} 位嘉宾
        </span>
        <span class="text-xs text-rose-700/80">
          上限 {{ MAX_BATCH_SELECT }} 位，支持自定义称呼、精选照与求偶标准
        </span>
        <button
          type="button"
          class="text-xs font-medium text-slate-500 hover:text-rose-700 underline underline-offset-2 transition"
          @click="clearSelection"
        >
          清空
        </button>
      </div>
      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-2xs transition min-h-[42px] shrink-0"
        @click="openBatchExportModal"
      >
        <Sparkles class="w-4 h-4" />
        导出精选嘉宾推荐（合集图/单卡/文案）
      </button>
    </section>

    <!-- Customers List Section -->
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 overflow-hidden">
      <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <Users class="w-4 h-4 text-rose-500" />
          <h3 class="font-semibold text-slate-900 text-sm">名下归属客户</h3>
          <span class="text-xs text-slate-400">共 {{ total }} 条</span>
        </div>

        <label
          v-if="items.length"
          class="md:hidden inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer select-none"
        >
          <input
            type="checkbox"
            :checked="allCurrentPageSelected"
            class="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            @change="toggleSelectAllCurrentPage"
          />
          <span>全选本页</span>
        </label>
      </div>

      <!-- Loading -->
      <div v-if="loadingList" class="py-16 text-center text-slate-400 space-y-2">
        <Loader2 class="w-6 h-6 animate-spin mx-auto text-rose-500" />
        <p class="text-xs">正在加载客户数据...</p>
      </div>

      <!-- Error -->
      <div v-else-if="listError" class="py-12 px-4 text-center space-y-3">
        <p class="text-sm text-rose-600">{{ listError }}</p>
        <button
          type="button"
          class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
          @click="fetchSubmissions"
        >
          重试
        </button>
      </div>

      <!-- Empty -->
      <div v-else-if="!items.length" class="py-16 px-4 text-center space-y-3">
        <div class="w-12 h-12 rounded-2xl bg-rose-50 text-rose-400 flex items-center justify-center mx-auto">
          <Users class="w-6 h-6" />
        </div>
        <p class="text-sm font-medium text-slate-700">暂无符合条件的客户记录</p>
        <p class="text-xs text-slate-400">
          分享您的专属推广海报二维码，客户扫码填写后将实时出现在这里。
        </p>
      </div>

      <template v-else>
        <!-- Desktop Table -->
        <div class="hidden md:block overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="bg-slate-50/70 text-xs text-slate-500 border-b border-slate-100">
                <th class="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="全选本页嘉宾"
                    :checked="allCurrentPageSelected"
                    class="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    @change="toggleSelectAllCurrentPage"
                  />
                </th>
                <th class="py-3 px-4 font-medium">客户信息</th>
                <th class="py-3 px-4 font-medium">脱敏手机号</th>
                <th class="py-3 px-4 font-medium">城市 / 学历</th>
                <th class="py-3 px-4 font-medium">跟进状态 / 提成</th>
                <th class="py-3 px-4 font-medium">照片</th>
                <th class="py-3 px-4 font-medium">提交时间</th>
                <th class="py-3 px-4 font-medium text-right">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 text-sm">
              <tr
                v-for="item in items"
                :key="item.id"
                class="hover:bg-rose-50/30 transition cursor-pointer"
                :class="isSelected(item.id) ? 'bg-rose-50/45' : ''"
                @click="openCustomerDetail(item.id)"
              >
                <td class="py-3.5 pl-4 pr-2 align-top" @click.stop>
                  <input
                    type="checkbox"
                    :aria-label="`选择 ${item.fullName}`"
                    :checked="isSelected(item.id)"
                    class="w-4 h-4 mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    @change="toggleSelect(item.id)"
                  />
                </td>
                <td class="py-3.5 px-4">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="font-semibold text-slate-900">{{ item.fullName }}</span>
                    <span
                      class="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium"
                      :class="
                        item.gender === 'male'
                          ? 'bg-sky-50 text-sky-700'
                          : 'bg-rose-50 text-rose-700'
                      "
                    >
                      {{ item.gender === 'male' ? '男' : '女' }}
                      <template v-if="item.age"> · {{ item.age }}岁</template>
                    </span>
                    <span
                      v-if="item.guestPublicVisible"
                      class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200/80 text-[10px] font-medium"
                      title="已允许未来在嘉宾交友小程序脱敏展示"
                    >
                      <Globe class="w-2.5 h-2.5" />
                      嘉宾池
                    </span>
                  </div>
                  <div v-if="getFollowUpBadge(item.nextFollowUpAt)" class="mt-1">
                    <span
                      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] ring-1 ring-inset"
                      :class="getFollowUpBadge(item.nextFollowUpAt)!.classes"
                    >
                      <Calendar class="w-3 h-3" />
                      {{ getFollowUpBadge(item.nextFollowUpAt)!.label }}
                    </span>
                  </div>
                  <p v-if="item.matchmakerNote" class="text-xs text-slate-400 mt-1 line-clamp-1 max-w-[220px]">
                    备注：{{ item.matchmakerNote }}
                  </p>
                </td>
                <td class="py-3.5 px-4 font-mono text-xs text-slate-700">
                  <div>{{ item.phoneMasked }}</div>
                  <div v-if="item.wechat" class="text-slate-400 font-sans mt-0.5">微信：{{ item.wechat }}</div>
                </td>
                <td class="py-3.5 px-4 text-xs text-slate-600">
                  <div>{{ item.city || '-' }}</div>
                  <div class="text-slate-400 mt-0.5">
                    {{ [item.education, item.maritalStatus].filter(Boolean).join(' · ') || '-' }}
                  </div>
                </td>
                <td class="py-3.5 px-4">
                  <div class="flex flex-col items-start gap-1.5">
                    <StatusBadge :status="item.status" :is-collision="item.isCollision" />
                    <span
                      v-if="item.commissionAmount > 0"
                      class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset"
                      :class="
                        item.status === 'settled'
                          ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                          : 'bg-amber-50 text-amber-800 ring-amber-600/25'
                      "
                    >
                      <Coins class="w-3 h-3" />
                      提成 {{ formatMoney(item.commissionAmount) }}
                    </span>
                  </div>
                </td>
                <td class="py-3.5 px-4 text-xs text-slate-500">
                  <span class="inline-flex items-center gap-1">
                    <ImageIcon class="w-3.5 h-3.5 text-slate-400" />
                    {{ item.photoCount }} 张
                  </span>
                </td>
                <td class="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                  {{ formatDateTime(item.createdAt) }}
                </td>
                <td class="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium transition"
                    @click.stop="openCustomerDetail(item.id)"
                  >
                    <Eye class="w-3.5 h-3.5" /> 详情
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Mobile Cards -->
        <div class="md:hidden divide-y divide-slate-100">
          <div
            v-for="item in items"
            :key="item.id"
            class="p-4 active:bg-rose-50/40 transition cursor-pointer space-y-2.5"
            :class="isSelected(item.id) ? 'bg-rose-50/45' : ''"
            @click="openCustomerDetail(item.id)"
          >
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <label
                  class="inline-flex items-center justify-center p-1 -ml-1 rounded-lg"
                  @click.stop
                >
                  <input
                    type="checkbox"
                    :aria-label="`选择 ${item.fullName}`"
                    :checked="isSelected(item.id)"
                    class="w-4.5 h-4.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    @change="toggleSelect(item.id)"
                  />
                </label>
                <span class="font-bold text-slate-900 text-base">{{ item.fullName }}</span>
                <span
                  class="px-2 py-0.5 rounded-md text-xs font-medium"
                  :class="
                    item.gender === 'male'
                      ? 'bg-sky-50 text-sky-700'
                      : 'bg-rose-50 text-rose-700'
                  "
                >
                  {{ item.gender === 'male' ? '男' : '女' }}
                  <template v-if="item.age"> · {{ item.age }}岁</template>
                </span>
                <span
                  v-if="item.guestPublicVisible"
                  class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-200/80 text-[10px] font-medium"
                >
                  <Globe class="w-2.5 h-2.5" />
                  嘉宾池
                </span>
              </div>
              <StatusBadge :status="item.status" :is-collision="item.isCollision" />
            </div>

            <!-- Follow-up & Commission chips -->
            <div
              v-if="getFollowUpBadge(item.nextFollowUpAt) || item.commissionAmount > 0"
              class="flex flex-wrap items-center gap-1.5"
            >
              <span
                v-if="getFollowUpBadge(item.nextFollowUpAt)"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] ring-1 ring-inset"
                :class="getFollowUpBadge(item.nextFollowUpAt)!.classes"
              >
                <Calendar class="w-3 h-3" />
                {{ getFollowUpBadge(item.nextFollowUpAt)!.label }}
              </span>
              <span
                v-if="item.commissionAmount > 0"
                class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset"
                :class="
                  item.status === 'settled'
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    : 'bg-amber-50 text-amber-800 ring-amber-600/25'
                "
              >
                <Coins class="w-3 h-3" />
                提成 {{ formatMoney(item.commissionAmount) }}
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span class="inline-flex items-center gap-1 font-mono">
                <Phone class="w-3.5 h-3.5 text-slate-400" />
                {{ item.phoneMasked }}
              </span>
              <span v-if="item.city" class="inline-flex items-center gap-1">
                <MapPin class="w-3.5 h-3.5 text-slate-400" />
                {{ item.city }}
              </span>
              <span class="inline-flex items-center gap-1">
                <ImageIcon class="w-3.5 h-3.5 text-slate-400" />
                {{ item.photoCount }} 张照片
              </span>
            </div>

            <div class="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
              <span class="inline-flex items-center gap-1">
                <Calendar class="w-3 h-3" />
                {{ formatDateTime(item.createdAt) }}
              </span>
              <span class="text-rose-600 font-medium">查看详情 &rsaquo;</span>
            </div>
          </div>
        </div>

        <!-- Pagination -->
        <div
          v-if="totalPages > 1"
          class="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600"
        >
          <span>第 {{ page }} / {{ totalPages }} 页（共 {{ total }} 条）</span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              :disabled="page <= 1"
              class="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition"
              @click="goPage(page - 1)"
            >
              <ChevronLeft class="w-3.5 h-3.5" /> 上一页
            </button>
            <button
              type="button"
              :disabled="page >= totalPages"
              class="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition"
              @click="goPage(page + 1)"
            >
              下一页 <ChevronRight class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </template>
    </section>

    <!-- Customer Detail Slide-Over Drawer -->
    <Teleport to="body">
      <div
        v-if="drawerOpen"
        class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end"
        @click.self="closeDrawer"
      >
        <div class="bg-[#faf8f7] w-full max-w-xl h-full flex flex-col shadow-2xl overflow-hidden">
          <!-- Drawer Header -->
          <div class="bg-white px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="font-bold text-slate-900 text-base truncate">
                  {{ detail ? detail.fullName : '客户档案详情' }}
                </h3>
                <StatusBadge
                  v-if="detail"
                  :status="detail.status"
                  :is-collision="detail.isCollision"
                />
              </div>
              <p v-if="detail" class="text-xs text-slate-400 mt-0.5">
                档案编号 #{{ detail.id }} · 提交于 {{ formatDateTime(detail.createdAt) }}
              </p>
            </div>
            <div class="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                v-if="detail && !loadingDetail"
                type="button"
                class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium transition"
                @click="openGuestCardModal"
              >
                <Share2 class="w-3.5 h-3.5" />
                生成脱敏推荐卡
              </button>
              <button
                v-if="detail && !loadingDetail"
                type="button"
                class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium shadow-2xs transition"
                @click="profileEditOpen = true"
              >
                <Pencil class="w-3.5 h-3.5" />
                补录/编辑资料
              </button>
              <button
                type="button"
                class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                @click="closeDrawer"
              >
                <X class="w-5 h-5" />
              </button>
            </div>
          </div>

          <!-- Drawer Body -->
          <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            <div v-if="loadingDetail" class="py-20 text-center space-y-2 text-slate-400">
              <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
              <p class="text-xs">正在读取加密档案...</p>
            </div>

            <div v-else-if="detailError" class="bg-white rounded-2xl p-6 text-center space-y-3">
              <p class="text-sm text-rose-600">{{ detailError }}</p>
            </div>

            <template v-else-if="detail">
              <!-- Collision & Protection Period Banner -->
              <div
                v-if="detail.isCollision"
                class="rounded-2xl bg-orange-50 border border-orange-200/80 p-4 flex items-start gap-2.5 text-xs text-orange-800"
              >
                <ShieldAlert class="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                <div class="space-y-1">
                  <p class="font-semibold">保护期撞单提醒</p>
                  <p>{{ detail.collisionNote || '该客户在保护期内重复提交，提成归属已自动锁定给您。' }}</p>
                  <p class="text-orange-700/80">
                    本次扫码来源：{{ detail.sourceMatchmakerName }} · 归属锁定截止：{{ formatDateTime(detail.lockedUntil) }}
                  </p>
                </div>
              </div>
              <div
                v-else
                class="rounded-xl bg-white border border-slate-100 px-3.5 py-2.5 flex items-center justify-between text-xs text-slate-500"
              >
                <span class="inline-flex items-center gap-1.5">
                  <ShieldCheck class="w-4 h-4 text-emerald-600" />
                  归属保护期截止
                </span>
                <span class="font-medium text-slate-700">{{ formatDateTime(detail.lockedUntil) }}</span>
              </div>

              <!-- Read-only Commission Accounting Card (shown when > 0 or batch exists) -->
              <div
                v-if="hasCommissionInfo"
                class="bg-white rounded-2xl border border-amber-200/70 p-4 space-y-3"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <Coins class="w-4 h-4 text-amber-600" />
                    <h4 class="text-sm font-semibold text-slate-900">提成核算信息</h4>
                  </div>
                  <span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                    <Lock class="w-3 h-3" /> 管理员核算（只读）
                  </span>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div class="rounded-xl bg-slate-50 p-2.5">
                    <span class="text-slate-400 block">成交合同额</span>
                    <span class="font-bold text-slate-900 tabular-nums mt-0.5 block">
                      {{ formatMoney(detail.dealAmount) }}
                    </span>
                  </div>
                  <div class="rounded-xl bg-amber-50/70 p-2.5">
                    <span class="text-amber-700/80 block">
                      应发提成
                      <template v-if="detail.commissionRate > 0">
                        ({{ detail.commissionRate }}%)
                      </template>
                    </span>
                    <span class="font-bold text-amber-800 tabular-nums mt-0.5 block">
                      {{ formatMoney(detail.commissionAmount) }}
                    </span>
                  </div>
                  <div class="rounded-xl bg-slate-50 p-2.5 col-span-2 sm:col-span-1">
                    <span class="text-slate-400 block">结算批次</span>
                    <span class="font-medium text-slate-800 mt-0.5 block truncate">
                      {{ detail.settlementBatch || (detail.status === 'settled' ? '已结算' : '待结算') }}
                    </span>
                  </div>
                </div>
                <p v-if="detail.settledAt" class="text-[11px] text-emerald-700">
                  结算打款时间：{{ formatDateTime(detail.settledAt) }}
                </p>
              </div>

              <!-- Sensitive Contact Card (Reveal + One-Click Copy + 429 Limit Alert) -->
              <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <h4 class="text-sm font-semibold text-slate-900">联系方式与身份核验</h4>
                  <button
                    type="button"
                    :disabled="revealing || Boolean(revealedPii)"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition"
                    :class="
                      revealedPii
                        ? 'bg-emerald-50 text-emerald-700 cursor-default'
                        : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    "
                    @click="revealSensitiveInfo"
                  >
                    <Loader2 v-if="revealing" class="w-3.5 h-3.5 animate-spin" />
                    <Check v-else-if="revealedPii" class="w-3.5 h-3.5" />
                    <Eye v-else class="w-3.5 h-3.5" />
                    {{ revealedPii ? '已显示完整号码' : '查看完整手机号/身份证' }}
                  </button>
                </div>

                <!-- 429 Daily Reveal Limit Warning Alert -->
                <div
                  v-if="revealLimitAlert"
                  class="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2"
                >
                  <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div class="space-y-0.5">
                    <p class="font-semibold">已触发单日明文查看次数上限</p>
                    <p class="leading-relaxed">{{ revealLimitAlert }}</p>
                  </div>
                </div>

                <div class="space-y-2.5 text-sm">
                  <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3.5 py-2.5">
                    <div>
                      <span class="text-xs text-slate-400 block">手机号</span>
                      <span class="font-mono font-semibold text-slate-900">
                        {{ revealedPii ? revealedPii.phone : detail.phoneMasked }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs font-medium text-slate-700 transition"
                      @click="handleCopyPhone"
                    >
                      <Copy class="w-3.5 h-3.5 text-rose-500" /> 一键复制
                    </button>
                  </div>

                  <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3.5 py-2.5">
                    <div>
                      <span class="text-xs text-slate-400 block">微信号</span>
                      <span class="font-medium text-slate-900">{{ detail.wechat || '未填写' }}</span>
                    </div>
                    <button
                      v-if="detail.wechat"
                      type="button"
                      class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs font-medium text-slate-700 transition"
                      @click="handleCopyWechat"
                    >
                      <Copy class="w-3.5 h-3.5 text-rose-500" /> 复制微信
                    </button>
                  </div>

                  <div class="bg-slate-50 rounded-xl px-3.5 py-2.5 space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs text-slate-400">身份证号</span>
                      <span
                        v-if="detail.idCardVerifiedFormat"
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium"
                      >
                        <ShieldCheck class="w-3 h-3" />
                        国标粗判通过{{ detail.idCardRegion ? ` · ${detail.idCardRegion}` : '' }}
                      </span>
                    </div>
                    <p class="font-mono text-sm text-slate-800">
                      {{
                        revealedPii
                          ? revealedPii.idCard || '未填写'
                          : detail.idCardMasked || '未填写'
                      }}
                    </p>
                  </div>
                </div>
              </div>

              <!-- Core Profile Details -->
              <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <h4 class="text-sm font-semibold text-slate-900">个人基础档案</h4>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
                    @click="profileEditOpen = true"
                  >
                    <Pencil class="w-3 h-3" /> 补录修改
                  </button>
                </div>

                <div class="grid grid-cols-2 gap-3 text-xs">
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">性别 / 年龄</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.gender === 'male' ? '男' : '女' }}
                      {{ detail.age ? ` · ${detail.age}岁` : '' }}
                      {{ detail.birthYear ? ` (${detail.birthYear}年)` : '' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">婚姻状况</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.maritalStatus || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">身高 / 体重</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.heightCm ? `${detail.heightCm} cm` : '-' }} /
                      {{ detail.weightKg ? `${detail.weightKg} kg` : '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">最高学历</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.education || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">从事职业</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.occupation || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">年收入范围</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.annualIncome || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 flex items-center gap-1">
                      <Home class="w-3 h-3 text-slate-400" /> 房产状况
                    </span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.housingStatus || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 flex items-center gap-1">
                      <Car class="w-3 h-3 text-slate-400" /> 购车状况
                    </span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.carStatus || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">现居城市</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.city || '-' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 flex items-center gap-1">
                      <Calendar class="w-3 h-3 text-amber-500" /> 下次跟进日期
                    </span>
                    <div class="mt-0.5">
                      <span
                        v-if="getFollowUpBadge(detail.nextFollowUpAt)"
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ring-1 ring-inset"
                        :class="getFollowUpBadge(detail.nextFollowUpAt)!.classes"
                      >
                        {{ getFollowUpBadge(detail.nextFollowUpAt)!.label }}
                      </span>
                      <span v-else class="font-medium text-slate-500">未设置</span>
                    </div>
                  </div>
                </div>

                <div class="bg-slate-50/80 rounded-xl p-3 text-xs space-y-1">
                  <span class="text-slate-400 block">择偶期望</span>
                  <p class="text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {{ detail.partnerExpectation || '未填写' }}
                  </p>
                </div>
              </div>

              <!-- Future Guest Mini-Program Visibility & Tags -->
              <div class="bg-white rounded-2xl border border-violet-100/80 p-4 space-y-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div class="flex items-center gap-1.5">
                    <Sparkles class="w-4 h-4 text-violet-500" />
                    <h4 class="text-sm font-semibold text-slate-900">未来嘉宾展示底座</h4>
                  </div>
                  <span
                    class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset"
                    :class="
                      detail.guestPublicVisible
                        ? 'bg-violet-50 text-violet-700 ring-violet-600/20'
                        : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                    "
                  >
                    <Globe v-if="detail.guestPublicVisible" class="w-3 h-3" />
                    <EyeOff v-else class="w-3 h-3" />
                    {{ detail.guestPublicVisible ? '已开启脱敏展示' : '仅内部红娘可见' }}
                  </span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 block">脱敏展示昵称</span>
                    <span class="font-medium text-slate-800 mt-0.5 block">
                      {{ detail.guestNickname || '未设置' }}
                    </span>
                  </div>
                  <div class="bg-slate-50/80 rounded-xl p-2.5">
                    <span class="text-slate-400 flex items-center gap-1">
                      <Tag class="w-3 h-3 text-violet-400" /> 个性标签
                    </span>
                    <div v-if="detail.guestTags?.length" class="flex flex-wrap gap-1 mt-1">
                      <span
                        v-for="tag in detail.guestTags"
                        :key="tag"
                        class="inline-flex items-center rounded-full bg-violet-50 text-violet-700 px-2 py-0.5 text-[11px] font-medium"
                      >
                        {{ tag }}
                      </span>
                    </div>
                    <span v-else class="font-medium text-slate-500 mt-0.5 block">未设置</span>
                  </div>
                </div>
              </div>

              <!-- Authenticated Photos -->
              <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <h4 class="text-sm font-semibold text-slate-900">
                    个人生活照（{{ detail.photos?.length || 0 }} 张）
                  </h4>
                  <button
                    type="button"
                    class="text-xs font-medium text-rose-600 hover:text-rose-700"
                    @click="profileEditOpen = true"
                  >
                    补传 / 管理照片
                  </button>
                </div>
                <PhotoLightbox :photos="detail.photos || []" />
              </div>

              <!-- Extra Question Answers -->
              <div
                v-if="detail.extraAnswers?.length"
                class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3"
              >
                <h4 class="text-sm font-semibold text-slate-900">自定义附加题回答</h4>
                <div class="space-y-2.5">
                  <div
                    v-for="ans in detail.extraAnswers"
                    :key="ans.id"
                    class="bg-slate-50/80 rounded-xl p-3 text-xs space-y-1"
                  >
                    <p class="text-slate-500 font-medium">{{ ans.label }}</p>
                    <p class="text-slate-900 whitespace-pre-wrap leading-relaxed">
                      {{ formatExtraValue(ans.value) }}
                    </p>
                  </div>
                </div>
              </div>

              <!-- Inline Status & Follow-up Note -->
              <div class="bg-white rounded-2xl border border-rose-100 p-4 space-y-3.5">
                <h4 class="text-sm font-semibold text-slate-900">跟进状态与红娘备注</h4>

                <div
                  v-if="detail.status === 'settled'"
                  class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2"
                >
                  <Lock class="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    该客户已由总管理员标记为「已结提成」，状态已锁定不可自行更改；您仍可补充更新跟进备注。
                  </span>
                </div>

                <div v-else>
                  <label class="block text-xs font-medium text-slate-600 mb-1.5">客户跟进状态</label>
                  <select
                    v-model="editStatus"
                    class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
                  >
                    <option
                      v-for="opt in MATCHMAKER_EDITABLE_STATUSES"
                      :key="opt.value"
                      :value="opt.value"
                    >
                      {{ opt.label }}
                    </option>
                  </select>
                  <p class="text-[11px] text-slate-400 mt-1">
                    注：「已结提成」状态由总管理员核对成交后统一结算变更。
                  </p>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-600 mb-1.5">红娘跟进备注</label>
                  <textarea
                    v-model="editNote"
                    rows="3"
                    maxlength="1000"
                    placeholder="记录回访时间、客户意向度、约见进度等..."
                    class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
                  />
                </div>

                <div
                  v-if="detail.adminNote"
                  class="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600"
                >
                  <span class="font-medium text-slate-700">管理员备注：</span>
                  {{ detail.adminNote }}
                </div>

                <div class="flex items-center justify-between gap-3 pt-1">
                  <span v-if="followupFeedback" class="text-xs text-emerald-600 font-medium">
                    {{ followupFeedback }}
                  </span>
                  <span v-else class="text-xs text-slate-400">修改后实时同步至后台</span>
                  <button
                    type="button"
                    :disabled="savingFollowup"
                    class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-medium transition min-h-[44px]"
                    @click="handleSaveFollowup"
                  >
                    <Loader2 v-if="savingFollowup" class="w-4 h-4 animate-spin" />
                    <Save v-else class="w-4 h-4" />
                    {{ savingFollowup ? '保存中...' : '保存跟进' }}
                  </button>
                </div>
              </div>

              <!-- Timestamped Follow-up Timeline -->
              <FollowupTimeline
                :submission-id="detail.id"
                mode="matchmaker"
                @added="handleFollowupAdded"
              />
            </template>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- Profile Edit Modal -->
    <ProfileEditModal
      :open="profileEditOpen"
      :submission="detail"
      mode="matchmaker"
      @close="profileEditOpen = false"
      @saved="handleProfileSaved"
    />

    <!-- Single Guest Masked Recommendation Card Modal -->
    <GuestCardModal
      :open="guestCardOpen"
      :submission="detail"
      :qr-url="guestCardQrUrl"
      :org-name="guestCardOrgName"
      :matchmaker-name="guestCardMatchmakerName"
      :contact-wechat="matchmakerWechat || undefined"
      @close="guestCardOpen = false"
    />

    <!-- Multi-Guest Batch Recommendation Export Modal -->
    <BatchGuestExportModal
      :open="batchExportOpen"
      :submission-ids="selectedIds"
      :qr-url="guestCardQrUrl"
      :org-name="guestCardOrgName"
      :matchmaker-name="guestCardMatchmakerName"
      :contact-wechat="matchmakerWechat || undefined"
      mode="matchmaker"
      @close="batchExportOpen = false"
    />

    <!-- Floating Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[70] bg-slate-900/90 text-white text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
      >
        <Check class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>
  </div>
</template>
