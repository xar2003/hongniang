import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';
import type {
  PublicGuestCard,
  SquareListResponse,
  PublicCelebrationsResponse,
  SuccessStoryItem,
} from '@/types';
import { clientGet, clientPost, saveRefQrCode } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import type { SquareFiltersModel } from './SquareFilterBar.vue';

interface LikeToggleResponse {
  ok: true;
  liked: boolean;
  isMutual: boolean;
}

export interface SquareDisplaySection {
  key: 'featured' | 'regular' | 'guest-row';
  title: string;
  subtitle: string;
  isFeatured: boolean;
  showHeader: boolean;
  showDivider: boolean;
  items: PublicGuestCard[];
}

export function useSquareFeed(options: {
  onRequireLogin: (reason: string) => void;
  onSyncDetailLike: (guestCode: string, liked: boolean, isMutual: boolean) => void;
}) {
  const route = useRoute();
  const clientAuth = useClientAuthStore();

  const refFromQuery = ref('');
  const resolvedJoinUrl = computed(() =>
    refFromQuery.value ? `/f/${refFromQuery.value}` : clientAuth.joinFormUrl
  );
  const orgName = computed(() => clientAuth.bootstrap.orgName || '非诚勿扰婚恋');

  const filters = reactive<SquareFiltersModel>({
    tab: 'recommend',
    gender: '',
    keyword: '',
    city: '',
    education: '',
    ageMin: '',
    ageMax: '',
    verifiedOnly: false,
    featuredOnly: false,
    vipOnly: false,
  });

  const viewMode = ref<'list' | 'grid'>(
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'grid'
  );

  function setViewMode(mode: 'list' | 'grid') {
    viewMode.value = mode;
  }

  function toggleViewMode() {
    viewMode.value = viewMode.value === 'list' ? 'grid' : 'list';
  }

  const page = ref(1);
  const pageSize = 12;
  const total = ref(0);
  const featuredCount = ref(0);
  const guestPreviewLimited = ref(false);
  const serverGuestPreviewLimit = ref<number | undefined>(undefined);
  const guests = ref<PublicGuestCard[]>([]);
  const loading = ref(true);
  const loadError = ref('');

  const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1280);
  function handleWindowResize() {
    viewportWidth.value = window.innerWidth;
  }

  const firstRowCount = computed(() => {
    if (viewportWidth.value >= 1024) return 3;
    if (viewportWidth.value >= 640) return 2;
    return 1;
  });

  const guestPreviewLimit = computed(() => {
    const raw = serverGuestPreviewLimit.value ?? clientAuth.bootstrap.guestPreviewLimit;
    return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 3;
  });

  const featuredGuests = computed(() => guests.value.filter((g) => g.isFeatured));
  const regularGuests = computed(() => guests.value.filter((g) => !g.isFeatured));
  const visibleGuestRowItems = computed(() => {
    if (clientAuth.isLoggedIn) return guests.value;
    if (guestPreviewLimit.value <= 0) return [];
    return guests.value.slice(0, guestPreviewLimit.value);
  });
  const showGuestUnlockWall = computed(
    () =>
      !clientAuth.isLoggedIn &&
      (total.value > visibleGuestRowItems.value.length ||
        guestPreviewLimited.value ||
        guestPreviewLimit.value === 0)
  );
  const lockedRemainingCount = computed(() =>
    Math.max(0, total.value - visibleGuestRowItems.value.length)
  );
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));

  const hasAnyFilter = computed(
    () =>
      Boolean(filters.gender) ||
      Boolean(filters.keyword.trim()) ||
      Boolean(filters.city.trim()) ||
      Boolean(filters.education) ||
      (filters.ageMin !== '' && filters.ageMin !== null) ||
      (filters.ageMax !== '' && filters.ageMax !== null) ||
      filters.verifiedOnly ||
      filters.featuredOnly ||
      filters.vipOnly
  );

  const displaySections = computed<SquareDisplaySection[]>(() => {
    if (!clientAuth.isLoggedIn) {
      if (!visibleGuestRowItems.value.length) return [];
      const hasFeaturedInRow = visibleGuestRowItems.value.some((c) => c.isFeatured);
      return [
        {
          key: 'guest-row',
          title: hasFeaturedInRow ? '★ 红娘精选推荐' : '缘分嘉宾免费预览',
          subtitle:
            hasFeaturedInRow && featuredCount.value > 0
              ? `精选嘉宾优先置顶展示 · 游客可免费预览 ${guestPreviewLimit.value} 位`
              : `游客可免费预览 ${guestPreviewLimit.value} 位嘉宾，登录后解锁全部`,
          isFeatured: hasFeaturedInRow,
          showHeader: hasFeaturedInRow,
          showDivider: false,
          items: visibleGuestRowItems.value,
        },
      ];
    }

    const sections: SquareDisplaySection[] = [];
    if (featuredGuests.value.length > 0) {
      const totalFeatured = Math.max(featuredCount.value, featuredGuests.value.length);
      sections.push({
        key: 'featured',
        title: '★ 红娘精选推荐',
        subtitle: `${totalFeatured} 位精选嘉宾置顶展示，不限个数`,
        isFeatured: true,
        showHeader: true,
        showDivider: false,
        items: featuredGuests.value,
      });
    }
    if (regularGuests.value.length > 0) {
      sections.push({
        key: 'regular',
        title: '更多缘分嘉宾',
        subtitle: '',
        isFeatured: false,
        showHeader: featuredGuests.value.length > 0,
        showDivider: featuredGuests.value.length > 0,
        items: regularGuests.value,
      });
    }
    return sections;
  });

  const celebrations = ref<PublicCelebrationsResponse>({
    config: { enabled: false, limit: 10, mode: 'continuous', sortMode: 'auto_first' },
    items: [],
    totalVisible: 0,
  });
  const celebrationItems = computed<SuccessStoryItem[]>(() => celebrations.value.items || []);
  const showCelebrations = computed(
    () => Boolean(celebrations.value.config.enabled && celebrationItems.value.length > 0)
  );
  const unlockWallStories = computed(() => celebrationItems.value.slice(0, 2));

  const likingMap = reactive<Record<string, boolean>>({});
  const poppedHeartMap = reactive<Record<string, boolean>>({});
  const heartPopTimers = new Map<string, ReturnType<typeof setTimeout>>();

  function triggerHeartPop(guestCode: string) {
    const existing = heartPopTimers.get(guestCode);
    if (existing) clearTimeout(existing);
    poppedHeartMap[guestCode] = true;
    const timer = setTimeout(() => {
      poppedHeartMap[guestCode] = false;
      heartPopTimers.delete(guestCode);
    }, 420);
    heartPopTimers.set(guestCode, timer);
  }

  const mutualBanner = ref<{ guestCode: string; displayTitle: string } | null>(null);
  let mutualBannerTimer: ReturnType<typeof setTimeout> | null = null;

  function showMutualBanner(guest: PublicGuestCard) {
    mutualBanner.value = { guestCode: guest.guestCode, displayTitle: guest.displayTitle };
    if (mutualBannerTimer) clearTimeout(mutualBannerTimer);
    mutualBannerTimer = setTimeout(() => {
      mutualBanner.value = null;
    }, 12000);
  }

  function parseOptionalAge(val: string | number): number | undefined {
    if (val === '' || val === null || val === undefined) return undefined;
    const n = Number(val);
    if (!Number.isFinite(n)) return undefined;
    const rounded = Math.round(n);
    return rounded >= 18 && rounded <= 99 ? rounded : undefined;
  }

  async function fetchCelebrations() {
    try {
      const res = await clientGet<PublicCelebrationsResponse>('/api/client/celebrations');
      celebrations.value = {
        config: res.config || { enabled: false, limit: 10, mode: 'continuous', sortMode: 'auto_first' },
        items: Array.isArray(res.items) ? res.items : [],
        totalVisible: typeof res.totalVisible === 'number' ? res.totalVisible : 0,
      };
    } catch {
      // Gracefully hide celebration strip if unavailable
    }
  }

  async function fetchSquare(targetPage = 1) {
    page.value = clientAuth.isLoggedIn ? targetPage : 1;
    loading.value = true;
    loadError.value = '';
    try {
      const res = await clientGet<SquareListResponse>('/api/client/square', {
        page: page.value,
        pageSize,
        tab: filters.tab,
        gender: filters.gender || undefined,
        keyword: filters.keyword.trim() || undefined,
        city: filters.city.trim() || undefined,
        education: filters.education || undefined,
        ageMin: parseOptionalAge(filters.ageMin),
        ageMax: parseOptionalAge(filters.ageMax),
        verifiedOnly: filters.verifiedOnly ? 'true' : undefined,
        featuredOnly: filters.featuredOnly ? 'true' : undefined,
        vipOnly: filters.vipOnly ? 'true' : undefined,
      });
      guests.value = res.items || [];
      total.value = res.total || 0;
      featuredCount.value =
        typeof res.featuredCount === 'number'
          ? res.featuredCount
          : guests.value.filter((g) => g.isFeatured).length;
      guestPreviewLimited.value = Boolean(res.guestPreviewLimited);
      if (typeof res.guestPreviewLimit === 'number' && Number.isFinite(res.guestPreviewLimit)) {
        serverGuestPreviewLimit.value = Math.max(0, Math.floor(res.guestPreviewLimit));
      }
    } catch (err) {
      loadError.value = err instanceof ApiError ? err.message : '加载嘉宾列表失败，请稍后重试';
    } finally {
      loading.value = false;
    }
  }

  function selectTab(nextTab: 'recommend' | 'nearby') {
    if (filters.tab === nextTab) return;
    filters.tab = nextTab;
    void fetchSquare(1);
  }

  function selectGender(g: '' | 'male' | 'female') {
    if (filters.gender === g) return;
    filters.gender = g;
    void fetchSquare(1);
  }

  function toggleFeaturedOnly() {
    filters.featuredOnly = !filters.featuredOnly;
    void fetchSquare(1);
  }

  function toggleVipOnly() {
    filters.vipOnly = !filters.vipOnly;
    void fetchSquare(1);
  }

  function resetFilters() {
    filters.tab = 'recommend';
    filters.gender = '';
    filters.keyword = '';
    filters.city = '';
    filters.education = '';
    filters.ageMin = '';
    filters.ageMax = '';
    filters.verifiedOnly = false;
    filters.featuredOnly = false;
    filters.vipOnly = false;
    void fetchSquare(1);
  }

  function goPage(nextPage: number) {
    if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
    void fetchSquare(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleToggleLike(card: PublicGuestCard) {
    if (!clientAuth.isLoggedIn) {
      options.onRequireLogin(
        `登录后即可对「${card.displayTitle}」表达心动，若双向心动将第一时间通知专属红娘！`
      );
      return;
    }
    if (likingMap[card.guestCode]) return;

    likingMap[card.guestCode] = true;
    try {
      const res = await clientPost<LikeToggleResponse>(
        `/api/client/likes/${encodeURIComponent(card.guestCode)}`
      );
      const item = guests.value.find((g) => g.guestCode === card.guestCode);
      if (item) {
        item.likedByMe = res.liked;
        item.isMutual = res.isMutual;
      }
      options.onSyncDetailLike(card.guestCode, res.liked, res.isMutual);
      if (res.liked) triggerHeartPop(card.guestCode);
      if (res.liked && res.isMutual) showMutualBanner(card);
      void clientAuth.fetchMe(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clientAuth.logout();
        options.onRequireLogin('登录状态已失效，请重新登录后继续操作');
      }
    } finally {
      likingMap[card.guestCode] = false;
    }
  }

  onMounted(async () => {
    viewportWidth.value = window.innerWidth;
    window.addEventListener('resize', handleWindowResize);

    const rawRef = route.query.ref;
    const code = Array.isArray(rawRef) ? rawRef[0] || '' : typeof rawRef === 'string' ? rawRef : '';
    if (code.trim()) {
      refFromQuery.value = code.trim();
      saveRefQrCode(code.trim());
    }

    await Promise.all([clientAuth.loadBootstrap(), clientAuth.fetchMe(), fetchCelebrations()]);
    document.title = `${orgName.value} · 实名核验缘分交友圈`;

    if (clientAuth.isLoggedIn && clientAuth.profile) {
      filters.gender = clientAuth.profile.gender === 'male' ? 'female' : 'male';
    }
    await fetchSquare(1);
  });

  onUnmounted(() => {
    window.removeEventListener('resize', handleWindowResize);
    if (mutualBannerTimer) clearTimeout(mutualBannerTimer);
    for (const timer of heartPopTimers.values()) clearTimeout(timer);
    heartPopTimers.clear();
  });

  return {
    orgName,
    resolvedJoinUrl,
    filters,
    viewMode,
    page,
    total,
    featuredCount,
    guests,
    loading,
    loadError,
    firstRowCount,
    guestPreviewLimit,
    visibleGuestRowItems,
    showGuestUnlockWall,
    lockedRemainingCount,
    totalPages,
    hasAnyFilter,
    displaySections,
    celebrations,
    celebrationItems,
    showCelebrations,
    unlockWallStories,
    likingMap,
    poppedHeartMap,
    mutualBanner,
    fetchSquare,
    selectTab,
    selectGender,
    toggleFeaturedOnly,
    toggleVipOnly,
    setViewMode,
    toggleViewMode,
    resetFilters,
    goPage,
    handleToggleLike,
  };
}
