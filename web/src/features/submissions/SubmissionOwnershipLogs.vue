<script setup lang="ts">
import { Clock, Loader2, ArrowRight } from 'lucide-vue-next';
import type { OwnershipLogItem } from '@/types';
import { formatDateTime } from '@/api/client';
import { getAuditLogMeta } from './submissionHelpers';

defineProps<{
  logs?: OwnershipLogItem[];
  loading: boolean;
}>();
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
    <div class="flex items-center gap-2">
      <Clock class="w-4 h-4 text-slate-500" />
      <h3 class="text-sm font-semibold text-slate-900">归属变更与敏感操作审计日志</h3>
    </div>

    <div
      v-if="loading && logs === undefined"
      class="py-3 flex items-center gap-2 text-xs text-slate-400"
    >
      <Loader2 class="w-4 h-4 animate-spin" />
      正在加载审计日志...
    </div>
    <div v-else-if="!logs || !logs.length" class="text-xs text-slate-400 py-3">
      暂无审计日志记录
    </div>

    <ol v-else class="relative border-l border-slate-200 ml-2 space-y-4 py-1">
      <li v-for="log in logs" :key="log.id" class="pl-5 relative">
        <span
          class="w-2.5 h-2.5 rounded-full absolute -left-[5.5px] top-1.5 ring-4 ring-white"
          :class="getAuditLogMeta(log.action).dotClass"
        />
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span
            class="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset"
            :class="getAuditLogMeta(log.action).badgeClass"
          >
            {{ getAuditLogMeta(log.action).label }}
          </span>
          <span class="text-[11px] text-slate-400 tabular-nums">
            {{ formatDateTime(log.createdAt) }}
          </span>
        </div>

        <div
          v-if="log.fromMatchmakerName || log.toMatchmakerName"
          class="mt-1.5 text-xs text-slate-700 flex items-center gap-1.5 flex-wrap"
        >
          <span v-if="log.fromMatchmakerName" class="font-medium text-slate-600">
            {{ log.fromMatchmakerName }}
          </span>
          <ArrowRight
            v-if="log.fromMatchmakerName && log.toMatchmakerName"
            class="w-3.5 h-3.5 text-slate-400"
          />
          <span v-if="log.toMatchmakerName" class="font-semibold text-slate-900">
            {{ log.toMatchmakerName }}
          </span>
        </div>

        <p v-if="log.reason" class="mt-1 text-xs text-slate-600 leading-relaxed">
          {{ log.reason }}
        </p>

        <div class="mt-1 text-[11px] text-slate-400">
          操作人：{{ log.operatorName || '系统自动引擎' }}
        </div>
      </li>
    </ol>
  </div>
</template>
