<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue';
import {
  HeartHandshake,
  RefreshCw,
  Loader2,
  Check,
  AlertCircle,
  Plus,
  Trash2,
} from 'lucide-vue-next';
import type {
  MatchRequestStatus,
  StaffMatchRequestItem,
  MatchmakerAdminItem,
} from '@/types';
import { apiGet, apiDelete, ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useToast } from '@/composables/useToast';
import {
  normalizeMatchRequestItem,
  type StatusFilterValue,
} from '@/features/matching/matchRequestConstants';
import MatchRequestsFilterBar from '@/features/matching/MatchRequestsFilterBar.vue';
import DeletedDirectionList from '@/features/matching/DeletedDirectionList.vue';
import MatchRequestCard from '@/features/matching/MatchRequestCard.vue';
import CreateMatchRequestModal from '@/features/matching/CreateMatchRequestModal.vue';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
}>();

interface MatchRequestsResponse {
  items: StaffMatchRequestItem[];
  total: number;
  pendingCount: number;
}

const authStore = useAuthStore();
const { toastMsg, showToast } = useToast(2800);

const statusFilter = ref<StatusFilterValue>('');
const handlerFilter = ref<string>('');
const searchKeyword = ref<string>('');
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const matchmakers = ref<MatchmakerAdminItem[]>([]);

const items = ref<StaffMatchRequestItem[]>([]);
const total = ref(0);
const pendingCount = ref(0);
const loading = ref(false);
const errorMsg = ref('');

const expandedIds = reactive<Record<number, boolean>>({});
const createModalOpen = ref(false);

// Soft-delete confirmation state
const deletingItem = ref<StaffMatchRequestItem | null>(null);
const deletingBusy = ref(false);
const deleteError = ref('');

const isDeletedTab = computed(() => statusFilter.value === 'deleted');

function resetDefaultExpanded(list: StaffMatchRequestItem[]) {
  for (const key of Object.keys(expandedIds)) {
    delete expandedIds[Number(key)];
  }
  if (isDeletedTab.value) return;
  if (list.length > 0 && list.length <= 3) {
    const firstPending = list.find((it) => it.status === 'pending');
    if (firstPending) {
      expandedIds[firstPending.id] = true;
    }
  }
}

function toggleExpand(id: number) {
  expandedIds[id] = !expandedIds[id];
}

function expandAll() {
  for (const it of displayItems.value) {
    expandedIds[it.id] = true;
  }
}

function collapseAll() {
  for (const key of Object.keys(expandedIds)) {
    expandedIds[Number(key)] = false;
  }
}

const displayItems = computed<StaffMatchRequestItem[]>(() => {
  const base = isDeletedTab.value ? items.value : items.value.filter((it) => !it.isDeleted);
  const q = searchKeyword.value.trim().toLowerCase();
  if (!q) return base;
  return base.filter((it) => {
    const fields = [
      String(it.id),
      it.fromGuestCode,
      it.fromFullName,
      it.fromPhoneMasked,
      it.toGuestCode,
      it.toFullName,
      it.toOwnerMatchmakerName,
      it.handlerMatchmakerName,
      it.note,
      it.matchmakerReply,
      it.sourceAnonymousAlias || '',
      it.sourceBoardPostId ? `#${it.sourceBoardPostId}` : '',
      ...(it.progressLogs || []).map((l) => l.note),
    ];
    return fields.some((val) => (val || '').toLowerCase().includes(q));
  });
});

const mutualCountOnList = computed(() =>
  isDeletedTab.value ? 0 : displayItems.value.filter((it) => it.isMutual).length
);

async function loadMatchmakersIfAdmin() {
  if (props.mode !== 'admin') return;
  try {
    const res = await apiGet<{ items: MatchmakerAdminItem[] }>('/api/admin/matchmakers');
    matchmakers.value = res.items || [];
  } catch {
    // non-fatal
  }
}

