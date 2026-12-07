<script setup lang="ts">
import { reactive } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Loader2,
  AlertCircle,
  RefreshCw,
  Heart,
  Flame,
  Send,
  HeartOff,
  Lock,
} from 'lucide-vue-next';
import type { PublicGuestCard, BlurredLikedMePreview } from '@/types';
import ClientLikedMeWall from './ClientLikedMeWall.vue';
import ClientViewersSection from './ClientViewersSection.vue';

export type LikesSubTabKey = 'mutuals' | 'likedMe' | 'viewers' | 'myLikes';

defineProps<{
  loading: boolean;
  error: string;
  activeSubTab: LikesSubTabKey;
  myLikes: PublicGuestCard[];
  likedMe: PublicGuestCard[];
  mutualMatches: PublicGuestCard[];
  likedMeCount: number;
  likedMeLocked: boolean;
  likedMeBlurredPreviews: BlurredLikedMePreview[];
  viewersCount: number;
  ownerMatchmakerName: string;
  ownerMatchmakerWechat: string;
  unlikingMap: Record<string, boolean>;
}>();

const emit = defineEmits<{
  (e: 'update:activeSubTab', tab: LikesSubTabKey): void;
  (e: 'retry'): void;
  (e: 'unlike', card: PublicGuestCard): void;
  (e: 'open-match', card: PublicGuestCard): void;
  (e: 'copied', message: string): void;
  (e: 'loaded-viewers-count', count: number): void;
}>();

const failedMediaIds = reactive<Record<string, boolean>>({});

function mediaUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=thumb`;
}

function getCardCoverId(card: PublicGuestCard): string | null {
  const first = card.showcasePhotos?.[0];
  if (!first || failedMediaIds[first.id]) return null;
  return first.id;
}

function markMediaFailed(photoId: string) {
  failedMediaIds[photoId] = true;
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="loading" class="bg-white rounded-2xl border border-stone-200/70 p-10 text-center space-y-3 shadow-xs">
      <Loader2 class="w-7 h-7 animate-spin text-[#c41010] mx-auto" />
      <p class="text-sm text-stone-500">正在加载心动与双向奔赴记录...</p>
    </div>

    <div v-else-if="error" class="bg-white rounded-2xl border border-[#fecaca] p-8 text-center space-y-3 shadow-xs">
      <AlertCircle class="w-8 h-8 text-[#c41010] mx-auto" />
      <p class="text-sm text-stone-700">{{ error }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
        @click="emit('retry')"
      >
        <RefreshCw class="w-4 h-4" /> 重试
      </button>
    </div>

    <template v-else>
      <!-- 4 Segmented Sub-tabs: Liked Me / Viewers / Mutuals / My Likes -->
      <div
        role="tablist"
        aria-label="心动与访客分类"
        class="bg-white rounded-2xl border border-stone-200/75 p-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5 shadow-xs"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activeSubTab === 'likedMe'"
          class="min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap"
          :class="
            activeSubTab === 'likedMe'
              ? 'bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white shadow-xs'
              : 'text-stone-600 hover:bg-[#fdf8ee] hover:text-[#9a6b1f]'
          "
          @click="emit('update:activeSubTab', 'likedMe')"
        >
          <span>心动我的</span>
          <span
            class="px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none tabular-nums inline-flex items-center gap-0.5"
            :class="
              activeSubTab === 'likedMe'
                ? 'bg-white/25 text-white'
                : likedMeCount > 0
                  ? 'bg-[#fef2f2] text-[#c41010]'
                  : 'bg-stone-100 text-stone-500'
            "
          >
            <Lock v-if="likedMeLocked && likedMeCount > 0" class="w-2.5 h-2.5" />
            <span>{{ likedMeCount }}</span>
          </span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeSubTab === 'viewers'"
          class="min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap"
          :class="
            activeSubTab === 'viewers'
              ? 'bg-gradient-to-r from-[#c8923b] to-[#9a6b1f] text-white shadow-xs'
              : 'text-stone-600 hover:bg-[#fdf8ee] hover:text-[#9a6b1f]'
          "
          @click="emit('update:activeSubTab', 'viewers')"
        >
          <span>看过我的</span>
          <span
            class="px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none tabular-nums"
            :class="
              activeSubTab === 'viewers'
                ? 'bg-white/25 text-white'
                : viewersCount > 0
                  ? 'bg-[#fdf8ee] text-[#9a6b1f]'
                  : 'bg-stone-100 text-stone-500'
            "
          >
            {{ viewersCount }}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeSubTab === 'mutuals'"
          class="min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap"
          :class="
            activeSubTab === 'mutuals'
              ? 'bg-[#c41010] text-white shadow-xs'
              : 'text-stone-600 hover:bg-[#fef2f2] hover:text-[#c41010]'
          "
          @click="emit('update:activeSubTab', 'mutuals')"
        >
          <span>互相心动</span>
          <span
            class="px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none tabular-nums"
            :class="
              activeSubTab === 'mutuals'
                ? 'bg-white/25 text-white'
                : mutualMatches.length > 0
                  ? 'bg-[#fef2f2] text-[#c41010]'
                  : 'bg-stone-100 text-stone-500'
            "
          >
            {{ mutualMatches.length }}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeSubTab === 'myLikes'"
          class="min-h-[42px] px-2 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1 transition whitespace-nowrap"
          :class="
            activeSubTab === 'myLikes'
              ? 'bg-[#c41010] text-white shadow-xs'
              : 'text-stone-600 hover:bg-[#fef2f2] hover:text-[#c41010]'
          "
          @click="emit('update:activeSubTab', 'myLikes')"
        >
          <span>我心动的</span>
          <span
            class="px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none tabular-nums"
            :class="
              activeSubTab === 'myLikes'
                ? 'bg-white/25 text-white'
                : 'bg-stone-100 text-stone-500'
            "
          >
            {{ myLikes.length }}
          </span>
        </button>
      </div>

      <!-- SUB-TAB 1: Liked Me (VIP Frosted Unlock Wall or Unlocked Full List) -->
      <ClientLikedMeWall
        v-if="activeSubTab === 'likedMe'"
        :liked-me="likedMe"
        :liked-me-count="likedMeCount"
        :liked-me-locked="likedMeLocked"
        :blurred-previews="likedMeBlurredPreviews"
        :owner-matchmaker-name="ownerMatchmakerName"
        :owner-matchmaker-wechat="ownerMatchmakerWechat"
        @open-match="emit('open-match', $event)"
        @copied="emit('copied', $event)"
      />

      <!-- SUB-TAB 2: Who Viewed Me (Visitors / VIP Unlock Wall) -->
      <ClientViewersSection
        v-else-if="activeSubTab === 'viewers'"
        :owner-matchmaker-name="ownerMatchmakerName"
        :owner-matchmaker-wechat="ownerMatchmakerWechat"
        @open-match="emit('open-match', $event)"
        @copied="emit('copied', $event)"
        @loaded-count="emit('loaded-viewers-count', $event)"
      />

      <!-- SUB-TAB 2: Mutual Matches Section -->
      <section v-else-if="activeSubTab === 'mutuals'" class="space-y-3">
        <div
          v-if="mutualMatches.length === 0"
          class="bg-white rounded-2xl border border-stone-200/70 p-8 sm:p-10 text-center space-y-3 shadow-xs"
        >
          <Flame class="w-10 h-10 text-[#e8cc92] mx-auto" />
          <div class="space-y-1">
            <h3 class="text-base font-bold text-stone-900">暂未出现双向心动</h3>
            <p class="text-xs sm:text-sm text-stone-500 max-w-md mx-auto leading-relaxed">
              当您心动的嘉宾也对您点下心动，将第一时间在这里揭晓并提醒专属红娘优先牵线！
            </p>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              v-if="likedMeCount > 0"
              type="button"
              class="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#fdf8ee] hover:bg-[#f9edd4] border border-[#e8cc92] text-[#9a6b1f] text-sm font-semibold transition"
              @click="emit('update:activeSubTab', 'likedMe')"
            >
              看看谁心动了我 ({{ likedMeCount }})
            </button>
            <RouterLink
              to="/"
              class="inline-flex items-center justify-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
            >
              去交友圈逛逛
            </RouterLink>
          </div>
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <article
            v-for="card in mutualMatches"
            :key="`mutual-${card.guestCode}`"
            class="bg-gradient-to-br from-white via-[#fdf8ee]/40 to-[#fef2f2]/65 rounded-2xl border-2 border-[#e8cc92] shadow-xs p-4 flex flex-col gap-3"
          >
            <div class="flex items-start gap-3.5">
              <div class="w-20 h-20 rounded-2xl overflow-hidden shrink-0 bg-[#fef2f2] border border-[#e8cc92]/70">
                <img
                  v-if="getCardCoverId(card)"
                  :src="mediaUrl(getCardCoverId(card)!)"
                  :alt="card.displayTitle"
                  class="w-full h-full object-cover object-top"
                  @error="markMediaFailed(getCardCoverId(card)!)"
                />
                <div
                  v-else
                  class="w-full h-full flex flex-col items-center justify-center text-[#c41010] font-bold text-lg"
                >
                  {{ card.displayTitle.slice(0, 1) }}
                </div>
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-stone-900 text-base">{{ card.displayTitle }}</span>
                  <span class="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[10px] font-bold">
                    🔥 双向奔赴
                  </span>
                </div>
                <div class="font-mono text-xs text-[#c41010]">{{ card.guestCode }}</div>
                <div class="text-xs text-stone-600 flex flex-wrap gap-x-2 gap-y-0.5">
                  <span v-if="card.age">{{ card.age }}岁</span>
                  <span v-if="card.heightCm">{{ card.heightCm }}cm</span>
                  <span v-if="card.education">{{ card.education }}</span>
                  <span v-if="card.city">{{ card.city }}</span>
                </div>
              </div>
            </div>

            <p
              v-if="card.partnerExpectation"
              class="text-xs text-stone-600 bg-white/85 rounded-xl px-3 py-2 border border-stone-200/70 line-clamp-2"
            >
              期望：{{ card.partnerExpectation }}
            </p>

            <button
              type="button"
              class="mt-auto w-full min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.99]"
              @click="emit('open-match', card)"
            >
              <Send class="w-4 h-4" />
              <span>立即请红娘牵线</span>
            </button>
          </article>
        </div>
      </section>

      <!-- SUB-TAB 3: My Liked Guests Section -->
      <section v-else class="space-y-3">
        <div
          v-if="myLikes.length === 0"
          class="bg-white rounded-2xl border border-stone-200/70 p-8 sm:p-10 text-center space-y-3 shadow-xs"
        >
          <Heart class="w-10 h-10 text-[#fecaca] mx-auto" />
          <p class="text-sm text-stone-500">您还没有心动收藏任何嘉宾，快去交友圈逛逛吧！</p>
          <RouterLink
            to="/"
            class="inline-flex items-center justify-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
          >
            去交友圈逛逛
          </RouterLink>
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <article
            v-for="card in myLikes"
            :key="card.guestCode"
            class="bg-white rounded-2xl border border-stone-200/70 shadow-xs p-4 flex flex-col gap-3"
          >
            <div class="flex items-start gap-3.5">
              <div class="w-16 h-16 rounded-2xl overflow-hidden shrink-0 bg-stone-100 border border-stone-200/70">
                <img
                  v-if="getCardCoverId(card)"
                  :src="mediaUrl(getCardCoverId(card)!)"
                  :alt="card.displayTitle"
                  class="w-full h-full object-cover object-top"
                  @error="markMediaFailed(getCardCoverId(card)!)"
                />
                <div
                  v-else
                  class="w-full h-full flex items-center justify-center font-bold text-base"
                  :class="card.gender === 'female' ? 'bg-[#fef2f2] text-[#c41010]' : 'bg-stone-100 text-stone-700'"
                >
                  {{ card.displayTitle.slice(0, 1) }}
                </div>
              </div>

              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-stone-900">{{ card.displayTitle }}</span>
                  <span
                    v-if="card.isMutual"
                    class="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[10px] font-bold"
                  >
                    🔥 双向奔赴
                  </span>
                </div>
                <div class="font-mono text-xs text-stone-500">{{ card.guestCode }}</div>
                <div class="text-xs text-stone-600 flex flex-wrap gap-x-2">
                  <span v-if="card.age">{{ card.age }}岁</span>
                  <span v-if="card.heightCm">{{ card.heightCm }}cm</span>
                  <span v-if="card.education">{{ card.education }}</span>
                  <span v-if="card.city">{{ card.city }}</span>
                </div>
              </div>
            </div>

            <div class="mt-auto grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                :disabled="Boolean(unlikingMap[card.guestCode])"
                class="min-h-[44px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 transition"
                @click="emit('unlike', card)"
              >
                <Loader2 v-if="unlikingMap[card.guestCode]" class="w-3.5 h-3.5 animate-spin" />
                <HeartOff v-else class="w-3.5 h-3.5" />
                <span>取消心动</span>
              </button>

              <button
                type="button"
                class="min-h-[44px] rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] border border-[#fecaca] text-[#c41010] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
                @click="emit('open-match', card)"
              >
                <Send class="w-3.5 h-3.5" />
                <span>请红娘牵线</span>
              </button>
            </div>
          </article>
        </div>
      </section>
    </template>
  </div>
</template>
