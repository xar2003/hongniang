<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue';
import { useRouter, RouterLink } from 'vue-router';
import {
  Heart,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  RotateCcw,
  Star,
  CheckCircle2,
  X,
} from 'lucide-vue-next';
import IcpFooter from '@/components/IcpFooter.vue';
import ClientBottomNav from '@/components/ClientBottomNav.vue';
import DesktopAmbientStream from '@/features/ambient/DesktopAmbientStream.vue';
import CelebrationTicker from '@/features/square/CelebrationTicker.vue';
import SquareHeroHeader from '@/features/square/SquareHeroHeader.vue';
import SquareFilterBar from '@/features/square/SquareFilterBar.vue';
import SquareGuestCard from '@/features/square/SquareGuestCard.vue';
import SquareFeedRow from '@/features/square/SquareFeedRow.vue';
import SquareUnlockWall from '@/features/square/SquareUnlockWall.vue';
import SquareGuestDetailModal from '@/features/square/SquareGuestDetailModal.vue';
import SquareMatchApplyModal from '@/features/square/SquareMatchApplyModal.vue';
import ReportSafetyModal from '@/features/square/ReportSafetyModal.vue';
import ConfessionMentionBanner from '@/features/board/ConfessionMentionBanner.vue';
import { useSquareFeed } from '@/features/square/useSquareFeed';
import type { PublicGuestCard } from '@/types';
import { clientGet } from '@/api/clientApi';
import { useClientAuthStore } from '@/stores/clientAuth';
import { useToast } from '@/composables/useToast';

const router = useRouter();
const clientAuth = useClientAuthStore();
const { toastMsg, showToast, clearToast } = useToast(4500);

const detailOpen = ref(false);
const detailGuest = ref<PublicGuestCard | null>(null);
const detailLoading = ref(false);
const matchModalOpen = ref(false);
const matchTarget = ref<PublicGuestCard | null>(null);
const safetyModalOpen = ref(false);
const safetyTarget = ref<PublicGuestCard | null>(null);
const loginPromptOpen = ref(false);
const loginPromptReason = ref('登录后即可收藏心动嘉宾、查看缘分契合度并一键请专属红娘牵线');

const {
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
  resetFilters,
  goPage,
  handleToggleLike,
} = useSquareFeed({
  onRequireLogin: (reason) => {
    loginPromptReason.value = reason;
    loginPromptOpen.value = true;
  },
  onSyncDetailLike: (guestCode, liked, isMutual) => {
    if (detailGuest.value && detailGuest.value.guestCode === guestCode) {
      detailGuest.value = { ...detailGuest.value, likedByMe: liked, isMutual };
    }
  },
});

async function openDetail(card: PublicGuestCard) {
  detailGuest.value = card;
  detailOpen.value = true;
  detailLoading.value = true;
  try {
    const fresh = await clientGet<PublicGuestCard>(
      `/api/client/square/${encodeURIComponent(card.guestCode)}`
    );
    if (detailOpen.value && detailGuest.value?.guestCode === card.guestCode) {
      detailGuest.value = fresh;
    }
  } catch {
    // Keep card snapshot if detail fetch fails
  } finally {
    detailLoading.value = false;
  }
}

function openMatchModal(card: PublicGuestCard) {
  matchTarget.value = card;
  matchModalOpen.value = true;
}

function openSafetyModal(card: PublicGuestCard) {
  safetyTarget.value = card;
  safetyModalOpen.value = true;
}

function handleSafetyReported(message: string) {
  safetyModalOpen.value = false;
  showToast(message, 'success');
}

function handleSafetyBlocked(guestCode: string) {
  safetyModalOpen.value = false;
  if (detailGuest.value?.guestCode === guestCode) {
    detailOpen.value = false;
    detailGuest.value = null;
  }
  guests.value = guests.value.filter((g) => g.guestCode !== guestCode);
  total.value = Math.max(0, total.value - 1);
  showToast('已双向屏蔽该嘉宾，双方在交友圈中将互不可见（可在我的 → 灵魂档案中随时解除）', 'success');
}

