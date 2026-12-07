<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { Lock, ArrowRight, Sparkles } from 'lucide-vue-next';
import type { SuccessStoryItem } from '@/types';

defineProps<{
  firstRowCount: number;
  guestPreviewLimit?: number;
  lockedRemainingCount: number;
  resolvedJoinUrl: string;
  celebrationStories: SuccessStoryItem[];
  showCelebrations: boolean;
}>();
</script>

<template>
  <section class="relative rounded-3xl overflow-hidden pt-2 pb-4 min-h-[430px] sm:min-h-[450px]">
    <!-- Blurred Silhouette Teaser Cards (4:5 Portrait Proportion) -->
    <div
      aria-hidden="true"
      class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 select-none pointer-events-none blur-[6px] opacity-65"
    >
      <div
        v-for="n in firstRowCount"
        :key="n"
        class="bg-white rounded-2xl border border-[#e8cc92]/70 overflow-hidden shadow-xs flex flex-col"
      >
        <div
          class="aspect-[4/5] relative flex items-center justify-center"
          :class="
            n % 2 === 1
              ? 'bg-gradient-to-br from-[#fef2f2] via-[#fdf8ee] to-[#f9edd4]'
              : 'bg-gradient-to-br from-[#f5f3ef] via-[#fbf8f5] to-[#fef2f2]'
          "
        >
          <div class="w-16 h-16 rounded-2xl bg-white/85 border border-white shadow-xs" />
          <span class="absolute top-3 left-3 h-5 w-20 rounded-full bg-[#c8923b]/70" />
          <span class="absolute top-3 right-3 h-5 w-16 rounded-full bg-emerald-600/60" />
        </div>
        <div class="p-4 space-y-3">
          <div class="flex gap-1.5">
            <div class="h-6 w-14 rounded-lg bg-stone-100" />
            <div class="h-6 w-16 rounded-lg bg-stone-100" />
            <div class="h-6 w-14 rounded-lg bg-stone-100" />
          </div>
          <div class="h-14 rounded-xl bg-[#fbf8f5] border border-stone-200/70" />
          <div class="grid grid-cols-2 gap-2.5 pt-0.5">
            <div class="h-11 rounded-xl bg-stone-100" />
            <div class="h-11 rounded-xl bg-[#fecaca]/80" />
          </div>
        </div>
      </div>
    </div>

    <!-- Soft Porcelain Gradient Veil + Centered Frosted-Glass Unlock Card -->
    <div
      class="absolute inset-0 bg-gradient-to-b from-[#fbf8f5]/45 via-[#fbf8f5]/80 to-[#fbf8f5]/95 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-6"
    >
      <div class="w-full max-w-xl rounded-3xl bg-white/95 backdrop-blur-md border border-[#e8cc92]/80 shadow-[0_14px_45px_rgba(196,16,16,0.10)] p-6 sm:p-8 text-center space-y-5">
        <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#c8923b] via-[#c41010] to-[#9f0d0d] text-white flex items-center justify-center mx-auto shadow-md ring-4 ring-[#fdf8ee]">
          <Lock class="w-7 h-7" />
        </div>

        <div class="space-y-2">
          <h2 class="text-lg sm:text-xl font-bold text-stone-900 leading-snug">
            <template v-if="guestPreviewLimit === 0">
              仅向实名嘉宾开放浏览 ·
              <template v-if="lockedRemainingCount > 0">
                共有 <span class="text-[#c41010] tabular-nums">{{ lockedRemainingCount }}</span> 位红娘严选嘉宾等待解锁
              </template>
              <template v-else>登录后即可浏览全库红娘严选嘉宾</template>
            </template>
            <template v-else>
              游客仅可免费预览
              <span v-if="typeof guestPreviewLimit === 'number'" class="tabular-nums">{{ guestPreviewLimit }}</span>
              <span v-else>部分</span>
              位 · 还有
              <span class="text-[#c41010] tabular-nums">{{ lockedRemainingCount }}</span>
              位红娘严选嘉宾等待解锁
            </template>
          </h2>
          <p class="text-xs sm:text-sm text-stone-500 leading-relaxed max-w-md mx-auto">
            扫码免费登记或使用嘉宾编号登录，即可解锁全部交友圈嘉宾、查看缘分契合度与心动互动，升级 VIP 尊享红娘一对一牵线
          </p>
        </div>

        <!-- Social Proof: Latest Real Success Stories -->
        <div
          v-if="showCelebrations && celebrationStories.length > 0"
          class="rounded-2xl bg-[#fdf8ee] border border-[#f0d7a3] px-3.5 py-2.5 text-left space-y-1.5"
        >
          <div
            v-for="(story, idx) in celebrationStories"
            :key="`unlock-story-${story.id}`"
            class="flex items-start gap-1.5 text-xs text-[#7a5215] leading-relaxed"
          >
            <span class="shrink-0 font-bold text-[#c41010]">
              {{ idx === 0 ? '🎊 最新喜报：' : '✨ 近期牵手：' }}
            </span>
            <span class="line-clamp-1 font-medium">{{ story.message }}</span>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
          <RouterLink
            to="/client/login"
            class="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-6 min-h-[48px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold shadow-sm transition active:scale-[0.98]"
          >
            <span>嘉宾登录解锁全部</span>
            <ArrowRight class="w-4 h-4" />
          </RouterLink>
          <RouterLink
            :to="resolvedJoinUrl"
            class="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-6 min-h-[48px] rounded-xl border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-sm font-semibold transition active:scale-[0.98]"
          >
            <Sparkles class="w-4 h-4 text-[#c8923b]" />
            <span>立即免费登记加入</span>
          </RouterLink>
        </div>
      </div>
    </div>
  </section>
</template>
