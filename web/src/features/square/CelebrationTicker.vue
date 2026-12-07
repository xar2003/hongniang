<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue';
import type { CelebrationConfig, SuccessStoryItem } from '@/types';

const props = defineProps<{
  config: CelebrationConfig;
  items: SuccessStoryItem[];
}>();

const stepIdx = ref(0);
const paused = ref(false);
let stepTimer: ReturnType<typeof setInterval> | null = null;

const showStrip = computed(() => Boolean(props.config.enabled && props.items.length > 0));

const marqueeDuration = computed(() => `${Math.max(18, props.items.length * 6)}s`);

const currentStepStory = computed<SuccessStoryItem | null>(() => {
  if (!props.items.length) return null;
  return props.items[stepIdx.value % props.items.length] ?? null;
});

function stopTimer() {
  if (stepTimer) {
    clearInterval(stepTimer);
    stepTimer = null;
  }
}

function startTimer() {
  stopTimer();
  if (showStrip.value && props.config.mode === 'step' && props.items.length > 1) {
    stepTimer = setInterval(() => {
      if (!paused.value && props.items.length > 1) {
        stepIdx.value = (stepIdx.value + 1) % props.items.length;
      }
    }, 3800);
  }
}

function advanceStep() {
  const len = props.items.length;
  if (len <= 1) return;
  stepIdx.value = (stepIdx.value + 1) % len;
  startTimer();
}

watch(
  () => [props.config.enabled, props.config.mode, props.items.length] as const,
  () => {
    stepIdx.value = 0;
    startTimer();
  },
  { immediate: true }
);

onUnmounted(() => {
  stopTimer();
});
</script>

<template>
  <section
    v-if="showStrip"
    aria-label="真实牵手脱敏喜报"
    class="rounded-2xl bg-[#fdf8ee] border border-[#f0d7a3] shadow-xs px-3 sm:px-4 py-2.5 flex items-center gap-2.5 sm:gap-3 overflow-hidden"
  >
    <span class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#c41010] text-white text-[11px] font-bold tracking-wide shadow-xs">
      🎉 牵手喜报
    </span>

    <!-- Mode 1: Continuous Seamless Marquee (pause on hover/touch) -->
    <div
      v-if="config.mode === 'continuous'"
      class="celebration-marquee-viewport relative flex-1 min-w-0 overflow-hidden"
      title="悬停或按住可暂停阅读"
    >
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-[#fdf8ee] to-transparent z-10"
      />
      <div
        aria-hidden="true"
        class="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#fdf8ee] to-transparent z-10"
      />
      <div
        class="celebration-marquee-track flex items-center"
        :style="{ '--marquee-duration': marqueeDuration }"
      >
        <div class="flex items-center shrink-0 gap-5 pr-5">
          <span
            v-for="story in items"
            :key="`marquee-a-${story.id}`"
            class="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#7a5215] whitespace-nowrap"
          >
            <span>{{ story.message }}</span>
            <span
              v-if="story.celebratedDate"
              class="text-[11px] font-mono text-[#9a6b1f]/75"
            >
              ({{ story.celebratedDate }})
            </span>
            <span aria-hidden="true" class="text-[#c8923b]/60 pl-2">✦</span>
          </span>
        </div>
        <div aria-hidden="true" class="flex items-center shrink-0 gap-5 pr-5">
          <span
            v-for="story in items"
            :key="`marquee-b-${story.id}`"
            class="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#7a5215] whitespace-nowrap"
          >
            <span>{{ story.message }}</span>
            <span
              v-if="story.celebratedDate"
              class="text-[11px] font-mono text-[#9a6b1f]/75"
            >
              ({{ story.celebratedDate }})
            </span>
            <span class="text-[#c8923b]/60 pl-2">✦</span>
          </span>
        </div>
      </div>
    </div>

    <!-- Mode 2: Stepped Non-Continuous Switcher -->
    <button
      v-else-if="currentStepStory"
      type="button"
      class="flex-1 min-w-0 flex items-center justify-between gap-2 text-left py-0.5 rounded-lg focus:outline-none group"
      title="点击切换下一条喜报"
      @click="advanceStep"
      @mouseenter="paused = true"
      @mouseleave="paused = false"
      @focusin="paused = true"
      @focusout="paused = false"
    >
      <div class="flex-1 min-w-0 overflow-hidden h-6 flex items-center">
        <Transition name="celebration-step" mode="out-in">
          <div
            :key="currentStepStory.id"
            class="w-full flex items-center gap-2 text-xs sm:text-sm font-medium text-[#7a5215] truncate group-hover:text-[#9f0d0d] transition-colors"
          >
            <span class="truncate">{{ currentStepStory.message }}</span>
            <span
              v-if="currentStepStory.celebratedDate"
              class="hidden sm:inline shrink-0 text-[11px] font-mono text-[#9a6b1f]/75"
            >
              {{ currentStepStory.celebratedDate }}
            </span>
          </div>
        </Transition>
      </div>
      <span class="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#f9edd4] border border-[#e8cc92] text-[#9a6b1f] font-mono text-[11px] font-semibold tabular-nums">
        {{ (stepIdx % items.length) + 1 }}/{{ items.length }}
      </span>
    </button>
  </section>
</template>

<style scoped>
@keyframes celebrationMarquee {
  0% {
    transform: translate3d(0, 0, 0);
  }
  100% {
    transform: translate3d(-50%, 0, 0);
  }
}

.celebration-marquee-track {
  width: max-content;
  will-change: transform;
  animation: celebrationMarquee var(--marquee-duration, 24s) linear infinite;
}

.celebration-marquee-viewport:hover .celebration-marquee-track,
.celebration-marquee-viewport:active .celebration-marquee-track {
  animation-play-state: paused;
}

.celebration-step-enter-active,
.celebration-step-leave-active {
  transition: opacity 0.32s ease, transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
}

.celebration-step-enter-from {
  opacity: 0;
  transform: translateY(10px);
}

.celebration-step-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}
</style>
