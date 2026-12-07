<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  MessageSquareHeart, MessageSquare, Pin, PinOff, Eye, EyeOff, Trash2, RefreshCw, Plus,
  Heart, MapPin, ShieldCheck, ShieldAlert, ExternalLink, CheckCircle2, AlertCircle,
  X, Loader2, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Crown, Sparkles, Ban,
} from 'lucide-vue-next';
import { apiGet, apiPatch, apiDelete, ApiError, formatDateTime } from '@/api/client';
import { useToast } from '@/composables/useToast';
import BoardBanModal from '@/features/admin/BoardBanModal.vue';
import BoardAdminRepliesPanel, {
  type AdminBanAuthorPayload,
} from '@/features/admin/BoardAdminRepliesPanel.vue';
import BoardBannedWordsCard from '@/features/admin/BoardBannedWordsCard.vue';
import BoardOfficialTopicModal from '@/features/admin/BoardOfficialTopicModal.vue';
import {
  BOARD_CATEGORY_LABELS,
  type BoardBanDuration,
  type BoardListResponse,
  type BoardPostCategory,
  type BoardPostItem,
  type BoardPostStatus,
} from '@/types';

const { toastMsg, toastTone, showToast } = useToast(3200);

type StatusFilter = '' | 'published' | 'hidden';
type CategoryFilter = '' | BoardPostCategory;

const STATUS_TABS: Array<{ key: StatusFilter; label: string }> = [
  { key: '', label: '全部' },
  { key: 'published', label: '已发布' },
  { key: 'hidden', label: '已隐藏' },
];
const ALL_CATEGORIES: BoardPostCategory[] = ['treehole', 'confession', 'topic', 'qa'];
const CATEGORY_BADGE_CLASS: Record<BoardPostCategory, string> = {
  treehole: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  confession: 'bg-rose-50 text-rose-700 ring-rose-600/20',
  topic: 'bg-[#FDF8EE] text-[#9A6310] ring-[#E7C67E]',
  qa: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
};

const statusFilter = ref<StatusFilter>('');
const categoryFilter = ref<CategoryFilter>('');
const page = ref(1);
const pageSize = 20;
const total = ref(0);
const items = ref<BoardPostItem[]>([]);
const loading = ref(false);
const errorMsg = ref('');
const busyPostId = ref<number | null>(null);
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

const bannedWordsOpen = ref(false);
const publishModalOpen = ref(false);

// Expandable reply panels
const expandedPostIds = ref<Record<number, boolean>>({});
type RepliesPanelExposed = { refresh: () => Promise<void> };
const replyPanelRefs = new Map<number, RepliesPanelExposed>();

function setReplyPanelRef(postId: number, el: unknown) {
  if (el && typeof el === 'object' && 'refresh' in el && typeof el.refresh === 'function') {
    replyPanelRefs.set(postId, el as RepliesPanelExposed);
  } else {
    replyPanelRefs.delete(postId);
  }
}

function toggleReplies(postId: number) {
  expandedPostIds.value[postId] = !expandedPostIds.value[postId];
}

function handleRepliesChanged(payload: { postId: number; replyCount: number; replyLimit: number }) {
  const target = items.value.find((p) => p.id === payload.postId);
  if (target) {
    target.replyCount = payload.replyCount;
    target.replyLimit = payload.replyLimit;
  }
}

function isBanActive(bannedUntil?: string): boolean {
  const until = (bannedUntil || '').trim();
  if (!until) return false;
  if (until === 'permanent') return true;
  const ms = new Date(until).getTime();
  return !Number.isNaN(ms) && ms > Date.now();
}

// ==================== Shared Ban Modal State ====================
const banModal = ref<{
  open: boolean;
  submissionId: number | null;
  guestName: string;
  guestCode?: string;
  currentBannedUntil?: string;
  currentBanReason?: string;
}>({
  open: false,
  submissionId: null,
  guestName: '',
});

function openBanForPost(item: BoardPostItem) {
  if (!item.submissionId) return;
  banModal.value = {
    open: true,
    submissionId: item.submissionId,
    guestName: item.authorFullName || item.authorLabel,
    guestCode: item.authorRealGuestCode || item.authorGuestCode || undefined,
    currentBannedUntil: item.authorBoardBannedUntil,
    currentBanReason: item.authorBoardBanReason,
  };
}

function openBanFromReply(payload: AdminBanAuthorPayload) {
  banModal.value = { open: true, ...payload };
}

async function handleBanUpdated(payload: { duration: BoardBanDuration; message: string }) {
  showToast(payload.message);
  await loadPosts(false);
  for (const panel of replyPanelRefs.values()) {
    void panel.refresh();
  }
}

