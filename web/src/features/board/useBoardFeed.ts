import { ref, reactive, computed, watch, nextTick, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import type {
  BoardEligibilityState,
  BoardListResponse,
  BoardPostCategory,
  BoardPostItem,
} from '@/types';
import { clientGet, clientPost, clientRequest } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

interface BoardLikeResponse {
  ok: true;
  liked: boolean;
  likeCount: number;
}

export function useBoardFeed(options: {
  onToast: (message: string, variant?: 'success' | 'error' | 'info') => void;
  onShowEligibility: (eligibility?: BoardEligibilityState | null) => void;
}) {
  const router = useRouter();
  const route = useRoute();
  const clientAuth = useClientAuthStore();

  const orgName = computed(() => clientAuth.bootstrap.orgName || '非诚勿扰婚恋');
  const unreadReplyCount = computed(() =>
    Math.max(0, Number(clientAuth.stats.unreadBoardReplyCount ?? 0))
  );
  const unreadConfessionCount = computed(() =>
    Math.max(0, Number(clientAuth.stats.unreadConfessionCount ?? 0))
  );
  const boardUnreadTotal = computed(() => unreadReplyCount.value + unreadConfessionCount.value);

  const activeCategory = ref<'' | BoardPostCategory>('');
  const onlyUnread = ref(false);
  const onlyMentioned = ref(false);
  const page = ref(1);
  const pageSize = 15;
  const total = ref(0);
  const remainingPostsToday = ref<number | undefined>(undefined);
  const dailyPostLimit = ref<number | undefined>(undefined);
  const vipPostReplyCapacity = ref<number | undefined>(undefined);
  const boardEligibility = ref<BoardEligibilityState | null>(null);
  const posts = ref<BoardPostItem[]>([]);
  const loading = ref(true);
  const loadError = ref('');

  const highlightedPostId = ref<number | null>(null);
  const autoExpandedPostId = ref<number | null>(null);

  const likingMap = reactive<Record<number, boolean>>({});
  const deletingMap = reactive<Record<number, boolean>>({});
  const deleteConfirmPost = ref<BoardPostItem | null>(null);

  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

  function parseHighlightId(): number | null {
    const raw = route.query.highlight;
    const str = Array.isArray(raw) ? raw[0] : raw;
    const num = Number(str);
    return Number.isInteger(num) && num > 0 ? num : null;
  }

  function isOnlyMentionedQuery(): boolean {
    const raw = route.query.onlyMentioned;
    const str = Array.isArray(raw) ? raw[0] : raw;
    return str === '1' || str === 'true';
  }

  async function markMentionsRead() {
    if (!clientAuth.isLoggedIn) return;
    clientAuth.setUnreadConfessionCount(0);
    try {
      await clientPost<{ ok: true }>('/api/client/board/mentions/read');
    } catch {
      // Gracefully ignore mark-read errors
    }
  }

  async function scrollToHighlightedPost(postId: number) {
    await nextTick();
    const el = document.getElementById(`board-post-${postId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  async function ensureHighlightedPostVisible(hlId: number) {
    if (!posts.value.some((p) => p.id === hlId)) {
      try {
        const singleRes = await clientGet<BoardListResponse>('/api/client/board', {
          postId: hlId,
          pageSize: 1,
        });
        const target = singleRes.items?.[0];
        if (target && !posts.value.some((p) => p.id === target.id)) {
          posts.value = [target, ...posts.value];
        }
      } catch {
        // Ignore if post no longer exists
      }
    }
    if (posts.value.some((p) => p.id === hlId)) {
      highlightedPostId.value = hlId;
      autoExpandedPostId.value = hlId;
      void scrollToHighlightedPost(hlId);
    }
  }

  async function fetchBoard(targetPage = 1) {
    page.value = targetPage;
    loading.value = true;
    loadError.value = '';
    try {
      const res = await clientGet<BoardListResponse>('/api/client/board', {
        category: !onlyUnread.value && !onlyMentioned.value ? activeCategory.value || undefined : undefined,
        onlyUnread: onlyUnread.value ? '1' : undefined,
        onlyMentioned: onlyMentioned.value ? '1' : undefined,
        page: page.value,
        pageSize,
      });
      posts.value = Array.isArray(res.items) ? res.items : [];
      total.value = typeof res.total === 'number' ? res.total : posts.value.length;
      if (typeof res.remainingPostsToday === 'number') {
        remainingPostsToday.value = res.remainingPostsToday;
      }
      if (typeof res.dailyPostLimit === 'number') {
        dailyPostLimit.value = res.dailyPostLimit;
      }
      if (typeof res.vipPostReplyCapacity === 'number') {
        vipPostReplyCapacity.value = res.vipPostReplyCapacity;
      }
      if (typeof res.unreadBoardReplyCount === 'number') {
        clientAuth.setUnreadBoardReplyCount(res.unreadBoardReplyCount);
      }
      if (!onlyMentioned.value && typeof res.unreadConfessionCount === 'number') {
        clientAuth.setUnreadConfessionCount(res.unreadConfessionCount);
      }
      if (res.boardEligibility) {
        boardEligibility.value = res.boardEligibility;
      }

      if (onlyUnread.value && posts.value.length > 0) {
        autoExpandedPostId.value = posts.value[0].id;
      }

      const hlId = parseHighlightId();
      if (hlId && !onlyUnread.value && !onlyMentioned.value && page.value === 1) {
        await ensureHighlightedPostVisible(hlId);
      }
    } catch (err) {
      loadError.value = err instanceof ApiError ? err.message : '加载缘分树洞失败，请稍后重试';
    } finally {
      loading.value = false;
    }
  }

  function clearMentionQueryParam() {
    if (route.query.onlyMentioned !== undefined) {
      const nextQuery = { ...route.query };
      delete nextQuery.onlyMentioned;
      void router.replace({ path: '/board', query: nextQuery });
    }
  }

  function selectCategory(cat: '' | BoardPostCategory) {
    if (!onlyUnread.value && !onlyMentioned.value && activeCategory.value === cat) return;
    onlyUnread.value = false;
    onlyMentioned.value = false;
    activeCategory.value = cat;
    clearMentionQueryParam();
    void fetchBoard(1);
  }

  function viewUnreadReplies() {
    onlyUnread.value = true;
    onlyMentioned.value = false;
    activeCategory.value = '';
    clearMentionQueryParam();
    void fetchBoard(1);
  }

  function exitUnreadFilter() {
    onlyUnread.value = false;
    autoExpandedPostId.value = null;
    void fetchBoard(1);
  }

  function viewMentionedConfessions() {
    onlyMentioned.value = true;
    onlyUnread.value = false;
    activeCategory.value = '';
    void markMentionsRead();
    void fetchBoard(1);
  }

  function exitMentionedFilter() {
    onlyMentioned.value = false;
    clearMentionQueryParam();
    void fetchBoard(1);
  }

  function goPage(nextPage: number) {
    if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
    void fetchBoard(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function checkCanOpenComposer(): boolean {
    if (!clientAuth.isLoggedIn) {
      void router.push({ path: '/client/login', query: { redirect: '/board' } });
      return false;
    }
    const elig = boardEligibility.value ?? clientAuth.profile?.boardEligibility ?? null;
    if (elig && !elig.canPost) {
      options.onShowEligibility(elig);
      return false;
    }
    return true;
  }

  function handlePostCreated(payload: {
    post?: BoardPostItem;
    remainingPostsToday?: number;
    dailyPostLimit?: number;
  }) {
    if (typeof payload.remainingPostsToday === 'number') {
      remainingPostsToday.value = payload.remainingPostsToday;
    }
    if (typeof payload.dailyPostLimit === 'number') {
      dailyPostLimit.value = payload.dailyPostLimit;
    }
    onlyUnread.value = false;
    onlyMentioned.value = false;
    clearMentionQueryParam();
    options.onToast('留言发布成功，愿你的真诚收获同频共鸣！', 'success');
    void fetchBoard(1);
  }

  function handleReplyCountsChanged(payload: {
    postId: number;
    replyCount: number;
    unreadReplyCount: number;
  }) {
    const target = posts.value.find((p) => p.id === payload.postId);
    if (target) {
      target.replyCount = payload.replyCount;
      target.unreadReplyCount = payload.unreadReplyCount;
    }
  }

  async function handleToggleLike(post: BoardPostItem) {
    if (!clientAuth.isLoggedIn) {
      void router.push({ path: '/client/login', query: { redirect: '/board' } });
      return;
    }
    if (likingMap[post.id]) return;
    likingMap[post.id] = true;
    try {
      const res = await clientPost<BoardLikeResponse>(`/api/client/board/${post.id}/like`);
      const target = posts.value.find((p) => p.id === post.id);
      if (target) {
        target.likedByMe = res.liked;
        target.likeCount = res.likeCount;
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clientAuth.logout();
        void router.push({ path: '/client/login', query: { redirect: '/board' } });
      } else {
        options.onToast(err instanceof ApiError ? err.message : '操作失败，请稍后重试', 'error');
      }
    } finally {
      likingMap[post.id] = false;
    }
  }

  async function confirmDeletePost() {
    const target = deleteConfirmPost.value;
    if (!target || deletingMap[target.id]) return;
    deletingMap[target.id] = true;
    try {
      await clientRequest<{ ok: true }>(`/api/client/board/${target.id}`, {
        method: 'DELETE',
      });
      posts.value = posts.value.filter((p) => p.id !== target.id);
      total.value = Math.max(0, total.value - 1);
      deleteConfirmPost.value = null;
      options.onToast('已删除该条留言', 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clientAuth.logout();
        deleteConfirmPost.value = null;
        void router.push({ path: '/client/login', query: { redirect: '/board' } });
      } else {
        options.onToast(err instanceof ApiError ? err.message : '删除失败，请稍后重试', 'error');
      }
    } finally {
      deletingMap[target.id] = false;
    }
  }

  watch(
    () => route.query.highlight,
    () => {
      const hlId = parseHighlightId();
      if (hlId) {
        onlyUnread.value = false;
        onlyMentioned.value = false;
        void ensureHighlightedPostVisible(hlId);
      }
    }
  );

  watch(
    () => route.query.onlyMentioned,
    () => {
      if (isOnlyMentionedQuery() && !onlyMentioned.value) {
        viewMentionedConfessions();
      }
    }
  );

  onMounted(async () => {
    await Promise.all([clientAuth.loadBootstrap(), clientAuth.fetchMe()]);
    document.title = `缘分树洞与留言墙 - ${orgName.value}`;
    if (clientAuth.profile?.boardEligibility) {
      boardEligibility.value = clientAuth.profile.boardEligibility;
    }
    if (isOnlyMentionedQuery()) {
      onlyMentioned.value = true;
      void markMentionsRead();
    }
    await fetchBoard(1);
  });

  return {
    orgName,
    unreadReplyCount,
    unreadConfessionCount,
    boardUnreadTotal,
    activeCategory,
    onlyUnread,
    onlyMentioned,
    page,
    total,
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
  };
}
