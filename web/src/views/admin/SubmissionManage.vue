<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { CheckCircle2, AlertCircle, UserPlus, AlertTriangle, X } from 'lucide-vue-next';
import { apiGet, ApiError, formatMoney } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useToast } from '@/composables/useToast';
import ProfileEditModal from '@/components/ProfileEditModal.vue';
import GuestCardModal from '@/components/GuestCardModal.vue';
import PublishToSquareModal from '@/components/PublishToSquareModal.vue';
import MarkPairedModal, { type MarkPairedSavedEvent } from '@/components/MarkPairedModal.vue';
import DeleteSubmissionModal, { type SubmissionDeletedEvent } from '@/components/DeleteSubmissionModal.vue';
import type {
  BatchReassignResult, BatchSettleResult, FollowupItem, SubmissionItem,
  PaginatedResponse, MatchmakerAdminItem, SystemSettings, AdminDashboardResponse,
} from '@/types';
import { unwrapSubmissionResponse, type SubmissionFilterState } from '@/features/submissions/submissionHelpers';
import { useSubmissionPortalActions } from '@/features/submissions/useSubmissionPortalActions';
import { useAdminSubmissionRouteSync } from '@/features/submissions/useAdminSubmissionRouteSync';
import SubmissionFiltersBar from '@/features/submissions/SubmissionFiltersBar.vue';
import SubmissionBatchBar from '@/features/submissions/SubmissionBatchBar.vue';
import SubmissionListTable from '@/features/submissions/SubmissionListTable.vue';
import SubmissionDetailDrawer from '@/features/submissions/SubmissionDetailDrawer.vue';
import AdminBatchSettleModal from '@/features/submissions/AdminBatchSettleModal.vue';
import AdminBatchReassignModal from '@/features/submissions/AdminBatchReassignModal.vue';
import AdminReassignModal from '@/features/submissions/AdminReassignModal.vue';
import QuickCreateSubmissionModal, { type QuickCreateSavedEvent } from '@/features/submissions/QuickCreateSubmissionModal.vue';
import MembershipModal, { type MembershipSavedEvent } from '@/features/membership/MembershipModal.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const { toastMsg, toastTone, showToast } = useToast(3200);

const matchmakers = ref<MatchmakerAdminItem[]>([]);
const maxPhotos = ref(5);
const expiringSoonCount = ref(0);
const memberExpiringSoonCount = ref(0);
const publicPoolCount = ref(0);
const publicPoolOnly = ref(route.query.publicPool === '1' || route.query.publicPool === 'true');

const filters = reactive<SubmissionFilterState>({
  keyword: '',
  ownerId: '',
  status: '',
  memberFilter: '',
  isCollision: '',
  dateFrom: '',
  dateTo: '',
  followUpDue: false,
  expiringSoon: false,
});

const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const items = ref<SubmissionItem[]>([]);
const listLoading = ref(false);
const listError = ref('');
const selectedIds = ref<number[]>([]);

// Drawer & admin-specific modals
const drawerOpen = ref(false);
const detailLoading = ref(false);
const detailError = ref('');
const detail = ref<SubmissionItem | null>(null);
const profileEditOpen = ref(false);
const guestCardOpen = ref(false);
const batchSettleModalOpen = ref(false);
const batchReassignModalOpen = ref(false);
const reassignModalOpen = ref(false);
const quickCreateOpen = ref(false);
const quickCreateCollisionNotice = ref('');

const {
  togglingFeaturedMap,
  publishModalOpen,
  publishTargetIds,
  markPairedModalOpen,
  markPairedTarget,
  membershipModalOpen,
  membershipTarget,
  deleteModalOpen,
  deleteTarget,
  openPublishModalSingle,
  openPublishModalBatch,
  openMarkPaired,
  openMembership,
  openDelete,
  handleToggleFeatured,
  handleCopyGuestShareLink,
} = useSubmissionPortalActions({
  mode: 'admin',
  items,
  detail,
  showToast,
  getShareQrCode: (item) => {
    const owner = matchmakers.value.find((m) => m.id === item.ownerMatchmakerId);
    return owner?.qrCode || authStore.user?.qrCode || '';
  },
});

const isRowSelectable = (item: SubmissionItem) => item.status !== 'invalid';
const isRowSettleable = (item: SubmissionItem) =>
  item.status !== 'settled' && item.status !== 'invalid';

