<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue';
import {
  PartyPopper,
  Sparkles,
  Plus,
  RefreshCw,
  Loader2,
  AlertCircle,
  Pin,
  Eye,
  EyeOff,
  Pencil,
  Trash2,
  Calendar,
  UserCheck,
  ArrowUpDown,
  PenLine,
  Link2,
} from 'lucide-vue-next';
import type { SuccessStoryItem, SuccessStorySource } from '@/types';
import { apiPatch, apiDelete, ApiError } from '@/api/client';

const props = defineProps<{
  items: SuccessStoryItem[];
  loading: boolean;
  loadError: string;
}>();

const emit = defineEmits<{
  refresh: [];
  create: [];
  edit: [story: SuccessStoryItem];
  updated: [story: SuccessStoryItem];
  deleted: [storyId: number];
  toast: [msg: string];
}>();

const SOURCE_FILTERS: Array<{ value: 'all' | SuccessStorySource | 'visible'; label: string }> = [
  { value: 'all', label: '全部条目' },
  { value: 'auto', label: '自动生成' },
  { value: 'manual', label: '线下录入' },
  { value: 'visible', label: '仅看展示中' },
];

const sourceFilter = ref<'all' | SuccessStorySource | 'visible'>('all');
const togglingIds = reactive<Record<number, boolean>>({});

// Delete Confirmation Modal
const deletingTarget = ref<SuccessStoryItem | null>(null);
const deleteRestoreSingle = ref(true);
const deletingBusy = ref(false);
const deleteError = ref('');

const deletingTargetHasLinkedGuests = computed(() =>
  Boolean(deletingTarget.value?.guestASubmissionId || deletingTarget.value?.guestBSubmissionId)
);

const stats = computed(() => {
  const totalCount = props.items.length;
  const visibleCount = props.items.filter((it) => it.isVisible).length;
  const autoCount = props.items.filter((it) => it.source === 'auto').length;
  const manualCount = props.items.filter((it) => it.source === 'manual').length;
  const pinnedCount = props.items.filter((it) => it.isPinned).length;
  return { totalCount, visibleCount, autoCount, manualCount, pinnedCount };
});

const filteredItems = computed(() => {
  if (sourceFilter.value === 'all') return props.items;
  if (sourceFilter.value === 'visible') return props.items.filter((it) => it.isVisible);
  return props.items.filter((it) => it.source === sourceFilter.value);
});

async function quickPatchStory(
  story: SuccessStoryItem,
  patch: Partial<Pick<SuccessStoryItem, 'isVisible' | 'isPinned'>>,
  successText: string
) {
  if (togglingIds[story.id]) return;
  togglingIds[story.id] = true;
  try {
    const res = await apiPatch<{ ok: true; item: SuccessStoryItem }>(
      `/api/admin/celebrations/${story.id}`,
      patch
    );
    if (res.item) {
      emit('updated', res.item);
    }
    emit('toast', successText);
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '操作失败，请重试');
  } finally {
    togglingIds[story.id] = false;
  }
}

function requestDeleteStory(story: SuccessStoryItem) {
  deletingTarget.value = story;
  deleteRestoreSingle.value = true;
  deleteError.value = '';
}

function cancelDeleteStory() {
  if (deletingBusy.value) return;
  deletingTarget.value = null;
  deleteError.value = '';
}

