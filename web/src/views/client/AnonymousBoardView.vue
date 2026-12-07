<script setup lang="ts">
import { ref } from 'vue';
import { useRouter, useRoute, RouterLink } from 'vue-router';
import {
  MessageSquareHeart,
  PenLine,
  User,
  Sparkles,
  AlertCircle,
  Loader2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  X,
  Bell,
} from 'lucide-vue-next';
import IcpFooter from '@/components/IcpFooter.vue';
import ClientBottomNav from '@/components/ClientBottomNav.vue';
import DesktopAmbientStream from '@/features/ambient/DesktopAmbientStream.vue';
import BoardPostCard from '@/features/board/BoardPostCard.vue';
import BoardComposerModal from '@/features/board/BoardComposerModal.vue';
import BoardMatchModal from '@/features/board/BoardMatchModal.vue';
import BoardEligibilityModal from '@/features/board/BoardEligibilityModal.vue';
import ReportSafetyModal from '@/features/square/ReportSafetyModal.vue';
import { useBoardFeed } from '@/features/board/useBoardFeed';
import {
  BOARD_CATEGORY_LABELS,
  type BoardEligibilityState,
  type BoardPostCategory,
  type BoardPostItem,
} from '@/types';
import { useClientAuthStore } from '@/stores/clientAuth';
import { useToast } from '@/composables/useToast';

const router = useRouter();
const route = useRoute();
const clientAuth = useClientAuthStore();
const { toastMsg, showToast, clearToast } = useToast(4500);

const desktopNavItems = [
  { to: '/', label: '缘分广场' },
  { to: '/board', label: '匿名留言墙' },
] as const;

const categoryTabs: Array<{ key: '' | BoardPostCategory; label: string }> = [
  { key: '', label: '全部话题' },
  { key: 'treehole', label: BOARD_CATEGORY_LABELS.treehole },
  { key: 'confession', label: BOARD_CATEGORY_LABELS.confession },
  { key: 'topic', label: BOARD_CATEGORY_LABELS.topic },
  { key: 'qa', label: BOARD_CATEGORY_LABELS.qa },
];

const composerOpen = ref(false);
const eligibilityModalOpen = ref(false);
const activeEligibility = ref<BoardEligibilityState | null>(null);
const matchModalOpen = ref(false);
const matchTargetPost = ref<BoardPostItem | null>(null);
const reportModalOpen = ref(false);
const reportTargetPost = ref<BoardPostItem | null>(null);

const {
  orgName,
  unreadReplyCount,
  unreadConfessionCount,
  boardUnreadTotal,
  activeCategory,
  onlyUnread,
  onlyMentioned,
  page,
  totalPages,
  remainingPostsToday,
  dailyPostLimit,
  vipPostReplyCapacity,
  boardEligibility,
  posts,
  loading,
  loadError,
  highlightedPostId,
  autoExpandedPostId,
  likingMap,
  deletingMap,
  deleteConfirmPost,
  fetchBoard,
  selectCategory,
  viewUnreadReplies,
  exitUnreadFilter,
  viewMentionedConfessions,
  exitMentionedFilter,
  goPage,
  checkCanOpenComposer,
  handlePostCreated,
  handleReplyCountsChanged,
  handleToggleLike,
  confirmDeletePost,
} = useBoardFeed({
  onToast: (msg, variant) => showToast(msg, variant),
  onShowEligibility: (elig) => showEligibilityModal(elig),
});

function showEligibilityModal(elig?: BoardEligibilityState | null) {
  activeEligibility.value =
    elig ?? boardEligibility.value ?? clientAuth.profile?.boardEligibility ?? null;
  eligibilityModalOpen.value = true;
}

function openComposer() {
  if (checkCanOpenComposer()) {
    composerOpen.value = true;
  }
}

function handleOpenMatch(post: BoardPostItem) {
  matchTargetPost.value = post;
  matchModalOpen.value = true;
}

function handleReportPost(post: BoardPostItem) {
  reportTargetPost.value = post;
  reportModalOpen.value = true;
}
</script>

