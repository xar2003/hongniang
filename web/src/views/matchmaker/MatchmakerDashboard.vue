<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { Check, AlertTriangle, X } from 'lucide-vue-next';
import type {
  MatchmakerOverview,
  MatchmakerFormConfigResponse,
  SubmissionItem,
  PaginatedResponse,
  FollowupItem,
} from '@/types';
import { apiGet, ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useToast } from '@/composables/useToast';
import ProfileEditModal from '@/components/ProfileEditModal.vue';
import GuestCardModal from '@/components/GuestCardModal.vue';
import BatchGuestExportModal from '@/components/BatchGuestExportModal.vue';
import PublishToSquareModal from '@/components/PublishToSquareModal.vue';
import MarkPairedModal, { type MarkPairedSavedEvent } from '@/components/MarkPairedModal.vue';
import DeleteSubmissionModal, {
  type SubmissionDeletedEvent,
} from '@/components/DeleteSubmissionModal.vue';
import type { SubmissionFilterState } from '@/features/submissions/submissionHelpers';
import { useSubmissionPortalActions } from '@/features/submissions/useSubmissionPortalActions';
import MatchmakerOverviewHeader from '@/features/submissions/MatchmakerOverviewHeader.vue';
import DailyActionStrip from '@/features/submissions/DailyActionStrip.vue';
import QuickCreateSubmissionModal, {
  type QuickCreateSavedEvent,
} from '@/features/submissions/QuickCreateSubmissionModal.vue';
import SubmissionFiltersBar from '@/features/submissions/SubmissionFiltersBar.vue';
import SubmissionBatchBar from '@/features/submissions/SubmissionBatchBar.vue';
import SubmissionListTable from '@/features/submissions/SubmissionListTable.vue';
import SubmissionDetailDrawer from '@/features/submissions/SubmissionDetailDrawer.vue';
import MembershipModal, { type MembershipSavedEvent } from '@/features/membership/MembershipModal.vue';

const authStore = useAuthStore();
const { toastMsg, showToast } = useToast(2600);

const MAX_BATCH_SELECT = 12;

const overview = ref<MatchmakerOverview | null>(null);
const loadingOverview = ref(false);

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
const loadingList = ref(false);
const listError = ref('');
const selectedIds = ref<number[]>([]);

// Drawer & modal state
const drawerOpen = ref(false);
const loadingDetail = ref(false);
const detailError = ref('');
const detail = ref<SubmissionItem | null>(null);
const profileEditOpen = ref(false);
const guestCardOpen = ref(false);
const batchExportOpen = ref(false);
const quickCreateOpen = ref(false);
const quickCreateCollisionNotice = ref('');
const matchmakerWechat = ref('');
const loadedFormConfig = ref(false);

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
  mode: 'matchmaker',
  items,
  detail,
  showToast,
  getShareQrCode: () => overview.value?.qrCode || authStore.user?.qrCode || '',
});

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));
const dueFollowUpCount = computed(() => overview.value?.dueFollowUpCount ?? 0);
const expiringSoonCount = computed(() => overview.value?.expiringSoonCount ?? 0);
const memberExpiringSoonCount = computed(() => overview.value?.memberExpiringSoonCount ?? 0);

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
const guestCardMatchmakerName = computed(() => authStore.user?.displayName || '专属红娘');

const selectedIdSet = computed(() => new Set(selectedIds.value));
const allCurrentPageSelected = computed(
  () => items.value.length > 0 && items.value.every((it) => selectedIdSet.value.has(it.id))
);

function toggleSelect(item: SubmissionItem) {
  if (selectedIdSet.value.has(item.id)) {
    selectedIds.value = selectedIds.value.filter((id) => id !== item.id);
    return;
  }
  if (selectedIds.value.length >= MAX_BATCH_SELECT) {
    showToast(`单次导出最多支持选择 ${MAX_BATCH_SELECT} 位嘉宾`);
    return;
  }
  selectedIds.value = [...selectedIds.value, item.id];
}

