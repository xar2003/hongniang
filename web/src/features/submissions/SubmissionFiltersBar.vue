<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Search,
  RotateCcw,
  CalendarClock,
  Clock,
  Crown,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-vue-next';
import { STATUS_LABELS, type MatchmakerAdminItem } from '@/types';
import {
  ALL_SUBMISSION_STATUSES,
  formatMatchmakerOptionLabel,
  type SubmissionFilterState,
} from './submissionHelpers';
import { MEMBER_FILTER_OPTIONS } from '@/features/membership/membershipHelpers';

const props = withDefaults(
  defineProps<{
    mode: 'matchmaker' | 'admin';
    filters: SubmissionFilterState;
    loading?: boolean;
    dueFollowUpCount?: number;
    expiringSoonCount?: number;
    memberExpiringSoonCount?: number;
    matchmakers?: MatchmakerAdminItem[];
    pageSize?: number;
    maxBatchSelect?: number;
  }>(),
  {
    loading: false,
    dueFollowUpCount: 0,
    expiringSoonCount: 0,
    memberExpiringSoonCount: 0,
    matchmakers: () => [],
    pageSize: 20,
    maxBatchSelect: 12,
  }
);

const emit = defineEmits<{
  search: [];
  reset: [];
  toggleFollowUpDue: [];
  toggleExpiringSoon: [];
  toggleMemberExpiring: [];
  'update:pageSize': [size: number];
}>();

// Smart responsive default: Desktop (>=1024px) opens expanded for fast office filtering; Mobile collapsed
const filtersExpanded = ref(typeof window !== 'undefined' ? window.innerWidth >= 1024 : false);

const activeFilterCount = computed(() => {
  let count = 0;
  if (props.filters.status) count += 1;
  if (props.filters.memberFilter) count += 1;
  if (props.filters.dateFrom || props.filters.dateTo) count += 1;
  if (props.filters.followUpDue) count += 1;
  if (props.filters.expiringSoon) count += 1;
  if (props.mode === 'admin') {
    if (props.filters.ownerId) count += 1;
    if (props.filters.isCollision) count += 1;
  }
  return count;
});

