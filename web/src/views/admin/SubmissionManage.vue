<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Search,
  RotateCcw,
  Eye,
  EyeOff,
  Copy,
  Check,
  X,
  ShieldCheck,
  ShieldAlert,
  Image as ImageIcon,
  ArrowRightLeft,
  Clock,
  ChevronLeft,
  ChevronRight,
  Save,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Lock,
  Loader2,
  ArrowRight,
  Pencil,
  Calculator,
  CalendarClock,
  Sparkles,
  Tag,
  Coins,
  BadgeCheck,
  QrCode,
  CheckSquare,
} from 'lucide-vue-next';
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
import {
  STATUS_LABELS,
  AUDIT_ACTION_LABELS,
  type AuditAction,
  type BatchSettleResult,
  type FollowupItem,
  type SubmissionItem,
  type SubmissionStatus,
  type PaginatedResponse,
  type MatchmakerAdminItem,
  type SystemSettings,
} from '@/types';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const ALL_STATUSES: SubmissionStatus[] = [
  'new',
  'verified',
  'matched',
  'deal',
  'settled',
  'invalid',
];

function getTodayDateStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const todayDateStr = getTodayDateStr();

function isFollowUpDue(dateStr: string | undefined): boolean {
  if (!dateStr) return false;
  return dateStr <= todayDateStr;
}

// Toast
const toastMsg = ref('');
const toastType = ref<'success' | 'error'>('success');
let toastTimer: number | undefined;

function showToast(msg: string, type: 'success' | 'error' = 'success') {
  toastMsg.value = msg;
  toastType.value = type;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg.value = '';
  }, 3200);
}

const copiedKey = ref('');
async function copyText(text: string, key: string, label = '已复制到剪贴板') {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    showToast(label);
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1800);
  } catch {
    showToast('复制失败，请手动复制', 'error');
  }
}

// Matchmakers list & maxPhotos setting
const matchmakers = ref<MatchmakerAdminItem[]>([]);
const maxPhotos = ref(5);

async function loadMatchmakers() {
  try {
    const res = await apiGet<{ items: MatchmakerAdminItem[] }>('/api/admin/matchmakers');
    matchmakers.value = res.items || [];
  } catch {
    // ignore silently; filters still usable
  }
}

type SettingsApiResponse = SystemSettings | { ok?: boolean; settings: SystemSettings };

async function loadMaxPhotosSetting() {
  try {
    const res = await apiGet<SettingsApiResponse>('/api/admin/settings');
    const settings = 'settings' in res && res.settings ? res.settings : (res as SystemSettings);
    if (settings.maxPhotos && Number.isInteger(settings.maxPhotos)) {
      maxPhotos.value = settings.maxPhotos;
    }
  } catch {
    // fallback to default 5
  }
}

// Filters & Pagination
const filters = ref({
  keyword: '',
  ownerId: '',
  status: '' as '' | SubmissionStatus,
  isCollision: '' as '' | 'true' | 'false',
  dateFrom: '',
  dateTo: '',
  followUpDue: false,
});

const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const items = ref<SubmissionItem[]>([]);
const listLoading = ref(false);
const listError = ref('');

// Batch Selection & Settlement
const selectedIds = ref<number[]>([]);

function isRowSelectable(item: SubmissionItem): boolean {
  return item.status !== 'settled' && item.status !== 'invalid';
}

function getRowSelectTooltip(item: SubmissionItem): string {
  if (item.status === 'settled') return '该客户已完成提成结算，无需重复结清';
  if (item.status === 'invalid') return '无效作废客户不可参与提成结算';
  return '勾选加入批量结清提成';
}

const selectableItems = computed(() => items.value.filter(isRowSelectable));

const selectedItems = computed(() => {
  const idSet = new Set(selectedIds.value);
  return items.value.filter((item) => idSet.has(item.id) && isRowSelectable(item));
});

const selectedCount = computed(() => selectedItems.value.length);

const selectedCommissionTotal = computed(() => {
  const totalFen = selectedItems.value.reduce(
    (acc, item) => acc + Math.round((item.commissionAmount || 0) * 100),
    0
  );
  return totalFen / 100;
});

const selectedZeroCommissionCount = computed(
  () =>
    selectedItems.value.filter((item) => !item.commissionAmount || item.commissionAmount <= 0)
      .length
);

const allSelectableChecked = computed(
  () =>
    selectableItems.value.length > 0 &&
    selectableItems.value.every((item) => selectedIds.value.includes(item.id))
);

const someSelectableChecked = computed(
  () => selectedCount.value > 0 && !allSelectableChecked.value
);

function isRowSelected(id: number): boolean {
  return selectedIds.value.includes(id);
}

function toggleRowSelection(item: SubmissionItem) {
  if (!isRowSelectable(item)) return;
  if (selectedIds.value.includes(item.id)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== item.id);
  } else {
    selectedIds.value = [...selectedIds.value, item.id];
  }
}

function toggleSelectAllOnPage() {
  if (allSelectableChecked.value) {
    selectedIds.value = [];
  } else {
    selectedIds.value = selectableItems.value.map((item) => item.id);
  }
}

function clearSelection() {
  selectedIds.value = [];
}

function getDefaultSettlementBatch(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}月结`;
}

const batchSettleModalOpen = ref(false);
const batchSettleSubmitting = ref(false);
const batchSettleError = ref('');
const batchSettleForm = ref({
  settlementBatch: '',
  adminNote: '',
});

function openBatchSettleModal() {
  if (selectedCount.value === 0) return;
  batchSettleForm.value = {
    settlementBatch: getDefaultSettlementBatch(),
    adminNote: '',
  };
  batchSettleError.value = '';
  batchSettleModalOpen.value = true;
}

async function submitBatchSettle() {
  if (batchSettleSubmitting.value) return;
  batchSettleError.value = '';
  const ids = selectedItems.value.map((item) => item.id);
  const settlementBatch = batchSettleForm.value.settlementBatch.trim();
  const adminNote = batchSettleForm.value.adminNote.trim();

  if (!ids.length) {
    batchSettleError.value = '请至少勾选 1 条待结算客户';
    return;
  }
  if (!settlementBatch) {
    batchSettleError.value = '请填写结算批次 / 单号（例如：2026-12月结）';
    return;
  }
  if (settlementBatch.length > 60) {
    batchSettleError.value = '结算批次 / 单号不能超过 60 个字符';
    return;
  }

  batchSettleSubmitting.value = true;
  try {
    const res = await apiPost<BatchSettleResult>('/api/admin/submissions/batch-settle', {
      submissionIds: ids,
      settlementBatch,
      adminNote: adminNote || undefined,
    });
    batchSettleModalOpen.value = false;
    clearSelection();
    const skippedSuffix =
      res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 单不可结记录）` : '';
    showToast(
      `成功结清 ${res.updatedCount} 单，合计 ${formatMoney(res.totalSettledCommission)}${skippedSuffix}`
    );
    const tasks: Array<Promise<unknown>> = [loadSubmissions(false)];
    if (detail.value && res.settledIds.includes(detail.value.id)) {
      tasks.push(fetchSubmissionDetail(detail.value.id, Boolean(revealedPii.value)));
    }
    await Promise.all(tasks);
  } catch (err) {
    batchSettleError.value = err instanceof ApiError ? err.message : '批量结清提成失败，请重试';
  } finally {
    batchSettleSubmitting.value = false;
  }
}

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));

function syncFollowUpQuery(enabled: boolean) {
  const nextQuery = { ...route.query };
  if (enabled) {
    nextQuery.followUpDue = 'true';
  } else {
    delete nextQuery.followUpDue;
  }
  void router.replace({ query: nextQuery });
}

