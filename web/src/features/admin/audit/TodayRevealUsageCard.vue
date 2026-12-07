<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import {
  ShieldAlert,
  ShieldCheck,
  Settings,
  AlertTriangle,
  Eye,
  UserCheck,
} from 'lucide-vue-next';
import type { TodayRevealUsageItem } from '@/types';

const props = defineProps<{
  usage: TodayRevealUsageItem[];
  dailyRevealLimit: number;
  loading: boolean;
  selectedOperatorId: string;
}>();

const emit = defineEmits<{
  (e: 'select-operator', userId: number): void;
}>();

function isHighRiskUsage(row: TodayRevealUsageItem): boolean {
  if (row.hitLimitToday > 0) return true;
  return row.limit > 0 && row.usedToday / row.limit >= 0.8;
}

function getUsagePercent(row: TodayRevealUsageItem): number {
  if (row.limit <= 0) return 0;
  return Math.min(100, Math.round((row.usedToday / row.limit) * 100));
}

const sortedRevealUsage = computed(() => {
  return [...props.usage].sort((a, b) => {
    if (b.hitLimitToday !== a.hitLimitToday) return b.hitLimitToday - a.hitLimitToday;
    const ratioA = a.limit > 0 ? a.usedToday / a.limit : a.usedToday;
    const ratioB = b.limit > 0 ? b.usedToday / b.limit : b.usedToday;
    if (ratioB !== ratioA) return ratioB - ratioA;
    return b.usedToday - a.usedToday;
  });
});

const todayTotalReveals = computed(() =>
  props.usage.reduce((sum, row) => sum + row.usedToday, 0)
);

const highRiskCount = computed(() =>
  props.usage.filter((row) => isHighRiskUsage(row)).length
);
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <div
      class="px-5 py-4 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div class="flex items-start sm:items-center gap-3">
        <div
          class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          :class="
            highRiskCount > 0
              ? 'bg-red-600 text-white shadow-xs shadow-red-900/20'
              : 'bg-slate-900 text-white'
          "
        >
          <ShieldAlert v-if="highRiskCount > 0" class="w-5 h-5" />
          <ShieldCheck v-else class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">今日红娘查看明文监控</h2>
            <span
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset"
              :class="
                dailyRevealLimit === 0
                  ? 'bg-amber-50 text-amber-800 ring-amber-600/25'
                  : 'bg-slate-100 text-slate-700 ring-slate-500/20'
              "
            >
              {{ dailyRevealLimit === 0 ? '当前策略：不限制' : `当前策略：每日上限 ${dailyRevealLimit} 次` }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            按北京时间自然日统计红娘查看客户明文联系方式次数（总管理员豁免）；达到 80% 或触发拦截将标红告警
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="inline-flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 tabular-nums">
          <span>
            今日累计查看：<strong class="text-slate-900">{{ todayTotalReveals }}</strong> 次
          </span>
          <span class="text-slate-300">|</span>
          <span>
            高风险预警：
            <strong :class="highRiskCount > 0 ? 'text-red-600' : 'text-emerald-700'">
              {{ highRiskCount }}
            </strong>
            人
          </span>
        </div>

        <RouterLink
          to="/admin/storage"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shrink-0"
        >
          <Settings class="w-3.5 h-3.5" />
          调整查看上限
        </RouterLink>
      </div>
    </div>

    <div class="p-5">
      <div
        v-if="loading && !usage.length"
        class="py-8 text-center text-sm text-slate-400"
      >
        正在加载今日红娘明文查看统计...
      </div>
      <div
        v-else-if="!sortedRevealUsage.length"
        class="py-8 text-center text-sm text-slate-400"
      >
        今日暂无红娘明文查看统计数据
      </div>

      <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        <button
          v-for="row in sortedRevealUsage"
          :key="row.userId"
          type="button"
          class="text-left rounded-2xl border p-4 transition relative group"
          :class="[
            isHighRiskUsage(row)
              ? 'bg-red-50/70 border-red-200 hover:border-red-400'
              : 'bg-slate-50/60 border-slate-200/80 hover:border-rose-300 hover:bg-white',
            selectedOperatorId === String(row.userId)
              ? 'ring-2 ring-rose-500 border-rose-500'
              : '',
          ]"
          @click="emit('select-operator', row.userId)"
        >
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <UserCheck
                  class="w-4 h-4 shrink-0"
                  :class="isHighRiskUsage(row) ? 'text-red-600' : 'text-slate-500'"
                />
                <span class="font-semibold text-sm text-slate-900 truncate">
                  {{ row.displayName }}
                </span>
              </div>
              <div class="text-[11px] text-slate-400 mt-0.5 truncate">@{{ row.username }}</div>
            </div>

            <!-- Alert Status Chip -->
            <span
              v-if="row.hitLimitToday > 0"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold shrink-0 shadow-2xs"
            >
              <AlertTriangle class="w-3 h-3" />
              拦截 {{ row.hitLimitToday }} 次
            </span>
            <span
              v-else-if="isHighRiskUsage(row)"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 ring-1 ring-inset ring-red-600/25 text-[10px] font-semibold shrink-0"
            >
              接近上限 {{ getUsagePercent(row) }}%
            </span>
            <span
              v-else-if="row.usedToday > 0"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[10px] font-medium shrink-0"
            >
              正常
            </span>
            <span
              v-else
              class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-400 text-[10px] shrink-0"
            >
              今日未查看
            </span>
          </div>

          <!-- Usage Numbers & Bar -->
          <div class="mt-3.5 space-y-1.5">
            <div class="flex items-baseline justify-between text-xs tabular-nums">
              <span class="text-slate-500 flex items-center gap-1">
                <Eye class="w-3.5 h-3.5" />
                今日查看次数
              </span>
              <span class="font-bold" :class="isHighRiskUsage(row) ? 'text-red-700' : 'text-slate-900'">
                {{ row.usedToday }}
                <span class="font-normal text-slate-400">
                  / {{ row.limit > 0 ? `${row.limit} 次` : '不限' }}
                </span>
              </span>
            </div>

            <div
              v-if="row.limit > 0"
              class="w-full h-2 rounded-full overflow-hidden"
              :class="isHighRiskUsage(row) ? 'bg-red-200/70' : 'bg-slate-200/80'"
            >
              <div
                class="h-full rounded-full transition-all duration-500"
                :class="
                  isHighRiskUsage(row)
                    ? 'bg-red-600'
                    : getUsagePercent(row) >= 50
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                "
                :style="{ width: `${row.usedToday > 0 ? Math.max(4, getUsagePercent(row)) : 0}%` }"
              />
            </div>
            <div v-else class="text-[11px] text-slate-400">
              未配置单日硬上限（建议前往系统设置开启防飞单限额）
            </div>
          </div>

          <div class="mt-2.5 flex items-center justify-between text-[11px]">
            <span
              :class="
                selectedOperatorId === String(row.userId)
                  ? 'text-rose-600 font-semibold'
                  : 'text-slate-400 group-hover:text-rose-600'
              "
            >
              {{
                selectedOperatorId === String(row.userId)
                  ? '已筛选该操作人日志（点击取消）'
                  : '点击筛选该红娘审计日志'
              }}
            </span>
          </div>
        </button>
      </div>
    </div>
  </section>
</template>
