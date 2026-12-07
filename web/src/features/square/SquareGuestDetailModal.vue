<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  X,
  ChevronLeft,
  ChevronRight,
  BadgeCheck,
  ShieldCheck,
  Loader2,
  Sparkles,
  User,
  Ruler,
  Scale,
  GraduationCap,
  MapPin,
  Briefcase,
  Wallet,
  Home,
  Car,
  Heart,
  Send,
  ShieldAlert,
} from 'lucide-vue-next';
import {
  VERIFIED_BADGE_LABELS,
  type PublicGuestCard,
  type ValuesAnswersMap,
} from '@/types';
import ValuesComparisonCard from './ValuesComparisonCard.vue';

const props = defineProps<{
  open: boolean;
  guest: PublicGuestCard | null;
  loading: boolean;
  isLoggedIn: boolean;
  liking: boolean;
  heartPopped: boolean;
  myValues?: ValuesAnswersMap;
  myGuestCode?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'toggle-like', card: PublicGuestCard): void;
  (e: 'open-match', card: PublicGuestCard): void;
  (e: 'open-safety', card: PublicGuestCard): void;
}>();

const activePhotoIdx = ref(0);

watch(
  () => [props.open, props.guest?.guestCode] as const,
  ([isOpen]) => {
    if (isOpen) {
      activePhotoIdx.value = 0;
    }
  }
);

const detailPhotos = computed(() => props.guest?.showcasePhotos || []);
const currentDetailPhoto = computed(() => {
  const list = detailPhotos.value;
  if (!list.length) return null;
  const idx = Math.min(Math.max(activePhotoIdx.value, 0), list.length - 1);
  return list[idx] || null;
});

