<script setup lang="ts">
import { CheckCircle2, AlertTriangle } from 'lucide-vue-next';
import type { CompletenessReport, GuestDraft } from './publishTypes';

defineProps<{
  draft: GuestDraft;
  completeness: CompletenessReport;
}>();

const emit = defineEmits<{
  clearPaired: [];
}>();
</script>

<template>
  <div class="space-y-4">
    <!-- Paired protection alert -->
    <div
      v-if="draft.form.isPaired"
      class="rounded-2xl bg-gradient-to-r from-pink-50 via-rose-50/85 to-amber-50/85 border border-pink-300/90 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="space-y-1 min-w-0">
        <p class="text-xs sm:text-sm font-bold text-pink-900">
          💕 该嘉宾当前为「💕 已脱单」状态，已禁止展示在交友圈大厅
        </p>
        <p class="text-[11px] text-pink-800/85 leading-relaxed">
          系统已自动拦截误发上墙以保护脱单嘉宾隐私。如确认该嘉宾已恢复单身且需重新上墙展示，请手动点击右侧按钮解除脱单状态。
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-pink-300 bg-white hover:bg-pink-50 text-pink-700 text-xs font-semibold shadow-2xs transition shrink-0 cursor-pointer"
        @click="emit('clearPaired')"
      >
        取消脱单 · 恢复为单身
      </button>
    </div>

    <!-- Invalid status alert -->
    <div
      v-if="draft.submission.status === 'invalid'"
      class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-800"
    >
      <AlertTriangle class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <span>
        该档案当前状态为「无效作废」，批量发布接口会自动跳过作废记录；如需上墙，请先在详情中修改状态为有效或跟进中。
      </span>
    </div>

    <!-- Completeness Bar -->
    <div
      class="rounded-2xl border p-3.5 sm:p-4 space-y-2.5 transition"
      :class="
        completeness.score === completeness.total
          ? 'bg-emerald-50/85 border-emerald-200/90'
          : 'bg-amber-50/85 border-amber-200/90'
      "
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <CheckCircle2
            v-if="completeness.score === completeness.total"
            class="w-4.5 h-4.5 text-emerald-600 shrink-0"
          />
          <AlertTriangle v-else class="w-4.5 h-4.5 text-amber-600 shrink-0" />
          <span
            class="text-xs sm:text-sm font-bold"
            :class="completeness.score === completeness.total ? 'text-emerald-900' : 'text-amber-900'"
          >
            <template v-if="completeness.score === completeness.total">
              完整度 7/7 · 资料齐全，可直接发布上墙！
            </template>
            <template v-else>
              完整度 {{ completeness.score }}/{{ completeness.total }} · 建议补齐：{{ completeness.missing.join('、') }}
            </template>
          </span>
        </div>
        <span
          class="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full"
          :class="
            completeness.score === completeness.total
              ? 'bg-emerald-100 text-emerald-800'
              : 'bg-amber-100 text-amber-800'
          "
        >
          {{ Math.round((completeness.score / completeness.total) * 100) }}%
        </span>
      </div>
      <div class="grid grid-cols-7 gap-1">
        <div
          v-for="step in 7"
          :key="step"
          class="h-1.5 rounded-full transition-all"
          :class="
            step <= completeness.score
              ? completeness.score === 7
                ? 'bg-emerald-500'
                : 'bg-amber-500'
              : 'bg-white/80'
          "
        />
      </div>
    </div>
  </div>
</template>