const selectableItems = computed(() => items.value.filter(isRowSelectable));
const selectedItems = computed(() => {
  const idSet = new Set(selectedIds.value);
  return items.value.filter((item) => idSet.has(item.id) && isRowSelectable(item));
});
const selectedCount = computed(() => selectedItems.value.length);
const selectedSettleableItems = computed(() => selectedItems.value.filter(isRowSettleable));
const selectedSettleableCount = computed(() => selectedSettleableItems.value.length);

const selectedCommissionTotal = computed(() => {
  const totalFen = selectedSettleableItems.value.reduce(
    (acc, item) => acc + Math.round((item.commissionAmount || 0) * 100),
    0
  );
  return totalFen / 100;
});

const allSelectableChecked = computed(
  () =>
    selectableItems.value.length > 0 &&
    selectableItems.value.every((item) => selectedIds.value.includes(item.id))
);
const someSelectableChecked = computed(
  () => selectedCount.value > 0 && !allSelectableChecked.value
);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));

const detailOwnerQrUrl = computed(() => {
  if (!detail.value) return '';
  const owner = matchmakers.value.find((m) => m.id === detail.value?.ownerMatchmakerId);
  const qrCode = owner?.qrCode || authStore.user?.qrCode || '';
  if (qrCode) return `${window.location.origin}/f/${qrCode}`;
  if (owner?.formUrl) return owner.formUrl;
  return window.location.origin;
});

function toggleRowSelection(item: SubmissionItem) {
  if (!isRowSelectable(item)) return;
  if (selectedIds.value.includes(item.id)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== item.id);
  } else {
    selectedIds.value = [...selectedIds.value, item.id];
  }
}

function toggleSelectAllOnPage() {
  selectedIds.value = allSelectableChecked.value
    ? []
    : selectableItems.value.map((item) => item.id);
}

async function loadExpiringSoonCount() {
  try {
    const res = await apiGet<AdminDashboardResponse>('/api/admin/dashboard');
    expiringSoonCount.value = Number(res?.summary?.expiringSoonCount ?? 0);
    memberExpiringSoonCount.value = Number(res?.summary?.memberExpiringSoonCount ?? 0);
  } catch {
    // non-fatal
  }
}

async function loadMatchmakers() {
  try {
    const res = await apiGet<{ items: MatchmakerAdminItem[] }>('/api/admin/matchmakers');
    matchmakers.value = res.items || [];
  } catch {
    // non-fatal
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
    // default 5
  }
}

type AdminSubmissionsResponse = PaginatedResponse<SubmissionItem> & { publicPoolCount?: number };

async function loadSubmissions(resetPage = false) {
  if (resetPage) page.value = 1;
  selectedIds.value = [];
  listLoading.value = true;
  listError.value = '';
  try {
    const res = await apiGet<AdminSubmissionsResponse>('/api/admin/submissions', {
      page: page.value,
      pageSize: pageSize.value,
      keyword: filters.keyword.trim() || undefined,
      ownerId: publicPoolOnly.value ? undefined : filters.ownerId || undefined,
      publicPool: publicPoolOnly.value ? '1' : undefined,
      status: filters.status || undefined,
      memberFilter: filters.memberFilter || undefined,
      isCollision: filters.isCollision || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      followUpDue: filters.followUpDue ? true : undefined,
      expiringDays: filters.expiringSoon ? 7 : undefined,
    });
    items.value = res.items || [];
    total.value = res.total || 0;
    if (typeof res.publicPoolCount === 'number') {
      publicPoolCount.value = res.publicPoolCount;
    }
  } catch (err) {
    listError.value = err instanceof ApiError ? err.message : '加载客户列表失败';
  } finally {
    listLoading.value = false;
  }
}

function togglePublicPool() {
  publicPoolOnly.value = !publicPoolOnly.value;
  if (publicPoolOnly.value) filters.ownerId = '';
  syncFlagQuery('publicPool', publicPoolOnly.value ? '1' : null);
  void loadSubmissions(true);
}

function toggleFollowUpDue() {
  filters.followUpDue = !filters.followUpDue;
  syncFlagQuery('followUpDue', filters.followUpDue ? 'true' : null);
  void loadSubmissions(true);
}

function toggleExpiringSoon() {
  filters.expiringSoon = !filters.expiringSoon;
  syncFlagQuery('expiringDays', filters.expiringSoon ? '7' : null);
  void loadSubmissions(true);
}

function toggleMemberExpiring() {
  filters.memberFilter = filters.memberFilter === 'expiring' ? '' : 'expiring';
  syncFlagQuery('memberFilter', filters.memberFilter || null);
  void loadSubmissions(true);
}

function handleSearchSubmit() {
  if (filters.ownerId && publicPoolOnly.value) {
    publicPoolOnly.value = false;
    syncFlagQuery('publicPool', null);
  }
  syncFlagQuery('memberFilter', filters.memberFilter || null);
  void loadSubmissions(true);
}

