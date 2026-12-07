<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  ChevronLeft,
  ChevronRight,
  Camera,
  BadgeCheck,
} from 'lucide-vue-next';
import type { PublicGuestCard } from '@/types';

const props = defineProps<{
  guest: PublicGuestCard;
}>();

const activePhotoIdx = ref(0);
const failedPhotoIds = ref<Record<string, boolean>>({});
let touchStartX = 0;

watch(
  () => props.guest.guestCode,
  () => {
    activePhotoIdx.value = 0;
    failedPhotoIds.value = {};
  }
);

const validPhotos = computed(() => {
  const list = props.guest.showcasePhotos || [];
  return list.filter((p) => !failedPhotoIds.value[p.id]);
});

const currentPhoto = computed(() => {
  const list = validPhotos.value;
  if (!list.length) return null;
  const idx = Math.min(Math.max(activePhotoIdx.value, 0), list.length - 1);
  return list[idx] ?? null;
});

const coverSummaryLine = computed(() => {
  const g = props.guest;
  const parts: string[] = [];
  if (g.age) parts.push(`${g.age}岁`);
  if (g.heightCm) parts.push(`${g.heightCm}cm`);
  if (g.city) parts.push(g.city);
  return parts.join(' · ');
});

function photoOrigUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?variant=orig`;
}

function photoThumbUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=thumb&variant=thumb`;
}

function markPhotoFailed(photoId: string) {
  failedPhotoIds.value = { ...failedPhotoIds.value, [photoId]: true };
  if (activePhotoIdx.value >= validPhotos.value.length) {
    activePhotoIdx.value = 0;
  }
}

function prevPhoto() {
  const len = validPhotos.value.length;
  if (len <= 1) return;
  activePhotoIdx.value = (activePhotoIdx.value - 1 + len) % len;
}

function nextPhoto() {
  const len = validPhotos.value.length;
  if (len <= 1) return;
  activePhotoIdx.value = (activePhotoIdx.value + 1) % len;
}

function handleTouchStart(e: TouchEvent) {
  if (e.touches.length > 0) {
    touchStartX = e.touches[0].clientX;
  }
}

function handleTouchEnd(e: TouchEvent) {
  if (validPhotos.value.length <= 1 || e.changedTouches.length === 0) return;
  const deltaX = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(deltaX) > 40) {
    if (deltaX < 0) {
      nextPhoto();
    } else {
      prevPhoto();
    }
  }
}
</script>

