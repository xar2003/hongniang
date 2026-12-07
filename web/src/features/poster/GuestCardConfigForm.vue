<script setup lang="ts">
import { computed } from 'vue';
import { Palette, Phone, Heart, QrCode } from 'lucide-vue-next';
import type { GuestDisplayMode, SubmissionItem } from '@/types';
import {
  extractGuestSurname,
  getHonorificPresets,
  sanitizeMaskedPhone,
  type GuestCardStyle,
} from './posterTypes';

const props = defineProps<{
  submission: SubmissionItem;
  style: GuestCardStyle;
  displayMode: GuestDisplayMode;
  honorificSuffix: string;
  customNickname: string;
  customTitle: string;
  includeBirthYear: boolean;
  showMaskedPhone: boolean;
  showIncome: boolean;
  showAssets: boolean;
  customBio: string;
  useShareCardQr: boolean;
  canUseShareCard: boolean;
  effectiveQrUrl: string;
}>();

const emit = defineEmits<{
  (e: 'update:style', val: GuestCardStyle): void;
  (e: 'switch-display-mode', mode: GuestDisplayMode): void;
  (e: 'apply-honorific-preset', suffix: string): void;
  (e: 'input-honorific', suffix: string): void;
  (e: 'input-nickname', nickname: string): void;
  (e: 'update:customTitle', title: string): void;
  (e: 'toggle-birth-year'): void;
  (e: 'update:showMaskedPhone', val: boolean): void;
  (e: 'update:showIncome', val: boolean): void;
  (e: 'update:showAssets', val: boolean): void;
  (e: 'update:customBio', val: string): void;
  (e: 'update:useShareCardQr', val: boolean): void;
}>();

const honorificPresets = computed<readonly string[]>(() =>
  getHonorificPresets(props.submission.gender === 'male' ? 'male' : 'female')
);

const guestSurname = computed(() => extractGuestSurname(props.submission));

const safePhonePreview = computed(() =>
  sanitizeMaskedPhone(props.submission.phoneMasked)
);
</script>

