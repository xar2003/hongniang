<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { CheckCircle2, ArrowRight } from 'lucide-vue-next';

const props = defineProps<{
  dueFollowUpCount: number;
  pendingMatchRequestCount: number;
  pendingProfileRequestCount: number;
  memberExpiringSoonCount: number;
  expiringSoonCount: number;
  requestsRoute: string;
  profileRequestsRoute: string;
}>();

const emit = defineEmits<{
  'filter-followup': [];
  'filter-vip-expiring': [];
  'filter-protection-expiring': [];
}>();

const totalPending = computed(
  () =>
    Math.max(0, props.dueFollowUpCount) +
    Math.max(0, props.pendingMatchRequestCount) +
    Math.max(0, props.pendingProfileRequestCount) +
    Math.max(0, props.memberExpiringSoonCount) +
    Math.max(0, props.expiringSoonCount)
);
</script>

<template>
  <!-- Calm 1-Line Zero-Pending Pill -->
  <section
    v-if="totalPending === 0"
    class="rounded-xl bg-emerald-50/80 border border-emerald-200/75 px-3 py-2 flex items-center gap-2 text-xs text-emerald-800 font-medium"
  >
    <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
    <span class="truncate">✅ 今日关键待办已全部清零，可点开嘉宾详情使用「✨ 找对象」主动撮合</span>
  </section>

  <!-- Compact Single-Row Horizontal Scroll Action Strip -->
  <section
    v-else
    class="rounded-2xl bg-gradient-to-r from-[#fff8f6] via-white to-[#fffbeb] border border-rose-200/75 px-3.5 py-2.5 shadow-2xs space-y-2"
  >
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0">
        <span class="text-xs sm:text-sm font-bold text-slate-900 whitespace-nowrap">🎯 今日待办</span>
        <span
          class="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums shrink-0"
        >
          {{ totalPending }} 项
        </span>
      </div>
      <span class="text-[11px] text-slate-400 truncate hidden sm:inline">点击直达筛查或审核</span>
    </div>

    <div class="flex items-center overflow-x-auto no-scrollbar gap-2 pb-0.5 -mx-0.5 px-0.5">
      <button
        v-if="dueFollowUpCount > 0"
        type="button"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300/80 text-amber-900 text-xs font-semibold transition cursor-pointer shadow-2xs whitespace-nowrap shrink-0 min-h-[34px]"
        @click="emit('filter-followup')"
      >
        <span>📞 今日待跟进 ({{ dueFollowUpCount }})</span>
        <ArrowRight class="w-3 h-3 opacity-70" />
      </button>

      <RouterLink
        v-if="pendingMatchRequestCount > 0"
        :to="requestsRoute"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300/80 text-rose-800 text-xs font-semibold transition shadow-2xs whitespace-nowrap shrink-0 min-h-[34px]"
      >
        <span>💌 待受理牵线 ({{ pendingMatchRequestCount }})</span>
        <ArrowRight class="w-3 h-3 opacity-70" />
      </RouterLink>

      <RouterLink
        v-if="pendingProfileRequestCount > 0"
        :to="profileRequestsRoute"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-300/80 text-teal-800 text-xs font-semibold transition shadow-2xs whitespace-nowrap shrink-0 min-h-[34px]"
      >
        <span>📝 资料变更待审 ({{ pendingProfileRequestCount }})</span>
        <ArrowRight class="w-3 h-3 opacity-70" />
      </RouterLink>

      <button
        v-if="memberExpiringSoonCount > 0"
        type="button"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-100/90 to-yellow-50 hover:from-amber-200/80 border border-amber-400/80 text-amber-950 text-xs font-semibold transition cursor-pointer shadow-2xs whitespace-nowrap shrink-0 min-h-[34px]"
        @click="emit('filter-vip-expiring')"
      >
        <span>👑 VIP 7天内到期 ({{ memberExpiringSoonCount }})</span>
        <ArrowRight class="w-3 h-3 opacity-70" />
      </button>

      <button
        v-if="expiringSoonCount > 0"
        type="button"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-300/80 text-orange-900 text-xs font-semibold transition cursor-pointer shadow-2xs whitespace-nowrap shrink-0 min-h-[34px]"
        @click="emit('filter-protection-expiring')"
      >
        <span>⏰ 保护期到期 ({{ expiringSoonCount }})</span>
        <ArrowRight class="w-3 h-3 opacity-70" />
      </button>
    </div>
  </section>
</template>