// ==================== Load & Pagination ====================
async function loadPosts(resetPage = false) {
  if (resetPage) page.value = 1;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<BoardListResponse>('/api/admin/board', {
      page: page.value,
      pageSize,
      status: statusFilter.value || undefined,
      category: categoryFilter.value || undefined,
    });
    items.value = res.items || [];
    total.value = res.total || 0;
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载留言墙内容失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function selectStatus(next: StatusFilter) {
  if (statusFilter.value === next) return;
  statusFilter.value = next;
  void loadPosts(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadPosts(false);
}

// ==================== Moderation Actions ====================
async function togglePin(item: BoardPostItem) {
  if (busyPostId.value !== null) return;
  const nextPinned = !item.isPinned;
  busyPostId.value = item.id;
  try {
    await apiPatch(`/api/admin/board/${item.id}`, { isPinned: nextPinned });
    showToast(nextPinned ? '已将该留言置顶展示' : '已取消置顶');
    await loadPosts(false);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '更新置顶状态失败', 'error');
  } finally {
    busyPostId.value = null;
  }
}

async function toggleHide(item: BoardPostItem) {
  if (busyPostId.value !== null) return;
  const nextStatus: BoardPostStatus = item.status === 'hidden' ? 'published' : 'hidden';
  busyPostId.value = item.id;
  try {
    await apiPatch(`/api/admin/board/${item.id}`, { status: nextStatus });
    showToast(nextStatus === 'hidden' ? '已隐藏该留言（前台不再展示）' : '已恢复前台展示');
    await loadPosts(false);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '更新展示状态失败', 'error');
  } finally {
    busyPostId.value = null;
  }
}

const deleteTarget = ref<BoardPostItem | null>(null);
const deleting = ref(false);

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return;
  deleting.value = true;
  try {
    await apiDelete(`/api/admin/board/${deleteTarget.value.id}`);
    deleteTarget.value = null;
    showToast('已删除该条留言');
    await loadPosts(false);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '删除留言失败', 'error');
  } finally {
    deleting.value = false;
  }
}

function handleTopicPublished(msg: string) {
  showToast(msg);
  void loadPosts(true);
}

