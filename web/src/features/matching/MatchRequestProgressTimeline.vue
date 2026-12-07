<script setup lang="ts">
import { ref, computed } from 'vue';
import { Clock, History, ChevronDown, ChevronUp } from 'lucide-vue-next';
import {
  MATCH_REQUEST_STATUS_LABELS,
  type MatchRequestLogItem,
  type StaffMatchRequestItem,
} from '@/types';
import { formatDateTime } from '@/api/client';
import { STATUS_BADGE_CLASS, STATUS_DOT_CLASS } from './matchRequestConstants';

const props = defineProps<{
  item: StaffMatchRequestItem;
}>();

const expanded = ref(false);

const sortedLogs = computed<MatchRequestLogItem[]>(() => {
  const logs = Array.isArray(props.item.progressLogs) ? props.item.progressLogs : [];
  return [...logs].sort((a, b) => {
    const timeDiff = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    return timeDiff !== 0 ? timeDiff : b.id - a.id;
  });
});

const visibleLogs = computed<MatchRequestLogItem[]>(() => {
  if (expanded.value || sortedLogs.value.length <= 3) {
    return sortedLogs.value;
  }
  return sortedLogs.value.slice(0, 3);
});
</script>

<template>
  <div class="pt-1 space-y-2.5">
    <div class="flex items-center justify-between gap-2">
      <div class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
        <History class="w-3.5 h-3.5 text-rose-500" />
        <span>进度时间轴</span>
        <span class="text-[11px] font-normal text-slate-400 tabular-nums">
          ({{ sortedLogs.length }} 条记录)
        </span>
      </div>

      <button
        v-if="sortedLogs.length > 3"
        type="button"
        class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
        @click="expanded = !expanded"
      >
        <span>
          {{ expanded ? '收起历史进度' : `展开全部 ${sortedLogs.length} 条` }}
        </span>
        <ChevronUp v-if="expanded" class="w-3.5 h-3.5" />
        <ChevronDown v-else class="w-3.5 h-3.5" />
      </button>
    </div>

    <ol
      v-if="sortedLogs.length > 0"
      class="relative border-l-2 border-slate-100 ml-2 space-y-2.5 py-0.5"
    >
      <li
        v-for="(log, logIdx) in visibleLogs"
        :key="log.id"
        class="relative pl-4"
      >
        <span
          class="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full ring-4"
          :class="STATUS_DOT_CLASS[log.status]"
        />
        <div
          class="rounded-xl border px-3 py-2.5 space-y-1"
          :class="
            logIdx === 0
              ? 'bg-rose-50/35 border-rose-100/90'
              : 'bg-slate-50/70 border-slate-100'
          "
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset"
                :class="STATUS_BADGE_CLASS[log.status]"
              >
                {{ MATCH_REQUEST_STATUS_LABELS[log.status] || log.status }}
              </span>
              <span class="text-xs font-semibold text-slate-700">
                {{ log.operatorName || '红娘团队' }}
              </span>
              <span
                v-if="logIdx === 0"
                class="px-1.5 py-0.5 rounded bg-rose-100/80 text-rose-700 text-[10px] font-semibold"
              >
                最新
              </span>
            </div>
            <span class="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
              <Clock class="w-3 h-3" />
              {{ formatDateTime(log.createdAt) }}
            </span>
          </div>
          <p
            v-if="log.note"
            class="text-xs text-slate-700 whitespace-pre-wrap break-words leading-relaxed"
          >
            {{ log.note }}
          </p>
        </div>
      </li>
    </ol>

    <div
      v-else-if="item.matchmakerReply?.trim()"
      class="rounded-xl bg-slate-50/70 border border-slate-100 px-3.5 py-2.5 text-xs text-slate-600 space-y-1"
    >
      <div class="flex items-center justify-between text-[11px] text-slate-400">
        <span class="font-medium text-slate-600">最新红娘回复</span>
        <span class="tabular-nums">{{ formatDateTime(item.updatedAt) }}</span>
      </div>
      <p class="text-slate-700 whitespace-pre-wrap leading-relaxed">
        {{ item.matchmakerReply }}
      </p>
    </div>

    <p v-else class="text-xs text-slate-400 pl-1">
      暂无历史进度记录，在上方选择阶段或填写反馈即可追加首条记录。
    </p>
  </div>
</template>
