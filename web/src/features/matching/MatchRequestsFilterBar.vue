<script setup lang="ts">
import {
  RefreshCw,
  Flame,
  Filter,
  Plus,
  X,
  Search,
  ChevronUp,
  ChevronsUpDown,
} from 'lucide-vue-next';
import type { MatchmakerAdminItem } from '@/types';
import { STATUS_FILTER_TABS, type StatusFilterValue } from './matchRequestConstants';

defineProps<{
  mode: 'matchmaker' | 'admin';
  statusFilter: StatusFilterValue;
  searchKeyword: string;
  handlerFilter: string;
  matchmakers: MatchmakerAdminItem[];
  loading: boolean;
  isDeletedTab: boolean;
  displayCount: number;
  total: number;
  pendingCount: number;
  mutualCountOnList: number;
}>();

const emit = defineEmits<{
  selectTab: [val: StatusFilterValue];
  openCreate: [];
  refresh: [];
  searchInput: [val: string];
  searchEnter: [];
  clearSearch: [];
  handlerChange: [val: string];
  expandAll: [];
  collapseAll: [];
}>();
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 space-y-3.5">
    <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
        <button
          v-for="tab in STATUS_FILTER_TABS"
          :key="tab.value || 'all'"
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition min-h-[36px] cursor-pointer"
          :class="
            statusFilter === tab.value
              ? tab.value === 'deleted'
                ? 'bg-slate-800 border-slate-800 text-white shadow-2xs'
                : 'bg-rose-600 border-rose-600 text-white shadow-2xs'
              : tab.value === 'deleted'
                ? 'bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-400 hover:text-slate-800'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
          "
          @click="emit('selectTab', tab.value)"
        >
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.value === 'pending' && pendingCount > 0"
            class="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums"
            :class="statusFilter === 'pending' ? 'bg-white text-rose-600' : 'bg-red-600 text-white'"
          >
            {{ pendingCount > 99 ? '99+' : pendingCount }}
          </span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition min-h-[38px] cursor-pointer"
          @click="emit('openCreate')"
        >
          <Plus class="w-4 h-4" />
          主动新建牵线单
        </button>

        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 transition min-h-[38px] cursor-pointer"
          @click="emit('refresh')"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="loading ? 'animate-spin text-rose-500' : ''" />
          刷新
        </button>
      </div>
    </div>

    <div class="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
      <div class="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
        <div class="relative flex-1 max-w-md">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            :value="searchKeyword"
            type="text"
            placeholder="搜索嘉宾姓名、编号 FC-xxx、手机号、红娘或进展备注..."
            class="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[38px]"
            @input="emit('searchInput', ($event.target as HTMLInputElement).value)"
            @keydown.enter.prevent="emit('searchEnter')"
          />
          <button
            v-if="searchKeyword"
            type="button"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="清空搜索"
            @click="emit('clearSearch')"
          >
            <X class="w-3.5 h-3.5" />
          </button>
        </div>

        <div v-if="mode === 'admin' && matchmakers.length" class="inline-flex items-center gap-1.5 shrink-0">
          <Filter class="w-3.5 h-3.5 text-slate-400" />
          <select
            :value="handlerFilter"
            class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[38px]"
            @change="emit('handlerChange', ($event.target as HTMLSelectElement).value)"
          >
            <option value="">全部经办红娘</option>
            <option v-for="m in matchmakers" :key="m.id" :value="String(m.id)">
              {{ m.displayName }}{{ !m.isActive ? ' (已停用)' : '' }}
            </option>
          </select>
        </div>
      </div>

      <div v-if="!isDeletedTab && displayCount > 0" class="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 transition cursor-pointer"
          @click="emit('expandAll')"
        >
          <ChevronsUpDown class="w-3.5 h-3.5 text-slate-400" />
          全部展开
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600 transition cursor-pointer"
          @click="emit('collapseAll')"
        >
          <ChevronUp class="w-3.5 h-3.5 text-slate-400" />
          全部折叠
        </button>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 border-t border-slate-100 text-xs text-slate-500">
      <span v-if="isDeletedTab">
        共 <strong class="text-slate-900 tabular-nums">{{ displayCount }}</strong> 条已删方向记录（已隐藏备注与进度，仅作查重留底）
      </span>
      <template v-else>
        <span>
          当前展示 <strong class="text-slate-900 tabular-nums">{{ displayCount }}</strong>
          <template v-if="displayCount !== total"> / {{ total }}</template>
          条牵线单
        </span>
        <span class="inline-flex items-center gap-1">
          待受理：
          <strong class="tabular-nums" :class="pendingCount > 0 ? 'text-red-600' : 'text-slate-700'">
            {{ pendingCount }}
          </strong>
          单
        </span>
        <span v-if="mutualCountOnList > 0" class="inline-flex items-center gap-1 text-rose-600 font-semibold">
          <Flame class="w-3.5 h-3.5 text-amber-500" />
          含 {{ mutualCountOnList }} 单双向奔赴（优先安排牵线！）
        </span>
      </template>
    </div>
  </section>
</template>
