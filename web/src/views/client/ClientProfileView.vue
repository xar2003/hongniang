<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter, RouterLink } from 'vue-router';
import {
  ArrowLeft,
  Settings,
  Loader2,
  CheckCircle2,
  X,
} from 'lucide-vue-next';
import IcpFooter from '@/components/IcpFooter.vue';
import ClientBottomNav from '@/components/ClientBottomNav.vue';
import LegalPolicyModal from '@/components/LegalPolicyModal.vue';
import ClientQuickHub, {
  type HubToolKey,
} from '@/features/clientProfile/ClientQuickHub.vue';
import ClientSettingsDrawer, {
  type ClientSettingAction,
} from '@/features/clientProfile/ClientSettingsDrawer.vue';
import ClientSoulModal from '@/features/clientProfile/ClientSoulModal.vue';
import ClientValuesModal from '@/features/clientProfile/ClientValuesModal.vue';
import ClientMyBoardPostsModal from '@/features/clientProfile/ClientMyBoardPostsModal.vue';
import ClientBlockedModal from '@/features/clientProfile/ClientBlockedModal.vue';
import ClientPasswordModal from '@/features/clientProfile/ClientPasswordModal.vue';
import ClientLikesSection, {
  type LikesSubTabKey,
} from '@/features/clientProfile/ClientLikesSection.vue';
import ClientMatchProgressCard from '@/features/clientProfile/ClientMatchProgressCard.vue';
import ClientProfileRequestModal from '@/features/clientProfile/ClientProfileRequestModal.vue';
import ClientPauseConfirmModal from '@/features/clientProfile/ClientPauseConfirmModal.vue';
import SquareMatchApplyModal from '@/features/square/SquareMatchApplyModal.vue';
import BoardEligibilityModal from '@/features/board/BoardEligibilityModal.vue';
import ConfessionMentionBanner from '@/features/board/ConfessionMentionBanner.vue';
import type { ClientProfileTabKey } from '@/features/clientProfile/ClientStatusBanner.vue';
import type {
  PublicGuestCard,
  ClientMatchRequestItem,
  ProfileChangeRequestItem,
  ClientLikesResponse,
  BlurredLikedMePreview,
  ProfileViewsResponse,
  BoardEligibilityState,
} from '@/types';
import { clientGet, clientPost, getClientToken } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import { useToast } from '@/composables/useToast';
import { useAuthPhotoCache } from '@/composables/useAuthPhotoCache';

type RawLikesResponse = ClientLikesResponse & {
  mutualMatches?: PublicGuestCard[];
};

interface MatchRequestsResponse {
  items: ClientMatchRequestItem[];
}

interface ProfileRequestsResponse {
  items: ProfileChangeRequestItem[];
}

interface LikeToggleResponse {
  ok: true;
  liked: boolean;
  isMutual: boolean;
}

const route = useRoute();
const router = useRouter();
const clientAuth = useClientAuthStore();
const { toastMsg, showToast, clearToast } = useToast(5000);
const { photoUrls: historyPhotoUrls, prefetchPhotos } = useAuthPhotoCache({
  getToken: getClientToken,
  buildUrl: (photoId, variant) =>
    `/api/client/me/media/${encodeURIComponent(photoId)}?type=${variant}&variant=${variant}`,
});

const pageLoading = ref(true);
const activeTab = ref<ClientProfileTabKey>('soul');

const profile = computed(() => clientAuth.profile);
const orgName = computed(() => clientAuth.bootstrap.orgName || '非诚勿扰婚恋');
const unreadBoardReplyCount = computed(() =>
  Math.max(0, Number(clientAuth.stats.unreadBoardReplyCount ?? profile.value?.unreadBoardReplyCount ?? 0))
);

// Settings Drawer & Focused Single-Purpose Modals
const settingsDrawerOpen = ref(false);
const soulModalOpen = ref(false);
const valuesModalOpen = ref(false);
const myPostsModalOpen = ref(false);
const blockedModalOpen = ref(false);
const passwordModalOpen = ref(false);
const legalModalOpen = ref(false);
const pauseModalOpen = ref(false);
const changeModalOpen = ref(false);
const eligibilityModalOpen = ref(false);
const activeEligibility = ref<BoardEligibilityState | null>(null);

