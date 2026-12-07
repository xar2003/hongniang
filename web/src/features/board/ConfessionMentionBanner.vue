<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { X } from 'lucide-vue-next';
import { useClientAuthStore } from '@/stores/clientAuth';

const STORAGE_KEY = 'hn_confession_banner_dismissed';

const router = useRouter();
const clientAuth = useClientAuthStore();

const dismissed = ref(
  typeof window !== 'undefined' &&
    (() => {
      try {
        return window.sessionStorage.getItem(STORAGE_KEY) === '1';
      } catch {
        return false;
      }
    })()
);

const unreadCount = computed(() =>
  Math.max(0, Number(clientAuth.stats.unreadConfessionCount ?? 0))
);

const visible = computed(
  () => clientAuth.isLoggedIn && unreadCount.value > 0 && !dismissed.value
);

function handleOpen() {
  void router.push({ path: '/board', query: { onlyMentioned: '1' } });
}

function handleDismiss() {
  dismissed.value = true;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
}
</script>

<template>
  <Transition
    enter-active-class="transition duration-250 ease-out"
    enter-from-class="opacity-0 -translate-y-2"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition duration-200 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 -translate-y-2"
  >
    <div
      v-if="visible"
      role="status"
      class="rounded-2xl bg-gradient-to-r from-[#fdf8ee] via-[#fff5f6] to-[#fef2f2] border border-[#e8cc92] shadow-[0_6px_22px_rgba(196,16,16,0.08)] px-3.5 sm:px-4 py-2.5 sm:py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
    >
      <div class="flex items-center gap-2 min-w-0 text-xs sm:text-sm font-semibold text-[#7a5215] leading-snug">
        <span aria-hidden="true" class="text-base shrink-0">💌</span>
        <span class="min-w-0">
          有人在「匿名喊话」向你发来
          <strong class="text-[#c41010] font-bold tabular-nums mx-0.5">{{ unreadCount }}</strong>
          条心动告白
        </span>
      </div>

      <div class="flex items-center gap-1.5 ml-auto shrink-0">
        <button
          type="button"
          class="inline-flex items-center justify-center px-3.5 min-h-[34px] rounded-full bg-gradient-to-r from-[#c41010] to-[#b51414] hover:from-[#9f0d0d] hover:to-[#9f0d0d] text-white text-xs font-bold shadow-xs transition active:scale-95 whitespace-nowrap"
          @click="handleOpen"
        >
          拆封查看 →
        </button>
        <button
          type="button"
          aria-label="关闭心动告白提醒"
          class="p-1.5 rounded-full text-[#9a6b1f]/80 hover:text-[#7a5215] hover:bg-[#e8cc92]/25 transition"
          @click="handleDismiss"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
    </div>
  </Transition>
</template>
