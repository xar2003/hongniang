<script setup lang="ts">
import { ref, watch } from 'vue';
import { Award, Check, Loader2 } from 'lucide-vue-next';
import {
  ALL_VERIFIED_BADGES,
  VERIFIED_BADGE_LABELS,
  type SubmissionItem,
  type VerifiedBadgeKey,
} from '@/types';
import { apiPost, ApiError } from '@/api/client';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
  detail: SubmissionItem;
}>();

const emit = defineEmits<{
  updated: [item: SubmissionItem];
  toast: [msg: string, tone?: 'success' | 'error'];
}>();

const localBadges = ref<VerifiedBadgeKey[]>([]);
const savingKey = ref<VerifiedBadgeKey | null>(null);

watch(
  () => [props.detail.id, props.detail.verifiedBadges] as const,
  () => {
    localBadges.value = Array.isArray(props.detail.verifiedBadges)
      ? [...props.detail.verifiedBadges]
      : [];
  },
  { immediate: true }
);

async function toggleBadge(key: VerifiedBadgeKey) {
  if (savingKey.value) return;
  const exists = localBadges.value.includes(key);
  const next = exists
    ? localBadges.value.filter((k) => k !== key)
    : [...localBadges.value, key];

  savingKey.value = key;
  try {
    const res = await apiPost<{ ok: true; verifiedBadges: VerifiedBadgeKey[]; item?: SubmissionItem }>(
      `/api/${props.mode}/submissions/${props.detail.id}/verified-badges`,
      { verifiedBadges: next }
    );
    localBadges.value = Array.isArray(res.verifiedBadges) ? res.verifiedBadges : next;
    emit('updated', {
      ...(res.item ?? props.detail),
      verifiedBadges: [...localBadges.value],
    });
    emit(
      'toast',
      exists
        ? `已取消「${VERIFIED_BADGE_LABELS[key]}」核验徽章`
        : `已点亮「${VERIFIED_BADGE_LABELS[key]}」核验金标`,
      'success'
    );
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '更新核验徽章失败', 'error');
  } finally {
    savingKey.value = null;
  }
}
</script>

<template>
  <div class="bg-white rounded-2xl border border-amber-200/75 p-3.5 space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <div class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
        <Award class="w-4 h-4 text-amber-500 shrink-0" />
        <span>红娘人工多维核验金标</span>
      </div>
      <span class="text-[11px] text-slate-400">
        已点亮 {{ localBadges.length }} / {{ ALL_VERIFIED_BADGES.length }}
      </span>
    </div>

    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="key in ALL_VERIFIED_BADGES"
        :key="key"
        type="button"
        :disabled="savingKey !== null"
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer disabled:opacity-60"
        :class="
          localBadges.includes(key)
            ? 'border-amber-400 bg-gradient-to-r from-[#fdf8ee] to-[#fef3c7] text-amber-900 shadow-2xs'
            : 'border-slate-200 bg-slate-50/70 text-slate-500 hover:border-amber-300 hover:text-amber-800'
        "
        @click="toggleBadge(key)"
      >
        <Loader2 v-if="savingKey === key" class="w-3 h-3 animate-spin" />
        <Check v-else-if="localBadges.includes(key)" class="w-3 h-3 text-amber-600" />
        <span>{{ VERIFIED_BADGE_LABELS[key] }}</span>
      </button>
    </div>
    <p class="text-[11px] text-slate-400 leading-relaxed">
      核查过毕业证、房产证、行驶证、工牌或实名信息后一键点亮，零接口成本在客户端展示信任金标。
    </p>
  </div>
</template>
