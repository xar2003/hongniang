<script setup lang="ts">
import { computed } from 'vue';
import { STATUS_LABELS, type SubmissionStatus } from '@/types';

const props = defineProps<{
  status: SubmissionStatus;
  isCollision?: boolean;
  isPaired?: boolean;
}>();

const badgeClass = computed(() => {
  switch (props.status) {
    case 'new':
      return 'bg-sky-50 text-sky-700 ring-sky-600/20';
    case 'verified':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20';
    case 'matched':
      return 'bg-violet-50 text-violet-700 ring-violet-600/20';
    case 'deal':
      return 'bg-amber-50 text-amber-700 ring-amber-600/25';
    case 'settled':
      return 'bg-rose-50 text-rose-700 ring-rose-600/25';
    case 'invalid':
      return 'bg-slate-100 text-slate-500 ring-slate-500/20';
    default:
      return 'bg-slate-100 text-slate-600 ring-slate-500/20';
  }
});
</script>

<template>
  <span class="inline-flex items-center gap-1.5 flex-wrap">
    <span
      class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
      :class="badgeClass"
    >
      {{ STATUS_LABELS[status] || status }}
    </span>
    <span
      v-if="isPaired"
      class="inline-flex items-center rounded-full bg-pink-50 px-2 py-0.5 text-xs font-semibold text-pink-700 ring-1 ring-inset ring-pink-500/30"
      title="已脱单，档案已自动撤出交友圈大厅"
    >
      💕 已脱单
    </span>
    <span
      v-if="isCollision"
      class="inline-flex items-center rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-700 ring-1 ring-inset ring-orange-600/25"
      title="命中保护期，提成仍锁定归原红娘"
    >
      保护期撞单
    </span>
  </span>
</template>