function toggleSelectAllCurrentPage() {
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
  if (capped) showToast(`已自动勾选前 ${MAX_BATCH_SELECT} 位嘉宾（单次导出上限 ${MAX_BATCH_SELECT} 位）`);
}

async function fetchOverview() {
  loadingOverview.value = true;
  try {
    overview.value = await apiGet<MatchmakerOverview>('/api/matchmaker/overview');
  } catch {
    // non-fatal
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
      memberFilter: filters.memberFilter || undefined,
      dateFrom: filters.dateFrom || undefined,
      dateTo: filters.dateTo || undefined,
      followUpDue: filters.followUpDue ? 'true' : undefined,
      expiringDays: filters.expiringSoon ? 7 : undefined,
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
  handleSearch();
}

function toggleExpiringSoon() {
  filters.expiringSoon = !filters.expiringSoon;
  handleSearch();
}

function handleDailyFilterFollowUp() {
  filters.followUpDue = true;
  handleSearch();
}

function handleDailyFilterVipExpiring() {
  filters.memberFilter = 'expiring';
  handleSearch();
}

function handleDailyFilterProtectionExpiring() {
  filters.expiringSoon = true;
  handleSearch();
}

function handleResetFilters() {
  filters.keyword = '';
  filters.status = '';
  filters.memberFilter = '';
  filters.dateFrom = '';
  filters.dateTo = '';
  filters.followUpDue = false;
  filters.expiringSoon = false;
  handleSearch();
}

function goPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void fetchSubmissions();
}