function openMatchFromBanner() {
  if (!mutualBanner.value) return;
  const code = mutualBanner.value.guestCode;
  const found =
    guests.value.find((g) => g.guestCode === code) ||
    (detailGuest.value?.guestCode === code ? detailGuest.value : null);
  if (found) {
    openMatchModal(found);
    return;
  }
  openMatchModal({
    guestCode: mutualBanner.value.guestCode,
    displayTitle: mutualBanner.value.displayTitle,
    gender: 'female',
    birthYear: null,
    age: null,
    heightCm: null,
    weightKg: null,
    education: '',
    occupation: '',
    annualIncome: '',
    maritalStatus: '',
    city: '',
    housingStatus: '',
    carStatus: '',
    guestTags: [],
    soulProfile: { mbti: '', lifestyle: [], hobbies: [], lovePace: '', bio: '' },
    partnerExpectation: '',
    verifiedByMatchmaker: true,
    idCardVerifiedFormat: false,
    isFeatured: false,
    showcasePhotos: [],
    isMutual: true,
    createdAt: '',
  });
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return;
  if (matchModalOpen.value) matchModalOpen.value = false;
  else if (loginPromptOpen.value) loginPromptOpen.value = false;
  else if (detailOpen.value) detailOpen.value = false;
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div class="min-h-screen bg-[#fbf8f5] text-stone-800 flex flex-col relative">
    <!-- Desktop Bottom-Layer Ambient Floating Stream (z-0, hidden on mobile) -->
    <DesktopAmbientStream />

    <!-- Top Sticky Header + Mutual Banner + Celebration Ticker + Hero Banner -->
    <SquareHeroHeader
      :org-name="orgName"
      :resolved-join-url="resolvedJoinUrl"
      :mutual-banner="mutualBanner"
      @open-match-from-banner="openMatchFromBanner"
      @dismiss-mutual-banner="mutualBanner = null"
    >
      <template #ticker>
        <CelebrationTicker :config="celebrations.config" :items="celebrationItems" />
      </template>
    </SquareHeroHeader>

    <main class="relative z-10 flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 pb-4 sm:pb-6 space-y-3.5 sm:space-y-5">
      <!-- Anonymous Confession Mention Floating Prompt -->
      <ConfessionMentionBanner />

      <!-- Feedback Toast -->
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
          class="p-1 rounded-lg text-emerald-600 hover:bg-emerald-100 shrink-0"
          @click="clearToast"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Smart Filter Bar -->
      <SquareFilterBar
        :filters="filters"
        :featured-count="featuredCount"
        :is-logged-in="clientAuth.isLoggedIn"
        :view-mode="viewMode"
        @select-tab="selectTab"
        @select-gender="selectGender"
        @toggle-featured="toggleFeaturedOnly"
        @toggle-vip="toggleVipOnly"
        @set-view-mode="setViewMode"
        @submit="fetchSquare(1)"
        @reset="resetFilters"
      />

      <!-- Result Count Strip -->
      <div class="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-xs sm:text-sm text-stone-500 px-0.5 sm:px-1">
        <span class="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <template v-if="clientAuth.isLoggedIn">
            <span>共找到 <strong class="text-stone-900">{{ total }}</strong> 位公开嘉宾</span>
            <span
              v-if="featuredCount > 0"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[11px] font-semibold"
            >
              ★ 含 {{ featuredCount }} 位红娘精选
            </span>
            <span>· 已为您智能计算契合度</span>
          </template>
          <template v-else>
            <span>广场共有 <strong class="text-stone-900">{{ total }}</strong> 位实名核验嘉宾</span>
            <span
              v-if="featuredCount > 0"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[11px] font-semibold"
            >
              ★ 含 {{ featuredCount }} 位红娘精选
            </span>
            <span class="text-stone-400">
              {{
                guestPreviewLimit <= 0
                  ? '· 游客预览暂未开放，登录后解锁全部'
                  : `· 游客可免费预览 ${guestPreviewLimit} 位`
              }}
            </span>
          </template>
        </span>
        <span v-if="!clientAuth.isLoggedIn" class="hidden sm:inline text-xs text-[#c41010] font-medium">
          登录后解锁完整筛选、全部嘉宾与缘分契合度
        </span>
      </div>

      <!-- Loading Skeletons -->
      <div v-if="loading && viewMode === 'list'" class="space-y-2.5">
        <div
          v-for="idx in clientAuth.isLoggedIn ? 6 : Math.max(1, Math.min(6, guestPreviewLimit || firstRowCount))"
          :key="`sk-row-${idx}`"
          class="rounded-2xl bg-white border border-stone-200/70 px-3.5 py-3 flex items-center gap-3 animate-pulse"
        >
          <div class="w-[68px] h-[68px] rounded-full bg-stone-200/75 shrink-0" />
          <div class="flex-1 min-w-0 space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="h-4 w-28 bg-stone-200/80 rounded-md" />
              <div class="h-3.5 w-14 bg-stone-100 rounded-md" />
            </div>
            <div class="flex gap-1.5">
              <div class="h-5 w-12 bg-stone-100 rounded-md" />
              <div class="h-5 w-12 bg-stone-100 rounded-md" />
              <div class="h-5 w-14 bg-stone-100 rounded-md" />
            </div>
            <div class="h-3.5 w-4/5 bg-stone-100 rounded-md" />
          </div>
        </div>
      </div>

      <div v-else-if="loading" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        <div
          v-for="idx in clientAuth.isLoggedIn ? 6 : firstRowCount"
          :key="idx"
          class="bg-white rounded-2xl border border-stone-200/70 overflow-hidden shadow-xs animate-pulse"
        >
          <div class="aspect-[4/5] bg-stone-200/70" />
          <div class="p-4 space-y-3">
            <div class="flex gap-2">
              <div class="h-6 w-14 bg-stone-100 rounded-lg" />
              <div class="h-6 w-16 bg-stone-100 rounded-lg" />
              <div class="h-6 w-16 bg-stone-100 rounded-lg" />
            </div>
            <div class="h-16 bg-[#fbf8f5] rounded-xl" />
            <div class="grid grid-cols-2 gap-2.5 pt-1">
              <div class="h-11 bg-stone-100 rounded-xl" />
              <div class="h-11 bg-[#fee2e2]/70 rounded-xl" />
            </div>
          </div>
        </div>
      </div>

      <!-- Error State -->
      <div
        v-else-if="loadError"
        class="bg-white rounded-2xl border border-[#fecaca] p-10 text-center space-y-4 shadow-xs"
      >
        <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] flex items-center justify-center mx-auto">
          <AlertCircle class="w-7 h-7" />
        </div>
        <p class="text-base font-semibold text-stone-800">{{ loadError }}</p>
        <button
          type="button"
          class="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-[#c41010] text-white text-sm font-semibold hover:bg-[#9f0d0d] transition"
          @click="fetchSquare(page)"
        >
          重新加载
        </button>
      </div>

      <!-- Empty State -->
      <div
        v-else-if="guests.length === 0 && !showGuestUnlockWall"
        class="bg-white rounded-2xl border border-stone-200/70 p-10 sm:p-14 text-center space-y-4 shadow-xs"
      >
        <div class="w-16 h-16 rounded-2xl bg-[#fef2f2] text-[#c41010] flex items-center justify-center mx-auto">
          <Heart class="w-8 h-8" />
        </div>
        <div class="space-y-1.5">
          <h2 class="text-lg font-bold text-stone-900">暂无符合当前筛选条件的嘉宾</h2>
          <p class="text-sm text-stone-500">
            可以放宽年龄、城市或学历条件试试，或直接登记资料让专属红娘为您定向寻觅！
          </p>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            v-if="hasAnyFilter"
            type="button"
            class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-sm font-semibold transition"
            @click="resetFilters"
          >
            <RotateCcw class="w-4 h-4" />
            清空筛选条件
          </button>
          <RouterLink
            v-if="!clientAuth.isLoggedIn"
            :to="resolvedJoinUrl"
            class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold shadow-xs transition"
          >
            <Sparkles class="w-4 h-4 text-[#f0d7a3]" />
            免费登记加入交友圈
          </RouterLink>
        </div>
      </div>

      <!-- Guest Square Feed Sections -->
      <div v-else class="space-y-6">
        <template v-for="section in displaySections" :key="section.key">
          <div v-if="section.showDivider" class="flex items-center gap-3 pt-1" aria-hidden="true">
            <div class="h-px flex-1 bg-gradient-to-r from-transparent via-[#e8cc92]/90 to-transparent" />
            <span class="text-xs font-semibold text-stone-400 tracking-wider">更多缘分</span>
            <div class="h-px flex-1 bg-gradient-to-r from-transparent via-[#e8cc92]/90 to-transparent" />
          </div>

          <section class="space-y-3.5">
            <div v-if="section.showHeader" class="flex flex-wrap items-center justify-between gap-2 px-1">
              <div class="flex items-center gap-2.5">
                <div
                  v-if="section.isFeatured"
                  class="w-8 h-8 rounded-xl bg-gradient-to-br from-[#c8923b] via-[#c41010] to-[#9f0d0d] text-[#fdf8ee] flex items-center justify-center shadow-xs shrink-0 ring-1 ring-[#e8cc92]"
                >
                  <Star class="w-4 h-4 fill-current" />
                </div>
                <div
                  v-else
                  class="w-8 h-8 rounded-xl bg-[#fef2f2] text-[#c41010] border border-[#fecaca]/80 flex items-center justify-center shrink-0"
                >
                  <Sparkles class="w-4 h-4" />
                </div>
                <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h2
                    class="text-base sm:text-lg font-bold tracking-tight"
                    :class="section.isFeatured ? 'text-[#7a5215]' : 'text-stone-900'"
                  >
                    {{ section.title }}
                  </h2>
                  <span
                    v-if="section.subtitle"
                    class="text-xs font-medium"
                    :class="section.isFeatured ? 'text-[#9a6b1f]' : 'text-stone-500'"
                  >
                    {{ section.subtitle }}
                  </span>
                </div>
              </div>
            </div>

            <div v-if="viewMode === 'list'" class="space-y-2.5">
              <SquareFeedRow
                v-for="card in section.items"
                :key="card.guestCode"
                :card="card"
                :is-logged-in="clientAuth.isLoggedIn"
                @open-detail="openDetail"
              />
            </div>

            <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <SquareGuestCard
                v-for="card in section.items"
                :key="card.guestCode"
                :card="card"
                :is-logged-in="clientAuth.isLoggedIn"
                :liking="Boolean(likingMap[card.guestCode])"
                :heart-popped="Boolean(poppedHeartMap[card.guestCode])"
                @open-detail="openDetail"
                @toggle-like="handleToggleLike"
                @open-match="openMatchModal"
              />
            </div>
          </section>
        </template>

        <!-- Unauthenticated Visitor Frosted-Glass Unlock Wall -->
        <SquareUnlockWall
          v-if="showGuestUnlockWall"
          :first-row-count="firstRowCount"
          :guest-preview-limit="guestPreviewLimit"
          :locked-remaining-count="lockedRemainingCount"
          :resolved-join-url="resolvedJoinUrl"
          :celebration-stories="unlockWallStories"
          :show-celebrations="showCelebrations"
        />
      </div>

      <!-- Pagination (Logged-in Clients Only) -->
      <nav
        v-if="clientAuth.isLoggedIn && !loading && !loadError && totalPages > 1"
        aria-label="分页导航"
        class="flex items-center justify-center gap-3 pt-2 pb-4"
      >
        <button
          type="button"
          :disabled="page <= 1"
          class="inline-flex items-center gap-1 px-4 min-h-[44px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-sm font-medium text-stone-700 disabled:opacity-40 transition"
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
          class="inline-flex items-center gap-1 px-4 min-h-[44px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-sm font-medium text-stone-700 disabled:opacity-40 transition"
          @click="goPage(page + 1)"
        >
          下一页
          <ChevronRight class="w-4 h-4" />
        </button>
      </nav>
    </main>

    <!-- Footer -->
    <footer class="relative z-10 mt-auto border-t border-stone-200/80 bg-white/85 px-4 pt-5 pb-28 sm:pb-10 text-center space-y-1.5">
      <p class="text-xs text-stone-500 max-w-2xl mx-auto leading-relaxed">
        {{ orgName }} · 实名核验交友圈｜所有上墙资料均已脱敏并严格保护联系方式，严禁私下倒卖信息与非真诚交友行为
      </p>
      <IcpFooter :org-name="orgName" compact />
    </footer>

    <!-- Mobile Fixed Bottom Navigation -->
    <ClientBottomNav active-tab="square" />

    <!-- Guest Detail Modal -->
    <SquareGuestDetailModal
      :open="detailOpen"
      :guest="detailGuest"
      :loading="detailLoading"
      :is-logged-in="clientAuth.isLoggedIn"
      :liking="Boolean(detailGuest && likingMap[detailGuest.guestCode])"
      :heart-popped="Boolean(detailGuest && poppedHeartMap[detailGuest.guestCode])"
      :my-values="clientAuth.profile?.soulProfile?.valuesAnswers"
      :my-guest-code="clientAuth.profile?.guestCode"
      @close="detailOpen = false"
      @toggle-like="handleToggleLike"
      @open-match="openMatchModal"
      @open-safety="openSafetyModal"
    />

    <!-- Match Request Modal -->
    <SquareMatchApplyModal
      :open="matchModalOpen"
      :target="matchTarget"
      :resolved-join-url="resolvedJoinUrl"
      @close="matchModalOpen = false"
    />

    <!-- Mutual Block & Content Report Safety Modal -->
    <ReportSafetyModal
      :open="safetyModalOpen"
      target-type="submission"
      :target-guest-code="safetyTarget?.guestCode"
      :target-label="safetyTarget ? `${safetyTarget.displayTitle} (${safetyTarget.guestCode})` : ''"
      @close="safetyModalOpen = false"
      @reported="handleSafetyReported"
      @blocked="handleSafetyBlocked"
    />

    <!-- Friendly Login Prompt Modal -->
    <Teleport to="body">
      <div
        v-if="loginPromptOpen"
        class="fixed inset-0 z-[60] bg-stone-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="loginPromptOpen = false"
      >
        <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-sm max-h-[92dvh] overflow-y-auto px-6 pt-3 sm:pt-6 pb-6 pb-safe text-center space-y-4 shadow-2xl">
          <div class="sm:hidden flex justify-center pb-1" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-200" />
          </div>
          <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] border border-[#fecaca]/70 flex items-center justify-center mx-auto">
            <Heart class="w-7 h-7 fill-current" />
          </div>
          <div class="space-y-1.5">
            <h3 class="text-lg font-bold text-stone-900">登录后解锁心动功能</h3>
            <p class="text-sm text-stone-500 leading-relaxed">{{ loginPromptReason }}</p>
          </div>
          <div class="space-y-2.5 pt-1">
            <button
              type="button"
              class="w-full min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold flex items-center justify-center gap-1.5 transition"
              @click="
                loginPromptOpen = false;
                router.push('/client/login');
              "
            >
              我已登记，去登录
            </button>
            <RouterLink
              :to="resolvedJoinUrl"
              class="w-full min-h-[46px] rounded-xl border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-sm font-semibold flex items-center justify-center gap-1.5 transition"
              @click="loginPromptOpen = false"
            >
              还没登记，免费加入交友圈
            </RouterLink>
            <button
              type="button"
              class="w-full py-2 text-xs text-stone-400 hover:text-stone-600"
              @click="loginPromptOpen = false"
            >
              先随便逛逛
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