const activeFilterLabels = computed(() => {
  const labels: string[] = [];
  if (props.filters.status) {
    labels.push(`状态: ${STATUS_LABELS[props.filters.status]}`);
  }
  if (props.filters.memberFilter) {
    const found = MEMBER_FILTER_OPTIONS.find((opt) => opt.value === props.filters.memberFilter);
    labels.push(found ? found.label : props.filters.memberFilter);
  }
  if (props.mode === 'admin' && props.filters.ownerId) {
    const owner = props.matchmakers.find((m) => String(m.id) === props.filters.ownerId);
    labels.push(`红娘: ${owner ? owner.displayName : `#${props.filters.ownerId}`}`);
  }
  if (props.mode === 'admin' && props.filters.isCollision) {
    labels.push(props.filters.isCollision === 'true' ? '仅撞单' : '仅非撞单');
  }
  if (props.filters.dateFrom || props.filters.dateTo) {
    labels.push(`日期: ${props.filters.dateFrom || '不限'} ~ ${props.filters.dateTo || '不限'}`);
  }
  if (props.filters.followUpDue) labels.push('今日/逾期需跟进');
  if (props.filters.expiringSoon) labels.push('7天内保护期到期');
  return labels;
});

const hasUrgentChips = computed(
  () =>
    props.dueFollowUpCount > 0 ||
    props.memberExpiringSoonCount > 0 ||
    props.expiringSoonCount > 0 ||
    props.filters.followUpDue ||
    props.filters.expiringSoon ||
    props.filters.memberFilter === 'expiring'
);

function handlePageSizeChange(e: Event) {
  const val = Number((e.target as HTMLSelectElement).value);
  emit('update:pageSize', val);
  emit('search');
}

function handleMemberExpiringPillClick() {
  if (props.mode === 'admin') {
    emit('toggleMemberExpiring');
    return;
  }
  props.filters.memberFilter = props.filters.memberFilter === 'expiring' ? '' : 'expiring';
  emit('search');
}
</script>

<template>
  <section
    class="bg-white rounded-2xl p-3.5 sm:p-4 space-y-2.5"
    :class="
      mode === 'admin'
        ? 'border border-slate-200/80 shadow-2xs'
        : 'shadow-xs border border-slate-100'
    "
  >
    <!-- Row 1: Clean Search Input + Filter Toggle + Search Button -->
    <form class="flex items-center gap-2" @submit.prevent="emit('search')">
      <div class="relative flex-1 min-w-0">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          v-model="filters.keyword"
          type="text"
          :placeholder="
            mode === 'admin'
              ? '搜索姓名 / 编号 FC-xxx / 手机号 / 城市 / 身份证号'
              : '搜索姓名 / 编号 FC-xxx / 手机号 / 城市'
          "
          class="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <button
        type="button"
        :aria-expanded="filtersExpanded"
        class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition min-h-[42px] shrink-0 cursor-pointer"
        :class="
          filtersExpanded || activeFilterCount > 0
            ? 'border-rose-300 bg-rose-50 text-rose-700'
            : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
        "
        @click="filtersExpanded = !filtersExpanded"
      >
        <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" />
        <span>筛选</span>
        <span
          v-if="activeFilterCount > 0"
          class="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold tabular-nums"
        >
          {{ activeFilterCount }}
        </span>
        <ChevronUp v-if="filtersExpanded" class="w-3.5 h-3.5 shrink-0" />
        <ChevronDown v-else class="w-3.5 h-3.5 shrink-0" />
      </button>

      <button
        type="submit"
        :disabled="loading"
        class="px-3.5 sm:px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition min-h-[42px] shrink-0 cursor-pointer"
      >
        搜索
      </button>
    </form>

    <!-- Active Filters Summary & Urgent Chips Row (only rendered when needed) -->
    <div
      v-if="activeFilterLabels.length > 0 || hasUrgentChips"
      class="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1"
    >
      <!-- Urgent Count Chips (only shown when > 0 or actively toggled) -->
      <button
        v-if="dueFollowUpCount > 0 || filters.followUpDue"
        type="button"
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
        :class="
          filters.followUpDue
            ? 'bg-amber-500 border-amber-500 text-white shadow-2xs'
            : 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
        "
        @click="emit('toggleFollowUpDue')"
      >
        <CalendarClock class="w-3 h-3 shrink-0" />
        <span>需跟进 ({{ dueFollowUpCount }})</span>
      </button>

      <button
        v-if="memberExpiringSoonCount > 0 || filters.memberFilter === 'expiring'"
        type="button"
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
        :class="
          filters.memberFilter === 'expiring'
            ? 'bg-amber-500 border-amber-500 text-white shadow-2xs'
            : 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
        "
        @click="handleMemberExpiringPillClick"
      >
        <Crown class="w-3 h-3 shrink-0" />
        <span>VIP 7天到期 ({{ memberExpiringSoonCount }})</span>
      </button>

      <button
        v-if="expiringSoonCount > 0 || filters.expiringSoon"
        type="button"
        class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
        :class="
          filters.expiringSoon
            ? 'bg-orange-600 border-orange-600 text-white shadow-2xs'
            : 'bg-orange-50 border-orange-300 text-orange-800 hover:bg-orange-100'
        "
        @click="emit('toggleExpiringSoon')"
      >
        <Clock class="w-3 h-3 shrink-0" />
        <span>保护期到期 ({{ expiringSoonCount }})</span>
      </button>

      <!-- Active Secondary Filter Pills -->
      <span
        v-for="lbl in activeFilterLabels"
        :key="lbl"
        class="inline-flex items-center px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 text-[11px] font-medium whitespace-nowrap shrink-0"
      >
        {{ lbl }}
      </span>

      <button
        v-if="activeFilterCount > 0 || filters.keyword.trim()"
        type="button"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        @click="emit('reset')"
      >
        <X class="w-3 h-3" />
        重置
      </button>
    </div>

    <!-- Collapsible Secondary Filter Panel (default collapsed on BOTH mobile & desktop) -->
    <div
      v-if="filtersExpanded"
      class="pt-3 border-t border-slate-100 space-y-3"
    >
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div>
          <label class="block text-[11px] font-medium text-slate-500 mb-1">跟进与提成状态</label>
          <select
            v-model="filters.status"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 min-h-[40px]"
            @change="emit('search')"
          >
            <option value="">全部状态</option>
            <option v-for="st in ALL_SUBMISSION_STATUSES" :key="st" :value="st">
              {{ STATUS_LABELS[st] }}
            </option>
          </select>
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-500 mb-1">VIP 会员筛选</label>
          <select
            v-model="filters.memberFilter"
            class="w-full rounded-xl border border-amber-200/90 px-3 py-2 text-sm bg-amber-50/30 text-slate-800 focus:border-amber-500 min-h-[40px]"
            @change="emit('search')"
          >
            <option v-for="opt in MEMBER_FILTER_OPTIONS" :key="opt.value || 'all'" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div v-if="mode === 'admin'">
          <label class="block text-[11px] font-medium text-slate-500 mb-1">提成归属红娘</label>
          <select
            v-model="filters.ownerId"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 min-h-[40px]"
            @change="emit('search')"
          >
            <option value="">全部归属红娘</option>
            <option v-for="m in matchmakers" :key="m.id" :value="String(m.id)">
              {{ formatMatchmakerOptionLabel(m) }}{{ !m.isActive ? ' (已停用)' : '' }}
            </option>
          </select>
        </div>

        <div v-if="mode === 'admin'">
          <label class="block text-[11px] font-medium text-slate-500 mb-1">撞单 / 每页条数</label>
          <div class="grid grid-cols-2 gap-1.5">
            <select
              v-model="filters.isCollision"
              aria-label="撞单筛选"
              class="w-full rounded-xl border border-slate-200 px-2 py-2 text-xs bg-white focus:border-rose-400 min-h-[40px]"
              @change="emit('search')"
            >
              <option value="">全部线索</option>
              <option value="true">仅撞单</option>
              <option value="false">非撞单</option>
            </select>
            <select
              :value="pageSize"
              aria-label="每页条数"
              class="w-full rounded-xl border border-slate-200 px-2 py-2 text-xs bg-white focus:border-rose-400 min-h-[40px]"
              @change="handlePageSizeChange"
            >
              <option :value="20">20/页</option>
              <option :value="50">50/页</option>
            </select>
          </div>
        </div>

        <div class="sm:col-span-2">
          <label class="block text-[11px] font-medium text-slate-500 mb-1">提交日期范围</label>
          <div class="grid grid-cols-2 gap-2">
            <input
              v-model="filters.dateFrom"
              type="date"
              aria-label="开始日期"
              class="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white focus:border-rose-400 min-h-[40px]"
              @change="emit('search')"
            />
            <input
              v-model="filters.dateTo"
              type="date"
              aria-label="结束日期"
              class="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs bg-white focus:border-rose-400 min-h-[40px]"
              @change="emit('search')"
            />
          </div>
        </div>

        <div class="sm:col-span-2 flex flex-wrap items-end justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer min-h-[40px]"
              :class="
                filters.followUpDue
                  ? 'bg-amber-500 border-amber-500 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-amber-50'
              "
              @click="emit('toggleFollowUpDue')"
            >
              <CalendarClock class="w-3.5 h-3.5" />
              仅看需跟进
            </button>

            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer min-h-[40px]"
              :class="
                filters.expiringSoon
                  ? 'bg-orange-600 border-orange-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-orange-50'
              "
              @click="emit('toggleExpiringSoon')"
            >
              <Clock class="w-3.5 h-3.5" />
              仅看保护期7天到期
            </button>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition cursor-pointer min-h-[40px]"
            @click="emit('reset')"
          >
            <RotateCcw class="w-3.5 h-3.5" />
            重置全部筛选
          </button>
        </div>
      </div>

      <p v-if="mode === 'matchmaker'" class="text-[11px] text-slate-400">
        提示：勾选下方客户可批量发布到交友圈或导出脱敏推荐合集（最多 {{ maxBatchSelect }} 位）
      </p>
    </div>
  </section>
</template>