async function openCustomerDetail(item: SubmissionItem) {
  drawerOpen.value = true;
  loadingDetail.value = true;
  detailError.value = '';
  detail.value = null;
  try {
    detail.value = await apiGet<SubmissionItem>(`/api/matchmaker/submissions/${item.id}`);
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

async function refreshActiveDetail() {
  if (!drawerOpen.value || !detail.value) return;
  const currentId = detail.value.id;
  try {
    const fresh = await apiGet<SubmissionItem>(`/api/matchmaker/submissions/${currentId}`);
    if (detail.value && detail.value.id === currentId) {
      detail.value = fresh;
    }
  } catch {
    // non-fatal
  }
}

async function ensureMatchmakerFormConfig() {
  if (loadedFormConfig.value) return;
  try {
    const res = await apiGet<MatchmakerFormConfigResponse>('/api/matchmaker/form-config');
    matchmakerWechat.value = res.formConfig?.contactWechat?.trim() || '';
    loadedFormConfig.value = true;
  } catch {
    // non-fatal
  }
}

function openGuestCardModal() {
  if (!detail.value) return;
  guestCardOpen.value = true;
  void ensureMatchmakerFormConfig();
}

function openBatchExportModal() {
  if (!selectedIds.value.length) return;
  batchExportOpen.value = true;
  void ensureMatchmakerFormConfig();
}

function handleRevealQuotaUpdated(payload: { used?: number; limit?: number }) {
  if (!overview.value) return;
  if (payload.used !== undefined) overview.value.dailyRevealUsed = payload.used;
  if (payload.limit !== undefined) overview.value.dailyRevealLimit = payload.limit;
}

function handleFollowupSaved(updated: SubmissionItem) {
  detail.value = updated;
  const idx = items.value.findIndex((it) => it.id === updated.id);
  if (idx >= 0) {
    items.value[idx] = {
      ...items.value[idx],
      status: updated.status,
      matchmakerNote: updated.matchmakerNote,
    };
  }
  showToast('已更新客户跟进记录');
  void fetchOverview();
}

function handleProfileSaved(updated: SubmissionItem) {
  if (detail.value && detail.value.id === updated.id) {
    detail.value = {
      ...detail.value,
      ...updated,
      photos: updated.photos ?? detail.value.photos,
      extraAnswers: updated.extraAnswers ?? detail.value.extraAnswers,
    };
  }
  const idx = items.value.findIndex((it) => it.id === updated.id);
  if (idx >= 0) items.value[idx] = { ...items.value[idx], ...updated };
  showToast('客户档案资料已更新');
  void fetchSubmissions();
  void fetchOverview();
}

function handleFollowupAdded(item: FollowupItem) {
  if (item.nextFollowUpAt && detail.value && detail.value.id === item.submissionId) {
    detail.value = { ...detail.value, nextFollowUpAt: item.nextFollowUpAt };
    const idx = items.value.findIndex((it) => it.id === item.submissionId);
    if (idx >= 0) items.value[idx] = { ...items.value[idx], nextFollowUpAt: item.nextFollowUpAt };
  }
  showToast('已添加跟进记录');
  void fetchOverview();
  if (filters.followUpDue) void fetchSubmissions();
}

async function handleMarkPairedSaved(evt: MarkPairedSavedEvent) {
  showToast(evt.message);
  await Promise.all([fetchSubmissions(), fetchOverview(), refreshActiveDetail()]);
}

async function handleMembershipSaved(evt: MembershipSavedEvent) {
  showToast(evt.message);
  if (detail.value && detail.value.id === evt.submission.id) {
    detail.value = { ...detail.value, ...evt.submission };
  }
  await Promise.all([fetchSubmissions(), fetchOverview(), refreshActiveDetail()]);
}

async function handleSubmissionDeleted(evt: SubmissionDeletedEvent) {
  showToast(evt.message);
  if (evt.mode === 'delete_all') {
    selectedIds.value = selectedIds.value.filter((id) => id !== evt.submissionId);
    if (detail.value && detail.value.id === evt.submissionId) closeDrawer();
  } else {
    await refreshActiveDetail();
  }
  await Promise.all([fetchSubmissions(), fetchOverview()]);
}

async function handleSquarePublished() {
  showToast('交友圈发布状态已更新');
  await Promise.all([fetchSubmissions(), fetchOverview(), refreshActiveDetail()]);
}

async function handleQuickCreated(evt: QuickCreateSavedEvent) {
  if (evt.isCollision) {
    quickCreateCollisionNotice.value =
      evt.collisionMessage ||
      `触发 90 天保护期撞单：${evt.submission.fullName}（${evt.submission.guestCode}）归属已锁定给原跟进红娘`;
    showToast('已触发保护期撞单保护，归属仍锁定给原红娘');
  } else {
    quickCreateCollisionNotice.value = '';
    showToast(`快速建档成功！已生成嘉宾编号 ${evt.submission.guestCode}`);
  }
  await Promise.all([fetchSubmissions(), fetchOverview()]);
}

onMounted(() => {
  void fetchOverview();
  void fetchSubmissions();
});
</script>

<template>
  <div class="space-y-5">
    <MatchmakerOverviewHeader
      :display-name="guestCardMatchmakerName"
      :overview="overview"
      :loading-overview="loadingOverview"
      @open-quick-create="quickCreateOpen = true"
    />

    <DailyActionStrip
      :due-follow-up-count="dueFollowUpCount"
      :pending-match-request-count="overview?.pendingMatchRequestCount ?? 0"
      :pending-profile-request-count="overview?.pendingProfileRequestCount ?? 0"
      :member-expiring-soon-count="memberExpiringSoonCount"
      :expiring-soon-count="expiringSoonCount"
      requests-route="/m/requests"
      profile-requests-route="/m/profile-requests"
      @filter-followup="handleDailyFilterFollowUp"
      @filter-vip-expiring="handleDailyFilterVipExpiring"
      @filter-protection-expiring="handleDailyFilterProtectionExpiring"
    />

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
      mode="matchmaker"
      :filters="filters"
      :loading="loadingList"
      :due-follow-up-count="dueFollowUpCount"
      :expiring-soon-count="expiringSoonCount"
      :member-expiring-soon-count="memberExpiringSoonCount"
      :max-batch-select="MAX_BATCH_SELECT"
      @search="handleSearch"
      @reset="handleResetFilters"
      @toggle-follow-up-due="toggleFollowUpDue"
      @toggle-expiring-soon="toggleExpiringSoon"
    />

    <SubmissionBatchBar
      mode="matchmaker"
      :selected-count="selectedIds.length"
      :max-batch-select="MAX_BATCH_SELECT"
      @clear="selectedIds = []"
      @publish-batch="openPublishModalBatch(selectedIds)"
      @export-batch="openBatchExportModal"
    />

    <SubmissionListTable
      mode="matchmaker"
      :items="items"
      :total="total"
      :page="page"
      :total-pages="totalPages"
      :loading="loadingList"
      :error="listError"
      :selected-ids="selectedIds"
      :all-selected="allCurrentPageSelected"
      :toggling-featured-map="togglingFeaturedMap"
      @retry="fetchSubmissions"
      @toggle-select-all="toggleSelectAllCurrentPage"
      @toggle-select="toggleSelect"
      @open-detail="openCustomerDetail"
      @open-membership="openMembership"
      @open-mark-paired="openMarkPaired"
      @toggle-featured="handleToggleFeatured"
      @open-publish-single="openPublishModalSingle"
      @open-delete="openDelete"
      @go-page="goPage"
    />

    <SubmissionDetailDrawer
      mode="matchmaker"
      :open="drawerOpen"
      :detail="detail"
      :loading="loadingDetail"
      :error="detailError"
      :toggling-featured-map="togglingFeaturedMap"
      :org-name="guestCardOrgName"
      @close="closeDrawer"
      @open-membership="openMembership"
      @open-mark-paired="openMarkPaired"
      @open-publish="openPublishModalSingle"
      @copy-share-link="handleCopyGuestShareLink"
      @open-guest-card="openGuestCardModal"
      @open-profile-edit="profileEditOpen = true"
      @open-delete="openDelete"
      @toggle-featured="handleToggleFeatured"
      @followup-saved="handleFollowupSaved"
      @followup-added="handleFollowupAdded"
      @reveal-quota-updated="handleRevealQuotaUpdated"
      @toast="(msg) => showToast(msg)"
    />

    <ProfileEditModal
      :open="profileEditOpen"
      :submission="detail"
      mode="matchmaker"
      @close="profileEditOpen = false"
      @saved="handleProfileSaved"
    />

    <GuestCardModal
      :open="guestCardOpen"
      :submission="detail"
      :qr-url="guestCardQrUrl"
      :org-name="guestCardOrgName"
      :matchmaker-name="guestCardMatchmakerName"
      :contact-wechat="matchmakerWechat || undefined"
      @close="guestCardOpen = false"
    />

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

    <PublishToSquareModal
      :open="publishModalOpen"
      :submission-ids="publishTargetIds"
      mode="matchmaker"
      :org-name="guestCardOrgName"
      @close="publishModalOpen = false"
      @published="handleSquarePublished"
    />

    <MarkPairedModal
      :open="markPairedModalOpen"
      mode="matchmaker"
      :submission="markPairedTarget"
      @close="markPairedModalOpen = false"
      @saved="handleMarkPairedSaved"
    />

    <MembershipModal
      :open="membershipModalOpen"
      mode="matchmaker"
      :submission="membershipTarget"
      @close="membershipModalOpen = false"
      @saved="handleMembershipSaved"
    />

    <QuickCreateSubmissionModal
      :open="quickCreateOpen"
      mode="matchmaker"
      @close="quickCreateOpen = false"
      @created="handleQuickCreated"
    />

    <DeleteSubmissionModal
      :open="deleteModalOpen"
      mode="matchmaker"
      :submission="deleteTarget"
      @close="deleteModalOpen = false"
      @deleted="handleSubmissionDeleted"
    />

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
