<script setup lang="ts">
import { Loader2, Palette } from 'lucide-vue-next';
import type { GuestCardStyle, HonorificStylePair } from './posterTypes';

defineProps<{
  catalogTitle: string;
  style: GuestCardStyle;
  globalHonorificPair: HonorificStylePair;
  showMaskedPhone: boolean;
  showIncome: boolean;
  showAssets: boolean;
  includeBirthYear: boolean;
  loadingPhotos: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:catalogTitle', val: string): void;
  (e: 'update:style', val: GuestCardStyle): void;
  (e: 'apply-honorific-pair', pair: HonorificStylePair): void;
  (e: 'update:showMaskedPhone', val: boolean): void;
  (e: 'update:showIncome', val: boolean): void;
  (e: 'update:showAssets', val: boolean): void;
  (e: 'update:includeBirthYear', val: boolean): void;
}>();
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3.5">
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <span class="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
        <Palette class="w-3.5 h-3.5 text-rose-500" /> 全局合集设置
      </span>
      <span
        v-if="loadingPhotos"
        class="text-[11px] text-slate-400 inline-flex items-center gap-1"
      >
        <Loader2 class="w-3 h-3 animate-spin" /> 加载高清生活照中...
      </span>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
      <div class="sm:col-span-7">
        <label class="block text-[11px] font-medium text-slate-500 mb-1">
          合集顶部主标题
        </label>
        <input
          :value="catalogTitle"
          type="text"
          maxlength="32"
          placeholder="精选优质单身嘉宾推荐"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
          @input="emit('update:catalogTitle', ($event.target as HTMLInputElement).value)"
        />
      </div>
      <div class="sm:col-span-5">
        <label class="block text-[11px] font-medium text-slate-500 mb-1">
          视觉主题风格
        </label>
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            class="py-2 px-2.5 rounded-xl border text-xs font-semibold transition"
            :class="
              style === 'rose'
                ? 'border-rose-500 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
            "
            @click="emit('update:style', 'rose')"
          >
            优雅玫瑰金
          </button>
          <button
            type="button"
            class="py-2 px-2.5 rounded-xl border text-xs font-semibold transition"
            :class="
              style === 'editorial'
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            "
            @click="emit('update:style', 'editorial')"
          >
            现代轻奢白
          </button>
        </div>
      </div>
    </div>

    <!-- Global Default Honorific Style Switcher -->
    <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
      <span class="text-[11px] font-medium text-slate-500">一键统一称呼风格：</span>
      <button
        type="button"
        class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
        :class="
          globalHonorificPair === 'formal'
            ? 'bg-rose-600 border-rose-600 text-white'
            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
        "
        @click="emit('apply-honorific-pair', 'formal')"
      >
        女士 / 男士
      </button>
      <button
        type="button"
        class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
        :class="
          globalHonorificPair === 'charming'
            ? 'bg-rose-600 border-rose-600 text-white'
            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
        "
        @click="emit('apply-honorific-pair', 'charming')"
      >
        美女 / 帅哥
      </button>
      <button
        type="button"
        class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
        :class="
          globalHonorificPair === 'youth'
            ? 'bg-rose-600 border-rose-600 text-white'
            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
        "
        @click="emit('apply-honorific-pair', 'youth')"
      >
        小姐姐 / 小哥哥
      </button>
    </div>

    <!-- Global Visibility Toggles -->
    <div
      class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 border-t border-slate-100 text-xs text-slate-700"
    >
      <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
        <input
          :checked="showMaskedPhone"
          type="checkbox"
          class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          @change="emit('update:showMaskedPhone', ($event.target as HTMLInputElement).checked)"
        />
        <span>显示脱敏手机号</span>
      </label>
      <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
        <input
          :checked="showIncome"
          type="checkbox"
          class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          @change="emit('update:showIncome', ($event.target as HTMLInputElement).checked)"
        />
        <span>显示年收入</span>
      </label>
      <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
        <input
          :checked="showAssets"
          type="checkbox"
          class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          @change="emit('update:showAssets', ($event.target as HTMLInputElement).checked)"
        />
        <span>显示房车状况</span>
      </label>
      <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
        <input
          :checked="includeBirthYear"
          type="checkbox"
          class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          @change="emit('update:includeBirthYear', ($event.target as HTMLInputElement).checked)"
        />
        <span>称呼带出生年份</span>
      </label>
    </div>
  </div>
</template>
