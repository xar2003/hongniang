<script setup lang="ts">
import { computed } from 'vue';
import { BarChart3 } from 'lucide-vue-next';
import type { FunnelStageItem } from '@/types';

const props = defineProps<{
  stages: FunnelStageItem[];
  loading: boolean;
  dateRangeLabel: string;
}>();

const FUNNEL_GRADIENTS: string[] = [
  'linear-gradient(90deg, #8F0B0B 0%, #C41010 100%)',
  'linear-gradient(90deg, #A70E0E 0%, #D11F1F 100%)',
  'linear-gradient(90deg, #B91616 0%, #D93824 100%)',
  'linear-gradient(90deg, #C41010 0%, #CA5E2A 100%)',
  'linear-gradient(90deg, #C64D24 0%, #C88334 100%)',
  'linear-gradient(90deg, #C41010 0%, #C8923B 100%)',
  'linear-gradient(90deg, #A87526 0%, #C8923B 62%, #E2B35B 100%)',
];

const maxFunnelCount = computed(() => {
  const maxVal = props.stages.reduce((max, item) => Math.max(max, item.count), 0);
  return Math.max(maxVal, 1);
});

function getFunnelBarWidth(stage: FunnelStageItem): number {
  if (stage.count <= 0) return 2;
  const pct = (stage.count / maxFunnelCount.value) * 100;
  return Math.min(100, Math.max(6, Math.round(pct * 10) / 10));
}

function getFunnelBarGradient(index: number): string {
  return FUNNEL_GRADIENTS[Math.min(index, FUNNEL_GRADIENTS.length - 1)] || FUNNEL_GRADIENTS[0];
}

function formatRate(rate: number | undefined | null): string {
  const n = Number(rate ?? 0);
  if (!Number.isFinite(n)) return '0.0';
  return n.toFixed(1);
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 space-y-4">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-center gap-2.5">
        <div
          class="w-9 h-9 rounded-xl bg-linear-to-br from-[#C41010] to-[#9F0D0D] text-white flex items-center justify-center shrink-0 shadow-xs"
        >
          <BarChart3 class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">📊 全链路经营转化漏斗</h2>
            <span
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-[#FDF8EE] text-[#A87526] ring-1 ring-inset ring-[#F0D7A3]"
            >
              {{ dateRangeLabel }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            建档总数 → 有效核实 → 上墙公开 → 参与牵线 → 安排约见 → 牵手脱单 → 签约成交，洞察每环节转化效率
          </p>
        </div>
      </div>

      <div
        v-if="stages.length >= 2"
        class="flex items-center gap-2 flex-wrap text-xs shrink-0"
      >
        <span
          class="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] text-[#9F0D0D] ring-1 ring-inset ring-[#FECACA] px-2.5 py-1 font-semibold tabular-nums"
        >
          最终转化 {{ formatRate(stages[stages.length - 1].rateFromTotal) }}%
        </span>
      </div>
    </div>

    <div v-if="loading && !stages.length" class="py-8 text-center text-sm text-slate-400">
      正在加载全链路经营转化漏斗...
    </div>

    <div v-else-if="!stages.length" class="py-8 text-center text-sm text-slate-400">
      当前统计区间暂无转化漏斗数据
    </div>

    <div v-else class="space-y-2.5">
      <div
        v-for="(stage, idx) in stages"
        :key="stage.key"
        class="rounded-xl border border-slate-100 hover:border-[#F0D7A3] bg-[#FBF8F5]/60 hover:bg-[#FDF8EE]/45 px-3.5 py-2.5 transition"
      >
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-2.5 lg:items-center">
          <!-- Stage Index & Name -->
          <div class="lg:col-span-3 flex items-center justify-between lg:justify-start gap-2.5 min-w-0">
            <div class="flex items-center gap-2.5 min-w-0">
              <span
                class="inline-flex items-center justify-center w-6 h-6 rounded-lg text-[11px] font-bold tabular-nums shrink-0"
                :class="
                  idx >= stages.length - 2
                    ? 'bg-[#FDF8EE] text-[#A87526] ring-1 ring-[#F0D7A3]'
                    : 'bg-[#FEF2F2] text-[#C41010] ring-1 ring-[#FECACA]'
                "
              >
                {{ String(idx + 1).padStart(2, '0') }}
              </span>
              <span class="text-sm font-semibold text-slate-900 truncate">{{ stage.label }}</span>
            </div>

            <!-- Mobile Count -->
            <span class="lg:hidden text-sm font-extrabold text-[#9F0D0D] tabular-nums shrink-0">
              {{ stage.count }}
            </span>
          </div>

          <!-- Horizontal Tapered Bar -->
          <div class="lg:col-span-5 flex items-center gap-3">
            <div
              class="relative flex-1 h-7 rounded-lg bg-white border border-slate-200/80 overflow-hidden shadow-2xs"
            >
              <div
                class="h-full rounded-lg transition-all duration-500 ease-out flex items-center justify-end pr-2.5"
                :style="{
                  width: `${getFunnelBarWidth(stage)}%`,
                  background: getFunnelBarGradient(idx),
                }"
              >
                <span
                  v-if="getFunnelBarWidth(stage) >= 18"
                  class="text-[11px] font-bold text-white tabular-nums drop-shadow-2xs whitespace-nowrap"
                >
                  {{ stage.count }}
                </span>
              </div>
              <span
                v-if="getFunnelBarWidth(stage) < 18"
                class="absolute top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-700 tabular-nums whitespace-nowrap"
                :style="{ left: `calc(${getFunnelBarWidth(stage)}% + 8px)` }"
              >
                {{ stage.count }}
              </span>
            </div>
          </div>

          <!-- Exact Count & Step/Total Conversion Badges -->
          <div class="lg:col-span-4 flex items-center justify-between lg:justify-end gap-2 flex-wrap text-xs tabular-nums">
            <span class="hidden lg:inline-block min-w-12 text-right font-extrabold text-slate-900 text-sm">
              {{ stage.count }}
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-md font-medium ring-1 ring-inset"
              :class="
                idx === 0
                  ? 'bg-slate-100 text-slate-600 ring-slate-300/70'
                  : 'bg-[#FDF8EE] text-[#9A6B1F] ring-[#F0D7A3]'
              "
            >
              较上步 {{ formatRate(stage.rateFromPrev) }}%
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FEF2F2] text-[#9F0D0D] ring-1 ring-inset ring-[#FECACA]/80 font-semibold"
            >
              占总数 {{ formatRate(stage.rateFromTotal) }}%
            </span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