<template>
  <div class="space-y-4">
    <!-- Theme Switcher -->
    <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
      <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
        <Palette class="w-3.5 h-3.5 text-rose-500" />
        <span>海报视觉风格</span>
      </div>
      <div class="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          class="rounded-xl border p-3 text-left transition flex items-center gap-2.5"
          :class="
            style === 'rose'
              ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-100'
              : 'border-slate-200 bg-white hover:border-rose-200'
          "
          @click="emit('update:style', 'rose')"
        >
          <span
            class="w-7 h-7 rounded-lg shrink-0 bg-gradient-to-br from-rose-500 via-rose-400 to-amber-300 shadow-2xs"
          />
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-900">优雅玫瑰金</div>
            <div class="text-[11px] text-slate-400 truncate">暖粉鎏金 · 高端浪漫</div>
          </div>
        </button>
        <button
          type="button"
          class="rounded-xl border p-3 text-left transition flex items-center gap-2.5"
          :class="
            style === 'editorial'
              ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-200/70'
              : 'border-slate-200 bg-white hover:border-slate-300'
          "
          @click="emit('update:style', 'editorial')"
        >
          <span
            class="w-7 h-7 rounded-lg shrink-0 bg-gradient-to-br from-white via-slate-100 to-slate-800 border border-slate-200"
          />
          <div class="min-w-0">
            <div class="text-xs font-bold text-slate-900">现代轻奢白</div>
            <div class="text-[11px] text-slate-400 truncate">杂志留白 · 极简干练</div>
          </div>
        </button>
      </div>
    </div>

    <!-- Slot for Photo Picker between Theme and Display Name -->
    <slot name="photo-picker" />

    <!-- Customizable Display Mode & Masked Title -->
    <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span class="text-xs font-semibold text-slate-800">对外展示称呼方式</span>
        <div class="inline-flex rounded-lg bg-slate-100 p-0.5">
          <button
            type="button"
            class="px-2.5 py-1 rounded-md text-[11px] font-semibold transition"
            :class="
              displayMode === 'surname'
                ? 'bg-white text-rose-700 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            "
            @click="emit('switch-display-mode', 'surname')"
          >
            姓氏+称呼
          </button>
          <button
            type="button"
            class="px-2.5 py-1 rounded-md text-[11px] font-semibold transition"
            :class="
              displayMode === 'nickname'
                ? 'bg-white text-rose-700 shadow-2xs'
                : 'text-slate-500 hover:text-slate-800'
            "
            @click="emit('switch-display-mode', 'nickname')"
          >
            完全自定义昵称
          </button>
        </div>
      </div>

      <template v-if="displayMode === 'surname'">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] text-slate-500">
            姓氏「{{ guestSurname || '嘉宾' }}」+ 称呼后缀
          </span>
          <button
            type="button"
            class="text-[11px] font-medium px-2 py-0.5 rounded-full border transition"
            :class="
              includeBirthYear
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            "
            @click="emit('toggle-birth-year')"
          >
            {{ includeBirthYear ? '已含出生年份前缀' : '不含出生年份' }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button
            v-for="preset in honorificPresets"
            :key="preset"
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
            :class="
              honorificSuffix === preset
                ? 'bg-rose-600 border-rose-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300 hover:bg-rose-50/60'
            "
            @click="emit('apply-honorific-preset', preset)"
          >
            {{ guestSurname ? `${guestSurname}${preset}` : preset }}
          </button>
          <input
            :value="honorificSuffix"
            type="text"
            maxlength="8"
            placeholder="自定义后缀"
            class="w-24 rounded-lg border border-slate-200 px-2.5 py-1 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="emit('input-honorific', ($event.target as HTMLInputElement).value)"
          />
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-500 mb-1">
            海报展示称呼（仅影响本次海报，切勿填写客户全名）
          </label>
          <input
            :value="customTitle"
            type="text"
            maxlength="24"
            placeholder="如：95年 · 张美女"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="emit('update:customTitle', ($event.target as HTMLInputElement).value)"
          />
        </div>
      </template>

      <template v-else>
        <div>
          <label class="block text-[11px] font-medium text-slate-500 mb-1">
            完全自定义对外昵称（如：95年·爱猫的建筑师，切勿填写客户全名）
          </label>
          <input
            :value="customNickname"
            type="text"
            maxlength="24"
            placeholder="如：95年·爱猫的建筑师"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="emit('input-nickname', ($event.target as HTMLInputElement).value)"
          />
        </div>
      </template>
    </div>

    <!-- Display Toggles -->
    <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
      <span class="text-xs font-semibold text-slate-800 block">展示字段控制</span>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label
          class="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition text-xs"
          :class="
            showMaskedPhone
              ? 'border-rose-300 bg-rose-50/50 text-rose-900'
              : 'border-slate-200 bg-slate-50/50 text-slate-600'
          "
        >
          <input
            :checked="showMaskedPhone"
            type="checkbox"
            class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            @change="emit('update:showMaskedPhone', ($event.target as HTMLInputElement).checked)"
          />
          <span class="font-medium truncate">
            脱敏手机号
            <span v-if="safePhonePreview" class="block text-[10px] font-mono text-slate-400">
              {{ safePhonePreview }}
            </span>
          </span>
        </label>

        <label
          class="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition text-xs"
          :class="
            showIncome
              ? 'border-rose-300 bg-rose-50/50 text-rose-900'
              : 'border-slate-200 bg-slate-50/50 text-slate-600'
          "
        >
          <input
            :checked="showIncome"
            type="checkbox"
            class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            @change="emit('update:showIncome', ($event.target as HTMLInputElement).checked)"
          />
          <span class="font-medium truncate">
            展示年收入
            <span class="block text-[10px] text-slate-400 truncate">
              {{ submission.annualIncome || '未填写' }}
            </span>
          </span>
        </label>

        <label
          class="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition text-xs"
          :class="
            showAssets
              ? 'border-rose-300 bg-rose-50/50 text-rose-900'
              : 'border-slate-200 bg-slate-50/50 text-slate-600'
          "
        >
          <input
            :checked="showAssets"
            type="checkbox"
            class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            @change="emit('update:showAssets', ($event.target as HTMLInputElement).checked)"
          />
          <span class="font-medium truncate">
            展示房车状况
            <span class="block text-[10px] text-slate-400 truncate">
              {{ [submission.housingStatus, submission.carStatus].filter(Boolean).join('·') || '未填写' }}
            </span>
          </span>
        </label>
      </div>
    </div>

    <!-- Highlighted Partner Expectation / Matchmaker Bio -->
    <div class="bg-white rounded-2xl border border-rose-200/70 p-4 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
          <Heart class="w-3.5 h-3.5 text-rose-500" />
          求偶标准 / 择偶期望（红娘推荐亮点）
        </label>
        <span class="text-[11px] text-slate-400">仅影响本次海报，不改原档案</span>
      </div>
      <textarea
        :value="customBio"
        rows="3"
        maxlength="240"
        placeholder="例如：希望对方身高175+、本科及以上、情绪稳定有责任心，在本地有稳定工作..."
        class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
        @input="emit('update:customBio', ($event.target as HTMLTextAreaElement).value)"
      />
      <div class="flex items-center justify-between text-[11px] text-slate-400">
        <span class="inline-flex items-center gap-1">
          <Phone class="w-3 h-3" /> 底部自动附带您的专属引流二维码
        </span>
        <span>{{ customBio.length }} / 240</span>
      </div>
    </div>

    <!-- QR Destination Settings (V3.0 Single-Guest Share Card) -->
    <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <QrCode class="w-3.5 h-3.5 text-rose-500" />
          海报二维码跳转设置
        </span>
        <span
          class="px-2 py-0.5 rounded-full text-[10px] font-semibold"
          :class="
            useShareCardQr && canUseShareCard
              ? 'bg-rose-50 text-rose-700'
              : 'bg-slate-100 text-slate-500'
          "
        >
          {{ useShareCardQr && canUseShareCard ? '直达专属名片页' : '跳转红娘登记表单' }}
        </span>
      </div>

      <label
        class="flex items-start gap-2.5 rounded-xl border px-3.5 py-3 transition"
        :class="
          !canUseShareCard
            ? 'border-slate-200 bg-slate-50/70 text-slate-400 cursor-not-allowed'
            : useShareCardQr
              ? 'border-rose-300 bg-rose-50/50 text-slate-900 cursor-pointer'
              : 'border-slate-200 bg-white text-slate-700 hover:border-rose-200 cursor-pointer'
        "
      >
        <input
          :checked="useShareCardQr"
          type="checkbox"
          :disabled="!canUseShareCard"
          class="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 disabled:opacity-50"
          @change="emit('update:useShareCardQr', ($event.target as HTMLInputElement).checked)"
        />
        <div class="min-w-0 flex-1 space-y-1">
          <div class="text-xs font-semibold leading-snug">
            二维码直达本嘉宾专属引流名片页
          </div>
          <p v-if="!canUseShareCard" class="text-[11px] text-amber-700 leading-relaxed">
            嘉宾未上墙或已脱单时默认跳转红娘登记表单
          </p>
          <p v-else class="text-[11px] text-slate-500 leading-relaxed">
            扫码直接查看 TA 的脱敏名片并点击「联系红娘牵线」，自动锁定 90 天红娘归属
          </p>
          <div
            v-if="effectiveQrUrl"
            class="text-[10px] font-mono text-slate-400 bg-slate-100/80 rounded-lg px-2 py-1 truncate"
            :title="effectiveQrUrl"
          >
            {{ effectiveQrUrl }}
          </div>
        </div>
      </label>
    </div>
  </div>
</template>
