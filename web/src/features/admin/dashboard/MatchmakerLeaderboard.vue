<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowRight, ExternalLink } from 'lucide-vue-next';
import { formatMoney } from '@/api/client';
import type { MatchmakerStat } from '@/types';

const props = defineProps<{
  stats: MatchmakerStat[];
  loading: boolean;
  dateRangeLabel: string;
}>();

const totalsRow = computed(() => {
  const sums = props.stats.reduce(
    (acc, row) => {
      acc.totalCount += row.totalCount;
      acc.verifiedCount += row.verifiedCount;
      acc.matchedCount += row.matchedCount;
      acc.matchRequestCount += row.matchRequestCount ?? 0;
      acc.pairedCount += row.pairedCount ?? 0;
      acc.dealCount += row.dealCount;
      acc.settledCount += row.settledCount;
      acc.invalidCount += row.invalidCount;
      acc.collisionCount += row.collisionCount;
      acc.dealAmountFen += Math.round((row.dealAmount || 0) * 100);
      acc.totalCommissionFen += Math.round((row.totalCommission || 0) * 100);
      acc.settledCommissionFen += Math.round((row.settledCommission || 0) * 100);
      acc.pendingCommissionFen += Math.round((row.pendingCommission || 0) * 100);
      return acc;
    },
    {
      totalCount: 0,
      verifiedCount: 0,
      matchedCount: 0,
      matchRequestCount: 0,
      pairedCount: 0,
      dealCount: 0,
      settledCount: 0,
      invalidCount: 0,
      collisionCount: 0,
      dealAmountFen: 0,
      totalCommissionFen: 0,
      settledCommissionFen: 0,
      pendingCommissionFen: 0,
    }
  );

  const pairRate = sums.totalCount > 0 ? (sums.pairedCount / sums.totalCount) * 100 : 0;

  return {
    totalCount: sums.totalCount,
    verifiedCount: sums.verifiedCount,
    matchedCount: sums.matchedCount,
    matchRequestCount: sums.matchRequestCount,
    pairedCount: sums.pairedCount,
    pairRate,
    dealCount: sums.dealCount,
    settledCount: sums.settledCount,
    invalidCount: sums.invalidCount,
    collisionCount: sums.collisionCount,
    dealAmount: sums.dealAmountFen / 100,
    totalCommission: sums.totalCommissionFen / 100,
    settledCommission: sums.settledCommissionFen / 100,
    pendingCommission: sums.pendingCommissionFen / 100,
  };
});
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <div class="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div>
        <h2 class="text-base font-semibold text-slate-900">红娘业绩与提成统计表</h2>
        <p class="text-xs text-slate-500 mt-0.5">
          统计口径：按提成归属红娘（{{ dateRangeLabel }}），直观核对成交单数、合同金额与已发/待发提成
        </p>
      </div>
      <RouterLink
        to="/admin/submissions"
        class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
      >
        进入全量客户明细
        <ExternalLink class="w-3.5 h-3.5" />
      </RouterLink>
    </div>

    <!-- Mobile Cards View -->
    <div class="md:hidden divide-y divide-slate-100">
      <div v-if="loading && !stats.length" class="py-10 text-center text-sm text-slate-400">
        正在加载业绩统计...
      </div>
      <div v-else-if="!stats.length" class="py-10 text-center text-sm text-slate-400">
        暂无红娘业绩统计数据
      </div>
      <div
        v-for="row in stats"
        :key="`mobile-${row.matchmakerId}`"
        class="p-4 space-y-3"
      >
        <div class="flex items-center justify-between gap-2">
          <div>
            <div class="flex items-center gap-2">
              <span class="font-semibold text-slate-900">{{ row.displayName }}</span>
              <span
                class="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset"
                :class="
                  row.isActive
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                "
              >
                {{ row.isActive ? '启用中' : '已停用' }}
              </span>
            </div>
            <div class="text-xs text-slate-400 mt-0.5">@{{ row.username }}</div>
          </div>
          <RouterLink
            :to="{ path: '/admin/submissions', query: { ownerId: String(row.matchmakerId) } }"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold"
          >
            查看客户
            <ArrowRight class="w-3 h-3" />
          </RouterLink>
        </div>

        <div class="grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div class="rounded-xl bg-slate-50 px-2.5 py-2">
            <div class="text-slate-400">区间线索 / 核实</div>
            <div class="font-bold text-slate-900 mt-0.5">
              {{ row.totalCount }}
              <span class="text-emerald-700 font-semibold">/ {{ row.verifiedCount }}</span>
            </div>
          </div>
          <div class="rounded-xl bg-[#FEF2F2]/70 px-2.5 py-2">
            <div class="text-[#9F0D0D]/80">牵线单数</div>
            <div class="font-bold text-[#C41010] mt-0.5">{{ row.matchRequestCount ?? 0 }} 单</div>
          </div>
          <div class="rounded-xl bg-[#FDF8EE] border border-[#F0D7A3]/70 px-2.5 py-2">
            <div class="text-[#9A6B1F]">脱单/牵手率</div>
            <div class="font-bold text-[#9F0D0D] mt-0.5">
              {{ row.pairedCount ?? 0 }}人 / {{ (row.pairRate ?? 0).toFixed(1) }}%
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2 text-xs tabular-nums pt-1 border-t border-slate-100">
          <div>
            <span class="text-slate-400">成交 / 结单：</span>
            <strong class="text-amber-700">{{ row.dealCount }}</strong>
            <span class="text-slate-300 mx-0.5">/</span>
            <strong class="text-rose-600">{{ row.settledCount }}</strong>
          </div>
          <div class="text-right">
            <span class="text-slate-400">成交额：</span>
            <strong class="text-slate-900">{{ formatMoney(row.dealAmount) }}</strong>
          </div>
          <div>
            <span class="text-slate-400">应发提成：</span>
            <strong class="text-sky-700">{{ formatMoney(row.totalCommission) }}</strong>
          </div>
          <div class="text-right">
            <span class="text-slate-400">待发：</span>
            <strong :class="row.pendingCommission > 0 ? 'text-rose-600' : 'text-slate-400'">
              {{ formatMoney(row.pendingCommission) }}
            </strong>
          </div>
        </div>
      </div>
    </div>

    <!-- Desktop Table View -->
    <div class="hidden md:block overflow-x-auto">
      <table class="w-full min-w-[1340px] text-left border-collapse">
        <thead>
          <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
            <th class="py-3 pl-5 pr-3">红娘姓名</th>
            <th class="py-3 px-2.5">账号状态</th>
            <th class="py-3 px-2.5 text-right">区间线索</th>
            <th class="py-3 px-2.5 text-right">已核实</th>
            <th class="py-3 px-2.5 text-right">跟进中</th>
            <th class="py-3 px-2.5 text-right text-[#C41010] whitespace-nowrap">牵线单数</th>
            <th class="py-3 px-2.5 text-right text-[#A87526] whitespace-nowrap">脱单/牵手率</th>
            <th class="py-3 px-2.5 text-right text-amber-700">已成交</th>
            <th class="py-3 px-2.5 text-right text-rose-700">已结单</th>
            <th class="py-3 px-2.5 text-right">无效</th>
            <th class="py-3 px-2.5 text-right">撞单</th>
            <th class="py-3 px-2.5 text-right text-slate-800">总成交额</th>
            <th class="py-3 px-2.5 text-right text-sky-700">应发提成</th>
            <th class="py-3 px-2.5 text-right text-emerald-700">已发</th>
            <th class="py-3 px-2.5 text-right text-rose-700">待发</th>
            <th class="py-3 pl-2.5 pr-5 text-right">快捷查看</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 text-sm">
          <tr v-if="loading && !stats.length">
            <td colspan="16" class="py-10 text-center text-slate-400">正在加载业绩统计...</td>
          </tr>
          <tr v-else-if="!stats.length">
            <td colspan="16" class="py-10 text-center text-slate-400">暂无红娘业绩统计数据</td>
          </tr>
          <tr
            v-for="row in stats"
            :key="row.matchmakerId"
            class="hover:bg-rose-50/30 transition-colors"
          >
            <td class="py-3.5 pl-5 pr-3">
              <div class="font-medium text-slate-900">{{ row.displayName }}</div>
              <div class="text-xs text-slate-400">@{{ row.username }}</div>
            </td>
            <td class="py-3.5 px-2.5">
              <span
                class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap"
                :class="
                  row.isActive
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                "
              >
                {{ row.isActive ? '启用中' : '已停用' }}
              </span>
            </td>
            <td class="py-3.5 px-2.5 text-right font-semibold text-slate-900 tabular-nums">
              {{ row.totalCount }}
            </td>
            <td class="py-3.5 px-2.5 text-right text-emerald-700 tabular-nums">
              {{ row.verifiedCount }}
            </td>
            <td class="py-3.5 px-2.5 text-right text-violet-700 tabular-nums">
              {{ row.matchedCount }}
            </td>
            <td class="py-3.5 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
              <span :class="(row.matchRequestCount ?? 0) > 0 ? 'text-[#C41010]' : 'text-slate-400'">
                {{ row.matchRequestCount ?? 0 }}
              </span>
            </td>
            <td class="py-3.5 px-2.5 text-right tabular-nums whitespace-nowrap">
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ring-1 ring-inset"
                :class="
                  (row.pairedCount ?? 0) > 0
                    ? 'bg-[#FDF8EE] text-[#9F0D0D] ring-[#F0D7A3]'
                    : 'bg-slate-50 text-slate-400 ring-slate-200/80'
                "
              >
                {{ row.pairedCount ?? 0 }}人 / {{ (row.pairRate ?? 0).toFixed(1) }}%
              </span>
            </td>
            <td class="py-3.5 px-2.5 text-right font-bold text-amber-700 tabular-nums">
              {{ row.dealCount }}
            </td>
            <td class="py-3.5 px-2.5 text-right font-bold text-rose-600 tabular-nums">
              {{ row.settledCount }}
            </td>
            <td class="py-3.5 px-2.5 text-right text-slate-500 tabular-nums">
              {{ row.invalidCount }}
            </td>
            <td class="py-3.5 px-2.5 text-right tabular-nums">
              <span
                v-if="row.collisionCount > 0"
                class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700"
              >
                {{ row.collisionCount }}
              </span>
              <span v-else class="text-slate-400">0</span>
            </td>
            <td class="py-3.5 px-2.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
              {{ formatMoney(row.dealAmount) }}
            </td>
            <td class="py-3.5 px-2.5 text-right font-semibold text-sky-700 tabular-nums whitespace-nowrap">
              {{ formatMoney(row.totalCommission) }}
            </td>
            <td
              class="py-3.5 px-2.5 text-right font-medium tabular-nums whitespace-nowrap"
              :class="row.settledCommission > 0 ? 'text-emerald-700' : 'text-slate-400'"
            >
              {{ formatMoney(row.settledCommission) }}
            </td>
            <td
              class="py-3.5 px-2.5 text-right font-bold tabular-nums whitespace-nowrap"
              :class="row.pendingCommission > 0 ? 'text-rose-600' : 'text-slate-400'"
            >
              {{ formatMoney(row.pendingCommission) }}
            </td>
            <td class="py-3.5 pl-2.5 pr-5 text-right whitespace-nowrap">
              <RouterLink
                :to="{ path: '/admin/submissions', query: { ownerId: String(row.matchmakerId) } }"
                class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
              >
                查看客户
              </RouterLink>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="stats.length" class="bg-slate-50/90 border-t-2 border-slate-200/80 text-sm font-semibold">
          <tr>
            <td class="py-3 pl-5 pr-3 text-slate-900 whitespace-nowrap" colspan="2">
              合计（{{ stats.length }} 个账号）
            </td>
            <td class="py-3 px-2.5 text-right text-slate-900 tabular-nums">{{ totalsRow.totalCount }}</td>
            <td class="py-3 px-2.5 text-right text-emerald-700 tabular-nums">{{ totalsRow.verifiedCount }}</td>
            <td class="py-3 px-2.5 text-right text-violet-700 tabular-nums">{{ totalsRow.matchedCount }}</td>
            <td class="py-3 px-2.5 text-right text-[#C41010] tabular-nums">{{ totalsRow.matchRequestCount }}</td>
            <td class="py-3 px-2.5 text-right text-[#9F0D0D] tabular-nums whitespace-nowrap">
              {{ totalsRow.pairedCount }}人 / {{ totalsRow.pairRate.toFixed(1) }}%
            </td>
            <td class="py-3 px-2.5 text-right text-amber-700 tabular-nums">{{ totalsRow.dealCount }}</td>
            <td class="py-3 px-2.5 text-right text-rose-600 tabular-nums">{{ totalsRow.settledCount }}</td>
            <td class="py-3 px-2.5 text-right text-slate-600 tabular-nums">{{ totalsRow.invalidCount }}</td>
            <td class="py-3 px-2.5 text-right text-orange-700 tabular-nums">{{ totalsRow.collisionCount }}</td>
            <td class="py-3 px-2.5 text-right text-slate-900 tabular-nums whitespace-nowrap">
              {{ formatMoney(totalsRow.dealAmount) }}
            </td>
            <td class="py-3 px-2.5 text-right text-sky-700 tabular-nums whitespace-nowrap">
              {{ formatMoney(totalsRow.totalCommission) }}
            </td>
            <td class="py-3 px-2.5 text-right text-emerald-700 tabular-nums whitespace-nowrap">
              {{ formatMoney(totalsRow.settledCommission) }}
            </td>
            <td class="py-3 px-2.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
              {{ formatMoney(totalsRow.pendingCommission) }}
            </td>
            <td class="py-3 pl-2.5 pr-5" />
          </tr>
        </tfoot>
      </table>
    </div>
  </section>
</template>
