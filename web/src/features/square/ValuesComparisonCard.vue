<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { Sparkles, CheckCircle2, MessageCircle, ArrowRight } from 'lucide-vue-next';
import {
  MARRIAGE_VALUES_QUESTIONS,
  type ValuesAnswersMap,
  type ValuesComparisonItem,
} from '@/types';

const props = defineProps<{
  myValues?: ValuesAnswersMap;
  targetValues?: ValuesAnswersMap;
  isLoggedIn: boolean;
}>();

const comparisonRows = computed<ValuesComparisonItem[]>(() => {
  const target = props.targetValues || {};
  const mine = props.myValues || {};
  const out: ValuesComparisonItem[] = [];

  for (const q of MARRIAGE_VALUES_QUESTIONS) {
    const targetAns = (target[q.key] || '').trim();
    if (!targetAns) continue;
    const myAns = (mine[q.key] || '').trim();
    out.push({
      key: q.key,
      label: q.label,
      myAnswer: myAns,
      targetAnswer: targetAns,
      matched: Boolean(myAns && myAns === targetAns),
    });
  }
  return out;
});

const overlapCount = computed(
  () => comparisonRows.value.filter((row) => Boolean(row.myAnswer)).length
);

const matchedCount = computed(
  () => comparisonRows.value.filter((row) => row.matched).length
);

const canCompare = computed(() => props.isLoggedIn && overlapCount.value > 0);
</script>

<template>
  <section
    v-if="comparisonRows.length > 0"
    class="rounded-2xl bg-gradient-to-br from-[#fdf8ee]/80 via-white to-[#fef2f2]/60 border border-[#e8cc92]/80 p-4 space-y-3"
  >
    <!-- Header -->
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h4 class="text-sm font-bold text-stone-900 flex items-center gap-1.5">
        <Sparkles class="w-4 h-4 text-[#c8923b] shrink-0" />
        <span>婚恋三观核心问答</span>
      </h4>

      <span
        v-if="canCompare"
        class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[11px] font-bold shadow-xs tabular-nums"
      >
        ✨ 三观默契对碰：{{ overlapCount }} 题中 {{ matchedCount }} 题同频
      </span>
      <span
        v-else
        class="px-2.5 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[11px] font-semibold"
      >
        TA 已答 {{ comparisonRows.length }} / {{ MARRIAGE_VALUES_QUESTIONS.length }} 题
      </span>
    </div>

    <!-- Rows -->
    <div class="space-y-2">
      <div
        v-for="row in comparisonRows"
        :key="row.key"
        class="rounded-xl bg-white/95 border px-3 py-2.5 space-y-1.5"
        :class="
          canCompare && row.myAnswer
            ? row.matched
              ? 'border-emerald-200/90'
              : 'border-amber-200/90'
            : 'border-stone-200/75'
        "
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-xs font-semibold text-stone-700">{{ row.label }}</span>

          <template v-if="canCompare && row.myAnswer">
            <span
              v-if="row.matched"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold"
            >
              <CheckCircle2 class="w-3 h-3" />
              <span>✅ 同频一致</span>
            </span>
            <span
              v-else
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold"
            >
              <MessageCircle class="w-3 h-3" />
              <span>💬 可沟通差异</span>
            </span>
          </template>
        </div>

        <div class="text-xs leading-relaxed space-y-1">
          <div class="flex items-baseline gap-1.5">
            <span class="text-[11px] text-stone-400 shrink-0">TA：</span>
            <span class="font-medium text-stone-800">{{ row.targetAnswer }}</span>
          </div>
          <div
            v-if="canCompare && row.myAnswer && !row.matched"
            class="flex items-baseline gap-1.5"
          >
            <span class="text-[11px] text-amber-700/80 shrink-0">我：</span>
            <span class="font-medium text-amber-900">{{ row.myAnswer }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Friendly Prompt when Viewer Hasn't Answered Yet -->
    <div
      v-if="!canCompare"
      class="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-[#fdf8ee] border border-[#e8cc92]/80 px-3.5 py-2.5"
    >
      <span class="text-xs text-[#7a5215]">
        {{
          isLoggedIn
            ? '补充你的婚恋三观答案，即可实时对比你们的默契同频度'
            : '登录后填写婚恋三观 6 题，立即查看你与 TA 的三观默契度'
        }}
      </span>
      <RouterLink
        to="/client/me?tab=soul&open=values"
        class="inline-flex items-center gap-1 text-xs font-bold text-[#c41010] hover:underline shrink-0"
      >
        <span>去填我的 6 道三观题，看我们合不合拍</span>
        <ArrowRight class="w-3.5 h-3.5" />
      </RouterLink>
    </div>
  </section>
</template>
