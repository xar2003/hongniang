<script setup lang="ts">
import { PartyPopper } from 'lucide-vue-next';
import { buildMaskedPreviewLabel } from './matchRequestConstants';
import type { StaffMatchRequestItem } from '@/types';

defineProps<{
  item: StaffMatchRequestItem;
}>();

const autoCelebration = defineModel<boolean>('autoCelebration', { required: true });
const celebrationMessage = defineModel<string>('celebrationMessage', { required: true });
const autoMarkPaired = defineModel<boolean>('autoMarkPaired', { required: true });
</script>

<template>
  <div class="rounded-xl bg-gradient-to-r from-amber-50 via-yellow-50/70 to-rose-50/60 border border-amber-200/85 p-3 space-y-2.5">
    <label class="flex items-start gap-2.5 cursor-pointer select-none">
      <input
        v-model="autoCelebration"
        type="checkbox"
        class="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-400 cursor-pointer"
      />
      <span class="min-w-0">
        <span class="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
          <PartyPopper class="w-3.5 h-3.5 text-amber-600 shrink-0" />
          同步生成脱敏「牵手喜报」展示到交友圈
        </span>
        <span class="block text-[11px] text-amber-700/90 mt-0.5">
          自动隐藏真实姓名与手机号，仅以脱敏称呼展示（如「恭喜 {{ buildMaskedPreviewLabel(item.fromFullName, item.fromGender) }} 与 {{ buildMaskedPreviewLabel(item.toFullName, item.toGender) }} 在 {{ item.handlerMatchmakerName || '专属红娘' }} 牵线下顺利牵手！」）
        </span>
      </span>
    </label>

    <div v-if="autoCelebration" class="space-y-1 pl-6">
      <div class="flex items-center justify-between gap-2">
        <label class="text-[11px] font-semibold text-amber-900">自定义脱敏喜报文案（选填）</label>
        <span class="text-[10px] text-amber-700/80 tabular-nums">{{ celebrationMessage.length }} / 160</span>
      </div>
      <input
        v-model="celebrationMessage"
        type="text"
        maxlength="160"
        placeholder="自定义脱敏喜报文案（留空则自动生成，严禁填真实手机号/全名）"
        class="w-full rounded-xl border border-amber-200 bg-white/95 px-3 py-2 text-xs text-slate-800 placeholder:text-amber-700/50 focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
      />
    </div>

    <label class="flex items-start gap-2.5 pt-2 border-t border-amber-200/70 cursor-pointer select-none">
      <input
        v-model="autoMarkPaired"
        type="checkbox"
        class="mt-0.5 h-4 w-4 rounded border-pink-300 text-pink-600 focus:ring-pink-400 cursor-pointer"
      />
      <span class="min-w-0">
        <span class="block text-xs font-bold text-pink-800">
          自动将双方嘉宾标记为「💕 已脱单」并立即撤出交友圈大厅
        </span>
        <span class="block text-[11px] text-amber-800/80 mt-0.5">
          保护已牵手嘉宾隐私，自动取消大厅公开展示与精选置顶，避免再被其他嘉宾打扰
        </span>
      </span>
    </label>
  </div>
</template>
