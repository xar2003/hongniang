<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Compass,
  MessageSquareHeart,
  HeartHandshake,
  UserCircle,
} from 'lucide-vue-next';
import { useClientAuthStore } from '@/stores/clientAuth';

export type ClientBottomNavTab = 'square' | 'board' | 'requests' | 'me';

const props = defineProps<{
  activeTab: ClientBottomNavTab;
}>();

const clientAuth = useClientAuthStore();

const requestsTo = computed(() =>
  clientAuth.isLoggedIn ? '/client/me?tab=requests' : '/client/login'
);

const meTo = computed(() =>
  clientAuth.isLoggedIn ? '/client/me?tab=soul' : '/client/login'
);

const requestsBadgeCount = computed(() => {
  if (!clientAuth.isLoggedIn) return 0;
  if (clientAuth.stats.requestCount > 0) return clientAuth.stats.requestCount;
  if (clientAuth.stats.mutualCount > 0) return clientAuth.stats.mutualCount;
  return 0;
});

const requestsBadgeText = computed(() => {
  const n = requestsBadgeCount.value;
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
});

const boardUnreadText = computed(() => {
  if (!clientAuth.isLoggedIn) return '';
  const n =
    Math.max(0, Number(clientAuth.stats.unreadBoardReplyCount ?? 0)) +
    Math.max(0, Number(clientAuth.stats.unreadConfessionCount ?? 0));
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
});
</script>

<template>
  <nav
    aria-label="移动端主导航"
    class="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200/80 shadow-[0_-4px_20px_rgba(28,25,23,0.06)] pb-safe"
  >
    <div class="grid grid-cols-4 min-h-[58px] max-w-lg mx-auto">
      <!-- Tab 1: 首页 -->
      <RouterLink
        to="/"
        :aria-current="props.activeTab === 'square' ? 'page' : undefined"
        class="relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition active:scale-95"
        :class="
          props.activeTab === 'square'
            ? 'text-[#c41010]'
            : 'text-stone-500 hover:text-stone-800'
        "
      >
        <span
          v-if="props.activeTab === 'square'"
          aria-hidden="true"
          class="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#c41010]"
        />
        <Compass
          class="w-5 h-5 transition-transform"
          :class="props.activeTab === 'square' ? 'scale-105 stroke-[2.2]' : 'stroke-[1.8]'"
        />
        <span>首页</span>
      </RouterLink>

      <!-- Tab 2: 留言墙 -->
      <RouterLink
        to="/board"
        :aria-current="props.activeTab === 'board' ? 'page' : undefined"
        class="relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition active:scale-95"
        :class="
          props.activeTab === 'board'
            ? 'text-[#c41010]'
            : 'text-stone-500 hover:text-stone-800'
        "
      >
        <span
          v-if="props.activeTab === 'board'"
          aria-hidden="true"
          class="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#c41010]"
        />
        <span class="relative inline-flex items-center justify-center">
          <MessageSquareHeart
            class="w-5 h-5 transition-transform"
            :class="props.activeTab === 'board' ? 'scale-105 stroke-[2.2]' : 'stroke-[1.8]'"
          />
          <span
            v-if="boardUnreadText"
            class="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#c41010] text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums"
          >
            {{ boardUnreadText }}
          </span>
        </span>
        <span>留言墙</span>
      </RouterLink>

      <!-- Tab 3: 红娘 -->
      <RouterLink
        :to="requestsTo"
        :aria-current="props.activeTab === 'requests' ? 'page' : undefined"
        class="relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition active:scale-95"
        :class="
          props.activeTab === 'requests'
            ? 'text-[#c41010]'
            : 'text-stone-500 hover:text-stone-800'
        "
      >
        <span
          v-if="props.activeTab === 'requests'"
          aria-hidden="true"
          class="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#c41010]"
        />
        <span class="relative inline-flex items-center justify-center">
          <HeartHandshake
            class="w-5 h-5 transition-transform"
            :class="props.activeTab === 'requests' ? 'scale-105 stroke-[2.2]' : 'stroke-[1.8]'"
          />
          <span
            v-if="requestsBadgeText"
            class="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#c41010] text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums"
          >
            {{ requestsBadgeText }}
          </span>
        </span>
        <span>红娘</span>
      </RouterLink>

      <!-- Tab 4: 我的 -->
      <RouterLink
        :to="meTo"
        :aria-current="props.activeTab === 'me' ? 'page' : undefined"
        class="relative min-h-[52px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition active:scale-95"
        :class="
          props.activeTab === 'me'
            ? 'text-[#c41010]'
            : 'text-stone-500 hover:text-stone-800'
        "
      >
        <span
          v-if="props.activeTab === 'me'"
          aria-hidden="true"
          class="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#c41010]"
        />
        <UserCircle
          class="w-5 h-5 transition-transform"
          :class="props.activeTab === 'me' ? 'scale-105 stroke-[2.2]' : 'stroke-[1.8]'"
        />
        <span>我的</span>
      </RouterLink>
    </div>
  </nav>
</template>