<template>
  <div class="min-h-screen bg-[#fbf8f5] text-stone-800 flex flex-col relative">
    <!-- Desktop Bottom-Layer Ambient Floating Stream (z-0, hidden on mobile) -->
    <DesktopAmbientStream />

    <!-- Top Sticky Header (Pure C-End Experience, Zero Staff Links) -->
    <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/80 shadow-[0_1px_12px_rgba(196,16,16,0.04)]">
      <div class="max-w-4xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-3">
        <RouterLink to="/" class="flex items-center gap-2.5 min-w-0 group">
          <img
            src="/logo.png"
            :alt="orgName"
            class="w-10 h-10 rounded-xl object-cover shadow-xs ring-1 ring-[#e8cc92]/90 bg-[#c41010] shrink-0"
          />
          <div class="min-w-0">
            <div class="font-bold text-stone-900 text-base leading-tight truncate group-hover:text-[#c41010] transition">
              缘分树洞
            </div>
            <div class="text-[11px] text-[#9a6b1f] font-medium truncate">
              {{ orgName }} · 匿名留言墙
            </div>
          </div>
        </RouterLink>

        <!-- Desktop Nav Links with Unread Badge -->
        <nav aria-label="主导航" class="hidden md:flex items-center gap-1">
          <RouterLink
            v-for="item in desktopNavItems"
            :key="item.to"
            :to="item.to"
            class="relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
            :class="
              route.path === item.to
                ? 'bg-[#fef2f2] text-[#c41010]'
                : 'text-stone-600 hover:text-[#c41010] hover:bg-stone-50'
            "
          >
            <span>{{ item.label }}</span>
            <span
              v-if="item.to === '/board' && clientAuth.isLoggedIn && boardUnreadTotal > 0"
              class="px-1.5 py-0.5 rounded-full bg-[#c41010] text-white text-[10px] font-bold leading-none tabular-nums"
            >
              {{ boardUnreadTotal > 99 ? '99+' : boardUnreadTotal }}
            </span>
          </RouterLink>
        </nav>

        <!-- Right CTA -->
        <div class="flex items-center gap-2 shrink-0">
          <RouterLink
            v-if="clientAuth.isLoggedIn && clientAuth.profile"
            to="/client/me"
            class="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full bg-[#fef2f2] hover:bg-[#fee2e2]/80 border border-[#fecaca]/90 text-[#9f0d0d] text-xs sm:text-sm font-semibold transition"
          >
            <User class="w-4 h-4 text-[#c41010]" />
            <span class="hidden sm:inline">我的</span>
            <span class="font-mono text-[11px]">{{ clientAuth.profile.guestCode }}</span>
          </RouterLink>
          <RouterLink
            v-else
            :to="{ path: '/client/login', query: { redirect: '/board' } }"
            class="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-[#c41010] hover:bg-[#9f0d0d] text-white text-xs sm:text-sm font-semibold shadow-xs transition whitespace-nowrap"
          >
            <Sparkles class="w-3.5 h-3.5 text-[#f0d7a3]" />
            <span>登录 / 注册</span>
          </RouterLink>
        </div>
      </div>
    </header>

    <main class="relative z-10 flex-1 max-w-4xl w-full mx-auto px-3.5 sm:px-6 pt-3 sm:pt-4 pb-4 space-y-3">
      <!-- Action Toast -->
      <div
        v-if="toastMsg"
        class="rounded-2xl bg-emerald-50/95 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-800 flex items-start justify-between gap-3 shadow-xs"
      >
        <div class="flex items-start gap-2">
          <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span class="leading-relaxed font-medium">{{ toastMsg }}</span>
        </div>
        <button
          type="button"
          aria-label="关闭提示"
          class="p-1 rounded-lg text-emerald-600 hover:bg-emerald-100 shrink-0"
          @click="clearToast"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Minimalist Category Filter Pills -->
      <div
        role="tablist"
        aria-label="留言分类筛选"
        class="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5"
      >
        <button
          v-for="tab in categoryTabs"
          :key="tab.key || 'all'"
          type="button"
          role="tab"
          :aria-selected="!onlyUnread && !onlyMentioned && activeCategory === tab.key"
          class="shrink-0 whitespace-nowrap px-3.5 min-h-[38px] rounded-full border text-xs sm:text-sm font-semibold transition active:scale-[0.97]"
          :class="
            !onlyUnread && !onlyMentioned && activeCategory === tab.key
              ? 'bg-[#c41010] border-[#c41010] text-white shadow-xs'
              : 'bg-white/95 border-stone-200/80 text-stone-600 hover:border-[#e8cc92] hover:text-[#9a6b1f]'
          "
          @click="selectCategory(tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>

      <!-- Unread Confession Mention Slim Warm-Rose Banner -->
      <button
        v-if="clientAuth.isLoggedIn && unreadConfessionCount > 0 && !onlyMentioned"
        type="button"
        class="w-full rounded-2xl bg-gradient-to-r from-[#fff5f6] via-[#fdf8ee] to-[#fef2f2] border border-[#fecaca] px-4 py-2.5 flex items-center justify-between gap-2 text-left shadow-xs hover:border-[#c41010]/60 transition active:scale-[0.99]"
        @click="viewMentionedConfessions"
      >
        <span class="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#9f0d0d]">
          <span aria-hidden="true">💌</span>
          <span>
            收到 <strong class="text-[#c41010] tabular-nums">{{ unreadConfessionCount }}</strong> 条给你的匿名喊话 · 点击拆封查看
          </span>
        </span>
        <ChevronRight class="w-4 h-4 text-[#c41010] shrink-0" />
      </button>

      <!-- Active Mention-Only Filter Indicator -->
      <div
        v-if="onlyMentioned"
        class="rounded-2xl bg-gradient-to-r from-[#fdf8ee] via-[#fff5f6] to-[#fef2f2] border border-[#e8cc92] px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm text-[#7a5215]"
      >
        <span class="font-semibold">💌 当前正在查看：喊话给我的留言</span>
        <button
          type="button"
          class="px-3 py-1 rounded-full bg-white border border-[#e8cc92] text-[#c41010] text-xs font-bold hover:bg-[#fef2f2] transition shrink-0"
          @click="exitMentionedFilter"
        >
          返回全部留言
        </button>
      </div>

      <!-- Unread Reply Slim Warm-Gold Banner -->
      <button
        v-if="clientAuth.isLoggedIn && unreadReplyCount > 0 && !onlyUnread"
        type="button"
        class="w-full rounded-2xl bg-gradient-to-r from-[#fdf8ee] via-[#fffaf0] to-[#fef2f2] border border-[#e8cc92] px-4 py-2.5 flex items-center justify-between gap-2 text-left shadow-xs hover:border-[#c8923b] transition active:scale-[0.99]"
        @click="viewUnreadReplies"
      >
        <span class="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#7a5215]">
          <Bell class="w-4 h-4 text-[#c41010] shrink-0" />
          <span>
            🔔 你的留言收到 <strong class="text-[#c41010] tabular-nums">{{ unreadReplyCount }}</strong> 条新回复 · 点击查看
          </span>
        </span>
        <ChevronRight class="w-4 h-4 text-[#9a6b1f] shrink-0" />
      </button>

      <!-- Active Unread-Only Filter Indicator -->
      <div
        v-if="onlyUnread"
        class="rounded-2xl bg-[#fdf8ee]/95 border border-[#e8cc92] px-4 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm text-[#7a5215]"
      >
        <span class="font-semibold">🔔 当前仅查看收到新回复的留言</span>
        <button
          type="button"
          class="px-3 py-1 rounded-full bg-white border border-[#e8cc92] text-[#c41010] text-xs font-bold hover:bg-[#fef2f2] transition shrink-0"
          @click="exitUnreadFilter"
        >
          返回全部留言
        </button>
      </div>

      <!-- Loading Skeletons -->
      <div v-if="loading" class="space-y-3">
        <div
          v-for="idx in 4"
          :key="`sk-board-${idx}`"
          class="rounded-2xl bg-white/95 border border-stone-200/70 p-4 space-y-3 animate-pulse"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="h-4 w-32 bg-stone-200/80 rounded-md" />
            <div class="h-3.5 w-16 bg-stone-100 rounded-md" />
          </div>
          <div class="space-y-1.5">
            <div class="h-3.5 w-full bg-stone-100 rounded-md" />
            <div class="h-3.5 w-3/4 bg-stone-100 rounded-md" />
          </div>
          <div class="flex gap-2 pt-1">
            <div class="h-8 w-20 bg-stone-100 rounded-xl" />
            <div class="h-8 w-28 bg-[#fdf8ee] rounded-xl" />
          </div>
        </div>
      </div>

      <!-- Error State -->
      <div
        v-else-if="loadError"
        class="bg-white/95 rounded-2xl border border-[#fecaca] p-8 text-center space-y-3 shadow-xs"
      >
        <AlertCircle class="w-8 h-8 text-[#c41010] mx-auto" />
        <p class="text-sm font-semibold text-stone-800">{{ loadError }}</p>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
          @click="fetchBoard(page)"
        >
          重新加载
        </button>
      </div>

      <!-- Empty State -->
      <div
        v-else-if="posts.length === 0"
        class="bg-white/95 rounded-2xl border border-stone-200/70 p-10 text-center space-y-3 shadow-xs"
      >
        <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] flex items-center justify-center mx-auto">
          <MessageSquareHeart class="w-7 h-7" />
        </div>
        <h2 class="text-base font-bold text-stone-900">
          {{
            onlyMentioned
              ? '暂无喊话给你的留言'
              : onlyUnread
                ? '暂无未读新回复'
                : '这个板块还没有留言'
          }}
        </h2>
        <p class="text-xs sm:text-sm text-stone-500">
          {{
            onlyMentioned
              ? '还没有嘉宾在匿名喊话中 @你的嘉宾编号，返回全部留言逛逛吧！'
              : onlyUnread
                ? '所有回复都已查看完毕，返回全部留言逛逛吧！'
                : '点击右下角红色铅笔，成为第一个分享心声的人！'
          }}
        </p>
        <button
          v-if="onlyMentioned"
          type="button"
          class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
          @click="exitMentionedFilter"
        >
          返回全部留言
        </button>
        <button
          v-else-if="onlyUnread"
          type="button"
          class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
          @click="exitUnreadFilter"
        >
          返回全部留言
        </button>
        <button
          v-else
          type="button"
          class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
          @click="openComposer"
        >
          <PenLine class="w-4 h-4" />
          <span>写第一条匿名留言</span>
        </button>
      </div>

      <!-- Feed List -->
      <div v-else class="space-y-3">
        <BoardPostCard
          v-for="post in posts"
          :key="post.id"
          :post="post"
          :liking="Boolean(likingMap[post.id])"
          :deleting="Boolean(deletingMap[post.id])"
          :is-logged-in="clientAuth.isLoggedIn"
          :initial-expanded="autoExpandedPostId === post.id"
          :highlighted="highlightedPostId === post.id"
          :board-eligibility="boardEligibility"
          :vip-post-reply-capacity="vipPostReplyCapacity"
          @toggle-like="handleToggleLike"
          @open-match="handleOpenMatch"
          @delete-post="deleteConfirmPost = $event"
          @report-post="handleReportPost"
          @reply-counts-changed="handleReplyCountsChanged"
          @require-login="router.push({ path: '/client/login', query: { redirect: '/board' } })"
          @require-eligibility="showEligibilityModal"
        />
      </div>

      <!-- Pagination -->
      <nav
        v-if="!loading && !loadError && totalPages > 1"
        aria-label="留言墙分页"
        class="flex items-center justify-center gap-3 pt-2 pb-2"
      >
        <button
          type="button"
          :disabled="page <= 1"
          class="inline-flex items-center gap-1 px-4 min-h-[44px] rounded-xl border border-stone-200 bg-white/95 hover:bg-stone-50 text-sm font-medium text-stone-700 disabled:opacity-40 transition"
          @click="goPage(page - 1)"
        >
          <ChevronLeft class="w-4 h-4" />
          上一页
        </button>
        <span class="text-sm font-medium text-stone-600 px-2">
          第 <strong class="text-stone-900">{{ page }}</strong> / {{ totalPages }} 页
        </span>
        <button
          type="button"
          :disabled="page >= totalPages"
          class="inline-flex items-center gap-1 px-4 min-h-[44px] rounded-xl border border-stone-200 bg-white/95 hover:bg-stone-50 text-sm font-medium text-stone-700 disabled:opacity-40 transition"
          @click="goPage(page + 1)"
        >
          下一页
          <ChevronRight class="w-4 h-4" />
        </button>
      </nav>
    </main>

    <!-- Floating Red Pencil FAB -->
    <button
      type="button"
      aria-label="发布匿名留言"
      title="发一条匿名留言"
      class="fixed bottom-20 sm:bottom-8 right-4 sm:right-8 z-30 w-14 h-14 rounded-2xl bg-[#c41010] hover:bg-[#9f0d0d] text-white shadow-[0_10px_28px_rgba(196,16,16,0.38)] hover-lift active:scale-95 flex items-center justify-center"
      @click="openComposer"
    >
      <PenLine class="w-6 h-6" />
    </button>

    <!-- Footer -->
    <footer class="relative z-10 mt-auto border-t border-stone-200/80 bg-white/85 px-4 pt-5 pb-28 sm:pb-10 text-center">
      <IcpFooter :org-name="orgName" compact />
    </footer>

    <!-- Mobile 4-Tab Bottom Navigation -->
    <ClientBottomNav active-tab="board" />

    <!-- Compose Modal -->
    <BoardComposerModal
      :open="composerOpen"
      :remaining-posts-today="remainingPostsToday"
      :daily-post-limit="dailyPostLimit"
      :board-eligibility="boardEligibility"
      @close="composerOpen = false"
      @created="
        composerOpen = false;
        handlePostCreated($event);
      "
      @auth-expired="
        composerOpen = false;
        router.push({ path: '/client/login', query: { redirect: '/board' } });
      "
      @eligibility-blocked="
        composerOpen = false;
        showEligibilityModal($event);
      "
    />

    <!-- Real-Name Verification Gate / Ban Guidance Modal -->
    <BoardEligibilityModal
      :open="eligibilityModalOpen"
      :eligibility="activeEligibility"
      :owner-matchmaker-name="clientAuth.profile?.ownerMatchmakerName"
      :owner-matchmaker-wechat="clientAuth.profile?.ownerMatchmakerWechat"
      @close="eligibilityModalOpen = false"
      @copied="showToast($event, 'success')"
    />

    <!-- Private Match Request Modal -->
    <BoardMatchModal
      :open="matchModalOpen"
      :post="matchTargetPost"
      @close="matchModalOpen = false"
      @submitted="showToast($event, 'success')"
    />

    <!-- Content Report Safety Modal -->
    <ReportSafetyModal
      :open="reportModalOpen"
      target-type="board_post"
      :target-board-post-id="reportTargetPost?.id"
      :target-label="reportTargetPost ? `${reportTargetPost.authorLabel} 的树洞留言` : ''"
      @close="reportModalOpen = false"
      @reported="
        reportModalOpen = false;
        showToast($event, 'success');
      "
    />

    <!-- Delete Confirmation Bottom Sheet -->
    <Teleport to="body">
      <div
        v-if="deleteConfirmPost"
        class="fixed inset-0 z-[60] bg-stone-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="deleteConfirmPost = null"
      >
        <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-sm p-5 pb-safe space-y-4 shadow-2xl">
          <div class="sm:hidden flex justify-center -mt-1" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-200" />
          </div>
          <div class="space-y-1.5 text-center">
            <h3 class="text-base font-bold text-stone-900">确认删除这条留言？</h3>
            <p class="text-xs sm:text-sm text-stone-500">
              删除后该留言将立即从树洞墙下架，无法恢复。
            </p>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              class="min-h-[44px] rounded-xl border border-stone-200 text-stone-600 text-sm font-semibold hover:bg-stone-50 transition"
              @click="deleteConfirmPost = null"
            >
              再想想
            </button>
            <button
              type="button"
              :disabled="Boolean(deletingMap[deleteConfirmPost.id])"
              class="min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
              @click="confirmDeletePost"
            >
              <Loader2 v-if="deletingMap[deleteConfirmPost.id]" class="w-4 h-4 animate-spin" />
              <span>确认删除</span>
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