const profileRequestsLoading = ref(false);
const profileRequests = ref<ProfileChangeRequestItem[]>([]);
const pendingProfileRequestsCount = computed(
  () => profileRequests.value.filter((r) => r.status === 'pending').length
);

// Sub-view: Likes & Viewers
const likesLoading = ref(false);
const likesError = ref('');
const likesSubTab = ref<LikesSubTabKey>('likedMe');
const hasUserPickedLikesSubTab = ref(false);
const myLikes = ref<PublicGuestCard[]>([]);
const likedMe = ref<PublicGuestCard[]>([]);
const mutualMatches = ref<PublicGuestCard[]>([]);
const likedMeCount = ref(0);
const likedMeLocked = ref(false);
const likedMeBlurredPreviews = ref<BlurredLikedMePreview[]>([]);
const viewersCount = ref(0);
const unlikingMap = reactive<Record<string, boolean>>({});

// Sub-view: Match Requests
const requestsLoading = ref(false);
const requestsError = ref('');
const matchRequests = ref<ClientMatchRequestItem[]>([]);

// Quick Match Request Modal
const matchModalOpen = ref(false);
const matchTarget = ref<PublicGuestCard | null>(null);

async function loadProfileRequests() {
  profileRequestsLoading.value = true;
  try {
    const res = await clientGet<ProfileRequestsResponse>('/api/client/me/profile-requests');
    profileRequests.value = Array.isArray(res.items) ? res.items : [];
    const allIds = profileRequests.value.flatMap((item) => item.uploadedPhotoIds || []);
    if (allIds.length > 0) {
      void prefetchPhotos(allIds, 'thumb');
    }
  } catch {
    // Gracefully skip if unavailable
  } finally {
    profileRequestsLoading.value = false;
  }
}

async function prefetchViewersCount() {
  try {
    const res = await clientGet<ProfileViewsResponse>('/api/client/views');
    viewersCount.value =
      typeof res.totalViewers === 'number'
        ? res.totalViewers
        : Array.isArray(res.viewers)
          ? res.viewers.length
          : 0;
  } catch {
    // Gracefully skip count badge prefetch if unavailable
  }
}