async function fetchRequests() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const query: Record<string, string | undefined> = {
      deletedMode: isDeletedTab.value ? 'only' : 'active',
      status: !isDeletedTab.value && statusFilter.value ? statusFilter.value : undefined,
      search: searchKeyword.value.trim() || undefined,
    };
    if (props.mode === 'admin' && handlerFilter.value) {
      query.handlerId = handlerFilter.value;
    }

    const res = await apiGet<MatchRequestsResponse>(
      `/api/${props.mode}/match-requests`,
      query
    );
    const normalized = (res.items || []).map(normalizeMatchRequestItem);
    items.value = isDeletedTab.value ? normalized : normalized.filter((it) => !it.isDeleted);
    total.value = res.total ?? items.value.length;
    pendingCount.value = res.pendingCount ?? 0;
    resetDefaultExpanded(items.value);
    void authStore.refreshPendingMatchRequests(props.mode);
  } catch (err) {
    errorMsg.value =
      err instanceof ApiError ? err.message : '加载牵线意向单失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function selectStatusTab(val: StatusFilterValue) {
  if (statusFilter.value === val) return;
  statusFilter.value = val;
  void fetchRequests();
}

function handleSearchInput(val: string) {
  searchKeyword.value = val;
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    void fetchRequests();
  }, 350);
}

function handleSearchEnter() {
  if (searchDebounceTimer) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
  void fetchRequests();
}

function clearSearch() {
  if (!searchKeyword.value) return;
  searchKeyword.value = '';
  handleSearchEnter();
}

function handleHandlerChange(val: string) {
  handlerFilter.value = val;
  void fetchRequests();
}

function handleCardUpdated(payload: {
  item: StaffMatchRequestItem;
  prevStatus: MatchRequestStatus;
}) {
  const { item: updatedItem, prevStatus } = payload;
  const idx = items.value.findIndex((it) => it.id === updatedItem.id);
  if (idx >= 0) items.value[idx] = updatedItem;
  if (prevStatus === 'pending' && updatedItem.status !== 'pending') {
    pendingCount.value = Math.max(0, pendingCount.value - 1);
  } else if (prevStatus !== 'pending' && updatedItem.status === 'pending') {
    pendingCount.value += 1;
  }
  showToast(`意向单 #${updatedItem.id} 进度已追加保存`);
  void authStore.refreshPendingMatchRequests(props.mode);
}

function requestDeleteItem(item: StaffMatchRequestItem) {
  deletingItem.value = item;
  deleteError.value = '';
}

function cancelDeleteItem() {
  if (deletingBusy.value) return;
  deletingItem.value = null;
  deleteError.value = '';
}

async function confirmDeleteItem() {
  if (!deletingItem.value || deletingBusy.value) return;
  deletingBusy.value = true;
  deleteError.value = '';
  const targetId = deletingItem.value.id;
  try {
    await apiDelete<{ ok: true }>(`/api/${props.mode}/match-requests/${targetId}`);
    deletingItem.value = null;
    await fetchRequests();
    showToast(`已删除牵线意向单 #${targetId}（仅保留意向方向供查重）`);
  } catch (err) {
    deleteError.value =
      err instanceof ApiError ? err.message : '删除意向单失败，请稍后重试';
  } finally {
    deletingBusy.value = false;
  }
}

async function handleCreated(created: StaffMatchRequestItem | null) {
  createModalOpen.value = false;
  if (
    created &&
    !isDeletedTab.value &&
    (!statusFilter.value || statusFilter.value === created.status)
  ) {
    items.value = [created, ...items.value.filter((it) => it.id !== created.id)];
  }
  await fetchRequests();
  if (created) expandedIds[created.id] = true;
  showToast(created ? `已成功新建牵线进度单 #${created.id}` : '已成功新建牵线进度单');
}

function handleWindowKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && deletingItem.value && !deletingBusy.value) {
    deletingItem.value = null;
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown);
  void loadMatchmakersIfAdmin();
  void fetchRequests();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeydown);
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
});
</script>

