<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  MessageSquareHeart, MessageSquare, Search, RefreshCw, Eye, EyeOff,
  Heart, MapPin, Pin, Sparkles, UserCheck, Shield, Crown,
  ChevronDown, ChevronUp, ChevronLeft, ChevronRight,
  CheckCircle2, AlertCircle, X, Loader2, ShieldCheck,
} from 'lucide-vue-next';
import { apiGet, apiPatch, ApiError, formatDateTime } from '@/api/client';
import { useToast } from '@/composables/useToast';
import MatchmakerBoardRepliesPanel from '@/features/matchmaker/MatchmakerBoardRepliesPanel.vue';
import {
  BOARD_CATEGORY_LABELS,
  type BoardListResponse,
  type BoardPostCategory,
  type BoardPostItem,
  type BoardPostStatus,
  type BoardReplyItem,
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
const keyword = ref('');
const page = ref(1);
const pageSize = 20;
const total = ref(0);
const items = ref<BoardPostItem[]>([]);
const loading = ref(false);
const errorMsg = ref('');

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

// Expandable replies per post (collapsed by default)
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

async function loadPosts(resetPage = false) {
  if (resetPage) page.value = 1;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<BoardListResponse>('/api/matchmaker/board', {
      page: page.value,
      pageSize,
      status: statusFilter.value || undefined,
      category: categoryFilter.value || undefined,
      q: keyword.value.trim() || undefined,
    });
    items.value = res.items || [];
    total.value = res.total || 0;
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载留言墙巡查列表失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function selectStatus(next: StatusFilter) {
  if (statusFilter.value === next) return;
  statusFilter.value = next;
  void loadPosts(true);
}

function clearKeyword() {
  if (!keyword.value) return;
  keyword.value = '';
  void loadPosts(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadPosts(false);
}

// ==================== Confirm Hide / Restore Modal ====================
type ModerationConfirmTarget =
  | { kind: 'post'; post: BoardPostItem; nextStatus: BoardPostStatus }
  | { kind: 'reply'; reply: BoardReplyItem; postId: number; nextStatus: BoardPostStatus };

const confirmTarget = ref<ModerationConfirmTarget | null>(null);
const moderating = ref(false);

function requestTogglePost(post: BoardPostItem) {
  const nextStatus: BoardPostStatus = post.status === 'hidden' ? 'published' : 'hidden';
  confirmTarget.value = { kind: 'post', post, nextStatus };
}

function requestToggleReply(payload: { reply: BoardReplyItem; postId: number }) {
  const nextStatus: BoardPostStatus = payload.reply.status === 'hidden' ? 'published' : 'hidden';
  confirmTarget.value = {
    kind: 'reply',
    reply: payload.reply,
    postId: payload.postId,
    nextStatus,
  };
}

const confirmPreviewText = computed(() => {
  if (!confirmTarget.value) return '';
  return confirmTarget.value.kind === 'post'
    ? confirmTarget.value.post.content
    : confirmTarget.value.reply.content;
});

async function executeModeration() {
  if (!confirmTarget.value || moderating.value) return;
  const target = confirmTarget.value;
  moderating.value = true;
  try {
    if (target.kind === 'post') {
      await apiPatch(`/api/matchmaker/board/${target.post.id}`, { status: target.nextStatus });
      showToast(target.nextStatus === 'hidden' ? '已隐藏该条违规留言' : '已恢复该留言前台展示');
      confirmTarget.value = null;
      await loadPosts(false);
    } else {
      await apiPatch(`/api/matchmaker/board/replies/${target.reply.id}`, {
        status: target.nextStatus,
      });
      showToast(target.nextStatus === 'hidden' ? '已隐藏该条违规回复' : '已恢复该回复前台展示');
      confirmTarget.value = null;
      const panel = replyPanelRefs.get(target.postId);
      if (panel) {
        await panel.refresh();
      }
    }
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '巡查处置失败，请稍后重试', 'error');
  } finally {
    moderating.value = false;
  }
}

onMounted(() => {
  void loadPosts(true);
});
</script>

<template>
  <div class="space-y-4 sm:space-y-5">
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

    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-linear-to-br from-[#C41010] to-[#9F0D0D] text-white flex items-center justify-center shadow-xs">
            <MessageSquareHeart class="w-5 h-5" />
          </div>
          <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight">留言墙巡查</h1>
        </div>
        <p class="text-xs sm:text-sm text-slate-500 mt-1">
          巡查单身留言墙动态、及时解答「红娘答疑」并隐藏违规帖文或楼层回复
        </p>
      </div>

      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-medium transition self-start sm:self-auto shrink-0 cursor-pointer"
        @click="loadPosts(false)"
      >
        <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
        刷新列表
      </button>
    </div>

    <!-- Anti-Poaching Guardrail Strip -->
    <div class="rounded-2xl bg-[#FDF8EE]/85 border border-[#F0D7A3] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#7A5114]">
      <ShieldCheck class="w-4 h-4 text-[#C8923B] shrink-0" />
      <span>
        防飞单归属保护已开启：仅本人名下客户显示「我的嘉宾」实名与编号，其他红娘名下客户自动脱敏并标注归属。
      </span>
    </div>

    <!-- Filters & Search Bar -->
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-3.5 space-y-3">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <!-- Status Tabs -->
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

        <!-- Category & Keyword Search -->
        <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 lg:justify-end">
          <select
            v-model="categoryFilter"
            class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#C41010]"
            @change="loadPosts(true)"
          >
            <option value="">全部板块</option>
            <option v-for="cat in ALL_CATEGORIES" :key="cat" :value="cat">
              {{ BOARD_CATEGORY_LABELS[cat] }}
            </option>
          </select>

          <form class="flex items-center gap-1.5 flex-1 sm:max-w-xs" @submit.prevent="loadPosts(true)">
            <div class="relative flex-1">
              <Search class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="keyword"
                type="text"
                placeholder="搜索留言内容或昵称关键词..."
                class="w-full rounded-xl border border-slate-200 pl-8 pr-7 py-2 text-xs text-slate-800 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
              />
              <button
                v-if="keyword"
                type="button"
                class="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                @click="clearKeyword"
              >
                <X class="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="submit"
              class="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shrink-0 cursor-pointer"
            >
              搜索
            </button>
          </form>

          <span class="text-xs text-slate-500 tabular-nums shrink-0">
            共 <strong class="text-slate-900">{{ total }}</strong> 条
          </span>
        </div>
      </div>
    </div>

    <!-- Error Banner -->
    <div
      v-if="errorMsg"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3"
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="text-xs font-semibold underline shrink-0" @click="loadPosts(false)">重试</button>
    </div>

    <!-- Loading / Empty -->
    <div v-if="loading && !items.length" class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center text-sm text-slate-400">
      正在加载留言墙巡查内容...
    </div>
    <div v-else-if="!items.length" class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center space-y-1.5">
      <p class="text-sm font-medium text-slate-600">当前筛选条件下暂无留言内容</p>
      <p class="text-xs text-slate-400">可切换板块筛选或清空搜索词查看全部动态</p>
    </div>

    <!-- Patrol List -->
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
        <!-- Anti-Poaching Identity Header -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2 flex-wrap">
            <!-- Official -->
            <template v-if="item.authorGender === 'official'">
              <span class="font-bold text-sm text-slate-900">{{ item.authorLabel }}</span>
              <span class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[11px] font-semibold">
                <Sparkles class="w-3 h-3 text-[#C8923B]" /> 官方发言
              </span>
            </template>

            <!-- My Guest (warm green/gold badge + real fullName + real guestCode) -->
            <template v-else-if="item.isMyGuest === true">
              <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-500/30 text-[11px] font-semibold">
                <UserCheck class="w-3 h-3 text-emerald-600" /> 我的嘉宾
              </span>
              <span class="font-bold text-sm text-slate-900">
                {{ item.authorFullName || item.authorLabel }}
              </span>
              <code
                v-if="item.authorRealGuestCode"
                class="font-mono text-xs px-2 py-0.5 rounded-md bg-[#FDF8EE] text-[#8A5A10] border border-[#F0D7A3] font-semibold"
              >
                {{ item.authorRealGuestCode }}
              </code>
            </template>

            <!-- Other Matchmaker's Guest (strictly masked, NEVER display real name/code) -->
            <template v-else>
              <span class="font-bold text-sm text-slate-800">
                {{ item.authorMaskedLabel || item.authorLabel }}
              </span>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 ring-1 ring-inset ring-stone-300/70 text-[11px] font-medium">
                <Shield class="w-3 h-3 text-stone-400" />
                归属：{{ item.ownerMatchmakerName || '其他红娘' }}
              </span>
            </template>

            <span
              v-if="item.authorIsVip"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[10px] font-semibold"
            >
              <Crown class="w-3 h-3" /> VIP
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ring-1 ring-inset"
              :class="CATEGORY_BADGE_CLASS[item.category]"
            >
              {{ BOARD_CATEGORY_LABELS[item.category] }}
            </span>
            <span
              v-if="item.isPinned"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 ring-1 ring-inset ring-amber-600/25 text-[11px] font-semibold"
            >
              <Pin class="w-3 h-3" /> 置顶
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ring-1 ring-inset"
              :class="item.status === 'hidden' ? 'bg-slate-200/80 text-slate-700 ring-slate-400/30' : 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'"
            >
              {{ item.status === 'hidden' ? '已隐藏' : '已发布' }}
            </span>
          </div>

          <div class="flex items-center gap-3 text-xs text-slate-500 tabular-nums shrink-0 flex-wrap">
            <span class="inline-flex items-center gap-1">
              <MapPin class="w-3.5 h-3.5 text-slate-400" /> IP·{{ item.ipRegion || '未知' }}
            </span>
            <span class="inline-flex items-center gap-1 text-rose-600 font-medium">
              <Heart class="w-3.5 h-3.5" /> {{ item.likeCount }}
            </span>
            <span>{{ formatDateTime(item.createdAt) }}</span>
          </div>
        </div>

        <!-- Post Content -->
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

        <!-- Patrol Action Footer -->
        <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer"
            :class="
              expandedPostIds[item.id]
                ? 'border-[#C41010]/30 bg-[#FEF2F2]/70 text-[#9F0D0D]'
                : item.category === 'qa'
                  ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
                  : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300'
            "
            @click="toggleReplies(item.id)"
          >
            <MessageSquare class="w-3.5 h-3.5" />
            <span>
              {{
                expandedPostIds[item.id]
                  ? `收起回复 (${item.replyCount ?? 0})`
                  : `展开 ${item.replyCount ?? 0} 条回复${item.category === 'qa' ? ' · 官方答疑' : ''}`
              }}
            </span>
            <ChevronUp v-if="expandedPostIds[item.id]" class="w-3.5 h-3.5" />
            <ChevronDown v-else class="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer"
            :class="
              item.status === 'hidden'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-700'
            "
            @click="requestTogglePost(item)"
          >
            <Eye v-if="item.status === 'hidden'" class="w-3.5 h-3.5" />
            <EyeOff v-else class="w-3.5 h-3.5" />
            {{ item.status === 'hidden' ? '恢复展示' : '隐藏违规帖' }}
          </button>
        </div>

        <!-- Expandable Replies & Official Q&A Panel -->
        <MatchmakerBoardRepliesPanel
          v-if="expandedPostIds[item.id]"
          :ref="(el) => setReplyPanelRef(item.id, el)"
          :post-id="item.id"
          :reply-limit="item.replyLimit"
          :is-qa-post="item.category === 'qa'"
          @request-toggle-reply="requestToggleReply"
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

    <!-- Hide / Restore Confirmation Modal -->
    <Teleport to="body">
      <div
        v-if="confirmTarget"
        class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="!moderating && (confirmTarget = null)"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900">
              {{
                confirmTarget.nextStatus === 'hidden'
                  ? confirmTarget.kind === 'post'
                    ? '确认隐藏该违规留言？'
                    : '确认隐藏该违规回复？'
                  : confirmTarget.kind === 'post'
                    ? '确认恢复该留言展示？'
                    : '确认恢复该回复展示？'
              }}
            </h3>
            <button
              v-if="!moderating"
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              @click="confirmTarget = null"
            >
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="p-5 space-y-4">
            <p class="text-sm text-slate-600 leading-relaxed">
              {{
                confirmTarget.nextStatus === 'hidden'
                  ? '隐藏后该内容将立即从前台留言墙下架，普通嘉宾不可见，本次巡查操作将记入后台审计日志。'
                  : '恢复后该内容将重新在前台留言墙展示。'
              }}
            </p>
            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700 line-clamp-3 whitespace-pre-wrap">
              {{ confirmPreviewText }}
            </div>
            <div class="flex justify-end gap-2">
              <button
                type="button"
                :disabled="moderating"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                @click="confirmTarget = null"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="moderating"
                class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white text-sm font-semibold transition disabled:opacity-50 cursor-pointer"
                :class="
                  confirmTarget.nextStatus === 'hidden'
                    ? 'bg-[#C41010] hover:bg-[#9F0D0D]'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                "
                @click="executeModeration"
              >
                <Loader2 v-if="moderating" class="w-4 h-4 animate-spin" />
                {{
                  moderating
                    ? '处理中...'
                    : confirmTarget.nextStatus === 'hidden'
                      ? '确认隐藏'
                      : '确认恢复'
                }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
