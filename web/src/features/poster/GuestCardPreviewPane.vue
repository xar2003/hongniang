<script setup lang="ts">
import { Check, Download, Link2, Loader2, RefreshCw } from 'lucide-vue-next';

defineProps<{
  posterDataUrl: string;
  rendering: boolean;
  renderError: string;
  canUseShareCard: boolean;
  copiedShareLink: boolean;
}>();

const emit = defineEmits<{
  (e: 'retry'): void;
  (e: 'download'): void;
  (e: 'copy-share-link'): void;
  (e: 'close'): void;
}>();
</script>

<template>
  <div
    class="lg:col-span-6 p-4 sm:p-5 flex flex-col items-center justify-between gap-4 bg-slate-100/70"
  >
    <div class="w-full flex-1 flex flex-col items-center justify-center min-h-[340px]">
      <div
        class="relative w-full max-w-[360px] rounded-2xl overflow-hidden shadow-xl border border-slate-200/90 bg-white aspect-[9/14] flex items-center justify-center"
      >
        <img
          v-if="posterDataUrl"
          :src="posterDataUrl"
          alt="脱敏嘉宾推荐卡预览"
          class="w-full h-full object-contain select-auto"
        />

        <div
          v-if="rendering"
          class="absolute inset-0 bg-white/75 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-slate-600"
        >
          <Loader2 class="w-7 h-7 animate-spin text-rose-500" />
          <span class="text-xs font-medium">正在渲染高清推荐卡...</span>
        </div>

        <div v-else-if="renderError" class="p-6 text-center space-y-3">
          <p class="text-xs text-rose-600">{{ renderError }}</p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100"
            @click="emit('retry')"
          >
            <RefreshCw class="w-3.5 h-3.5" /> 重试生成
          </button>
        </div>
      </div>

      <p class="text-[11px] text-slate-500 mt-2.5 text-center">
        微信/手机端可直接长按上方海报保存图片，发送好友或朋友圈
      </p>
    </div>

    <!-- Action Bar -->
    <div class="w-full max-w-[360px] space-y-2">
      <button
        type="button"
        :disabled="!posterDataUrl || rendering"
        class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition min-h-[46px]"
        @click="emit('download')"
      >
        <Download class="w-4 h-4" />
        下载高清推荐卡 (PNG)
      </button>

      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="!canUseShareCard"
          :title="canUseShareCard ? '复制本嘉宾专属引流名片链接' : '请先将嘉宾发布到交友圈上墙'"
          class="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold transition min-h-[44px]"
          :class="
            !canUseShareCard
              ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
              : copiedShareLink
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700'
          "
          @click="emit('copy-share-link')"
        >
          <Check v-if="copiedShareLink" class="w-4 h-4 shrink-0" />
          <Link2 v-else class="w-4 h-4 shrink-0" />
          <span>{{ copiedShareLink ? '已复制名片链接' : '复制专属引流名片链接' }}</span>
        </button>
        <button
          type="button"
          class="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition min-h-[44px] shrink-0"
          @click="emit('close')"
        >
          关闭
        </button>
      </div>
      <p v-if="!canUseShareCard" class="text-[11px] text-slate-400 text-center">
        请先将嘉宾发布到交友圈上墙（且未脱单）后即可复制专属名片链接
      </p>
    </div>
  </div>
</template>
