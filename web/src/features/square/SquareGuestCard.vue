<script setup lang="ts">
import { reactive, computed } from 'vue';
import {
  Heart,
  Sparkles,
  BadgeCheck,
  Camera,
  Send,
  Loader2,
  Crown,
} from 'lucide-vue-next';
import type { PublicGuestCard } from '@/types';

const props = defineProps<{
  card: PublicGuestCard;
  isLoggedIn: boolean;
  liking: boolean;
  heartPopped: boolean;
}>();

const emit = defineEmits<{
  (e: 'open-detail', card: PublicGuestCard): void;
  (e: 'toggle-like', card: PublicGuestCard): void;
  (e: 'open-match', card: PublicGuestCard): void;
}>();

const failedMediaIds = reactive<Record<string, boolean>>({});

function mediaUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=thumb`;
}

const coverPhotoId = computed<string | null>(() => {
  const first = props.card.showcasePhotos?.[0];
  if (!first || failedMediaIds[first.id]) return null;
  return first.id;
});

function markMediaFailed(photoId: string) {
  failedMediaIds[photoId] = true;
}

const coverSummaryLine = computed(() => {
  const parts: string[] = [];
  if (props.card.age) parts.push(`${props.card.age}岁`);
  if (props.card.heightCm) parts.push(`${props.card.heightCm}cm`);
  if (props.card.city) parts.push(props.card.city);
  return parts.join(' · ');
});

const cardTags = computed(() => {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (t: string) => {
    const cleaned = (t || '').trim();
    if (cleaned && !seen.has(cleaned) && out.length < 4) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  };
  for (const t of props.card.guestTags || []) push(t);
  for (const t of props.card.soulProfile?.hobbies || []) push(t);
  for (const t of props.card.soulProfile?.lifestyle || []) push(t);
  return out;
});

const bodySpecs = computed(() => {
  const parts: string[] = [];
  if (props.card.education) parts.push(props.card.education);
  if (props.card.maritalStatus) parts.push(props.card.maritalStatus);
  if (props.card.annualIncome) parts.push(`年入${props.card.annualIncome}`);
  if (parts.length < 2 && props.card.housingStatus) parts.push(props.card.housingStatus);
  if (parts.length === 0) {
    if (props.card.age) parts.push(`${props.card.age}岁`);
    if (props.card.city) parts.push(props.card.city);
  }
  return parts;
});
</script>

<template>
  <article
    class="group bg-white rounded-2xl border transition duration-200 overflow-hidden flex flex-col relative"
    :class="
      card.isFeatured
        ? 'border-[#e8cc92] ring-1 ring-[#f0d7a3]/75 shadow-sm hover:shadow-md hover:border-[#c8923b]'
        : 'border-stone-200/70 shadow-xs hover:shadow-md hover:border-[#c41010]/30'
    "
  >
    <!-- Subtle Champagne Gold -> Crimson Top Accent Bar for Featured Guests -->
    <div
      v-if="card.isFeatured"
      class="h-1 w-full bg-gradient-to-r from-[#c8923b] via-[#f0d7a3] to-[#c41010] shrink-0"
    />

    <!-- Clickable Card Top Area (4:5 Cover + Editorial Info) -->
    <div class="flex-1 flex flex-col cursor-pointer" @click="emit('open-detail', card)">
      <!-- 4:5 Portrait Cover Container -->
      <div class="relative aspect-[4/5] overflow-hidden bg-stone-100">
        <!-- Portrait Photo with object-top face protection -->
        <template v-if="coverPhotoId">
          <img
            :src="mediaUrl(coverPhotoId)"
            :alt="card.displayTitle"
            loading="lazy"
            class="w-full h-full object-cover object-top group-hover:scale-[1.03] transition duration-500"
            @error="markMediaFailed(coverPhotoId)"
          />

          <!-- Magazine Bottom Gradient Vignette + White Editorial Summary -->
          <div class="absolute inset-x-0 bottom-0 pt-16 pb-3.5 px-4 bg-gradient-to-t from-black/65 via-black/15 to-transparent pointer-events-none flex flex-col justify-end gap-1.5">
            <!-- Compatibility / Mutual / Photo Count Pills -->
            <div
              v-if="
                (isLoggedIn && typeof card.matchScore === 'number') ||
                card.isMutual ||
                card.showcasePhotos.length > 1
              "
              class="flex flex-wrap items-center gap-1.5"
            >
              <span
                v-if="isLoggedIn && typeof card.matchScore === 'number'"
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/95 backdrop-blur-xs text-[#c41010] text-[11px] font-bold shadow-xs"
              >
                <Sparkles class="w-3 h-3 text-[#c8923b]" />
                契合度 {{ card.matchScore }}%
              </span>
              <span
                v-if="card.isMutual"
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[11px] font-bold shadow-xs"
              >
                🔥 互相心动
              </span>
              <span
                v-if="card.showcasePhotos.length > 1"
                class="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-xs text-white/95 text-[11px] font-medium"
              >
                <Camera class="w-3 h-3" />
                {{ card.showcasePhotos.length }}
              </span>
            </div>

            <!-- Editorial White Title + MBTI -->
            <div class="flex items-baseline justify-between gap-2">
              <h3 class="text-lg font-bold text-white tracking-tight truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)]">
                {{ card.displayTitle }}
                <span class="text-xs font-semibold opacity-90 ml-0.5">
                  {{ card.gender === 'female' ? '♀' : '♂' }}
                </span>
              </h3>
              <span
                v-if="card.soulProfile?.mbti"
                class="shrink-0 px-2 py-0.5 rounded-md bg-white/20 backdrop-blur-xs border border-white/25 text-white font-mono text-[10px] font-bold"
              >
                {{ card.soulProfile.mbti }}
              </span>
            </div>

            <!-- Editorial White Summary Line -->
            <p
              v-if="coverSummaryLine"
              class="text-xs sm:text-[13px] font-medium text-white/90 truncate drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
            >
              {{ coverSummaryLine }}
            </p>
          </div>
        </template>

        <!-- Refined Chinese Neo-Luxury Monogram Cover (4:5 proportion for text-only cards) -->
        <div
          v-else
          class="w-full h-full relative flex flex-col items-center justify-center p-6 text-center overflow-hidden"
          :class="
            card.gender === 'female'
              ? 'bg-gradient-to-br from-[#fef7f5] via-[#fdf8ee] to-[#fbe9e7]'
              : 'bg-gradient-to-br from-[#f7f5f2] via-[#fbf8f5] to-[#efebe4]'
          "
        >
          <div
            aria-hidden="true"
            class="absolute inset-0 opacity-60 pointer-events-none"
            :class="
              card.gender === 'female'
                ? 'bg-[radial-gradient(#c8923b26_1px,transparent_1px)] [background-size:18px_18px]'
                : 'bg-[radial-gradient(#78716c20_1px,transparent_1px)] [background-size:18px_18px]'
            "
          />
          <div
            aria-hidden="true"
            class="absolute inset-3 rounded-xl border pointer-events-none"
            :class="card.gender === 'female' ? 'border-[#e8cc92]/60' : 'border-stone-300/60'"
          />
          <img
            src="/logo.png"
            alt=""
            aria-hidden="true"
            class="w-36 h-36 rounded-full object-cover opacity-[0.10] absolute -bottom-7 -right-7 pointer-events-none select-none"
          />

          <div class="relative z-10 flex flex-col items-center max-w-full px-2">
            <div
              class="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold shadow-xs mb-3.5 border"
              :class="
                card.gender === 'female'
                  ? 'bg-white/95 text-[#c41010] border-[#e8cc92]'
                  : 'bg-white/95 text-stone-800 border-stone-300/80'
              "
            >
              {{ card.displayTitle.slice(0, 1) || (card.gender === 'female' ? '♀' : '♂') }}
            </div>

            <div class="flex items-center justify-center gap-1.5 max-w-full">
              <h3 class="text-lg font-bold text-stone-900 tracking-tight truncate group-hover:text-[#c41010] transition">
                {{ card.displayTitle }}
              </h3>
              <span
                class="shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold"
                :class="
                  card.gender === 'female'
                    ? 'bg-[#fef2f2] text-[#c41010]'
                    : 'bg-stone-200/80 text-stone-700'
                "
              >
                {{ card.gender === 'female' ? '♀' : '♂' }}
              </span>
            </div>

            <p
              v-if="coverSummaryLine"
              class="mt-1.5 text-xs sm:text-[13px] font-medium text-stone-600 truncate max-w-full"
            >
              {{ coverSummaryLine }}
            </p>

            <div class="mt-2 flex items-center gap-1.5">
              <span class="font-mono text-[11px] text-stone-500 bg-white/80 px-2 py-0.5 rounded-md border border-stone-200/70">
                {{ card.guestCode }}
              </span>
              <span
                v-if="card.soulProfile?.mbti"
                class="px-2 py-0.5 rounded-md bg-[#fdf8ee] text-[#9a6b1f] border border-[#e8cc92] font-mono text-[11px] font-bold"
              >
                {{ card.soulProfile.mbti }}
              </span>
            </div>

            <div class="mt-3 text-[11px] text-stone-400">
              红娘私密档案 · 联系红娘看更多资料
            </div>
          </div>

          <div
            v-if="(isLoggedIn && typeof card.matchScore === 'number') || card.isMutual"
            class="absolute bottom-3.5 inset-x-4 z-10 flex items-center justify-between gap-2"
          >
            <span
              v-if="isLoggedIn && typeof card.matchScore === 'number'"
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/95 text-[#c41010] text-[11px] font-bold shadow-xs border border-[#fecaca]/80"
            >
              <Sparkles class="w-3 h-3 text-[#c8923b]" />
              契合度 {{ card.matchScore }}%
            </span>
            <span
              v-if="card.isMutual"
              class="ml-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[11px] font-bold shadow-xs"
            >
              🔥 互相心动
            </span>
          </div>
        </div>

        <!-- Top-Left: Featured + VIP Pills & Guest Code Badge -->
        <div class="absolute top-3 left-3 z-10 flex flex-col items-start gap-1.5 max-w-[68%]">
          <div v-if="card.isFeatured || card.isVip" class="flex flex-wrap items-center gap-1.5">
            <span
              v-if="card.isFeatured"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#c41010] via-[#b51818] to-[#c8923b] text-white text-[11px] font-bold tracking-wide shadow-sm ring-1 ring-[#f0d7a3]/85"
            >
              ★ 红娘精选
            </span>
            <span
              v-if="card.isVip"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#fdf8ee] via-[#f9edd4] to-[#f0d7a3] text-[#7a5215] text-[11px] font-bold tracking-wide shadow-sm ring-1 ring-[#e8cc92]"
            >
              <Crown class="w-3 h-3 text-[#c8923b] fill-[#c8923b]/25 shrink-0" />
              <span>VIP</span>
            </span>
          </div>
          <span class="inline-flex items-center px-2.5 py-1 rounded-full bg-stone-900/60 backdrop-blur-xs text-white font-mono text-[11px] font-medium tracking-wide">
            编号 {{ card.guestCode }}
          </span>
        </div>

        <!-- Top-Right: Verified Badge -->
        <span
          v-if="card.verifiedByMatchmaker"
          class="absolute top-3 right-3 z-10 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-700/90 backdrop-blur-xs text-white text-[11px] font-semibold shadow-xs"
        >
          <BadgeCheck class="w-3.5 h-3.5" />
          红娘核验
        </span>
      </div>

      <!-- Card Body -->
      <div class="p-4 flex-1 flex flex-col gap-2.5">
        <!-- Quick Spec Chips -->
        <div class="flex flex-wrap items-center gap-1.5 text-xs text-stone-700">
          <span
            v-if="card.activityLabel"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[11px] font-semibold"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span>{{ card.activityLabel }}</span>
          </span>
          <span
            v-if="card.verifiedBadges && card.verifiedBadges.length > 0"
            class="px-2 py-0.5 rounded-md bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-[11px] font-semibold"
          >
            🏅 {{ card.verifiedBadges.length }}项已核
          </span>
          <span
            v-for="(spec, sIdx) in bodySpecs"
            :key="sIdx"
            class="px-2.5 py-1 rounded-lg bg-[#fbf8f5] border border-stone-200/70 font-medium"
          >
            {{ spec }}
          </span>
          <span
            v-if="card.occupation"
            class="px-2.5 py-1 rounded-lg bg-[#fbf8f5] border border-stone-200/70 text-stone-600 truncate max-w-[140px]"
          >
            {{ card.occupation }}
          </span>
          <span
            v-if="card.ipRegion || card.city"
            class="ml-auto px-2 py-0.5 rounded-md bg-stone-50 border border-stone-200/60 text-[11px] text-stone-400 font-medium whitespace-nowrap"
          >
            IP·{{ card.ipRegion || card.city }}
          </span>
        </div>

        <!-- Soul / Guest Tags (up to 4 pills) -->
        <div v-if="cardTags.length > 0" class="flex flex-wrap gap-1.5">
          <span
            v-for="tag in cardTags"
            :key="tag"
            class="px-2.5 py-0.5 rounded-full bg-[#fef2f2]/80 text-[#9f0d0d] border border-[#fecaca]/70 text-[11px] font-medium"
          >
            # {{ tag }}
          </span>
        </div>

        <!-- Prominent Partner Expectation Box -->
        <div
          class="mt-auto rounded-xl border p-3 space-y-1"
          :class="
            card.isFeatured
              ? 'bg-gradient-to-br from-[#fdf8ee] to-[#fef2f2]/65 border-[#e8cc92]/80'
              : 'bg-[#fbf8f5] border-stone-200/70'
          "
        >
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-[#c41010] tracking-wide">
              择偶标准
            </span>
            <span class="text-[11px] text-[#9a6b1f] group-hover:text-[#c41010] font-medium transition">
              查看详情 →
            </span>
          </div>
          <p class="text-xs sm:text-[13px] text-stone-700 leading-relaxed line-clamp-2">
            {{ card.partnerExpectation || '希望遇见真诚踏实、三观契合的有缘人，详情可点击查看或请红娘一对一介绍。' }}
          </p>
        </div>
      </div>
    </div>

    <!-- Footer Actions -->
    <div class="px-4 pb-4 pt-0.5 grid grid-cols-2 gap-2.5">
      <button
        type="button"
        :disabled="liking"
        class="min-h-[44px] px-3 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-60"
        :class="
          card.likedByMe
            ? 'border-[#fecaca] bg-[#fef2f2] text-[#c41010]'
            : 'border-stone-200 bg-white hover:bg-[#fef2f2]/60 hover:border-[#fecaca] text-stone-700'
        "
        @click.stop="emit('toggle-like', card)"
      >
        <Loader2 v-if="liking" class="w-4 h-4 animate-spin" />
        <Heart
          v-else
          class="w-4 h-4 transition"
          :class="[
            card.likedByMe ? 'fill-[#c41010] text-[#c41010]' : 'text-[#c41010]/75',
            heartPopped ? 'animate-heart-pop' : '',
          ]"
        />
        <span>{{ card.likedByMe ? '已心动' : '心动' }}</span>
      </button>

      <button
        type="button"
        class="min-h-[44px] px-3 rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98]"
        @click.stop="emit('open-match', card)"
      >
        <Send class="w-3.5 h-3.5" />
        <span>请红娘牵线</span>
      </button>
    </div>
  </article>
</template>