function toggleFollowUpDue() {
  filters.value.followUpDue = !filters.value.followUpDue;
  syncFollowUpQuery(filters.value.followUpDue);
  void loadSubmissions(true);
}

async function loadSubmissions(resetPage = false) {
  if (resetPage) page.value = 1;
  clearSelection();
  listLoading.value = true;
  listError.value = '';
  try {
    const res = await apiGet<PaginatedResponse<SubmissionItem>>('/api/admin/submissions', {
      page: page.value,
      pageSize: pageSize.value,
      keyword: filters.value.keyword.trim() || undefined,
      ownerId: filters.value.ownerId || undefined,
      status: filters.value.status || undefined,
      isCollision: filters.value.isCollision || undefined,
      dateFrom: filters.value.dateFrom || undefined,
      dateTo: filters.value.dateTo || undefined,
      followUpDue: filters.value.followUpDue ? true : undefined,
    });
    items.value = res.items || [];
    total.value = res.total || 0;
  } catch (err) {
    listError.value = err instanceof ApiError ? err.message : '加载客户列表失败';
  } finally {
    listLoading.value = false;
  }
}

function handleSearch() {
  void loadSubmissions(true);
}

function handleResetFilters() {
  filters.value = {
    keyword: '',
    ownerId: '',
    status: '',
    isCollision: '',
    dateFrom: '',
    dateTo: '',
    followUpDue: false,
  };
  if (
    route.query.followUpDue !== undefined ||
    route.query.ownerId !== undefined ||
    route.query.status !== undefined ||
    route.query.keyword !== undefined
  ) {
    const nextQuery = { ...route.query };
    delete nextQuery.followUpDue;
    delete nextQuery.ownerId;
    delete nextQuery.status;
    delete nextQuery.keyword;
    void router.replace({ query: nextQuery });
  }
  void loadSubmissions(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadSubmissions(false);
}

// ==================== Detail Drawer ====================
type SubmissionDetailResponse = SubmissionItem | { item: SubmissionItem };

function unwrapSubmission(res: SubmissionDetailResponse): SubmissionItem {
  return 'item' in res && res.item ? res.item : (res as SubmissionItem);
}

const drawerOpen = ref(false);
const detailLoading = ref(false);
const detailError = ref('');
const detail = ref<SubmissionItem | null>(null);
const profileEditOpen = ref(false);
const guestCardOpen = ref(false);

const detailOwnerQrUrl = computed(() => {
  if (!detail.value) return '';
  const owner = matchmakers.value.find((m) => m.id === detail.value?.ownerMatchmakerId);
  const qrCode = owner?.qrCode || authStore.user?.qrCode || '';
  if (qrCode) {
    return `${window.location.origin}/f/${qrCode}`;
  }
  if (owner?.formUrl) {
    return owner.formUrl;
  }
  return window.location.origin;
});

// Reveal PII state
const revealing = ref(false);
const revealedPii = ref<{ phone: string; idCard: string } | null>(null);

// Admin update status, commission & note
const editStatus = ref<SubmissionStatus>('new');
const editDealAmount = ref<number>(0);
const editCommissionRate = ref<number>(0);
const editCommissionAmount = ref<number>(0);
const editSettlementBatch = ref('');
const editAdminNote = ref('');
const commissionManuallyEdited = ref(false);
const savingDetail = ref(false);

function syncEditFormFromDetail(data: SubmissionItem) {
  editStatus.value = data.status;
  editDealAmount.value = Number.isFinite(data.dealAmount) ? data.dealAmount : 0;
  editCommissionRate.value = Number.isFinite(data.commissionRate) ? data.commissionRate : 0;
  editCommissionAmount.value = Number.isFinite(data.commissionAmount) ? data.commissionAmount : 0;
  editSettlementBatch.value = data.settlementBatch || '';
  editAdminNote.value = data.adminNote || '';
  commissionManuallyEdited.value = false;
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

const autoCalculatedCommission = computed<number | null>(() => {
  const deal = Number(editDealAmount.value);
  const rate = Number(editCommissionRate.value);
  if (!Number.isFinite(deal) || !Number.isFinite(rate) || deal <= 0 || rate <= 0) {
    return null;
  }
  return roundMoney((deal * rate) / 100);
});

const hasCommissionCalcDiff = computed(() => {
  if (autoCalculatedCommission.value === null) return false;
  const current = Number(editCommissionAmount.value) || 0;
  return Math.abs(autoCalculatedCommission.value - current) >= 0.01;
});

function handleDealOrRateInput() {
  if (commissionManuallyEdited.value) return;
  const deal = Number(editDealAmount.value);
  const rate = Number(editCommissionRate.value);
  if (Number.isFinite(deal) && Number.isFinite(rate) && deal >= 0 && rate > 0) {
    editCommissionAmount.value = roundMoney((deal * rate) / 100);
  }
}

function handleCommissionManualInput() {
  commissionManuallyEdited.value = true;
}

function applyAutoCalculatedCommission() {
  if (autoCalculatedCommission.value === null) return;
  editCommissionAmount.value = autoCalculatedCommission.value;
  commissionManuallyEdited.value = false;
}

async function fetchSubmissionDetail(id: number, keepRevealed = false) {
  detailLoading.value = true;
  detailError.value = '';
  if (!keepRevealed) {
    revealedPii.value = null;
  }
  try {
    const res = await apiGet<SubmissionDetailResponse>(`/api/admin/submissions/${id}`);
    const data = unwrapSubmission(res);
    detail.value = data;
    syncEditFormFromDetail(data);
  } catch (err) {
    detailError.value = err instanceof ApiError ? err.message : '获取客户详情失败';
  } finally {
    detailLoading.value = false;
  }
}

function openDetail(item: SubmissionItem) {
  drawerOpen.value = true;
  detail.value = item;
  syncEditFormFromDetail(item);
  revealedPii.value = null;
  void fetchSubmissionDetail(item.id, false);
}

function openDetailById(id: number) {
  if (!Number.isInteger(id) || id <= 0) return;
  drawerOpen.value = true;
  const existing = items.value.find((row) => row.id === id) || null;
  detail.value = existing;
  if (existing) {
    syncEditFormFromDetail(existing);
  }
  revealedPii.value = null;
  void fetchSubmissionDetail(id, false);
}

function closeDrawer() {
  drawerOpen.value = false;
  reassignModalOpen.value = false;
  profileEditOpen.value = false;
  guestCardOpen.value = false;
}

async function handleRevealPii() {
  if (!detail.value || revealing.value) return;
  revealing.value = true;
  try {
    const res = await apiPost<{ phone: string; idCard: string }>(
      `/api/admin/submissions/${detail.value.id}/reveal`
    );
    revealedPii.value = {
      phone: res.phone || '',
      idCard: res.idCard || '',
    };
    showToast('已解锁明文手机号/身份证，本次操作已记入审计日志');
    await fetchSubmissionDetail(detail.value.id, true);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '查看明文信息失败', 'error');
  } finally {
    revealing.value = false;
  }
}

async function handleSaveStatusAndCommission() {
  if (!detail.value || savingDetail.value) return;

  const dealAmount = Number(editDealAmount.value);
  const commissionRate = Number(editCommissionRate.value);
  const commissionAmount = Number(editCommissionAmount.value);

  if (!Number.isFinite(dealAmount) || dealAmount < 0) {
    showToast('成交合同金额不能为负数', 'error');
    return;
  }
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
    showToast('提成比例须在 0 ~ 100% 之间', 'error');
    return;
  }
  if (!Number.isFinite(commissionAmount) || commissionAmount < 0) {
    showToast('应发提成金额不能为负数', 'error');
    return;
  }
  if (editSettlementBatch.value.trim().length > 60) {
    showToast('结算批次 / 单号不能超过 60 个字符', 'error');
    return;
  }

  savingDetail.value = true;
  try {
    await apiPatch<{ ok: true; item?: SubmissionItem }>(
      `/api/admin/submissions/${detail.value.id}`,
      {
        status: editStatus.value,
        adminNote: editAdminNote.value.trim(),
        dealAmount: roundMoney(dealAmount),
        commissionRate: Math.round(commissionRate * 100) / 100,
        commissionAmount: roundMoney(commissionAmount),
        settlementBatch: editSettlementBatch.value.trim(),
      }
    );
    showToast(`客户 #${detail.value.id} 状态、提成核算与备注已更新`);
    await Promise.all([
      fetchSubmissionDetail(detail.value.id, Boolean(revealedPii.value)),
      loadSubmissions(false),
    ]);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '保存失败，请重试', 'error');
  } finally {
    savingDetail.value = false;
  }
}