<template>
  <div class="space-y-5">
    <MatchRequestsFilterBar
      :mode="mode"
      :status-filter="statusFilter"
      :search-keyword="searchKeyword"
      :handler-filter="handlerFilter"
      :matchmakers="matchmakers"
      :loading="loading"
      :is-deleted-tab="isDeletedTab"
      :display-count="displayItems.length"
      :total="total"
      :pending-count="pendingCount"
      :mutual-count-on-list="mutualCountOnList"
      @select-tab="selectStatusTab"
      @open-create="createModalOpen = true"
      @refresh="fetchRequests"
      @search-input="handleSearchInput"
      @search-enter="handleSearchEnter"
      @clear-search="clearSearch"
      @handler-change="handleHandlerChange"
      @expand-all="expandAll"
      @collapse-all="collapseAll"
    />

    <!-- Loading -->
    <div
      v-if="loading && !items.length"
      class="bg-white rounded-2xl border border-slate-200/80 py-16 text-center space-y-2 text-slate-400"
    >
      <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载牵线进度单...</p>
    </div>

    <!-- Error -->
    <div
      v-else-if="errorMsg"
      class="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3"
    >
      <p class="text-sm text-rose-600 font-medium">{{ errorMsg }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition cursor-pointer"
        @click="fetchRequests"
      >
        <RefreshCw class="w-3.5 h-3.5" /> 重试
      </button>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="!displayItems.length"
      class="bg-white rounded-2xl border border-slate-200/80 py-16 px-4 text-center space-y-3.5"
    >
      <div class="w-12 h-12 rounded-2xl bg-rose-50 text-rose-400 flex items-center justify-center mx-auto">
        <Trash2 v-if="isDeletedTab" class="w-6 h-6 text-slate-400" />
        <HeartHandshake v-else class="w-6 h-6" />
      </div>
      <div class="space-y-1">
        <p class="text-sm font-semibold text-slate-800">
          {{ isDeletedTab ? '暂无已删除的意向方向记录' : '暂无符合条件的牵线进度单' }}
        </p>
        <p class="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          {{
            isDeletedTab
              ? '被删除的牵线单会自动从「全部」列表中隐藏，仅在此保留两人意向方向用于防重复推荐查重。'
              : '嘉宾在交友圈点击「请专属红娘牵线」后会自动流转到这里；您也可以主动为线下匹配的嘉宾新建牵线进度单。'
          }}
        </p>
      </div>
      <button
        v-if="!isDeletedTab"
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
        @click="createModalOpen = true"
      >
        <Plus class="w-4 h-4" />
        主动新建牵线单
      </button>
    </div>

    <DeletedDirectionList v-else-if="isDeletedTab" :items="displayItems" />

    <div v-else class="space-y-3">
      <MatchRequestCard
        v-for="item in displayItems"
        :key="item.id"
        :item="item"
        :mode="mode"
        :expanded="Boolean(expandedIds[item.id])"
        @toggle-expand="toggleExpand(item.id)"
        @updated="handleCardUpdated"
        @request-delete="requestDeleteItem"
      />
    </div>

    <!-- Soft-Delete Confirmation Modal -->
    <Teleport to="body">
      <div
        v-if="deletingItem"
        class="fixed inset-0 z-[65] bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="cancelDeleteItem"
      >
        <div class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 w-full sm:max-w-md overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Trash2 class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">确认删除牵线意向单 #{{ deletingItem.id }}？</h3>
              <p class="text-xs text-slate-500">
                {{ deletingItem.fromGuestCode }} {{ deletingItem.fromFullName }} → {{ deletingItem.toGuestCode }} {{ deletingItem.toFullName }}
              </p>
            </div>
          </div>

          <div class="p-4 sm:p-5 pb-safe space-y-4">
            <p class="text-xs sm:text-sm text-slate-700 leading-relaxed">
              确认删除该牵线意向单？删除后将从「全部」列表中隐藏，清空详细备注与进度日志，仅保留两人意向方向以备查重。
            </p>
            <p v-if="deleteError" class="text-xs text-rose-600 font-medium flex items-center gap-1">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
              {{ deleteError }}
            </p>
            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                :disabled="deletingBusy"
                class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer min-h-[44px]"
                @click="cancelDeleteItem"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="deletingBusy"
                class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer min-h-[44px]"
                @click="confirmDeleteItem"
              >
                <Loader2 v-if="deletingBusy" class="w-3.5 h-3.5 animate-spin" />
                <span>{{ deletingBusy ? '删除中...' : '确认删除' }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <CreateMatchRequestModal
      :open="createModalOpen"
      :mode="mode"
      @close="createModalOpen = false"
      @created="handleCreated"
    />

    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[70] bg-slate-900/92 text-white text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
      >
        <Check class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>
  </div>
</template>