async function loadLikes() {
  likesLoading.value = true;
  likesError.value = '';
  void prefetchViewersCount();
  try {
    const res = await clientGet<RawLikesResponse>('/api/client/likes');
    myLikes.value = res.myLikes || [];
    likedMe.value = res.likedMe || [];
    mutualMatches.value = res.mutuals || res.mutualMatches || [];
    likedMeCount.value =
      typeof res.likedMeCount === 'number' ? res.likedMeCount : likedMe.value.length;
    likedMeLocked.value = Boolean(res.likedMeLocked);
    likedMeBlurredPreviews.value = Array.isArray(res.likedMeBlurredPreviews)
      ? res.likedMeBlurredPreviews
      : [];

    if (!hasUserPickedLikesSubTab.value) {
      if (likedMeCount.value > 0) {
        likesSubTab.value = 'likedMe';
      } else if (mutualMatches.value.length > 0) {
        likesSubTab.value = 'mutuals';
      } else {
        likesSubTab.value = 'myLikes';
      }
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    likesError.value = err instanceof ApiError ? err.message : '加载心动列表失败，请重试';
  } finally {
    likesLoading.value = false;
  }
}

async function handleUnlike(card: PublicGuestCard) {
  if (unlikingMap[card.guestCode]) return;
  unlikingMap[card.guestCode] = true;
  try {
    await clientPost<LikeToggleResponse>(
      `/api/client/likes/${encodeURIComponent(card.guestCode)}`
    );
    myLikes.value = myLikes.value.filter((item) => item.guestCode !== card.guestCode);
    mutualMatches.value = mutualMatches.value.filter((item) => item.guestCode !== card.guestCode);
    void clientAuth.fetchMe(true);
  } catch (err) {
    likesError.value = err instanceof ApiError ? err.message : '取消心动失败，请稍后重试';
  } finally {
    unlikingMap[card.guestCode] = false;
  }
}

async function loadMatchRequests() {
  requestsLoading.value = true;
  requestsError.value = '';
  try {
    const res = await clientGet<MatchRequestsResponse>('/api/client/match-requests');
    matchRequests.value = res.items || [];
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    requestsError.value = err instanceof ApiError ? err.message : '加载牵线记录失败，请重试';
  } finally {
    requestsLoading.value = false;
  }
}

function openMatchModal(card: PublicGuestCard) {
  matchTarget.value = card;
  matchModalOpen.value = true;
}

function handleOpenTool(tool: HubToolKey) {
  if (tool === 'soul') soulModalOpen.value = true;
  else if (tool === 'values') valuesModalOpen.value = true;
  else if (tool === 'posts') myPostsModalOpen.value = true;
  else if (tool === 'profile') changeModalOpen.value = true;
}

function handleSettingAction(action: ClientSettingAction) {
  if (action === 'soul') soulModalOpen.value = true;
  else if (action === 'values') valuesModalOpen.value = true;
  else if (action === 'profile') changeModalOpen.value = true;
  else if (action === 'posts') myPostsModalOpen.value = true;
  else if (action === 'blocked') blockedModalOpen.value = true;
  else if (action === 'pause') pauseModalOpen.value = true;
  else if (action === 'password') passwordModalOpen.value = true;
  else if (action === 'legal') legalModalOpen.value = true;
  else if (action === 'logout') handleLogout();
}

function handlePaused(msg: string) {
  pauseModalOpen.value = false;
  showToast(msg, 'success');
}

async function handleChangeSubmitted(msg: string) {
  changeModalOpen.value = false;
  showToast(msg, 'success');
  await loadProfileRequests();
}

function normalizeQueryTab(raw: unknown): ClientProfileTabKey | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === 'soul' || value === 'likes' || value === 'requests') {
    return value;
  }
  return null;
}

function switchTab(tab: ClientProfileTabKey, likesSub?: LikesSubTabKey, syncRoute = true) {
  activeTab.value = tab;
  if (likesSub) {
    likesSubTab.value = likesSub;
    hasUserPickedLikesSubTab.value = true;
  }
  if (syncRoute && normalizeQueryTab(route.query.tab) !== tab) {
    void router.replace({ path: '/client/me', query: { tab } });
  }
  if (tab === 'likes') {
    void loadLikes();
  } else if (tab === 'requests') {
    void loadMatchRequests();
  }
}

function handleLikesSubTabChange(subTab: LikesSubTabKey) {
  likesSubTab.value = subTab;
  hasUserPickedLikesSubTab.value = true;
}

function handleLogout() {
  clientAuth.logout();
  void router.replace('/');
}

function handleQueryOpenParam() {
  const raw = Array.isArray(route.query.open) ? route.query.open[0] : route.query.open;
  if (raw === 'soul' || raw === 'values' || raw === 'posts' || raw === 'profile') {
    handleOpenTool(raw);
  }
}

watch(
  () => route.query.tab,
  (tabVal) => {
    const parsed = normalizeQueryTab(tabVal);
    if (parsed && parsed !== activeTab.value) {
      switchTab(parsed, undefined, false);
    }
  }
);

onMounted(async () => {
  await Promise.all([clientAuth.loadBootstrap(), clientAuth.fetchMe(true)]);

  if (!clientAuth.isLoggedIn || !clientAuth.profile) {
    await router.replace({
      path: '/client/login',
      query: { redirect: route.fullPath || '/client/me' },
    });
    return;
  }

  document.title = `我的交友主页 (${clientAuth.profile.guestCode}) - ${orgName.value}`;

  const initialTab = normalizeQueryTab(route.query.tab);
  if (initialTab) {
    activeTab.value = initialTab;
  }

  pageLoading.value = false;

  void loadProfileRequests();
  void prefetchViewersCount();
  if (activeTab.value === 'likes') {
    void loadLikes();
  } else if (activeTab.value === 'requests') {
    void loadMatchRequests();
  }
  handleQueryOpenParam();
});
</script>