async function handleProfileSaved(updated: SubmissionItem) {
  profileEditOpen.value = false;
  if (detail.value && detail.value.id === updated.id) {
    detail.value = {
      ...detail.value,
      ...updated,
    };
  }
  showToast(`客户 #${updated.id} 档案资料已更新并记入审计日志`);
  await Promise.all([
    fetchSubmissionDetail(updated.id, Boolean(revealedPii.value)),
    loadSubmissions(false),
  ]);
}

function handleFollowupAdded(item: FollowupItem) {
  if (detail.value && detail.value.id === item.submissionId && item.nextFollowUpAt) {
    detail.value = {
      ...detail.value,
      nextFollowUpAt: item.nextFollowUpAt,
    };
    void loadSubmissions(false);
    showToast(`已记录跟进并更新下次跟进日期：${item.nextFollowUpAt}`);
  }
}

// ==================== Reassign Modal ====================
const reassignModalOpen = ref(false);
const reassignSubmitting = ref(false);
const reassignError = ref('');
const reassignForm = ref({
  toMatchmakerId: '' as string,
  reason: '',
  refreshProtection: false,
});

function openReassignModal() {
  if (!detail.value) return;
  reassignForm.value = {
    toMatchmakerId: '',
    reason: '',
    refreshProtection: false,
  };
  reassignError.value = '';
  reassignModalOpen.value = true;
}

async function submitReassign() {
  if (!detail.value) return;
  reassignError.value = '';
  const targetId = Number(reassignForm.value.toMatchmakerId);
  const reason = reassignForm.value.reason.trim();

  if (!targetId) {
    reassignError.value = '请选择要改派的目标红娘';
    return;
  }
  if (targetId === detail.value.ownerMatchmakerId) {
    reassignError.value = '目标红娘不能与当前归属红娘相同';
    return;
  }
  if (!reason) {
    reassignError.value = '请填写改派原因，以便提成对账审计留痕';
    return;
  }

  reassignSubmitting.value = true;
  try {
    await apiPost(`/api/admin/submissions/${detail.value.id}/reassign`, {
      toMatchmakerId: targetId,
      reason,
      refreshProtection: reassignForm.value.refreshProtection,
    });
    showToast('已成功改派提成归属并写入审计日志');
    reassignModalOpen.value = false;
    await Promise.all([
      fetchSubmissionDetail(detail.value.id, Boolean(revealedPii.value)),
      loadSubmissions(false),
    ]);
  } catch (err) {
    reassignError.value = err instanceof ApiError ? err.message : '改派归属失败';
  } finally {
    reassignSubmitting.value = false;
  }
}

// Ownership & Security Audit log formatting (all 10 AuditAction types)
const LOG_ACTION_STYLE: Record<AuditAction, { dotClass: string; badgeClass: string }> = {
  initial_bind: {
    dotClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  },
  collision_locked: {
    dotClass: 'bg-orange-500',
    badgeClass: 'bg-orange-50 text-orange-700 ring-orange-600/25',
  },
  expired_rebind: {
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  },
  admin_reassign: {
    dotClass: 'bg-orange-600',
    badgeClass: 'bg-orange-50 text-orange-800 ring-orange-600/25',
  },
  reveal_pii: {
    dotClass: 'bg-amber-500',
    badgeClass: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  },
  cleanup_archive: {
    dotClass: 'bg-violet-500',
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  },
  edit_profile: {
    dotClass: 'bg-sky-500',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  },
  update_commission: {
    dotClass: 'bg-emerald-600',
    badgeClass: 'bg-emerald-50 text-emerald-800 ring-emerald-600/25',
  },
  export_data: {
    dotClass: 'bg-violet-600',
    badgeClass: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  },
  reveal_limit_hit: {
    dotClass: 'bg-red-600',
    badgeClass: 'bg-red-100 text-red-800 ring-red-600/30',
  },
};

function getLogMeta(action: AuditAction) {
  const style = LOG_ACTION_STYLE[action] || {
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-100 text-slate-600 ring-slate-500/20',
  };
  return {
    label: AUDIT_ACTION_LABELS[action] || action,
    ...style,
  };
}

function formatExtraValue(val: string | string[]): string {
  if (Array.isArray(val)) return val.length ? val.join('、') : '-';
  return val || '-';
}

function isProtectionActive(iso: string | undefined): boolean {
  if (!iso) return false;
  const ts = new Date(iso).getTime();
  return !Number.isNaN(ts) && ts > Date.now();
}

function isSubmissionStatus(val: unknown): val is SubmissionStatus {
  return typeof val === 'string' && (ALL_STATUSES as string[]).includes(val);
}

watch(
  () => route.query.ownerId,
  (val) => {
    if (typeof val === 'string' && val !== filters.value.ownerId) {
      filters.value.ownerId = val;
      void loadSubmissions(true);
    }
  }
);

watch(
  () => route.query.status,
  (val) => {
    if (isSubmissionStatus(val) && val !== filters.value.status) {
      filters.value.status = val;
      void loadSubmissions(true);
    }
  }
);

watch(
  () => route.query.followUpDue,
  (val) => {
    const next = val === 'true' || val === '1';
    if (next !== filters.value.followUpDue) {
      filters.value.followUpDue = next;
      void loadSubmissions(true);
    }
  }
);

watch(
  () => route.query.submissionId,
  (val) => {
    if (typeof val === 'string') {
      const id = Number(val);
      if (Number.isInteger(id) && id > 0) {
        openDetailById(id);
      }
    }
  }
);

onMounted(() => {
  if (typeof route.query.ownerId === 'string') {
    filters.value.ownerId = route.query.ownerId;
  }
  if (isSubmissionStatus(route.query.status)) {
    filters.value.status = route.query.status;
  }
  if (typeof route.query.keyword === 'string') {
    filters.value.keyword = route.query.keyword;
  }
  if (route.query.followUpDue === 'true' || route.query.followUpDue === '1') {
    filters.value.followUpDue = true;
  }

  void Promise.all([loadMatchmakers(), loadMaxPhotosSetting(), loadSubmissions(true)]).then(() => {
    if (typeof route.query.submissionId === 'string') {
      const id = Number(route.query.submissionId);
      if (Number.isInteger(id) && id > 0) {
        openDetailById(id);
      }
    }
  });
});
</script>