<template>
  <!-- Champagne Gold Top Accent Bar for Featured -->
  <div
    v-if="guest.isFeatured"
    class="h-1 w-full bg-gradient-to-r from-[#c8923b] via-[#f0d7a3] to-[#c41010]"
  />

  <!-- 4:5 Portrait Showcase Slider -->
  <div
    class="relative aspect-[4/5] bg-stone-950 overflow-hidden select-none"
    @touchstart.passive="handleTouchStart"
    @touchend.passive="handleTouchEnd"
  >
    <template v-if="currentPhoto">
      <img
        :src="photoOrigUrl(currentPhoto.id)"
        :alt="`${guest.displayTitle} 生活展示照`"
        class="w-full h-full object-cover object-top transition duration-300"
        @error="markPhotoFailed(currentPhoto.id)"
      />

      <!-- Prev / Next Arrows -->
      <button
        v-if="validPhotos.length > 1"
        type="button"
        aria-label="上一张照片"
        class="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur-xs flex items-center justify-center transition active:scale-95"
        @click="prevPhoto"
      >
        <ChevronLeft class="w-5 h-5" />
      </button>
      <button
        v-if="validPhotos.length > 1"
        type="button"
        aria-label="下一张照片"
        class="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white backdrop-blur-xs flex items-center justify-center transition active:scale-95"
        @click="nextPhoto"
      >
        <ChevronRight class="w-5 h-5" />
      </button>

      <!-- Editorial Bottom Vignette Caption -->
      <div class="absolute inset-x-0 bottom-0 pt-20 pb-4 px-5 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-baseline gap-1.5 min-w-0">
            <h1 class="text-2xl font-bold text-white tracking-tight truncate drop-shadow-xs">
              {{ guest.displayTitle }}
            </h1>
            <span class="text-sm font-semibold text-white/90 shrink-0">
              {{ guest.gender === 'female' ? '♀' : '♂' }}
            </span>
          </div>
          <span
            v-if="validPhotos.length > 1"
            class="shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-xs text-white text-[11px] font-mono"
          >
            <Camera class="w-3 h-3" />
            {{ activePhotoIdx + 1 }}/{{ validPhotos.length }}
          </span>
        </div>
        <p
          v-if="coverSummaryLine"
          class="text-sm font-medium text-white/90 drop-shadow-xs"
        >
          {{ coverSummaryLine }}
        </p>

        <!-- Dots Indicator -->
        <div v-if="validPhotos.length > 1" class="flex items-center gap-1.5 pt-1 pointer-events-auto">
          <button
            v-for="(p, idx) in validPhotos"
            :key="p.id"
            type="button"
            :aria-label="`切换到第 ${idx + 1} 张照片`"
            class="h-1.5 rounded-full transition-all"
            :class="idx === activePhotoIdx ? 'w-6 bg-[#f0d7a3]' : 'w-1.5 bg-white/50'"
            @click="activePhotoIdx = idx"
          />
        </div>
      </div>
    </template>

    <!-- Graceful Chinese Neo-Luxury Monogram Fallback -->
    <div
      v-else
      class="w-full h-full relative flex flex-col items-center justify-center p-8 text-center overflow-hidden"
      :class="
        guest.gender === 'female'
          ? 'bg-gradient-to-br from-[#fef7f5] via-[#fdf8ee] to-[#fbe9e7]'
          : 'bg-gradient-to-br from-[#f7f5f2] via-[#fbf8f5] to-[#efebe4]'
      "
    >
      <div
        aria-hidden="true"
        class="absolute inset-0 opacity-60 pointer-events-none"
        :class="
          guest.gender === 'female'
            ? 'bg-[radial-gradient(#c8923b28_1px,transparent_1px)] [background-size:18px_18px]'
            : 'bg-[radial-gradient(#78716c22_1px,transparent_1px)] [background-size:18px_18px]'
        "
      />
      <div
        aria-hidden="true"
        class="absolute inset-4 rounded-2xl border pointer-events-none"
        :class="guest.gender === 'female' ? 'border-[#e8cc92]/70' : 'border-stone-300/70'"
      />
      <img
        src="/logo.png"
        alt=""
        aria-hidden="true"
        class="w-40 h-40 rounded-full object-cover opacity-[0.10] absolute -bottom-8 -right-8 pointer-events-none select-none"
      />
      <div class="relative z-10 flex flex-col items-center space-y-2.5">
        <div
          class="w-20 h-20 rounded-2xl flex items-center justify-center text-3xl font-bold shadow-xs border"
          :class="
            guest.gender === 'female'
              ? 'bg-white/95 text-[#c41010] border-[#e8cc92]'
              : 'bg-white/95 text-stone-800 border-stone-300/80'
          "
        >
          {{ guest.displayTitle.slice(0, 1) || (guest.gender === 'female' ? '♀' : '♂') }}
        </div>
        <h1 class="text-2xl font-bold text-stone-900 tracking-tight">
          {{ guest.displayTitle }}
          <span class="text-base ml-0.5 text-stone-500">
            {{ guest.gender === 'female' ? '♀' : '♂' }}
          </span>
        </h1>
        <p v-if="coverSummaryLine" class="text-sm font-medium text-stone-600">
          {{ coverSummaryLine }}
        </p>
        <p class="text-xs text-stone-400 pt-1">
          红娘私密精选档案 · 登记后可请专属红娘安排进一步了解
        </p>
      </div>
    </div>

    <!-- Top-Left: Featured Champagne-Gold Ribbon + Guest Code -->
    <div class="absolute top-3.5 left-3.5 z-20 flex flex-col items-start gap-1.5">
      <span
        v-if="guest.isFeatured"
        class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-gradient-to-r from-[#c41010] via-[#b51818] to-[#c8923b] text-white text-xs font-bold tracking-wide shadow-sm ring-1 ring-[#f0d7a3]/85"
      >
        ★ 红娘精选
      </span>
      <span class="inline-flex items-center px-2.5 py-1 rounded-full bg-stone-900/65 backdrop-blur-xs text-white font-mono text-[11px] font-medium">
        编号 {{ guest.guestCode }}
      </span>
    </div>

    <!-- Top-Right: Verified Badge -->
    <span
      v-if="guest.verifiedByMatchmaker"
      class="absolute top-3.5 right-3.5 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-700/90 backdrop-blur-xs text-white text-[11px] font-semibold shadow-xs"
    >
      <BadgeCheck class="w-3.5 h-3.5" />
      红娘已核实
    </span>
  </div>

  <!-- Thumbnail Strip (when multiple photos) -->
  <div
    v-if="validPhotos.length > 1"
    class="px-4 py-3 bg-[#fbf8f5] border-b border-stone-100 flex items-center gap-2 overflow-x-auto no-scrollbar"
  >
    <button
      v-for="(p, idx) in validPhotos"
      :key="`thumb-${p.id}`"
      type="button"
      class="w-14 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition"
      :class="
        idx === activePhotoIdx
          ? 'border-[#c41010] ring-2 ring-[#fecaca]'
          : 'border-transparent opacity-70 hover:opacity-100'
      "
      @click="activePhotoIdx = idx"
    >
      <img
        :src="photoThumbUrl(p.id)"
        alt="展示缩略图"
        class="w-full h-full object-cover object-top"
      />
    </button>
  </div>
</template>
