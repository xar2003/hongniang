<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import {
  User,
  Sparkles,
  Flame,
  X,
  ShieldCheck,
  BadgeCheck,
  HeartHandshake,
} from 'lucide-vue-next';
import { useClientAuthStore } from '@/stores/clientAuth';

defineProps<{
  orgName: string;
  resolvedJoinUrl: string;
  mutualBanner: { guestCode: string; displayTitle: string } | null;
}>();

const emit = defineEmits<{
  (e: 'open-match-from-banner'): void;
  (e: 'dismiss-mutual-banner'): void;
}>();

const route = useRoute();
const clientAuth = useClientAuthStore();

const desktopNavItems = [
  { to: '/', label: '缘分广场' },
  { to: '/board', label: '匿名留言墙' },
] as const;

const boardUnreadTotal = computed(
  () =>
    Math.max(0, Number(clientAuth.stats.unreadBoardReplyCount ?? 0)) +
    Math.max(0, Number(clientAuth.stats.unreadConfessionCount ?? 0))
);
</script>

<template>
  <!-- Top Sticky Header (Pure C-End Experience, Zero Staff Links) -->
  <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/80 shadow-[0_1px_12px_rgba(196,16,16,0.04)]">
    <div class="max-w-6xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-3">
      <!-- Brand Left -->
      <RouterLink to="/" class="flex items-center gap-2.5 min-w-0 group">
        <img
          src="/logo.png"
          :alt="orgName"
          class="w-10 h-10 rounded-xl object-cover shadow-xs ring-1 ring-[#e8cc92]/90 bg-[#c41010] shrink-0"
        />
        <div class="min-w-0">
          <div class="font-bold text-stone-900 text-base sm:text-lg leading-tight truncate group-hover:text-[#c41010] transition">
            {{ orgName }}
          </div>
          <div class="text-[11px] text-[#9a6b1f] font-medium truncate">
            实名核验 · 缘分交友圈
          </div>
        </div>
      </RouterLink>

      <!-- Desktop Center Nav Links (Hidden on Mobile to Keep Top Bar Ultra-Clean) -->
      <nav aria-label="主导航" class="hidden md:flex items-center gap-1">
        <RouterLink
          v-for="item in desktopNavItems"
          :key="item.to"
          :to="item.to"
          class="relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold transition whitespace-nowrap"
          :class="
            route.path === item.to
              ? 'bg-[#fef2f2] text-[#c41010]'
              : 'text-stone-600 hover:text-[#c41010] hover:bg-stone-50'
          "
        >
          <span>{{ item.label }}</span>
          <span
            v-if="item.to === '/board' && clientAuth.isLoggedIn && boardUnreadTotal > 0"
            class="px-1.5 py-0.5 rounded-full bg-[#c41010] text-white text-[10px] font-bold leading-none tabular-nums"
          >
            {{ boardUnreadTotal > 99 ? '99+' : boardUnreadTotal }}
          </span>
        </RouterLink>
      </nav>

      <!-- Actions Right -->
      <div class="flex items-center gap-2 sm:gap-3 shrink-0">
        <!-- Logged-in Client Pill -->
        <template v-if="clientAuth.isLoggedIn && clientAuth.profile">
          <RouterLink
            to="/client/me"
            class="relative inline-flex items-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] rounded-full bg-[#fef2f2] hover:bg-[#fee2e2]/80 border border-[#fecaca]/90 text-[#9f0d0d] text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
          >
            <User class="w-4 h-4 text-[#c41010] shrink-0" />
            <span class="hidden sm:inline">我的交友圈</span>
            <span class="font-mono text-[11px] sm:text-xs text-[#c41010]">
              ({{ clientAuth.profile.guestCode }})
            </span>
            <span
              v-if="clientAuth.stats.mutualCount > 0"
              class="absolute -top-1 -right-1 flex h-3.5 w-3.5"
              title="有新的互相心动"
            >
              <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#c41010] opacity-75" />
              <span class="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#c41010] ring-2 ring-white" />
            </span>
          </RouterLink>
        </template>

        <!-- Unauthenticated Visitor: Single Refined Crimson Pill -->
        <RouterLink
          v-else
          to="/client/login"
          class="inline-flex items-center justify-center gap-1.5 px-4 sm:px-5 min-h-[40px] rounded-full bg-[#c41010] hover:bg-[#9f0d0d] text-white text-xs sm:text-sm font-semibold shadow-xs transition active:scale-[0.98] whitespace-nowrap"
        >
          <Sparkles class="w-3.5 h-3.5 text-[#f0d7a3] shrink-0" />
          <span>登录 / 注册</span>
        </RouterLink>
      </div>
    </div>
  </header>

  <!-- Celebratory Mutual Like Banner -->
  <Transition
    enter-active-class="transition duration-300 ease-out"
    enter-from-class="opacity-0 -translate-y-3"
    enter-to-class="opacity-100 translate-y-0"
    leave-active-class="transition duration-200 ease-in"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 -translate-y-3"
  >
    <div
      v-if="mutualBanner"
      class="sticky top-16 z-20 px-3.5 pt-3"
    >
      <div class="max-w-3xl mx-auto rounded-2xl bg-gradient-to-r from-[#9f0d0d] via-[#c41010] to-[#b51414] text-white shadow-lg ring-1 ring-[#f0d7a3]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 text-sm font-medium leading-snug">
          <Flame class="w-5 h-5 text-[#f0d7a3] shrink-0" />
          <span>
            🎉 双向奔赴！TA 也对你心动了，已通知红娘，快点「请红娘牵线」把握缘分！
          </span>
        </div>
        <div class="flex items-center gap-2 ml-auto">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-full bg-[#fdf8ee] text-[#c41010] text-xs font-bold hover:bg-white transition min-h-[34px]"
            @click="emit('open-match-from-banner')"
          >
            立即请红娘牵线
          </button>
          <button
            type="button"
            aria-label="关闭提醒"
            class="p-1.5 rounded-full hover:bg-white/15 transition"
            @click="emit('dismiss-mutual-banner')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  </Transition>

  <!-- Celebration Ticker + Desktop-Only Editorial Hero Banner -->
  <div class="relative z-10 max-w-6xl w-full mx-auto px-3.5 sm:px-6 pt-3 sm:pt-5 space-y-3 md:space-y-4">
    <slot name="ticker" />

    <!-- Desktop Editorial Luxury Hero (Hidden on Mobile so 4:5 Cards Appear on Screen 1) -->
    <section class="hidden md:block relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-[#fdf8ee]/75 to-[#fef2f2]/85 border border-[#e8cc92]/70 shadow-xs py-5 px-7">
      <div class="absolute -top-12 -right-12 w-52 h-52 rounded-full bg-[#f0d7a3]/20 pointer-events-none" />
      <div class="absolute -bottom-16 left-1/3 w-44 h-44 rounded-full bg-[#c41010]/[0.04] pointer-events-none" />

      <div class="relative flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div class="space-y-1.5 min-w-0">
          <h1 class="text-2xl font-bold text-stone-900 tracking-tight">
            遇见认真奔赴婚姻的 TA
          </h1>
          <p class="text-sm text-stone-500 max-w-xl leading-relaxed">
            每位公开展示的嘉宾均由红娘人工实名核验并严格脱敏，让每一次心动都建立在真实、体面与安全之上。
          </p>
        </div>

        <!-- 3 Refined Champagne-Gold Trust Badges -->
        <div class="flex flex-wrap items-center gap-2 shrink-0">
          <span class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-xs font-semibold shadow-[0_1px_2px_rgba(200,146,59,0.08)]">
            <BadgeCheck class="w-3.5 h-3.5 text-[#c41010] shrink-0" />
            <span>红娘人工实名核验</span>
          </span>
          <span class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-xs font-semibold shadow-[0_1px_2px_rgba(200,146,59,0.08)]">
            <ShieldCheck class="w-3.5 h-3.5 text-[#c8923b] shrink-0" />
            <span>双相册脱敏隔离</span>
          </span>
          <span class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-xs font-semibold shadow-[0_1px_2px_rgba(200,146,59,0.08)]">
            <HeartHandshake class="w-3.5 h-3.5 text-[#c41010] shrink-0" />
            <span>专属顾问一对一牵线</span>
          </span>
        </div>
      </div>
    </section>

    <!-- Gentle info chip for logged-in user not yet public (visible on all viewports) -->
    <div
      v-if="clientAuth.isLoggedIn && clientAuth.profile && !clientAuth.profile.guestPublicVisible"
      class="rounded-2xl bg-[#fdf8ee] border border-[#e8cc92] px-3.5 sm:px-4 py-2.5 sm:py-3 text-xs sm:text-sm text-[#7a5215] flex items-start gap-2.5 leading-relaxed shadow-xs"
    >
      <Sparkles class="w-4 h-4 text-[#c8923b] shrink-0 mt-0.5" />
      <span>
        您的档案编号 <strong class="font-mono text-[#9f0d0d]">{{ clientAuth.profile.guestCode }}</strong> 已收录，专属红娘核验并上传展示照后即可上墙展示，现在即可自由浏览全库嘉宾与心动收藏，升级 VIP 即可尊享红娘一对一人工牵线！
      </span>
    </div>
  </div>
</template>
