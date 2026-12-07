<script setup lang="ts">
import {
  X,
  Loader2,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  SlidersHorizontal,
} from 'lucide-vue-next';
import { MAX_BATCH_SIZE, getDraftPillStatus, type GuestDraft } from './publishTypes';

defineProps<{
  drafts: GuestDraft[];
  submissionIdsCount: number;
  activeIndex: number;
  publishedCount: number;
  hasPublishedGuest: boolean;
  showBatchStrip: boolean;
  loadingGuests: boolean;
  loadError: string;
  hasActiveDraft: boolean;
  batchSetFeatured: boolean;
  mobileTab: 'edit' | 'preview';
  submitting: boolean;
  unpublishing: boolean;
  uploadingShowcase: boolean;
}>();

const emit = defineEmits<{
  close: [];
  batchUnpublish: [];
  selectTab: [idx: number];
  'update:mobileTab': [tab: 'edit' | 'preview'];
}>();
</script>

<template>
  <!-- Modal Header -->
  <div class="bg-white px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
    <div class="flex items-center gap-2.5 min-w-0">
      <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-[#c41010] to-[#e11d48] text-white flex items-center justify-center shadow-xs shrink-0">
        <Globe class="w-4.5 h-4.5" />
      </div>
      <div class="min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">发布到交友圈工作台</h3>
          <span class="inline-flex items-center rounded-full bg-rose-50 text-rose-700 px-2 py-0.5 text-[11px] font-semibold">
            已选 {{ drafts.length || Math.min(submissionIdsCount, MAX_BATCH_SIZE) }} 位
          </span>
          <span
            v-if="publishedCount > 0"
            class="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px] font-medium"
          >
            <CheckCircle2 class="w-3 h-3" />
            当前已上墙 {{ publishedCount }} 位
          </span>
        </div>
        <p class="text-[11px] text-slate-400 truncate">
          体检资料完整度、选配公开展示照与脱敏称呼，右侧实时预览交友圈真实展示效果
        </p>
      </div>
    </div>

    <div class="flex items-center gap-2 shrink-0">
      <button
        v-if="showBatchStrip && hasPublishedGuest && !loadingGuests"
        type="button"
        :disabled="unpublishing || submitting"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold transition disabled:opacity-50"
        @click="emit('batchUnpublish')"
      >
        <Loader2 v-if="unpublishing" class="w-3.5 h-3.5 animate-spin" />
        <EyeOff v-else class="w-3.5 h-3.5" />
        <span>{{ unpublishing ? '下架中...' : '全部一键下架' }}</span>
      </button>

      <button
        type="button"
        :disabled="submitting || unpublishing || uploadingShowcase"
        class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition shrink-0 disabled:opacity-40"
        aria-label="关闭弹窗"
        @click="emit('close')"
      >
        <X class="w-5 h-5" />
      </button>
    </div>
  </div>

  <!-- Top Batch Strip -->
  <div
    v-if="showBatchStrip && drafts.length > 1 && !loadingGuests && !loadError"
    class="bg-white/95 px-4 sm:px-5 py-2.5 border-b border-slate-100 shrink-0 space-y-1.5"
  >
    <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500">
      <span>点击切换编辑嘉宾（支持批量检查并一键全部上墙）：</span>
      <div class="hidden sm:flex items-center gap-3 shrink-0">
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-pink-500" /> 已脱单(禁上墙)</span>
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-500" /> 已上墙</span>
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-sky-500" /> 资料齐全待发布</span>
        <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-amber-500" /> 有缺失项可补齐</span>
      </div>
    </div>

    <div class="flex items-center gap-2 overflow-x-auto pb-0.5">
      <button
        v-for="(d, idx) in drafts"
        :key="d.id"
        type="button"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium whitespace-nowrap transition shrink-0"
        :class="
          idx === activeIndex
            ? 'border-rose-500 bg-rose-50 text-rose-800 shadow-2xs ring-1 ring-rose-200'
            : 'border-slate-200 bg-white text-slate-700 hover:border-rose-200 hover:bg-rose-50/40'
        "
        @click="emit('selectTab', idx)"
      >
        <span
          class="w-2 h-2 rounded-full shrink-0"
          :class="{
            'bg-pink-500': getDraftPillStatus(d) === 'paired',
            'bg-emerald-500': getDraftPillStatus(d) === 'live',
            'bg-sky-500': getDraftPillStatus(d) === 'ready',
            'bg-amber-500': getDraftPillStatus(d) === 'missing',
          }"
        />
        <span class="font-mono text-[11px] text-slate-500">{{ d.submission.guestCode || `#${d.id}` }}</span>
        <span class="text-slate-300">·</span>
        <span class="font-semibold">{{ d.submission.fullName }}</span>
        <span v-if="d.form.isPaired" class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-pink-100 text-pink-700 text-[10px] font-bold leading-none">💕 已脱单</span>
        <span v-else-if="d.form.isFeatured || batchSetFeatured" class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 text-white text-[10px] font-bold leading-none shadow-2xs">★ 精选</span>
        <span v-if="d.dirty" class="ml-0.5 px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] leading-tight">已改</span>
      </button>
    </div>
  </div>

  <!-- Mobile Segmented Switcher -->
  <div
    v-if="!loadingGuests && !loadError && hasActiveDraft"
    class="lg:hidden bg-white px-4 py-2 border-b border-slate-100 grid grid-cols-2 gap-2 shrink-0"
  >
    <button
      type="button"
      class="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition"
      :class="mobileTab === 'edit' ? 'bg-rose-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600'"
      @click="emit('update:mobileTab', 'edit')"
    >
      <SlidersHorizontal class="w-3.5 h-3.5" />
      资料补齐与展示照
    </button>
    <button
      type="button"
      class="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition"
      :class="mobileTab === 'preview' ? 'bg-rose-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600'"
      @click="emit('update:mobileTab', 'preview')"
    >
      <Eye class="w-3.5 h-3.5" />
      交友圈实时预览
    </button>
  </div>
</template>