function handleResetFilters() {
  filters.keyword = '';
  filters.ownerId = '';
  filters.status = '';
  filters.memberFilter = '';
  filters.isCollision = '';
  filters.dateFrom = '';
  filters.dateTo = '';
  filters.followUpDue = false;
  filters.expiringSoon = false;
  publicPoolOnly.value = false;
  clearFilterQueryParams();
  void loadSubmissions(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadSubmissions(false);
}

async function fetchSubmissionDetail(id: number) {
  detailLoading.value = true;
  detailError.value = '';
  try {
    const res = await apiGet<SubmissionItem | { item: SubmissionItem }>(
      `/api/admin/submissions/${id}`
    );
    detail.value = unwrapSubmissionResponse(res);
  } catch (err) {
    detailError.value = err instanceof ApiError ? err.message : '获取客户详情失败';
  } finally {
    detailLoading.value = false;
  }
}

function openDetail(item: SubmissionItem) {
  drawerOpen.value = true;
  detail.value = item;
  void fetchSubmissionDetail(item.id);
}

function openDetailById(id: number) {
  if (!Number.isInteger(id) || id <= 0) return;
  drawerOpen.value = true;
  detail.value = items.value.find((row) => row.id === id) || null;
  void fetchSubmissionDetail(id);
}

function closeDrawer() {
  drawerOpen.value = false;
  reassignModalOpen.value = false;
  profileEditOpen.value = false;
  guestCardOpen.value = false;
}

function openBatchSettleModal() {
  if (selectedSettleableCount.value === 0) {
    showToast('当前所选客户均已完成提成结算，无可结算记录', 'error');
    return;
  }
  batchSettleModalOpen.value = true;
}

async function refreshListAndActiveDetail(onlyIfOpen = false) {
  const tasks: Array<Promise<unknown>> = [loadSubmissions(false)];
  if (detail.value && (!onlyIfOpen || drawerOpen.value)) {
    tasks.push(fetchSubmissionDetail(detail.value.id));
  }
  await Promise.all(tasks);
}

async function handleBatchSettled(res: BatchSettleResult) {
  batchSettleModalOpen.value = false;
  selectedIds.value = [];
  const skippedSuffix = res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 单不可结记录）` : '';
  showToast(
    `成功结清 ${res.updatedCount} 单，合计 ${formatMoney(res.totalSettledCommission)}${skippedSuffix}`
  );
  const tasks: Array<Promise<unknown>> = [loadSubmissions(false)];
  if (detail.value && res.settledIds.includes(detail.value.id)) {
    tasks.push(fetchSubmissionDetail(detail.value.id));
  }
  await Promise.all(tasks);
}

async function handleBatchReassigned(res: BatchReassignResult) {
  batchReassignModalOpen.value = false;
  selectedIds.value = [];
  const skippedSuffix = res.skippedCount > 0 ? `（跳过 ${res.skippedCount} 位）` : '';
  showToast(`成功派单 ${res.updatedCount} 位客户给 ${res.targetMatchmakerName}${skippedSuffix}`);
  const tasks: Array<Promise<unknown>> = [loadSubmissions(false)];
  if (detail.value && res.reassignedIds.includes(detail.value.id)) {
    tasks.push(fetchSubmissionDetail(detail.value.id));
  }
  await Promise.all(tasks);
}

async function handleReassigned(msg: string) {
  showToast(msg);
  reassignModalOpen.value = false;
  await refreshListAndActiveDetail();
}

async function handleCommissionSaved(msg: string) {
  showToast(msg);
  await refreshListAndActiveDetail();
}

async function handleProfileSaved(updated: SubmissionItem) {
  profileEditOpen.value = false;
  if (detail.value && detail.value.id === updated.id) {
    detail.value = { ...detail.value, ...updated };
  }
  showToast(`客户 #${updated.id} 档案资料已更新并记入审计日志`);
  await Promise.all([fetchSubmissionDetail(updated.id), loadSubmissions(false)]);
}

function handleFollowupAdded(item: FollowupItem) {
  if (detail.value && detail.value.id === item.submissionId && item.nextFollowUpAt) {
    detail.value = { ...detail.value, nextFollowUpAt: item.nextFollowUpAt };
    void loadSubmissions(false);
    showToast(`已记录跟进并更新下次跟进日期：${item.nextFollowUpAt}`);
  }
}

async function handleMarkPairedSaved(evt: MarkPairedSavedEvent) {
  showToast(evt.message);
  await refreshListAndActiveDetail(true);
}

async function handleMembershipSaved(evt: MembershipSavedEvent) {
  showToast(evt.message);
  if (detail.value && detail.value.id === evt.submission.id) {
    detail.value = { ...detail.value, ...evt.submission };
  }
  await Promise.all([refreshListAndActiveDetail(true), loadExpiringSoonCount()]);
}

async function handleSubmissionDeleted(evt: SubmissionDeletedEvent) {
  showToast(evt.message);
  if (evt.mode === 'delete_all') {
    selectedIds.value = selectedIds.value.filter((id) => id !== evt.submissionId);
    if (detail.value && detail.value.id === evt.submissionId) closeDrawer();
  } else if (drawerOpen.value && detail.value && detail.value.id === evt.submissionId) {
    void fetchSubmissionDetail(evt.submissionId);
  }
  await Promise.all([loadSubmissions(false), loadExpiringSoonCount()]);
}

async function handleSquarePublished() {
  showToast('交友圈发布状态已更新');
  await refreshListAndActiveDetail(true);
}

async function handleQuickCreated(evt: QuickCreateSavedEvent) {
  if (evt.isCollision) {
    quickCreateCollisionNotice.value =
      evt.collisionMessage ||
      `触发保护期撞单：${evt.submission.fullName}（${evt.submission.guestCode}）仍归属原红娘`;
    showToast('已触发保护期撞单保护，归属仍锁定给原红娘', 'error');
  } else {
    quickCreateCollisionNotice.value = '';
    showToast(`快速建档成功！已生成嘉宾编号 ${evt.submission.guestCode}`);
  }
  await Promise.all([loadSubmissions(true), loadExpiringSoonCount()]);
}

const {
  applyInitialQuery,
  openInitialSubmissionFromQuery,
  syncFlagQuery,
  clearFilterQueryParams,
} = useAdminSubmissionRouteSync({
  route,
  router,
  filters,
  reloadFirstPage: () => void loadSubmissions(true),
  openDetailById,
});

onMounted(() => {
  applyInitialQuery();
  void Promise.all([
    loadMatchmakers(),
    loadMaxPhotosSetting(),
    loadExpiringSoonCount(),
    loadSubmissions(true),
  ]).then(openInitialSubmissionFromQuery);
});
</script>

<template>
  <div class="space-y-5">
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

    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">全量客户与提成管理</h1>
        <p class="text-sm text-slate-500 mt-1">支持按完整手机号/身份证号精确检索、补录资料、记录跟进时间线、精确核算提成并留痕改派归属</p>
      </div>
      <div class="flex items-center gap-2 flex-wrap shrink-0">
        <button
          type="button"
          class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-semibold shadow-2xs transition cursor-pointer"
          :class="publicPoolOnly ? 'bg-sky-600 border-sky-600 text-white hover:bg-sky-700' : 'bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100'"
          @click="togglePublicPool"
        >
          🌊 公海待分配 ({{ publicPoolCount }})
        </button>
        <button
          type="button"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#9f1239] to-[#c41010] hover:opacity-95 text-white text-sm font-semibold shadow-xs transition cursor-pointer"
          @click="quickCreateOpen = true"
        >
          <UserPlus class="w-4 h-4 text-amber-200" /> ➕ 快速录客
        </button>
      </div>
    </div>

    <div
      v-if="quickCreateCollisionNotice"
      class="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs sm:text-sm text-amber-900 flex items-start justify-between gap-3"
    >
      <div class="flex items-start gap-2">
        <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <span>{{ quickCreateCollisionNotice }}</span>
      </div>
      <button
        type="button"
        class="p-1 rounded-lg text-amber-700 hover:bg-amber-100 shrink-0"
        @click="quickCreateCollisionNotice = ''"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <SubmissionFiltersBar
      v-model:page-size="pageSize"
      mode="admin"
      :filters="filters"
      :loading="listLoading"
      :expiring-soon-count="expiringSoonCount"
      :member-expiring-soon-count="memberExpiringSoonCount"
      :matchmakers="matchmakers"
      @search="handleSearchSubmit"
      @reset="handleResetFilters"
      @toggle-follow-up-due="toggleFollowUpDue"
      @toggle-expiring-soon="toggleExpiringSoon"
      @toggle-member-expiring="toggleMemberExpiring"
    />

    <SubmissionBatchBar
      mode="admin"
      :selected-count="selectedCount"
      :settleable-count="selectedSettleableCount"
      :commission-total="selectedCommissionTotal"
      @clear="selectedIds = []"
      @reassign-batch="batchReassignModalOpen = true"
      @publish-batch="openPublishModalBatch(selectedItems.map((it) => it.id), 20)"
      @settle-batch="openBatchSettleModal"
    />

    <div
      v-if="listError"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between"
    >
      <span>{{ listError }}</span>
      <button type="button" class="text-xs font-semibold underline" @click="loadSubmissions(false)">重试</button>
    </div>

    <SubmissionListTable
      mode="admin"
      :items="items"
      :total="total"
      :page="page"
      :total-pages="totalPages"
      :loading="listLoading"
      :error="listError"
      :selected-ids="selectedIds"
      :all-selected="allSelectableChecked"
      :some-selected="someSelectableChecked"
      :has-selectable-items="selectableItems.length > 0"
      :follow-up-due-active="filters.followUpDue"
      :toggling-featured-map="togglingFeaturedMap"
      @retry="loadSubmissions(false)"
      @toggle-select-all="toggleSelectAllOnPage"
      @toggle-select="toggleRowSelection"
      @open-detail="openDetail"
      @open-membership="openMembership"
      @open-mark-paired="openMarkPaired"
      @toggle-featured="handleToggleFeatured"
      @open-publish-single="openPublishModalSingle"
      @open-delete="openDelete"
      @go-page="goToPage"
    />

    <SubmissionDetailDrawer
      mode="admin"
      :open="drawerOpen"
      :detail="detail"
      :loading="detailLoading"
      :error="detailError"
      :toggling-featured-map="togglingFeaturedMap"
      :org-name="authStore.orgName || '非诚勿扰婚恋'"
      @close="closeDrawer"
      @open-membership="openMembership"
      @open-mark-paired="openMarkPaired"
      @open-publish="openPublishModalSingle"
      @copy-share-link="handleCopyGuestShareLink"
      @open-guest-card="guestCardOpen = true"
      @open-profile-edit="profileEditOpen = true"
      @open-delete="openDelete"
      @open-reassign="reassignModalOpen = true"
      @toggle-featured="handleToggleFeatured"
      @commission-saved="handleCommissionSaved"
      @followup-added="handleFollowupAdded"
      @pii-revealed="detail && fetchSubmissionDetail(detail.id)"
      @toast="(msg, tone) => showToast(msg, tone)"
    />

    <ProfileEditModal
      :open="profileEditOpen"
      :submission="detail"
      mode="admin"
      :max-photos="maxPhotos"
      @close="profileEditOpen = false"
      @saved="handleProfileSaved"
    />

    <GuestCardModal
      :open="guestCardOpen"
      :submission="detail"
      :qr-url="detailOwnerQrUrl"
      :org-name="authStore.orgName"
      :matchmaker-name="detail?.ownerMatchmakerName || authStore.user?.displayName || ''"
      @close="guestCardOpen = false"
    />

    <PublishToSquareModal
      :open="publishModalOpen"
      :submission-ids="publishTargetIds"
      mode="admin"
      :org-name="authStore.orgName"
      :max-photos="maxPhotos"
      @close="publishModalOpen = false"
      @published="handleSquarePublished"
    />

    <AdminBatchSettleModal
      :open="batchSettleModalOpen"
      :settleable-items="selectedSettleableItems"
      @close="batchSettleModalOpen = false"
      @settled="handleBatchSettled"
    />

    <AdminBatchReassignModal
      :open="batchReassignModalOpen"
      :selected-items="selectedItems"
      :matchmakers="matchmakers"
      @close="batchReassignModalOpen = false"
      @reassigned="handleBatchReassigned"
    />

    <AdminReassignModal
      :open="reassignModalOpen"
      :submission="detail"
      :matchmakers="matchmakers"
      @close="reassignModalOpen = false"
      @reassigned="handleReassigned"
    />

    <MarkPairedModal
      :open="markPairedModalOpen"
      mode="admin"
      :submission="markPairedTarget"
      @close="markPairedModalOpen = false"
      @saved="handleMarkPairedSaved"
    />

    <MembershipModal
      :open="membershipModalOpen"
      mode="admin"
      :submission="membershipTarget"
      @close="membershipModalOpen = false"
      @saved="handleMembershipSaved"
    />

    <QuickCreateSubmissionModal
      :open="quickCreateOpen"
      mode="admin"
      :matchmakers="matchmakers"
      @close="quickCreateOpen = false"
      @created="handleQuickCreated"
    />

    <DeleteSubmissionModal
      :open="deleteModalOpen"
      mode="admin"
      :submission="deleteTarget"
      @close="deleteModalOpen = false"
      @deleted="handleSubmissionDeleted"
    />
  </div>
</template>
