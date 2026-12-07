<script setup lang="ts">
import { ArrowRight, Clock, Trash2 } from 'lucide-vue-next';
import { MATCH_REQUEST_STATUS_LABELS, type StaffMatchRequestItem } from '@/types';
import { formatDateTime } from '@/api/client';

defineProps<{
  items: StaffMatchRequestItem[];
}>();
</script>

<template>
  <div class="space-y-2.5">
    <div
      v-for="item in items"
      :key="item.id"
      class="bg-white rounded-2xl border border-slate-200/80 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
    >
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <span class="font-mono text-slate-400">#{{ item.id }}</span>
        <span
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-300/70 font-semibold text-[11px]"
        >
          <Trash2 class="w-3 h-3 text-slate-400" />
          已删方向
        </span>
        <span class="inline-flex items-center gap-1.5 font-semibold text-slate-800 flex-wrap">
          <span class="px-1.5 py-0.5 rounded bg-slate-800 text-white font-mono text-[11px]">
            {{ item.fromGuestCode }}
          </span>
          <span>{{ item.fromFullName }}</span>
          <ArrowRight class="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span class="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[11px]">
            {{ item.toGuestCode }}
          </span>
          <span>{{ item.toFullName }}</span>
        </span>
        <span class="px-2 py-0.5 rounded-full bg-slate-50 border border-slate-200 text-slate-500 text-[11px]">
          原状态：{{ MATCH_REQUEST_STATUS_LABELS[item.status] || item.status }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 shrink-0">
        <span v-if="item.deletedByName">操作：{{ item.deletedByName }}</span>
        <span class="inline-flex items-center gap-1 tabular-nums">
          <Clock class="w-3 h-3" />
          删除于 {{ formatDateTime(item.deletedAt || item.updatedAt) }}
        </span>
        <span class="text-amber-700 bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-md font-medium">
          仅保留意向方向记录
        </span>
      </div>
    </div>
  </div>
</template>