<template>
  <div class="space-y-5">
    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed top-5 right-5 z-60 max-w-sm rounded-xl px-4 py-3 shadow-lg border text-sm font-medium flex items-center gap-2"
        :class="
          toastType === 'success'
            ? 'bg-slate-900 text-white border-slate-800'
            : 'bg-rose-600 text-white border-rose-700'
        "
      >
        <CheckCircle2 v-if="toastType === 'success'" class="w-4 h-4 text-emerald-400 shrink-0" />
        <AlertCircle v-else class="w-4 h-4 text-rose-100 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Page Header -->
    <div>
      <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">全量客户与提成管理</h1>
      <p class="text-sm text-slate-500 mt-1">
        支持按完整手机号/身份证号精确检索、补录资料、记录跟进时间线、精确核算提成并留痕改派归属
      </p>
    </div>

    <!-- Filter Bar -->
    <form
      class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 space-y-3"
      @submit.prevent="handleSearch"
    >
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <!-- Keyword -->
        <div class="sm:col-span-2">
          <label class="block text-xs font-medium text-slate-500 mb-1">关键词精确检索</label>
          <div class="relative">
            <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              v-model="filters.keyword"
              type="text"
              placeholder="姓名 / 城市 / 完整手机号 / 完整身份证号"
              class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>
        </div>

        <!-- Owner Matchmaker -->
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">提成归属红娘</label>
          <select
            v-model="filters.ownerId"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
          >
            <option value="">全部归属红娘</option>
            <option v-for="m in matchmakers" :key="m.id" :value="String(m.id)">
              {{ m.displayName }}{{ !m.isActive ? ' (已停用)' : '' }}
            </option>
          </select>
        </div>

        <!-- Status -->
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">跟进与提成状态</label>
          <select
            v-model="filters.status"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
          >
            <option value="">全部状态</option>
            <option v-for="st in ALL_STATUSES" :key="st" :value="st">
              {{ STATUS_LABELS[st] }}
            </option>
          </select>
        </div>

        <!-- Collision Filter -->
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">撞单筛选</label>
          <select
            v-model="filters.isCollision"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
          >
            <option value="">全部线索</option>
            <option value="true">仅看撞单记录</option>
            <option value="false">仅看非撞单记录</option>
          </select>
        </div>

        <!-- Page Size -->
        <div>
          <label class="block text-xs font-medium text-slate-500 mb-1">每页条数</label>
          <select
            v-model.number="pageSize"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
            @change="handleSearch"
          >
            <option :value="20">20 条 / 页</option>
            <option :value="50">50 条 / 页</option>
          </select>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="flex items-center gap-1.5 text-xs text-slate-500">
            <span>提交日期：</span>
            <input
              v-model="filters.dateFrom"
              type="date"
              class="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:border-rose-500"
            />
            <span class="text-slate-400">至</span>
            <input
              v-model="filters.dateTo"
              type="date"
              class="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 bg-white focus:border-rose-500"
            />
          </div>

          <button
            type="button"
            :aria-pressed="filters.followUpDue"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border text-xs font-semibold transition cursor-pointer"
            :class="
              filters.followUpDue
                ? 'bg-amber-500 text-white border-amber-500 shadow-xs hover:bg-amber-600'
                : 'bg-amber-50/70 text-amber-800 border-amber-200/90 hover:bg-amber-100/80 hover:border-amber-300'
            "
            @click="toggleFollowUpDue"
          >
            <CalendarClock class="w-3.5 h-3.5 shrink-0" />
            <span>仅看今日/逾期需跟进</span>
            <Check v-if="filters.followUpDue" class="w-3.5 h-3.5 shrink-0" />
          </button>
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
            :disabled="listLoading"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition"
          >
            <Search class="w-3.5 h-3.5" />
            查询客户
          </button>
        </div>
      </div>
    </form>

    <!-- Batch Settlement Action Bar -->
    <div
      v-if="selectedCount > 0"
      class="rounded-2xl bg-rose-50/90 border border-rose-200/90 px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="flex items-center gap-2.5 text-sm text-rose-950 flex-wrap">
        <div class="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
          <CheckSquare class="w-4 h-4" />
        </div>
        <div class="leading-snug">
          <span>
            已选 <strong class="text-rose-700 tabular-nums">{{ selectedCount }}</strong> 条客户
          </span>
          <span class="mx-1.5 text-rose-300">·</span>
          <span>
            涉及应发提成总额
            <strong class="text-rose-700 font-bold tabular-nums">
              {{ formatMoney(selectedCommissionTotal) }}
            </strong>
          </span>
        </div>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          class="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-100/70 border border-rose-200 text-rose-700 text-xs font-semibold transition"
          @click="clearSelection"
        >
          清空选择
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs transition"
          @click="openBatchSettleModal"
        >
          <BadgeCheck class="w-4 h-4" />
          一键批量结清提成
        </button>
      </div>
    </div>

    <!-- List Error -->
    <div
      v-if="listError"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between"
    >
      <span>{{ listError }}</span>
      <button type="button" class="text-xs font-semibold underline" @click="loadSubmissions(false)">
        重试
      </button>
    </div>

    <!-- Submissions Data Table -->
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs text-slate-500">
        <div class="flex items-center gap-2 flex-wrap">
          <span>共检索到 <strong class="text-slate-900">{{ total }}</strong> 条客户登记记录</span>
          <span
            v-if="filters.followUpDue"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25 font-medium"
          >
            <CalendarClock class="w-3 h-3" />
            仅显示今日/逾期需跟进（最逾期优先）
          </span>
        </div>
        <span>勾选未结客户可批量结清提成；点击行查看详情</span>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[1120px] text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
              <th class="py-3 pl-4 pr-2 w-10 text-center">
                <input
                  type="checkbox"
                  aria-label="全选本页可结算客户"
                  :checked="allSelectableChecked"
                  :indeterminate="someSelectableChecked"
                  :disabled="selectableItems.length === 0"
                  :title="
                    selectableItems.length > 0
                      ? '全选本页可结算客户（已自动跳过已结提成与无效作废）'
                      : '本页无可批量结算客户'
                  "
                  class="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer align-middle"
                  @change="toggleSelectAllOnPage"
                />
              </th>
              <th class="py-3 pl-2 pr-2 w-16">ID</th>
              <th class="py-3 px-3">客户资料</th>
              <th class="py-3 px-3">脱敏手机与身份核验</th>
              <th class="py-3 px-3">提成归属红娘</th>
              <th class="py-3 px-3">状态 / 提成与跟进</th>
              <th class="py-3 px-3 text-center">生活照</th>
              <th class="py-3 px-3">提交时间</th>
              <th class="py-3 pl-3 pr-5 text-right">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-sm">
            <tr v-if="listLoading && !items.length">
              <td colspan="9" class="py-12 text-center text-slate-400">正在加载客户记录...</td>
            </tr>
            <tr v-else-if="!items.length">
              <td colspan="9" class="py-12 text-center text-slate-400">暂无符合筛选条件的客户记录</td>
            </tr>
            <tr
              v-for="item in items"
              :key="item.id"
              class="transition-colors cursor-pointer"
              :class="isRowSelected(item.id) ? 'bg-rose-50/60 hover:bg-rose-50/80' : 'hover:bg-rose-50/30'"
              @click="openDetail(item)"
            >
              <td
                class="py-3.5 pl-4 pr-2 w-10 text-center"
                :title="getRowSelectTooltip(item)"
                @click.stop
              >
                <input
                  type="checkbox"
                  :aria-label="`选择客户 #${item.id} ${item.fullName}`"
                  :checked="isRowSelected(item.id)"
                  :disabled="!isRowSelectable(item)"
                  :title="getRowSelectTooltip(item)"
                  class="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer align-middle"
                  @click.stop
                  @change="toggleRowSelection(item)"
                />
              </td>
              <td class="py-3.5 pl-2 pr-2 text-xs font-mono text-slate-500">#{{ item.id }}</td>

              <td class="py-3.5 px-3">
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
                  </span>
                  <span v-if="item.age" class="text-xs text-slate-600">{{ item.age }}岁</span>
                  <span v-else-if="item.birthYear" class="text-xs text-slate-600">
                    {{ item.birthYear }}年
                  </span>
                  <span v-if="item.city" class="text-xs text-slate-500">· {{ item.city }}</span>
                  <span
                    v-if="item.guestPublicVisible"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-600/20 text-[10px] font-medium"
                  >
                    <Sparkles class="w-2.5 h-2.5" />
                    可公开嘉宾
                  </span>
                </div>
                <div class="text-xs text-slate-400 mt-0.5 truncate max-w-[260px]">
                  {{
                    [item.maritalStatus, item.education, item.occupation].filter(Boolean).join(' / ') ||
                    '未填更多基础信息'
                  }}
                </div>
              </td>

              <td class="py-3.5 px-3">
                <div class="font-mono text-xs text-slate-800">{{ item.phoneMasked }}</div>
                <div class="mt-1 flex items-center gap-1.5 flex-wrap">
                  <span v-if="item.idCardMasked" class="font-mono text-[11px] text-slate-500">
                    {{ item.idCardMasked }}
                  </span>
                  <span
                    v-if="item.idCardVerifiedFormat"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[10px] font-medium"
                  >
                    <ShieldCheck class="w-3 h-3" />
                    身份证国标核验
                  </span>
                  <span v-else-if="!item.idCardMasked" class="text-[11px] text-slate-400">
                    未填身份证
                  </span>
                </div>
              </td>

              <td class="py-3.5 px-3">
                <div class="inline-flex items-center gap-1.5 font-medium text-slate-900">
                  <UserCheck class="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{{ item.ownerMatchmakerName }}</span>
                </div>
                <div v-if="item.sourceMatchmakerId !== item.ownerMatchmakerId" class="mt-1">
                  <span
                    class="inline-flex items-center rounded-md bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20 px-1.5 py-0.5 text-[11px] font-medium"
                  >
                    扫码来源：{{ item.sourceMatchmakerName }}
                  </span>
                </div>
              </td>

              <td class="py-3.5 px-3 space-y-1">
                <StatusBadge :status="item.status" :is-collision="item.isCollision" />

                <!-- Subtle Commission Summary -->
                <div
                  v-if="item.dealAmount > 0 || item.commissionAmount > 0"
                  class="flex items-center gap-1.5 flex-wrap text-[11px] tabular-nums"
                >
                  <span
                    v-if="item.dealAmount > 0"
                    class="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium"
                  >
                    成交 {{ formatMoney(item.dealAmount) }}
                  </span>
                  <span
                    v-if="item.commissionAmount > 0"
                    class="inline-flex items-center px-1.5 py-0.5 rounded font-semibold"
                    :class="
                      item.status === 'settled'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    "
                  >
                    提成 {{ formatMoney(item.commissionAmount) }}
                  </span>
                </div>

                <!-- Next Follow-up Date Chip -->
                <div v-if="item.nextFollowUpAt">
                  <span
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium ring-1 ring-inset tabular-nums"
                    :class="
                      isFollowUpDue(item.nextFollowUpAt)
                        ? 'bg-amber-50 text-amber-800 ring-amber-600/25'
                        : 'bg-sky-50 text-sky-700 ring-sky-600/20'
                    "
                  >
                    <CalendarClock class="w-2.5 h-2.5" />
                    下次跟进 {{ item.nextFollowUpAt }}
                  </span>
                </div>
              </td>

              <td class="py-3.5 px-3 text-center">
                <span
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium"
                  :class="
                    item.photoCount > 0
                      ? 'bg-slate-100 text-slate-700'
                      : 'text-slate-400'
                  "
                >
                  <ImageIcon class="w-3.5 h-3.5" />
                  {{ item.photoCount }}
                </span>
              </td>

              <td class="py-3.5 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {{ formatDateTime(item.createdAt) }}
              </td>

              <td class="py-3.5 pl-3 pr-5 text-right whitespace-nowrap" @click.stop>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-600 hover:text-white text-slate-700 text-xs font-medium transition"
                  @click="openDetail(item)"
                >
                  查看详情
                </button>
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
          <strong class="text-slate-900">{{ total }}</strong> 条
        </div>
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="page <= 1 || listLoading"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
            @click="goToPage(page - 1)"
          >
            <ChevronLeft class="w-3.5 h-3.5" />
            上一页
          </button>
          <button
            type="button"
            :disabled="page >= totalPages || listLoading"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
            @click="goToPage(page + 1)"
          >
            下一页
            <ChevronRight class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>

    <!-- ==================== Customer Detail Slide-over Drawer ==================== -->
    <Teleport to="body">
      <div
        v-if="drawerOpen"
        class="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
        @click.self="closeDrawer"
      >
        <div
          class="relative w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
        >
          <!-- Drawer Header -->
          <div class="px-5 py-4 border-b border-slate-200/80 flex items-center justify-between gap-3 bg-white shrink-0">
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-xs font-mono text-slate-400">#{{ detail?.id }}</span>
                <h2 class="text-lg font-bold text-slate-900 truncate">
                  {{ detail?.fullName || '客户详情' }}
                </h2>
                <StatusBadge
                  v-if="detail"
                  :status="detail.status"
                  :is-collision="detail.isCollision"
                />
                <span
                  v-if="detail?.guestPublicVisible"
                  class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-600/20 text-[11px] font-medium"
                >
                  <Sparkles class="w-3 h-3" />
                  可公开嘉宾
                </span>
              </div>
              <p v-if="detail" class="text-xs text-slate-500 mt-0.5">
                提交时间：{{ formatDateTime(detail.createdAt) }}
              </p>
            </div>

            <div class="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
              <button
                v-if="detail"
                type="button"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-xs font-semibold transition"
                @click="guestCardOpen = true"
              >
                <QrCode class="w-3.5 h-3.5" />
                生成脱敏推荐卡
              </button>
              <button
                v-if="detail"
                type="button"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition"
                @click="profileEditOpen = true"
              >
                <Pencil class="w-3.5 h-3.5" />
                补录/编辑档案
              </button>
              <button
                type="button"
                class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                @click="closeDrawer"
              >
                <X class="w-5 h-5" />
              </button>
            </div>
          </div>

          <!-- Drawer Scrollable Body -->
          <div class="flex-1 overflow-y-auto p-5 space-y-5 bg-[#faf9f8]">
            <div v-if="detailError" class="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
              {{ detailError }}
            </div>

            <div v-if="detailLoading && !detail" class="py-16 flex flex-col items-center text-slate-400">
              <Loader2 class="w-6 h-6 animate-spin mb-2" />
              <span class="text-sm">正在加载客户完整档案...</span>
            </div>

            <template v-if="detail">
              <!-- Ownership & Protection Banner -->
              <div
                class="rounded-2xl border p-4 space-y-3"
                :class="
                  detail.isCollision
                    ? 'bg-orange-50/80 border-orange-200'
                    : 'bg-white border-slate-200/80'
                "
              >
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div class="space-y-1">
                    <div class="flex items-center gap-2 text-sm flex-wrap">
                      <span class="text-slate-500">提成归属红娘：</span>
                      <span class="font-bold text-slate-900 text-base">
                        {{ detail.ownerMatchmakerName }}
                      </span>
                      <span
                        v-if="detail.sourceMatchmakerId !== detail.ownerMatchmakerId"
                        class="inline-flex items-center px-2 py-0.5 rounded-md bg-orange-100 text-orange-800 text-xs font-medium"
                      >
                        扫码来源：{{ detail.sourceMatchmakerName }}
                      </span>
                    </div>
                    <div class="flex items-center gap-1.5 text-xs text-slate-600">
                      <Lock class="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        保护期截止：
                        <strong class="tabular-nums text-slate-800">
                          {{ formatDateTime(detail.lockedUntil) }}
                        </strong>
                      </span>
                      <span
                        class="px-1.5 py-0.5 rounded text-[10px] font-medium"
                        :class="
                          isProtectionActive(detail.lockedUntil)
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-200 text-slate-600'
                        "
                      >
                        {{ isProtectionActive(detail.lockedUntil) ? '保护期内' : '已过保护期' }}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shrink-0"
                    @click="openReassignModal"
                  >
                    <ArrowRightLeft class="w-3.5 h-3.5" />
                    手动改派归属红娘
                  </button>
                </div>

                <div
                  v-if="detail.collisionNote"
                  class="rounded-xl bg-white/80 border border-orange-200/80 px-3 py-2 text-xs text-orange-800 flex items-start gap-2"
                >
                  <ShieldAlert class="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                  <span>{{ detail.collisionNote }}</span>
                </div>
              </div>

              <!-- Sensitive Info (Phone & ID Card Reveal) -->
              <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 class="text-sm font-semibold text-slate-900">敏感隐私信息（加密存储）</h3>
                    <p class="text-xs text-slate-400 mt-0.5">
                      默认脱敏展示，点击查看明文将自动记入审计日志
                    </p>
                  </div>
                  <button
                    v-if="!revealedPii"
                    type="button"
                    :disabled="revealing"
                    class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition shrink-0"
                    @click="handleRevealPii"
                  >
                    <Loader2 v-if="revealing" class="w-3.5 h-3.5 animate-spin" />
                    <Eye v-else class="w-3.5 h-3.5" />
                    {{ revealing ? '解密中...' : '查看完整手机号 / 身份证' }}
                  </button>
                  <button
                    v-else
                    type="button"
                    class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium transition self-start sm:self-auto"
                    @click="revealedPii = null"
                  >
                    <EyeOff class="w-3.5 h-3.5" />
                    重新隐藏
                  </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <!-- Phone -->
                  <div class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5">
                    <div class="text-xs text-slate-500">手机号</div>
                    <div class="mt-1 flex items-center justify-between gap-2">
                      <span class="font-mono text-sm font-semibold text-slate-900 select-all">
                        {{ revealedPii ? revealedPii.phone : detail.phoneMasked }}
                      </span>
                      <button
                        v-if="revealedPii?.phone"
                        type="button"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs text-slate-700 transition"
                        @click="copyText(revealedPii.phone, 'pii-phone', '已复制完整手机号')"
                      >
                        <Check v-if="copiedKey === 'pii-phone'" class="w-3.5 h-3.5 text-emerald-600" />
                        <Copy v-else class="w-3.5 h-3.5" />
                        复制
                      </button>
                    </div>
                  </div>

                  <!-- ID Card -->
                  <div class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5">
                    <div class="flex items-center justify-between gap-1">
                      <span class="text-xs text-slate-500">身份证号</span>
                      <span
                        v-if="detail.idCardVerifiedFormat"
                        class="inline-flex items-center gap-0.5 text-[10px] font-medium text-emerald-700"
                      >
                        <ShieldCheck class="w-3 h-3" />
                        国标校验通过{{ detail.idCardRegion ? ` · ${detail.idCardRegion}` : '' }}
                      </span>
                    </div>
                    <div class="mt-1 flex items-center justify-between gap-2">
                      <span class="font-mono text-sm font-semibold text-slate-900 select-all break-all">
                        {{
                          revealedPii
                            ? revealedPii.idCard || '客户未填写'
                            : detail.idCardMasked || '客户未填写'
                        }}
                      </span>
                      <button
                        v-if="revealedPii?.idCard"
                        type="button"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs text-slate-700 transition shrink-0"
                        @click="copyText(revealedPii.idCard, 'pii-idcard', '已复制完整身份证号')"
                      >
                        <Check v-if="copiedKey === 'pii-idcard'" class="w-3.5 h-3.5 text-emerald-600" />
                        <Copy v-else class="w-3.5 h-3.5" />
                        复制
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Admin Status, Deal & Commission Accounting Card -->
              <div class="bg-white rounded-2xl border border-rose-200/80 p-4 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <Coins class="w-4 h-4 text-rose-600" />
                    <h3 class="text-sm font-semibold text-slate-900">状态、成交与提成核算</h3>
                  </div>
                  <span class="text-[11px] text-rose-600 font-medium">含「已结提成」终审权限</span>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-slate-600 mb-1">跟进 / 提成状态</label>
                    <select
                      v-model="editStatus"
                      class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
                    >
                      <option v-for="st in ALL_STATUSES" :key="st" :value="st">
                        {{ STATUS_LABELS[st] }}{{ st === 'settled' ? '（仅管理员可设）' : '' }}
                      </option>
                    </select>
                  </div>

                  <div>
                    <label class="block text-xs font-medium text-slate-600 mb-1">结算批次 / 单号</label>
                    <input
                      v-model="editSettlementBatch"
                      type="text"
                      maxlength="60"
                      placeholder="例如：2026-12月结"
                      class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                    />
                  </div>
                </div>

                <!-- Deal & Commission Numeric Fields -->
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-slate-600 mb-1">
                      成交合同金额 (元)
                    </label>
                    <input
                      v-model.number="editDealAmount"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                      @input="handleDealOrRateInput"
                    />
                  </div>

                  <div>
                    <label class="block text-xs font-medium text-slate-600 mb-1">
                      提成比例 (%)
                    </label>
                    <input
                      v-model.number="editCommissionRate"
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      placeholder="如 15"
                      class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                      @input="handleDealOrRateInput"
                    />
                  </div>

                  <div>
                    <div class="flex items-center justify-between gap-1 mb-1">
                      <label class="text-xs font-medium text-slate-600">应发提成金额 (元)</label>
                      <button
                        v-if="autoCalculatedCommission !== null"
                        type="button"
                        class="inline-flex items-center gap-0.5 text-[11px] font-medium text-rose-600 hover:text-rose-700 hover:underline"
                        @click="applyAutoCalculatedCommission"
                      >
                        <Calculator class="w-3 h-3" />
                        按比例计算
                      </button>
                    </div>
                    <input
                      v-model.number="editCommissionAmount"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-rose-700 tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                      @input="handleCommissionManualInput"
                    />
                  </div>
                </div>

                <!-- Live Financial Hint & Settled Timestamp -->
                <div
                  class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 tabular-nums">
                    <span>
                      合同额：<strong class="text-slate-900">{{ formatMoney(editDealAmount) }}</strong>
                    </span>
                    <span>
                      应发提成：<strong class="text-rose-700">{{ formatMoney(editCommissionAmount) }}</strong>
                    </span>
                    <span
                      v-if="hasCommissionCalcDiff && autoCalculatedCommission !== null"
                      class="text-amber-700"
                    >
                      （当前为手动固定额，按比例参考 {{ formatMoney(autoCalculatedCommission) }}）
                    </span>
                  </div>

                  <div v-if="detail.settledAt" class="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0 tabular-nums">
                    <BadgeCheck class="w-3.5 h-3.5" />
                    结算时间：{{ formatDateTime(detail.settledAt) }}
                  </div>
                  <div v-else-if="editStatus === 'settled'" class="text-amber-700 shrink-0">
                    保存后将自动写入结算打款时间
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-600 mb-1">
                    管理员备注（仅管理员可见）
                  </label>
                  <textarea
                    v-model="editAdminNote"
                    rows="2"
                    placeholder="可记录核实结论、特殊提成约定、打款凭证说明等..."
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                  />
                </div>

                <div class="flex justify-end">
                  <button
                    type="button"
                    :disabled="savingDetail"
                    class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition"
                    @click="handleSaveStatusAndCommission"
                  >
                    <Loader2 v-if="savingDetail" class="w-3.5 h-3.5 animate-spin" />
                    <Save v-else class="w-3.5 h-3.5" />
                    {{ savingDetail ? '保存中...' : '保存状态与提成核算' }}
                  </button>
                </div>
              </div>

              <!-- Core Customer Info -->
              <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3.5">
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-sm font-semibold text-slate-900">客户基础档案</h3>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
                    @click="profileEditOpen = true"
                  >
                    <Pencil class="w-3 h-3" />
                    编辑资料
                  </button>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 text-sm">
                  <div>
                    <div class="text-xs text-slate-400">性别 / 年龄</div>
                    <div class="font-medium text-slate-800 mt-0.5">
                      {{ detail.gender === 'male' ? '男' : '女' }}
                      ·
                      {{ detail.age ? `${detail.age}岁` : '-' }}
                      <span v-if="detail.birthDate" class="text-xs text-slate-500">
                        ({{ detail.birthDate }})
                      </span>
                      <span v-else-if="detail.birthYear" class="text-xs text-slate-500">
                        ({{ detail.birthYear }}年)
                      </span>
                    </div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">微信号</div>
                    <div class="font-medium text-slate-800 mt-0.5 flex items-center gap-1.5">
                      <span class="truncate">{{ detail.wechat || '-' }}</span>
                      <button
                        v-if="detail.wechat"
                        type="button"
                        class="text-slate-400 hover:text-rose-600"
                        title="复制微信号"
                        @click="copyText(detail.wechat, 'wechat', '已复制微信号')"
                      >
                        <Check v-if="copiedKey === 'wechat'" class="w-3.5 h-3.5 text-emerald-600" />
                        <Copy v-else class="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">现居城市</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.city || '-' }}</div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">婚姻状况</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.maritalStatus || '-' }}</div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">身高 / 体重</div>
                    <div class="font-medium text-slate-800 mt-0.5">
                      {{ detail.heightCm ? `${detail.heightCm} cm` : '-' }} /
                      {{ detail.weightKg ? `${detail.weightKg} kg` : '-' }}
                    </div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">学历</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.education || '-' }}</div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">职业</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.occupation || '-' }}</div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">年收入区间</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.annualIncome || '-' }}</div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">购房情况</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.housingStatus || '-' }}</div>
                  </div>
                  <div>
                    <div class="text-xs text-slate-400">购车情况</div>
                    <div class="font-medium text-slate-800 mt-0.5">{{ detail.carStatus || '-' }}</div>
                  </div>
                  <div class="col-span-2 sm:col-span-1">
                    <div class="text-xs text-slate-400">下次计划跟进</div>
                    <div class="mt-0.5">
                      <span
                        v-if="detail.nextFollowUpAt"
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium ring-1 ring-inset tabular-nums"
                        :class="
                          isFollowUpDue(detail.nextFollowUpAt)
                            ? 'bg-amber-50 text-amber-800 ring-amber-600/25'
                            : 'bg-sky-50 text-sky-700 ring-sky-600/20'
                        "
                      >
                        <CalendarClock class="w-3 h-3" />
                        {{ detail.nextFollowUpAt }}
                      </span>
                      <span v-else class="text-sm text-slate-400">未设置</span>
                    </div>
                  </div>
                </div>

                <!-- Guest Public Showcase Metadata -->
                <div class="pt-3 border-t border-slate-100 space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                      <Sparkles class="w-3.5 h-3.5 text-teal-600" />
                      嘉宾公开展示配置
                    </div>
                    <span
                      class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium ring-1 ring-inset"
                      :class="
                        detail.guestPublicVisible
                          ? 'bg-teal-50 text-teal-700 ring-teal-600/20'
                          : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                      "
                    >
                      {{ detail.guestPublicVisible ? '允许脱敏公开展示' : '仅内部红娘可见' }}
                    </span>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div class="rounded-xl bg-slate-50 px-3 py-2">
                      <span class="text-slate-400">嘉宾昵称：</span>
                      <span class="font-medium text-slate-800">
                        {{ detail.guestNickname || '未设置' }}
                      </span>
                    </div>
                    <div class="rounded-xl bg-slate-50 px-3 py-2 flex items-start gap-1.5 flex-wrap">
                      <span class="text-slate-400 inline-flex items-center gap-1 shrink-0">
                        <Tag class="w-3 h-3" />
                        标签：
                      </span>
                      <template v-if="detail.guestTags && detail.guestTags.length">
                        <span
                          v-for="tag in detail.guestTags"
                          :key="tag"
                          class="inline-flex items-center px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-medium text-slate-700"
                        >
                          {{ tag }}
                        </span>
                      </template>
                      <span v-else class="text-slate-400">暂无标签</span>
                    </div>
                  </div>
                </div>

                <div class="pt-2 border-t border-slate-100">
                  <div class="text-xs text-slate-400 mb-1">择偶期望</div>
                  <p class="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {{ detail.partnerExpectation || '客户未填写择偶期望' }}
                  </p>
                </div>

                <div v-if="detail.matchmakerNote" class="pt-2 border-t border-slate-100">
                  <div class="text-xs text-slate-400 mb-1">红娘跟进备注</div>
                  <p class="text-sm text-slate-700 whitespace-pre-wrap bg-slate-50 rounded-xl px-3 py-2">
                    {{ detail.matchmakerNote }}
                  </p>
                </div>
              </div>

              <!-- Follow-up Timeline -->
              <div class="bg-white rounded-2xl border border-slate-200/80 p-4">
                <FollowupTimeline
                  :key="detail.id"
                  :submission-id="detail.id"
                  mode="admin"
                  @added="handleFollowupAdded"
                />
              </div>

              <!-- Extra Question Answers -->
              <div
                v-if="detail.extraAnswers && detail.extraAnswers.length"
                class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3"
              >
                <h3 class="text-sm font-semibold text-slate-900">附加题回答</h3>
                <div class="space-y-2.5">
                  <div
                    v-for="ans in detail.extraAnswers"
                    :key="ans.id"
                    class="rounded-xl bg-slate-50/90 px-3.5 py-2.5"
                  >
                    <div class="text-xs font-medium text-slate-500">{{ ans.label }}</div>
                    <div class="text-sm text-slate-800 mt-1 whitespace-pre-wrap">
                      {{ formatExtraValue(ans.value) }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- Authenticated Photos -->
              <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <h3 class="text-sm font-semibold text-slate-900">
                    个人生活照（{{ detail.photos?.length ?? detail.photoCount }} 张）
                  </h3>
                  <div class="flex items-center gap-3">
                    <span class="text-xs text-slate-400 hidden sm:inline">点击缩略图查看高清原图</span>
                    <button
                      type="button"
                      class="text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
                      @click="profileEditOpen = true"
                    >
                      补传/管理照片
                    </button>
                  </div>
                </div>
                <div
                  v-if="detailLoading && detail.photos === undefined"
                  class="py-4 flex items-center gap-2 text-xs text-slate-400"
                >
                  <Loader2 class="w-4 h-4 animate-spin" />
                  正在加载生活照列表...
                </div>
                <PhotoLightbox v-else :photos="detail.photos || []" />
              </div>

              <!-- Audit Timeline (ownershipLogs) -->
              <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                <div class="flex items-center gap-2">
                  <Clock class="w-4 h-4 text-slate-500" />
                  <h3 class="text-sm font-semibold text-slate-900">归属变更与敏感操作审计日志</h3>
                </div>

                <div
                  v-if="detailLoading && detail.ownershipLogs === undefined"
                  class="py-3 flex items-center gap-2 text-xs text-slate-400"
                >
                  <Loader2 class="w-4 h-4 animate-spin" />
                  正在加载审计日志...
                </div>
                <div
                  v-else-if="!detail.ownershipLogs || !detail.ownershipLogs.length"
                  class="text-xs text-slate-400 py-3"
                >
                  暂无审计日志记录
                </div>

                <ol v-else class="relative border-l border-slate-200 ml-2 space-y-4 py-1">
                  <li
                    v-for="log in detail.ownershipLogs"
                    :key="log.id"
                    class="pl-5 relative"
                  >
                    <span
                      class="w-2.5 h-2.5 rounded-full absolute -left-[5.5px] top-1.5 ring-4 ring-white"
                      :class="getLogMeta(log.action).dotClass"
                    />
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span
                        class="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset"
                        :class="getLogMeta(log.action).badgeClass"
                      >
                        {{ getLogMeta(log.action).label }}
                      </span>
                      <span class="text-[11px] text-slate-400 tabular-nums">
                        {{ formatDateTime(log.createdAt) }}
                      </span>
                    </div>

                    <div
                      v-if="log.fromMatchmakerName || log.toMatchmakerName"
                      class="mt-1.5 text-xs text-slate-700 flex items-center gap-1.5 flex-wrap"
                    >
                      <span v-if="log.fromMatchmakerName" class="font-medium text-slate-600">
                        {{ log.fromMatchmakerName }}
                      </span>
                      <ArrowRight
                        v-if="log.fromMatchmakerName && log.toMatchmakerName"
                        class="w-3.5 h-3.5 text-slate-400"
                      />
                      <span v-if="log.toMatchmakerName" class="font-semibold text-slate-900">
                        {{ log.toMatchmakerName }}
                      </span>
                    </div>

                    <p v-if="log.reason" class="mt-1 text-xs text-slate-600 leading-relaxed">
                      {{ log.reason }}
                    </p>

                    <div class="mt-1 text-[11px] text-slate-400">
                      操作人：{{ log.operatorName || '系统自动引擎' }}
                    </div>
                  </li>
                </ol>
              </div>
            </template>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ==================== Profile Edit Modal ==================== -->
    <ProfileEditModal
      :open="profileEditOpen"
      :submission="detail"
      mode="admin"
      :max-photos="maxPhotos"
      @close="profileEditOpen = false"
      @saved="handleProfileSaved"
    />

    <!-- ==================== Guest Recommendation Card Modal ==================== -->
    <GuestCardModal
      :open="guestCardOpen"
      :submission="detail"
      :qr-url="detailOwnerQrUrl"
      :org-name="authStore.orgName"
      :matchmaker-name="detail?.ownerMatchmakerName || authStore.user?.displayName || ''"
      @close="guestCardOpen = false"
    />

    <!-- ==================== Batch Commission Settlement Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="batchSettleModalOpen"
        class="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="!batchSettleSubmitting && (batchSettleModalOpen = false)"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-rose-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <BadgeCheck class="w-4 h-4" />
              </div>
              <div>
                <h3 class="font-semibold text-slate-900">批量结清红娘提成</h3>
                <p class="text-[11px] text-slate-500">状态将统一变更为「已结提成」并记入审计日志</p>
              </div>
            </div>
            <button
              v-if="!batchSettleSubmitting"
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              @click="batchSettleModalOpen = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <form class="p-5 space-y-4" @submit.prevent="submitBatchSettle">
            <!-- Summary Card -->
            <div class="rounded-xl bg-rose-50/75 border border-rose-200/80 px-4 py-3 space-y-2 text-xs">
              <div class="flex items-center justify-between">
                <span class="text-rose-900/80">本次拟结清客户数</span>
                <strong class="text-sm text-rose-700 tabular-nums">{{ selectedCount }} 单</strong>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-rose-900/80">涉及应发提成总额</span>
                <strong class="text-base font-bold text-rose-700 tabular-nums">
                  {{ formatMoney(selectedCommissionTotal) }}
                </strong>
              </div>
              <p
                v-if="selectedZeroCommissionCount > 0"
                class="pt-1.5 border-t border-rose-200/70 text-[11px] text-amber-800 leading-relaxed"
              >
                提示：其中 {{ selectedZeroCommissionCount }} 条记录当前应发提成为 ¥0.00，确认后同样会标记为「已结提成」。
              </p>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                结算批次 / 单号 <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="batchSettleForm.settlementBatch"
                type="text"
                required
                maxlength="60"
                placeholder="例如：2026-12月结"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
              <p class="text-[11px] text-slate-400 mt-1">
                统一写入所选客户的结算批次字段，便于后续财务对账追踪（1~60 字）
              </p>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                批量结算备注（选填）
              </label>
              <textarea
                v-model="batchSettleForm.adminNote"
                rows="2"
                maxlength="300"
                placeholder="例如：12月工资条对公转账结清，可留空"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <p v-if="batchSettleError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
              {{ batchSettleError }}
            </p>

            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                :disabled="batchSettleSubmitting"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                @click="batchSettleModalOpen = false"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="batchSettleSubmitting"
                class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
              >
                <Loader2 v-if="batchSettleSubmitting" class="w-4 h-4 animate-spin" />
                <BadgeCheck v-else class="w-4 h-4" />
                {{ batchSettleSubmitting ? '结清处理中...' : '确认批量结清' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- ==================== Manual Reassign Ownership Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="reassignModalOpen && detail"
        class="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="reassignModalOpen = false"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <ArrowRightLeft class="w-4 h-4" />
              </div>
              <h3 class="font-semibold text-slate-900">手动改派提成归属红娘</h3>
            </div>
            <button
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              @click="reassignModalOpen = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <form class="p-5 space-y-4" @submit.prevent="submitReassign">
            <div class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 text-xs text-slate-600 space-y-1">
              <div>
                客户：<strong>{{ detail.fullName }}</strong>（#{{ detail.id }}）
              </div>
              <div>
                当前归属红娘：<strong class="text-slate-900">{{ detail.ownerMatchmakerName }}</strong>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                改派给新红娘 <span class="text-rose-500">*</span>
              </label>
              <select
                v-model="reassignForm.toMatchmakerId"
                required
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-500"
              >
                <option value="" disabled>请选择目标红娘</option>
                <option
                  v-for="m in matchmakers"
                  :key="m.id"
                  :value="String(m.id)"
                  :disabled="m.id === detail.ownerMatchmakerId"
                >
                  {{ m.displayName }} (@{{ m.username }}){{ !m.isActive ? ' [已停用]' : ''
                  }}{{ m.id === detail.ownerMatchmakerId ? ' [当前归属]' : '' }}
                </option>
              </select>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                改派原因（必填，写入审计日志） <span class="text-rose-500">*</span>
              </label>
              <textarea
                v-model="reassignForm.reason"
                rows="3"
                required
                placeholder="例如：原红娘离职交接 / 经团队协商由王老师继续跟进服务"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <label
              class="flex items-start gap-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 px-3.5 py-2.5 cursor-pointer"
            >
              <input
                v-model="reassignForm.refreshProtection"
                type="checkbox"
                class="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              <span class="text-xs text-amber-900 leading-relaxed">
                <strong>同步刷新保护期</strong>：勾选后将从当前时间重新计算该客户的防撞单保护期；不勾选则保持原有截止时间。
              </span>
            </label>

            <p v-if="reassignError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
              {{ reassignError }}
            </p>

            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                @click="reassignModalOpen = false"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="reassignSubmitting"
                class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
              >
                {{ reassignSubmitting ? '改派中...' : '确认改派归属' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
