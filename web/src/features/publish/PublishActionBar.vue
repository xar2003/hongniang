<script setup lang="ts">
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  EyeOff,
  Globe,
  Save,
} from 'lucide-vue-next';
import type { GuestDraft } from './publishTypes';

defineProps<{
  activeDraft: GuestDraft;
  activeIndex: number;
  draftsCount: number;
  isMultiMode: boolean;
  previewDisplayTitle: string;
  batchSetFeatured: boolean;
  publishableCount: number;
  pairedCount: number;
  submitting: boolean;
  unpublishing: boolean;
  actionError: string;
  actionSuccess: string;
}>();

const emit = defineEmits<{
  close: [];
  singleUnpublish: [];
  singleSaveAndPublish: [];
  multiSaveCurrent: [];
  multiPublishAll: [];
  'update:batchSetFeatured': [val: boolean];
}>();
</script>

<template>
  <div
    class="bg-white px-4 sm:px-5 py-3.5 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 pb-safe"
  >
    <div class="min-w-0 flex-1">
      <p v-if="actionError" class="text-xs font-medium text-rose-600 flex items-center gap-1.5">
        <AlertCircle class="w-4 h-4 shrink-0" />
        <span class="truncate">{{ actionError }}</span>
      </p>
      <p v-else-if="actionSuccess" class="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
        <CheckCircle2 class="w-4 h-4 shrink-0" />
        <span class="truncate">{{ actionSuccess }}</span>
      </p>
      <p v-else class="text-xs text-slate-400 truncate">
        <template v-if="isMultiMode">
          当前编辑第 {{ activeIndex + 1 }} / {{ draftsCount }} 位：{{ activeDraft.submission.fullName }}（{{ activeDraft.submission.guestCode }}）
        </template>
        <template v-else>
          档案：{{ activeDraft.submission.fullName }}（{{ activeDraft.submission.guestCode }}）· 脱敏展示为「{{ previewDisplayTitle }}」
        </template>
      </p>
    </div>

    <!-- Single Guest Buttons -->
    <div v-if="!isMultiMode" class="flex items-center justify-end gap-2 shrink-0 flex-wrap">
      <button
        type="button"
        :disabled="submitting || unpublishing"
        class="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs sm:text-sm font-medium transition disabled:opacity-50"
        @click="emit('close')"
      >
        取消
      </button>
      <button
        v-if="activeDraft.originalPublicVisible"
        type="button"
        :disabled="submitting || unpublishing"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs sm:text-sm font-semibold transition disabled:opacity-50"
        @click="emit('singleUnpublish')"
      >
        <Loader2 v-if="unpublishing" class="w-4 h-4 animate-spin" />
        <EyeOff v-else class="w-4 h-4" />
        <span>{{ unpublishing ? '撤回中...' : '撤回下架' }}</span>
      </button>
      <button
        type="button"
        :disabled="submitting || unpublishing || activeDraft.form.isPaired"
        :title="activeDraft.form.isPaired ? '已脱单嘉宾不可发布上墙，请先解除脱单状态' : undefined"
        class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-[#c41010] to-[#e11d48] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-sm transition disabled:opacity-45 disabled:cursor-not-allowed"
        @click="emit('singleSaveAndPublish')"
      >
        <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
        <Globe v-else class="w-4 h-4" />
        <span>
          {{
            submitting
              ? '保存发布中...'
              : activeDraft.form.isPaired
                ? '已脱单 · 禁止上墙'
                : activeDraft.form.guestPublicVisible
                  ? '保存并发布到交友圈'
                  : '保存并暂不公开'
          }}
        </span>
      </button>
    </div>

    <!-- Multi-Guest Buttons -->
    <div v-else class="flex items-center justify-end gap-2 shrink-0 flex-wrap">
      <label
        class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer select-none transition"
        :class="batchSetFeatured ? 'border-amber-300 bg-amber-50 text-amber-900 shadow-2xs' : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-amber-300 hover:bg-amber-50/50'"
      >
        <input
          :checked="batchSetFeatured"
          type="checkbox"
          :disabled="submitting || unpublishing"
          class="w-3.5 h-3.5 rounded border-amber-300 accent-amber-500 cursor-pointer"
          @change="emit('update:batchSetFeatured', ($event.target as HTMLInputElement).checked)"
        />
        <span>★ 同时全部设为「红娘精选」</span>
      </label>
      <button
        type="button"
        :disabled="submitting || unpublishing || activeDraft.form.isPaired"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-semibold transition disabled:opacity-45 disabled:cursor-not-allowed"
        @click="emit('multiSaveCurrent')"
      >
        <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
        <Save v-else class="w-4 h-4" />
        <span>{{ activeDraft.form.isPaired ? '当前已脱单' : '保存当前嘉宾' }}</span>
      </button>
      <button
        type="button"
        :disabled="submitting || unpublishing || publishableCount === 0"
        class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-[#c41010] to-[#e11d48] hover:opacity-95 text-white text-xs sm:text-sm font-semibold shadow-sm transition disabled:opacity-45 disabled:cursor-not-allowed"
        @click="emit('multiPublishAll')"
      >
        <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
        <Globe v-else class="w-4 h-4" />
        <span>
          {{
            submitting
              ? '批量发布中...'
              : pairedCount > 0
                ? `保存并发布未脱单嘉宾 (${publishableCount}/${draftsCount} 人)`
                : `保存并一键全部发布上墙 (${draftsCount} 人)`
          }}
        </span>
      </button>
    </div>
  </div>
</template>
