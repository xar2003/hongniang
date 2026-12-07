<script setup lang="ts">
import { computed } from 'vue';
import type { MemberStatus, MemberTier } from '@/types';
import { getShortTierLabel } from './membershipHelpers';

const props = withDefaults(
  defineProps<{
    tier?: MemberTier;
    status?: MemberStatus;
    daysLeft?: number | null;
    showFree?: boolean;
  }>(),
  {
    tier: 'free',
    status: 'free',
    daysLeft: null,
    showFree: false,
  }
);

const effectiveStatus = computed<MemberStatus>(() => {
  if (props.status) return props.status;
  return props.tier && props.tier !== 'free' ? 'active' : 'free';
});

const expiringLabel = computed(() => {
  if (props.daysLeft === null || props.daysLeft === undefined) return '⏰ VIP 即将到期';
  if (props.daysLeft <= 0) return '⏰ VIP 今日到期';
  return `⏰ VIP 剩${props.daysLeft}天`;
});
</script>

<template>
  <span
    v-if="effectiveStatus === 'active'"
    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-100 via-yellow-50 to-amber-100 text-amber-900 ring-1 ring-inset ring-amber-400/60 text-[10px] font-bold tracking-wide shadow-2xs"
    :title="`生效中 · ${getShortTierLabel(tier)}`"
  >
    👑 {{ getShortTierLabel(tier) }}
  </span>

  <span
    v-else-if="effectiveStatus === 'expiring_soon'"
    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-500/45 text-[10px] font-bold tabular-nums"
    :title="`${getShortTierLabel(tier)} 即将到期，请及时跟进续费`"
  >
    {{ expiringLabel }}
  </span>

  <span
    v-else-if="effectiveStatus === 'expired'"
    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-300/80 text-[10px] font-semibold"
    title="VIP 会员已过期，点击右侧会员按钮可续费延期"
  >
    VIP已过期
  </span>

  <span
    v-else-if="showFree"
    class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200 text-[10px] font-medium"
  >
    普通嘉宾
  </span>
</template>