async function confirmDeleteStory() {
  if (!deletingTarget.value || deletingBusy.value) return;
  deletingBusy.value = true;
  deleteError.value = '';
  const targetId = deletingTarget.value.id;
  const shouldRestore = deletingTargetHasLinkedGuests.value && deleteRestoreSingle.value;
  try {
    await apiDelete<{ ok: true }>(
      `/api/admin/celebrations/${targetId}?restoreSingle=${shouldRestore ? 'true' : 'false'}`
    );
    emit('deleted', targetId);
    deletingTarget.value = null;
    emit(
      'toast',
      shouldRestore
        ? '已删除喜报并同步将关联嘉宾恢复为单身'
        : '已删除该条牵手喜报'
    );
  } catch (err) {
    deleteError.value =
      err instanceof ApiError ? err.message : '删除喜报失败，请稍后重试';
  } finally {
    deletingBusy.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && deletingTarget.value && !deletingBusy.value) {
    deletingTarget.value = null;
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <div class="p-4 sm:p-5 border-b border-slate-100 space-y-3">
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="tab in SOURCE_FILTERS"
            :key="tab.value"
            type="button"
            class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer min-h-[34px]"
            :class="
              sourceFilter === tab.value
                ? 'bg-slate-900 border-slate-900 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
            "
            @click="sourceFilter = tab.value"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            :disabled="loading"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 transition cursor-pointer min-h-[36px]"
            @click="emit('refresh')"
          >
            <RefreshCw class="w-3.5 h-3.5" :class="loading ? 'animate-spin text-rose-500' : ''" />
            刷新列表
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer min-h-[36px]"
            @click="emit('create')"
          >
            <Plus class="w-3.5 h-3.5" />
            添加线下喜报
          </button>
        </div>
      </div>

      <!-- Stats Strip -->
      <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 pt-1">
        <span>
          共 <strong class="text-slate-900 tabular-nums">{{ stats.totalCount }}</strong> 条喜报
        </span>
        <span>
          前台展示中：<strong class="text-emerald-700 tabular-nums">{{ stats.visibleCount }}</strong> 条
        </span>
        <span>
          自动生成：<strong class="text-emerald-700 tabular-nums">{{ stats.autoCount }}</strong> 条
        </span>
        <span>
          线下录入：<strong class="text-amber-700 tabular-nums">{{ stats.manualCount }}</strong> 条
        </span>
        <span>
          已置顶：<strong class="text-rose-600 tabular-nums">{{ stats.pinnedCount }}</strong> 条
        </span>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading && !items.length" class="py-16 text-center text-slate-400 space-y-2">
      <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载牵手喜报...</p>
    </div>

    <!-- Load Error -->
    <div v-else-if="loadError" class="p-8 text-center space-y-3">
      <p class="text-sm text-rose-600 font-medium">{{ loadError }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition cursor-pointer"
        @click="emit('refresh')"
      >
        <RefreshCw class="w-3.5 h-3.5" /> 重试
      </button>
    </div>

    <!-- Empty State -->
    <div v-else-if="!filteredItems.length" class="py-16 px-4 text-center space-y-3">
      <div class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center mx-auto">
        <PartyPopper class="w-6 h-6" />
      </div>
      <div class="space-y-1">
        <p class="text-sm font-semibold text-slate-800">暂无符合条件的牵手喜报</p>
        <p class="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          红娘将牵线意向单标记为「牵线成功」时会自动生成脱敏喜报；您也可以点击下方按钮录入线下促成的牵手喜报。
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
        @click="emit('create')"
      >
        <Plus class="w-4 h-4" />
        添加线下牵手喜报
      </button>
    </div>

    <!-- Stories Rows -->
    <div v-else class="divide-y divide-slate-100">
      <article
        v-for="story in filteredItems"
        :key="story.id"
        class="p-4 sm:p-5 transition hover:bg-slate-50/60"
        :class="!story.isVisible ? 'opacity-70 bg-slate-50/40' : ''"
      >
        <div class="flex flex-col lg:flex-row lg:items-start justify-between gap-3.5">
          <!-- Left Content -->
          <div class="min-w-0 flex-1 space-y-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-xs font-mono text-slate-400">#{{ story.id }}</span>

              <span
                v-if="story.pairType === 'couple'"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-600 to-amber-500 text-white text-[11px] font-bold shadow-2xs"
              >
                <Link2 class="w-3 h-3" />
                站内一对 · 仅 1 条
              </span>
              <span
                v-else-if="story.pairType === 'solo'"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-400/50 text-[11px] font-semibold"
              >
                线下单方 · 仅 1 条
              </span>

              <span
                v-if="story.pairType === 'couple' && (story.guestACode || story.guestBCode)"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-semibold"
              >
                {{ story.guestACode || '?' }} ↔ {{ story.guestBCode || '?' }}
              </span>
              <span
                v-else-if="story.pairType === 'solo' && story.guestACode"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-white font-mono text-[11px] font-semibold"
              >
                {{ story.guestACode }}
              </span>

              <span
                v-if="story.source === 'auto'"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[11px] font-semibold"
              >
                <Sparkles class="w-3 h-3" />
                自动生成
                <template v-if="story.matchRequestId"> · 单#{{ story.matchRequestId }}</template>
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25 text-[11px] font-semibold"
              >
                <PenLine class="w-3 h-3" />
                线下录入
              </span>

              <span
                v-if="story.isPinned"
                class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-100 to-rose-100 text-rose-700 ring-1 ring-inset ring-rose-300/80 text-[11px] font-bold"
              >
                ★ 置顶
              </span>

              <span
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset"
                :class="
                  story.isVisible
                    ? 'bg-emerald-50/70 text-emerald-700 ring-emerald-600/20'
                    : 'bg-slate-100 text-slate-600 ring-slate-400/25'
                "
              >
                {{ story.isVisible ? '展示中' : '仅内部脱单归档（不滚动展示）' }}
              </span>

              <span
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] tabular-nums"
              >
                <ArrowUpDown class="w-3 h-3" />
                权重 {{ story.sortOrder }}
              </span>
            </div>

            <p class="text-sm sm:text-[15px] font-semibold text-slate-900 leading-relaxed break-words">
              {{ story.message }}
            </p>

            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span v-if="story.guestALabel || story.guestBLabel" class="inline-flex items-center gap-1">
                <span class="text-slate-400">嘉宾称呼：</span>
                <strong class="font-medium text-slate-700">
                  {{ story.guestALabel || '-' }} ⇄ {{ story.guestBLabel || '-' }}
                </strong>
              </span>
              <span v-if="story.matchmakerName" class="inline-flex items-center gap-1">
                <UserCheck class="w-3.5 h-3.5 text-rose-500" />
                <span>促成红娘：{{ story.matchmakerName }}</span>
              </span>
              <span class="inline-flex items-center gap-1 tabular-nums">
                <Calendar class="w-3.5 h-3.5 text-amber-500" />
                <span>牵手日期：{{ story.celebratedDate || '-' }}</span>
              </span>
            </div>
          </div>

          <!-- Right Quick Actions -->
          <div class="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              :disabled="togglingIds[story.id]"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              :class="
                story.isVisible
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-700 hover:bg-emerald-100/70'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-emerald-300 hover:text-emerald-700'
              "
              @click="
                quickPatchStory(
                  story,
                  { isVisible: !story.isVisible },
                  story.isVisible ? '已隐藏该条喜报' : '已上架展示该条喜报'
                )
              "
            >
              <Eye v-if="story.isVisible" class="w-3.5 h-3.5" />
              <EyeOff v-else class="w-3.5 h-3.5" />
              <span>{{ story.isVisible ? '显示中' : '已隐藏' }}</span>
            </button>

            <button
              type="button"
              :disabled="togglingIds[story.id]"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer disabled:opacity-50"
              :class="
                story.isPinned
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300 hover:text-amber-700'
              "
              @click="
                quickPatchStory(
                  story,
                  { isPinned: !story.isPinned },
                  story.isPinned ? '已取消置顶' : '已置顶该条喜报'
                )
              "
            >
              <Pin class="w-3.5 h-3.5" />
              <span>{{ story.isPinned ? '取消置顶' : '置顶' }}</span>
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-700 text-xs font-semibold text-slate-700 transition cursor-pointer"
              @click="emit('edit', story)"
            >
              <Pencil class="w-3.5 h-3.5" />
              <span>编辑</span>
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50 hover:text-red-700 text-xs font-semibold text-slate-500 transition cursor-pointer"
              @click="requestDeleteStory(story)"
            >
              <Trash2 class="w-3.5 h-3.5" />
              <span>删除</span>
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- Delete Confirmation Modal -->
    <Teleport to="body">
      <div
        v-if="deletingTarget"
        class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="cancelDeleteStory"
      >
        <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
              <Trash2 class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">确认删除该条牵手喜报？</h3>
              <p class="text-xs text-slate-500">删除后无法恢复，将立即从前台喜报栏移除。</p>
            </div>
          </div>

          <div class="p-5 space-y-3">
            <div class="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-700 leading-relaxed">
              {{ deletingTarget.message }}
            </div>

            <label
              v-if="deletingTargetHasLinkedGuests"
              class="flex items-start gap-2.5 rounded-xl bg-pink-50/70 border border-pink-200/80 px-3.5 py-3 cursor-pointer select-none"
            >
              <input
                v-model="deleteRestoreSingle"
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-pink-300 text-pink-600 focus:ring-pink-400 cursor-pointer"
              />
              <span class="min-w-0 text-xs text-pink-950 leading-relaxed">
                <strong class="block font-bold">
                  同时解除关联嘉宾的「已脱单」状态（同步恢复为单身，不自动重新上墙）
                </strong>
                <span
                  v-if="deletingTarget.guestACode || deletingTarget.guestBCode"
                  class="block text-[11px] text-pink-800/85 mt-0.5 font-mono"
                >
                  关联嘉宾：{{ [deletingTarget.guestACode, deletingTarget.guestBCode].filter(Boolean).join(' ↔ ') }}
                </span>
              </span>
            </label>

            <p v-if="deleteError" class="text-xs text-rose-600 font-medium flex items-center gap-1">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
              {{ deleteError }}
            </p>
            <div class="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                :disabled="deletingBusy"
                class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                @click="cancelDeleteStory"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="deletingBusy"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
                @click="confirmDeleteStory"
              >
                <Loader2 v-if="deletingBusy" class="w-3.5 h-3.5 animate-spin" />
                {{ deletingBusy ? '删除中...' : '确认删除' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>
