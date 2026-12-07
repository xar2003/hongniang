<script setup lang="ts">
import { Layers, Globe, Sparkles, CheckSquare, BadgeCheck, UserCheck } from 'lucide-vue-next';
import { formatMoney } from '@/api/client';

defineProps<{
  mode: 'matchmaker' | 'admin';
  selectedCount: number;
  maxBatchSelect?: number;
  settleableCount?: number;
  commissionTotal?: number;
}>();

const emit = defineEmits<{
  clear: [];
  publishBatch: [];
  exportBatch: [];
  settleBatch: [];
  reassignBatch: [];
}>();
</script>

<template>
  <!-- Matchmaker Batch Action Bar -->
  <section
    v-if="mode === 'matchmaker' && selectedCount > 0"
    class="bg-rose-50/95 border border-rose-200 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs"
  >
    <div class="flex items-center gap-2.5 flex-wrap">
      <span class="inline-flex items-center gap-1.5 rounded-full bg-rose-600 text-white px-3 py-1 text-xs font-bold tabular-nums">
        <Layers class="w-3.5 h-3.5" />
        已选 {{ selectedCount }} 位嘉宾
      </span>
      <span class="text-xs text-rose-700/80">
        上限 {{ maxBatchSelect ?? 12 }} 位，支持一键上墙或导出推荐合集
      </span>
      <button
        type="button"
        class="text-xs font-medium text-slate-500 hover:text-rose-700 underline underline-offset-2 transition"
        @click="emit('clear')"
      >
        清空
      </button>
    </div>
    <div class="flex flex-wrap items-center gap-2 shrink-0">
      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#c41010] to-[#e11d48] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-2xs transition min-h-[42px]"
        @click="emit('publishBatch')"
      >
        <Globe class="w-4 h-4" />
        发布到交友圈 ({{ selectedCount }}人)
      </button>
      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 text-xs sm:text-sm font-semibold shadow-2xs transition min-h-[42px]"
        @click="emit('exportBatch')"
      >
        <Sparkles class="w-4 h-4" />
        导出精选嘉宾推荐（合集图/单卡/文案）
      </button>
    </div>
  </section>

  <!-- Admin Batch Publish & Settlement Bar -->
  <div
    v-else-if="mode === 'admin' && selectedCount > 0"
    class="rounded-2xl bg-rose-50/90 border border-rose-200/90 px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
  >
    <div class="flex items-center gap-2.5 text-sm text-rose-950 flex-wrap">
      <div class="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
        <CheckSquare class="w-4 h-4" />
      </div>
      <div class="leading-snug">
        <span>已选 <strong class="text-rose-700 tabular-nums">{{ selectedCount }}</strong> 条客户</span>
        <span class="mx-1.5 text-rose-300">·</span>
        <span>可结算 <strong class="text-rose-700 tabular-nums">{{ settleableCount ?? 0 }}</strong> 单</span>
        <span v-if="(settleableCount ?? 0) > 0" class="mx-1.5 text-rose-300">·</span>
        <span v-if="(settleableCount ?? 0) > 0">
          涉及应发提成总额
          <strong class="text-rose-700 font-bold tabular-nums">{{ formatMoney(commissionTotal ?? 0) }}</strong>
        </span>
      </div>
    </div>

    <div class="flex items-center gap-2 shrink-0 flex-wrap">
      <button
        type="button"
        class="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-100/70 border border-rose-200 text-rose-700 text-xs font-semibold transition"
        @click="emit('clear')"
      >
        清空选择
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
        @click="emit('reassignBatch')"
      >
        <UserCheck class="w-4 h-4" />
        批量派单给红娘 ({{ selectedCount }}人)
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#c41010] to-[#e11d48] hover:opacity-95 text-white text-xs font-semibold shadow-xs transition"
        @click="emit('publishBatch')"
      >
        <Globe class="w-4 h-4" />
        批量发布到交友圈 ({{ Math.min(selectedCount, 20) }}人)
      </button>
      <button
        type="button"
        :disabled="(settleableCount ?? 0) === 0"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-xs transition"
        @click="emit('settleBatch')"
      >
        <BadgeCheck class="w-4 h-4" />
        一键批量结清提成 (可结算 {{ settleableCount ?? 0 }} 单)
      </button>
    </div>
  </div>
</template>