<template>
  <div class="min-h-screen bg-[#fbf8f5] text-stone-800 flex flex-col">
    <!-- Clean Top Sticky Header (⚙️ Settings Replaces Direct Logout) -->
    <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/80 shadow-[0_1px_10px_rgba(196,16,16,0.04)]">
      <div class="max-w-3xl mx-auto px-3.5 sm:px-4 h-16 flex items-center justify-between gap-3">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-700 hover:text-[#c41010] min-h-[44px] px-2 -ml-2 rounded-xl hover:bg-[#fef2f2] transition"
        >
          <ArrowLeft class="w-4 h-4" />
          <span>返回交友圈</span>
        </RouterLink>

        <div class="flex items-center gap-2">
          <img
            src="/logo.png"
            :alt="orgName"
            class="w-7 h-7 rounded-lg object-cover bg-[#c41010] ring-1 ring-[#e8cc92]/80 hidden sm:block"
          />
          <span class="font-bold text-stone-900 text-sm sm:text-base">我的交友主页</span>
        </div>

        <button
          type="button"
          aria-label="打开设置菜单"
          class="relative inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl border border-stone-200 bg-white hover:bg-[#fdf8ee] hover:text-[#c41010] hover:border-[#e8cc92] text-xs sm:text-sm font-semibold text-stone-700 transition active:scale-95"
          @click="settingsDrawerOpen = true"
        >
          <Settings class="w-4 h-4" />
          <span>设置</span>
          <span
            v-if="unreadBoardReplyCount > 0"
            class="w-2 h-2 rounded-full bg-[#c41010] absolute top-1.5 right-1.5"
          />
        </button>
      </div>
    </header>

    <!-- Page Loading -->
    <div v-if="pageLoading" class="flex-1 flex items-center justify-center p-8">
      <div class="text-center space-y-3">
        <Loader2 class="w-8 h-8 animate-spin text-[#c41010] mx-auto" />
        <p class="text-sm text-stone-500">正在加载您的交友主页...</p>
      </div>
    </div>

    <main v-else-if="profile" class="flex-1 max-w-3xl w-full mx-auto px-3.5 sm:px-4 py-4 sm:py-5 space-y-4">
      <!-- Anonymous Confession Mention Floating Prompt -->
      <ConfessionMentionBanner />

      <!-- Warm Action Toast -->
      <div
        v-if="toastMsg"
        class="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-800 flex items-start justify-between gap-3 shadow-xs"
      >
        <div class="flex items-start gap-2">
          <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span class="leading-relaxed font-medium">{{ toastMsg }}</span>
        </div>
        <button
          type="button"
          aria-label="关闭提示"
          class="p-1 rounded-lg text-emerald-600 hover:bg-emerald-100 transition shrink-0"
          @click="clearToast"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- DEFAULT VIEW: Breathable 3-Part Personal Hub (Zero Mega-Form!) -->
      <ClientQuickHub
        v-if="activeTab === 'soul'"
        :profile="profile"
        :stats="clientAuth.stats"
        :viewers-count="viewersCount"
        :profile-requests="profileRequests"
        :profile-requests-loading="profileRequestsLoading"
        :history-photo-urls="historyPhotoUrls"
        @open-subview="switchTab"
        @open-tool="handleOpenTool"
        @copied="showToast($event, 'success')"
      />

      <!-- SUB-VIEW: Likes / Viewers OR Match Requests -->
      <template v-else>
        <div class="flex items-center justify-between gap-2 bg-white rounded-2xl border border-stone-200/75 px-3.5 py-2.5 shadow-xs">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-stone-700 hover:text-[#c41010] min-h-[36px] px-2 -ml-1 rounded-xl hover:bg-[#fef2f2] transition"
            @click="switchTab('soul')"
          >
            <ArrowLeft class="w-4 h-4" />
            <span>返回我的主页</span>
          </button>
          <span class="text-xs sm:text-sm font-bold text-stone-900">
            {{ activeTab === 'likes' ? '心动与访客记录' : '红娘人工牵线进度' }}
          </span>
        </div>

        <ClientLikesSection
          v-if="activeTab === 'likes'"
          :loading="likesLoading"
          :error="likesError"
          :active-sub-tab="likesSubTab"
          :my-likes="myLikes"
          :liked-me="likedMe"
          :mutual-matches="mutualMatches"
          :liked-me-count="likedMeCount"
          :liked-me-locked="likedMeLocked"
          :liked-me-blurred-previews="likedMeBlurredPreviews"
          :viewers-count="viewersCount"
          :owner-matchmaker-name="profile.ownerMatchmakerName"
          :owner-matchmaker-wechat="profile.ownerMatchmakerWechat"
          :unliking-map="unlikingMap"
          @update:active-sub-tab="handleLikesSubTabChange"
          @retry="loadLikes"
          @unlike="handleUnlike"
          @open-match="openMatchModal"
          @copied="showToast($event, 'success')"
          @loaded-viewers-count="viewersCount = $event"
        />

        <ClientMatchProgressCard
          v-else
          :loading="requestsLoading"
          :error="requestsError"
          :items="matchRequests"
          @retry="loadMatchRequests"
        />
      </template>
    </main>

    <!-- Footer -->
    <footer class="mt-auto pt-5 pb-28 sm:pb-10 text-center">
      <IcpFooter :org-name="orgName" compact />
    </footer>

    <!-- Mobile 4-Tab Bottom Navigation -->
    <ClientBottomNav :active-tab="activeTab === 'requests' ? 'requests' : 'me'" />

    <!-- Slide-Over Settings Drawer -->
    <ClientSettingsDrawer
      v-if="profile"
      :open="settingsDrawerOpen"
      :profile="profile"
      :unread-board-reply-count="unreadBoardReplyCount"
      :pending-profile-requests-count="pendingProfileRequestsCount"
      @close="settingsDrawerOpen = false"
      @select="handleSettingAction"
    />

    <!-- Focused Single-Purpose Modals -->
    <ClientSoulModal
      v-if="profile"
      :open="soulModalOpen"
      :profile="profile"
      @close="soulModalOpen = false"
      @saved="
        soulModalOpen = false;
        showToast($event, 'success');
      "
    />

    <ClientValuesModal
      v-if="profile"
      :open="valuesModalOpen"
      :profile="profile"
      @close="valuesModalOpen = false"
      @saved="
        valuesModalOpen = false;
        showToast($event, 'success');
      "
    />

    <ClientMyBoardPostsModal
      :open="myPostsModalOpen"
      @close="myPostsModalOpen = false"
      @toast="showToast($event, 'success')"
      @require-eligibility="
        activeEligibility = $event ?? profile?.boardEligibility ?? null;
        eligibilityModalOpen = true;
      "
    />

    <ClientBlockedModal
      :open="blockedModalOpen"
      @close="blockedModalOpen = false"
    />

    <ClientPasswordModal
      v-if="profile"
      :open="passwordModalOpen"
      :owner-matchmaker-name="profile.ownerMatchmakerName"
      @close="passwordModalOpen = false"
      @changed="
        passwordModalOpen = false;
        showToast($event, 'success');
      "
    />

    <ClientPauseConfirmModal
      :open="pauseModalOpen"
      @close="pauseModalOpen = false"
      @paused="handlePaused"
    />

    <ClientProfileRequestModal
      :open="changeModalOpen"
      :profile="profile"
      @close="changeModalOpen = false"
      @submitted="handleChangeSubmitted"
    />

    <LegalPolicyModal
      :open="legalModalOpen"
      :org-name="orgName"
      @close="legalModalOpen = false"
    />

    <BoardEligibilityModal
      :open="eligibilityModalOpen"
      :eligibility="activeEligibility"
      :owner-matchmaker-name="profile?.ownerMatchmakerName"
      :owner-matchmaker-wechat="profile?.ownerMatchmakerWechat"
      @close="eligibilityModalOpen = false"
      @copied="showToast($event, 'success')"
    />

    <SquareMatchApplyModal
      :open="matchModalOpen"
      :target="matchTarget"
      :resolved-join-url="clientAuth.joinFormUrl"
      @close="matchModalOpen = false"
      @submitted="loadMatchRequests"
    />
  </div>
</template>