function mediaUrl(photoId: string, type: 'thumb' | 'orig' = 'thumb'): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=${type}`;
}

function prevDetailPhoto() {
  const len = detailPhotos.value.length;
  if (len <= 1) return;
  activePhotoIdx.value = (activePhotoIdx.value - 1 + len) % len;
}

function nextDetailPhoto() {
  const len = detailPhotos.value.length;
  if (len <= 1) return;
  activePhotoIdx.value = (activePhotoIdx.value + 1) % len;
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && guest"
      class="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="emit('close')"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        <!-- Mobile Sheet Handle -->
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-white" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-stone-200" />
        </div>

        <!-- Modal Header -->
        <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div class="flex items-center gap-2 min-w-0">
            <span class="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-[#fef2f2] text-[#c41010] border border-[#fecaca]/80 shrink-0">
              {{ guest.guestCode }}
            </span>
            <h3 class="text-base sm:text-lg font-bold text-stone-900 truncate">
              {{ guest.displayTitle }}
            </h3>
            <span
              v-if="guest.isMutual"
              class="shrink-0 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[11px] font-bold"
            >
              🔥 互相心动
            </span>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button
              v-if="isLoggedIn && guest.guestCode !== myGuestCode"
              type="button"
              title="屏蔽或举报"
              class="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-stone-400 hover:text-[#c41010] hover:bg-[#fef2f2] text-xs font-medium transition"
              @click="emit('open-safety', guest)"
            >
              <ShieldAlert class="w-4 h-4" />
              <span class="hidden sm:inline">屏蔽/举报</span>
            </button>
            <button
              type="button"
              aria-label="关闭详情"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-700 transition min-w-[40px] min-h-[40px] flex items-center justify-center"
              @click="emit('close')"
            >
              <X class="w-5 h-5" />
            </button>
          </div>
        </div>

        <!-- Modal Scrollable Content -->
        <div class="flex-1 overflow-y-auto p-5 space-y-5">
          <!-- Showcase Photo Gallery Carousel -->
          <div v-if="detailPhotos.length > 0 && currentDetailPhoto" class="space-y-2.5">
            <div class="relative rounded-2xl overflow-hidden bg-stone-950/95 aspect-[4/3] sm:aspect-[16/11] flex items-center justify-center">
              <img
                :src="mediaUrl(currentDetailPhoto.id, 'orig')"
                :alt="`${guest.displayTitle} 展示照`"
                class="w-full h-full object-contain"
              />
              <button
                v-if="detailPhotos.length > 1"
                type="button"
                aria-label="上一张"
                class="absolute left-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center transition"
                @click="prevDetailPhoto"
              >
                <ChevronLeft class="w-5 h-5" />
              </button>
              <button
                v-if="detailPhotos.length > 1"
                type="button"
                aria-label="下一张"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center transition"
                @click="nextDetailPhoto"
              >
                <ChevronRight class="w-5 h-5" />
              </button>
              <span class="absolute bottom-2.5 right-3 px-2.5 py-0.5 rounded-full bg-black/60 text-white text-xs font-mono">
                {{ activePhotoIdx + 1 }} / {{ detailPhotos.length }}
              </span>
            </div>

            <!-- Thumbnails -->
            <div v-if="detailPhotos.length > 1" class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                v-for="(p, idx) in detailPhotos"
                :key="p.id"
                type="button"
                class="w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition"
                :class="
                  idx === activePhotoIdx
                    ? 'border-[#c41010] ring-2 ring-[#fecaca]'
                    : 'border-transparent opacity-70 hover:opacity-100'
                "
                @click="activePhotoIdx = idx"
              >
                <img
                  :src="mediaUrl(p.id, 'thumb')"
                  alt="缩略图"
                  class="w-full h-full object-cover object-top"
                />
              </button>
            </div>
          </div>

          <!-- Fallback Monogram Header if No Showcase Photo -->
          <div
            v-else
            class="rounded-2xl p-6 text-center relative overflow-hidden border"
            :class="
              guest.gender === 'female'
                ? 'bg-gradient-to-br from-[#fef7f5] to-[#fdf8ee] border-[#e8cc92]/70'
                : 'bg-gradient-to-br from-[#f7f5f2] to-[#fbf8f5] border-stone-200/80'
            "
          >
            <img
              src="/logo.png"
              alt=""
              aria-hidden="true"
              class="w-24 h-24 rounded-full object-cover opacity-15 absolute -right-4 -bottom-4 pointer-events-none"
            />
            <div class="relative space-y-1">
              <div class="text-xl font-bold text-stone-900">{{ guest.displayTitle }}</div>
              <div class="font-mono text-xs text-stone-500">唯一编号：{{ guest.guestCode }}</div>
              <p class="text-xs text-stone-500 pt-1">
                该嘉宾暂未公开展示照，可请专属红娘核验后一对一介绍
              </p>
            </div>
          </div>

          <!-- Verification & Featured Badges -->
          <div class="flex flex-wrap items-center gap-2">
            <span
              v-if="guest.isVip"
              class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gradient-to-r from-[#fdf8ee] to-[#f9edd4] text-[#7a5215] border border-[#e8cc92] text-xs font-bold shadow-xs"
            >
              👑 {{ guest.memberTierLabel || 'VIP 会员' }}
            </span>
            <span
              v-if="guest.isFeatured"
              class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gradient-to-r from-[#c41010] via-[#b51818] to-[#c8923b] text-white text-xs font-bold shadow-xs ring-1 ring-[#f0d7a3]/70"
            >
              ★ 红娘精选推荐
            </span>
            <span
              v-if="guest.verifiedByMatchmaker"
              class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-semibold"
            >
              <BadgeCheck class="w-3.5 h-3.5" />
              红娘人工实名核验
            </span>
            <span
              v-if="guest.idCardVerifiedFormat"
              class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 text-xs font-semibold"
            >
              <ShieldCheck class="w-3.5 h-3.5" />
              身份信息已加密存档
            </span>
            <span
              v-if="guest.activityLabel"
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-xs font-semibold"
            >
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              <span>{{ guest.activityLabel }}</span>
            </span>
            <span
              v-if="guest.ipRegion || guest.city"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 text-stone-500 border border-stone-200/70 text-xs font-medium"
            >
              <MapPin class="w-3 h-3 text-stone-400" />
              IP·{{ guest.ipRegion || guest.city }}
            </span>
            <span
              v-if="loading"
              class="inline-flex items-center gap-1 text-xs text-stone-400 ml-auto"
            >
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
              更新中...
            </span>
          </div>

          <!-- Multi-Dimensional Matchmaker Verified Gold Badges Strip -->
          <div
            v-if="guest.verifiedBadges && guest.verifiedBadges.length > 0"
            class="rounded-2xl bg-gradient-to-r from-[#fdf8ee] via-[#fffdf8] to-[#fef2f2]/70 border border-[#e8cc92] px-4 py-3 space-y-2"
          >
            <div class="text-xs font-bold text-[#7a5215] flex items-center gap-1.5">
              <span aria-hidden="true">🏅</span>
              <span>红娘人工核验金标</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="badgeKey in guest.verifiedBadges"
                :key="badgeKey"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#e8cc92] text-[#7a5215] text-xs font-semibold shadow-[0_1px_2px_rgba(200,146,59,0.08)]"
              >
                <BadgeCheck class="w-3.5 h-3.5 text-[#c8923b] shrink-0" />
                <span>{{ VERIFIED_BADGE_LABELS[badgeKey] || badgeKey }}</span>
              </span>
            </div>
          </div>

          <!-- Compatibility Score & Reasons -->
          <div
            v-if="isLoggedIn && (typeof guest.matchScore === 'number' || (guest.matchReasons?.length || 0) > 0)"
            class="rounded-2xl bg-gradient-to-r from-[#fef2f2] via-[#fbf8f5] to-[#fdf8ee] border border-[#e8cc92]/75 p-4 space-y-2.5"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="inline-flex items-center gap-1.5 text-sm font-bold text-[#c41010]">
                <Sparkles class="w-4 h-4 text-[#c8923b]" />
                缘分契合分析
              </div>
              <span
                v-if="typeof guest.matchScore === 'number'"
                class="px-3 py-0.5 rounded-full bg-[#c41010] text-white text-xs font-bold"
              >
                契合度 {{ guest.matchScore }}%
              </span>
            </div>
            <div v-if="guest.matchReasons?.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="reason in guest.matchReasons"
                :key="reason"
                class="px-2.5 py-1 rounded-full bg-white text-[#9f0d0d] border border-[#fecaca]/80 text-xs font-medium"
              >
                ✦ {{ reason }}
              </span>
            </div>
          </div>

          <!-- Core Profile Specs Grid -->
          <div class="space-y-2.5">
            <h4 class="text-sm font-bold text-stone-900 flex items-center gap-1.5">
              <User class="w-4 h-4 text-[#c41010]" />
              基本条件
            </h4>
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs sm:text-sm">
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400">性别 / 年龄</div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.gender === 'female' ? '女士' : '男士' }}
                  <template v-if="guest.age"> · {{ guest.age }}岁</template>
                  <template v-if="guest.birthYear"> ({{ guest.birthYear }}年)</template>
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <Ruler class="w-3 h-3" /> 身高 / <Scale class="w-3 h-3" /> 体重
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.heightCm ? `${guest.heightCm}cm` : '未填' }}
                  /
                  {{ guest.weightKg ? `${guest.weightKg}kg` : '未填' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <GraduationCap class="w-3 h-3" /> 学历
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.education || '未填写' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <MapPin class="w-3 h-3" /> 现居城市
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.city || '未填写' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <Briefcase class="w-3 h-3" /> 从事职业
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.occupation || '未填写' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <Wallet class="w-3 h-3" /> 年收入区间
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.annualIncome || '未填写' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400">婚姻状况</div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.maritalStatus || '未填写' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <Home class="w-3 h-3" /> 购房情况
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.housingStatus || '未填写' }}
                </div>
              </div>
              <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3">
                <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
                  <Car class="w-3 h-3" /> 购车情况
                </div>
                <div class="font-semibold text-stone-800 mt-0.5">
                  {{ guest.carStatus || '未填写' }}
                </div>
              </div>
            </div>
          </div>

          <!-- Soul Profile Section -->
          <div
            v-if="
              guest.soulProfile?.mbti ||
              guest.soulProfile?.lovePace ||
              guest.soulProfile?.lifestyle?.length ||
              guest.soulProfile?.hobbies?.length ||
              guest.soulProfile?.bio ||
              guest.guestTags?.length
            "
            class="space-y-3 rounded-2xl bg-[#fbf8f5] border border-stone-200/70 p-4"
          >
            <div class="flex items-center justify-between gap-2">
              <h4 class="text-sm font-bold text-stone-900 flex items-center gap-1.5">
                <Sparkles class="w-4 h-4 text-[#c8923b]" />
                灵魂档案与个性标签
              </h4>
              <span
                v-if="guest.soulProfile?.mbti"
                class="px-2.5 py-0.5 rounded-lg bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] font-mono text-xs font-bold"
              >
                MBTI · {{ guest.soulProfile.mbti }}
              </span>
            </div>

            <div v-if="guest.soulProfile?.lovePace" class="text-xs sm:text-sm text-stone-700">
              <span class="text-stone-400">婚恋节奏：</span>
              <span class="font-medium text-stone-900">{{ guest.soulProfile.lovePace }}</span>
            </div>

            <div v-if="guest.guestTags?.length" class="space-y-1.5">
              <div class="text-[11px] text-stone-400">红娘推荐标签</div>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="tag in guest.guestTags"
                  :key="tag"
                  class="px-2.5 py-1 rounded-full bg-[#fef2f2] border border-[#fecaca]/70 text-[#c41010] text-xs font-medium"
                >
                  # {{ tag }}
                </span>
              </div>
            </div>

            <div v-if="guest.soulProfile?.lifestyle?.length" class="space-y-1.5">
              <div class="text-[11px] text-stone-400">生活方式</div>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="item in guest.soulProfile.lifestyle"
                  :key="item"
                  class="px-2.5 py-1 rounded-full bg-white border border-stone-200 text-stone-700 text-xs font-medium"
                >
                  {{ item }}
                </span>
              </div>
            </div>

            <div v-if="guest.soulProfile?.hobbies?.length" class="space-y-1.5">
              <div class="text-[11px] text-stone-400">兴趣爱好</div>
              <div class="flex flex-wrap gap-1.5">
                <span
                  v-for="hobby in guest.soulProfile.hobbies"
                  :key="hobby"
                  class="px-2.5 py-1 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-xs font-medium"
                >
                  {{ hobby }}
                </span>
              </div>
            </div>

            <div v-if="guest.soulProfile?.bio" class="pt-1">
              <div class="text-[11px] text-stone-400 mb-1">关于我 / 交友独白</div>
              <p class="text-sm text-stone-700 leading-relaxed whitespace-pre-wrap bg-white rounded-xl p-3 border border-stone-200/70">
                {{ guest.soulProfile.bio }}
              </p>
            </div>
          </div>

          <!-- Full Partner Expectation -->
          <div class="rounded-2xl bg-[#fef2f2]/80 border border-[#fecaca]/80 p-4 space-y-1.5">
            <h4 class="text-sm font-bold text-[#c41010] flex items-center gap-1.5">
              <Heart class="w-4 h-4 fill-current" />
              求偶标准 / 期望
            </h4>
            <p class="text-sm text-stone-800 leading-relaxed whitespace-pre-wrap">
              {{ guest.partnerExpectation || '希望遇见真诚踏实、三观契合、有责任心的另一半。具体细节可请专属红娘协助进一步了解。' }}
            </p>
          </div>

          <!-- Core 6 Marriage-Values Live Compatibility Comparison -->
          <ValuesComparisonCard
            :my-values="myValues"
            :target-values="guest.soulProfile?.valuesAnswers"
            :is-logged-in="isLoggedIn"
          />
        </div>

        <!-- Modal Bottom Sticky Action Bar -->
        <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-3 shrink-0">
          <button
            type="button"
            :disabled="liking"
            class="min-h-[48px] px-5 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition active:scale-[0.98]"
            :class="
              guest.likedByMe
                ? 'border-[#fecaca] bg-[#fef2f2] text-[#c41010]'
                : 'border-stone-200 bg-white hover:bg-[#fef2f2]/60 text-stone-700'
            "
            @click="emit('toggle-like', guest)"
          >
            <Loader2 v-if="liking" class="w-4 h-4 animate-spin" />
            <Heart
              v-else
              class="w-4 h-4"
              :class="[
                guest.likedByMe ? 'fill-[#c41010] text-[#c41010]' : 'text-[#c41010]/75',
                heartPopped ? 'animate-heart-pop' : '',
              ]"
            />
            <span>{{ guest.likedByMe ? '已心动' : '心动' }}</span>
          </button>

          <button
            type="button"
            class="flex-1 min-h-[48px] px-5 rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98]"
            @click="emit('open-match', guest)"
          >
            <Send class="w-4 h-4" />
            <span>请专属红娘帮我牵线</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