onMounted(() => {
  void loadPosts(true);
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
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-linear-to-br from-[#C41010] to-[#9F0D0D] text-white flex items-center justify-center shadow-xs">
            <MessageSquareHeart class="w-5 h-5" />
          </div>
          <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">留言墙内容治理</h1>
        </div>
        <p class="text-sm text-slate-500 mt-1">
          审核单身留言墙及楼层回复、内部溯源实名作者、管理违禁词库与禁言风控，并发布官方置顶话题
        </p>
      </div>

      <div class="flex items-center gap-2 flex-wrap shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition cursor-pointer"
          :class="bannedWordsOpen ? 'border-[#E7C67E] bg-[#FDF8EE] text-[#9A6310]' : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'"
          @click="bannedWordsOpen = !bannedWordsOpen"
        >
          <ShieldAlert class="w-4 h-4" /> 违禁词库设置
        </button>
        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition cursor-pointer"
          @click="loadPosts(false)"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" /> 刷新
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-linear-to-r from-[#C41010] to-[#9F0D0D] hover:from-[#B20E0E] hover:to-[#8C0B0B] text-white text-sm font-semibold shadow-xs transition cursor-pointer"
          @click="publishModalOpen = true"
        >
          <Plus class="w-4 h-4" /> 📌 发布官方置顶话题
        </button>
      </div>
    </div>

    <!-- Collapsible Banned Words Card -->
    <BoardBannedWordsCard
      :open="bannedWordsOpen"
      @close="bannedWordsOpen = false"
      @toast="(msg, tone) => showToast(msg, tone)"
    />

    <!-- Filter Bar -->
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="inline-flex rounded-xl bg-slate-100 p-1 self-start">
        <button
          v-for="tab in STATUS_TABS"
          :key="tab.key || 'all'"
          type="button"
          class="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer"
          :class="statusFilter === tab.key ? 'bg-white text-[#C41010] shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          @click="selectStatus(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>
      <div class="flex items-center gap-3 flex-wrap">
        <div class="flex items-center gap-2 text-xs text-slate-500">
          <span>板块筛选：</span>
          <select
            v-model="categoryFilter"
            class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#C41010]"
            @change="loadPosts(true)"
          >
            <option value="">全部板块</option>
            <option v-for="cat in ALL_CATEGORIES" :key="cat" :value="cat">{{ BOARD_CATEGORY_LABELS[cat] }}</option>
          </select>
        </div>
        <span class="text-xs text-slate-500 tabular-nums">共 <strong class="text-slate-900">{{ total }}</strong> 条留言</span>
      </div>
    </div>

    <div
      v-if="errorMsg"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3"
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="text-xs font-semibold underline shrink-0" @click="loadPosts(false)">重试</button>
    </div>

    <!-- Moderation List -->
    <div v-if="loading && !items.length" class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center text-sm text-slate-400">
      正在加载留言墙内容...
    </div>
    <div v-else-if="!items.length" class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center space-y-2">
      <p class="text-sm text-slate-500">当前筛选条件下暂无留言记录</p>
      <p class="text-xs text-slate-400">可点击右上角「📌 发布官方置顶话题」引导嘉宾互动</p>
    </div>

    <div v-else class="space-y-3.5">
      <article
        v-for="item in items"
        :key="item.id"
        class="rounded-2xl border shadow-2xs p-4 sm:p-5 space-y-3 transition"
        :class="
          item.status === 'hidden'
            ? 'bg-slate-50/90 border-slate-200/90 opacity-85'
            : item.isPinned
              ? 'bg-linear-to-r from-[#FDF8EE]/65 via-white to-white border-[#F0D7A3]'
              : 'bg-white border-slate-200/80'
        "
      >
        <!-- Public Display Header -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="font-bold text-sm text-slate-900">{{ item.authorLabel }}</span>
            <span v-if="item.authorGender === 'official'" class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#C41010] text-white text-[11px] font-semibold">
              <Sparkles class="w-3 h-3" /> 官方
            </span>
            <span v-else-if="item.isAnonymous" class="inline-flex items-center px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20 text-[11px] font-medium">匿名</span>
            <span v-else class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[11px] font-medium">实名</span>
            <span v-if="item.authorIsVip" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[10px] font-semibold">
              <Crown class="w-3 h-3" /> VIP
            </span>
            <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ring-1 ring-inset" :class="CATEGORY_BADGE_CLASS[item.category]">
              {{ BOARD_CATEGORY_LABELS[item.category] }}
            </span>
            <span v-if="item.isPinned" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-600/25 text-[11px] font-semibold">
              <Pin class="w-3 h-3" /> 已置顶
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ring-1 ring-inset"
              :class="item.status === 'hidden' ? 'bg-slate-200/80 text-slate-700 ring-slate-400/30' : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'"
            >
              {{ item.status === 'hidden' ? '已隐藏' : '已发布' }}
            </span>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium tabular-nums">
              <MessageSquare class="w-3 h-3 text-slate-400" /> {{ item.replyCount ?? 0 }} / {{ item.replyLimit ?? 50 }}
            </span>
          </div>

          <div class="flex items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0 flex-wrap">
            <span class="inline-flex items-center gap-1"><MapPin class="w-3.5 h-3.5 text-slate-400" /> IP·{{ item.ipRegion || '未知' }}</span>
            <span class="inline-flex items-center gap-1 text-rose-600 font-medium"><Heart class="w-3.5 h-3.5" /> {{ item.likeCount }}</span>
            <span>{{ formatDateTime(item.createdAt) }}</span>
          </div>
        </div>

        <!-- Staff-Only Real Author Identity Strip -->
        <div
          v-if="item.authorGender !== 'official'"
          class="rounded-xl bg-amber-50/75 border border-amber-200/80 px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <div class="flex items-center gap-2 text-amber-950 flex-wrap">
            <ShieldCheck class="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              真实发帖人：<strong>{{ item.authorFullName || '未关联实名' }}</strong>
              <span class="font-mono text-amber-800 ml-1">({{ item.authorRealGuestCode || '-' }})</span>
            </span>
            <span
              v-if="isBanActive(item.authorBoardBannedUntil)"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 ring-1 ring-inset ring-rose-600/25 text-[11px] font-semibold"
              :title="item.authorBoardBanReason || ''"
            >
              <Ban class="w-3 h-3" /> 已禁言
            </span>
          </div>
          <RouterLink
            v-if="item.submissionId"
            :to="{ path: '/admin/submissions', query: { submissionId: String(item.submissionId) } }"
            class="inline-flex items-center gap-1 font-semibold text-[#C41010] hover:underline shrink-0"
          >
            查看客户档案 <ExternalLink class="w-3 h-3" />
          </RouterLink>
        </div>

        <!-- Content & Optional Target Guest Code -->
        <div class="space-y-2">
          <div
            v-if="item.targetGuestCode"
            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200/80 text-xs font-medium text-rose-700"
          >
            <span>💌 喊话对象编号：</span>
            <code class="font-mono font-bold">{{ item.targetGuestCode }}</code>
          </div>
          <p class="text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
            {{ item.content }}
          </p>
        </div>

        <!-- Moderation Action Bar -->
        <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2.5">
            <span class="text-[11px] font-mono text-slate-400">ID #{{ item.id }}</span>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer"
              :class="
                expandedPostIds[item.id]
                  ? 'border-[#C41010]/30 bg-[#FEF2F2]/70 text-[#9F0D0D]'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300'
              "
              @click="toggleReplies(item.id)"
            >
              <MessageSquare class="w-3.5 h-3.5" />
              <span>查看回复 ({{ item.replyCount ?? 0 }})</span>
              <ChevronUp v-if="expandedPostIds[item.id]" class="w-3.5 h-3.5" />
              <ChevronDown v-else class="w-3.5 h-3.5" />
            </button>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <button
              v-if="item.authorGender !== 'official' && item.submissionId"
              type="button"
              :disabled="busyPostId === item.id"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
              :class="
                isBanActive(item.authorBoardBannedUntil)
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
              "
              @click="openBanForPost(item)"
            >
              <Ban class="w-3.5 h-3.5" />
              {{ isBanActive(item.authorBoardBannedUntil) ? '解封 / 调整禁言' : '禁言 / 解封' }}
            </button>
            <button
              type="button"
              :disabled="busyPostId === item.id"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
              :class="item.isPinned ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:text-amber-800'"
              @click="togglePin(item)"
            >
              <PinOff v-if="item.isPinned" class="w-3.5 h-3.5" />
              <Pin v-else class="w-3.5 h-3.5" />
              {{ item.isPinned ? '取消置顶' : '置顶' }}
            </button>
            <button
              type="button"
              :disabled="busyPostId === item.id"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
              :class="item.status === 'hidden' ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'"
              @click="toggleHide(item)"
            >
              <Eye v-if="item.status === 'hidden'" class="w-3.5 h-3.5" />
              <EyeOff v-else class="w-3.5 h-3.5" />
              {{ item.status === 'hidden' ? '恢复展示' : '隐藏' }}
            </button>
            <button
              type="button"
              :disabled="busyPostId === item.id"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-rose-700 text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
              @click="deleteTarget = item"
            >
              <Trash2 class="w-3.5 h-3.5" /> 删除
            </button>
          </div>
        </div>

        <!-- Expandable Replies Moderation Sub-Panel -->
        <BoardAdminRepliesPanel
          v-if="expandedPostIds[item.id]"
          :ref="(el) => setReplyPanelRef(item.id, el)"
          :post-id="item.id"
          :reply-limit="item.replyLimit"
          @ban-author="openBanFromReply"
          @changed="handleRepliesChanged"
          @toast="(msg, tone) => showToast(msg, tone)"
        />
      </article>
    </div>

    <!-- Pagination -->
    <div
      v-if="total > pageSize"
      class="bg-white rounded-2xl border border-slate-200/80 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600"
    >
      <div>第 <strong class="text-slate-900">{{ page }}</strong> / {{ totalPages }} 页 · 共 <strong class="text-slate-900">{{ total }}</strong> 条留言</div>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="page <= 1 || loading"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
          @click="goToPage(page - 1)"
        >
          <ChevronLeft class="w-3.5 h-3.5" /> 上一页
        </button>
        <button
          type="button"
          :disabled="page >= totalPages || loading"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer"
          @click="goToPage(page + 1)"
        >
          下一页 <ChevronRight class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <!-- Official Pinned Topic Modal -->
    <BoardOfficialTopicModal
      :open="publishModalOpen"
      @close="publishModalOpen = false"
      @published="handleTopicPublished"
    />

    <!-- Shared Board Ban Modal -->
    <BoardBanModal
      :open="banModal.open"
      :submission-id="banModal.submissionId"
      :guest-name="banModal.guestName"
      :guest-code="banModal.guestCode"
      :current-banned-until="banModal.currentBannedUntil"
      :current-ban-reason="banModal.currentBanReason"
      @close="banModal.open = false"
      @updated="handleBanUpdated"
    />

    <!-- Delete Confirmation Modal -->
    <Teleport to="body">
      <div
        v-if="deleteTarget"
        class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="!deleting && (deleteTarget = null)"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-rose-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900">确认删除该条留言？</h3>
            <button v-if="!deleting" type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100" @click="deleteTarget = null">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="p-5 space-y-4">
            <p class="text-sm text-slate-600 leading-relaxed">
              删除后该留言将从前台留言墙与管理列表中移除。若仅需暂时下架，可先使用「隐藏」功能。
            </p>
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 line-clamp-3">
              {{ deleteTarget.content }}
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" :disabled="deleting" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer" @click="deleteTarget = null">
                取消
              </button>
              <button type="button" :disabled="deleting" class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer" @click="confirmDelete">
                <Loader2 v-if="deleting" class="w-4 h-4 animate-spin" />
                {{ deleting ? '删除中...' : '确认删除' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
