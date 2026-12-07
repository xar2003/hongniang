<script setup lang="ts">
import {
  Check,
  Copy,
  Download,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-vue-next';

defineProps<{
  visibleOnMobile: boolean;
  guestCount: number;
  catalogDataUrl: string;
  renderingCatalog: boolean;
  loadingPhotos: boolean;
  renderError: string;
  actionFeedback: string;
  exportingSingles: boolean;
  singleExportProgress: string;
  copiedText: boolean;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'download-catalog'): void;
  (e: 'download-singles'): void;
  (e: 'copy-text'): void;
}>();
</script>

<template>
  <div
    class="lg:col-span-5 flex flex-col min-h-0 bg-slate-100/80 p-4 sm:p-5 gap-3.5"
    :class="visibleOnMobile ? 'flex' : 'hidden lg:flex'"
  >
    <div class="flex items-center justify-between gap-2 shrink-0">
      <div class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
        <Sparkles class="w-3.5 h-3.5 text-rose-500" />
        <span>多嘉宾合集长图预览</span>
      </div>
      <button
        type="button"
        :disabled="renderingCatalog"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
        @click="emit('refresh')"
      >
        <RefreshCw class="w-3 h-3" :class="renderingCatalog ? 'animate-spin' : ''" />
        刷新预览
      </button>
    </div>

    <div
      class="relative flex-1 min-h-[260px] rounded-2xl border border-slate-200/90 bg-white overflow-y-auto shadow-inner p-2.5"
    >
      <img
        v-if="catalogDataUrl"
        :src="catalogDataUrl"
        alt="多嘉宾精选推荐合集长图预览"
        class="w-full h-auto rounded-xl shadow-xs select-auto"
      />

      <div
        v-if="renderingCatalog || (loadingPhotos && !catalogDataUrl)"
        class="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-slate-600"
      >
        <Loader2 class="w-7 h-7 animate-spin text-rose-500" />
        <span class="text-xs font-medium">
          {{
            loadingPhotos && !catalogDataUrl
              ? '正在加载嘉宾高清照片...'
              : `正在合成 ${guestCount} 位嘉宾合集长图...`
          }}
        </span>
      </div>

      <div
        v-else-if="renderError"
        class="h-full flex flex-col items-center justify-center gap-2 p-6 text-center"
      >
        <p class="text-xs text-rose-600">{{ renderError }}</p>
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-medium"
          @click="emit('refresh')"
        >
          重试合成
        </button>
      </div>
    </div>

    <p class="text-[11px] text-slate-500 text-center shrink-0">
      微信/手机端可长按上方预览图直接保存，或点击下方按钮一键导出
    </p>

    <div
      v-if="actionFeedback"
      class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-700 flex items-center gap-1.5 shrink-0"
    >
      <Check class="w-3.5 h-3.5 shrink-0" />
      <span>{{ actionFeedback }}</span>
    </div>

    <div class="space-y-2 shrink-0">
      <button
        type="button"
        :disabled="!guestCount || renderingCatalog"
        class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition min-h-[46px]"
        @click="emit('download-catalog')"
      >
        <Download class="w-4 h-4" />
        生成并下载「多嘉宾精选合集长图 (PNG)」
      </button>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          :disabled="!guestCount || exportingSingles"
          class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-rose-200 bg-rose-50/80 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-semibold transition min-h-[42px]"
          @click="emit('download-singles')"
        >
          <Loader2 v-if="exportingSingles" class="w-3.5 h-3.5 animate-spin" />
          <Layers v-else class="w-3.5 h-3.5" />
          {{
            exportingSingles
              ? `逐张导出中 ${singleExportProgress}`
              : '逐张导出独立高清卡 (PNG)'
          }}
        </button>

        <button
          type="button"
          :disabled="!guestCount"
          class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold transition min-h-[42px]"
          @click="emit('copy-text')"
        >
          <Check v-if="copiedText" class="w-3.5 h-3.5 text-emerald-600" />
          <Copy v-else class="w-3.5 h-3.5 text-rose-500" />
          {{ copiedText ? '已复制微信文案' : '一键复制脱敏推荐文案' }}
        </button>
      </div>
    </div>
  </div>
</template>
