<script setup lang="ts">
import {
  ArrowDown,
  ArrowUp,
  Check,
  Heart,
  ImageOff,
  Loader2,
  Phone,
  Trash2,
} from 'lucide-vue-next';
import type { GuestDisplayMode } from '@/types';
import {
  buildSurnameHonorificTitle,
  extractGuestSurname,
  getHonorificPresets,
  sanitizeMaskedPhone,
  type BatchGuestConfig,
} from './posterTypes';

const props = defineProps<{
  guestConfigs: BatchGuestConfig[];
  photoBlobUrls: Record<string, string>;
  showMaskedPhone: boolean;
  includeBirthYear: boolean;
}>();

const emit = defineEmits<{
  (e: 'move', index: number, delta: -1 | 1): void;
  (e: 'remove', index: number): void;
  (e: 'select-photo', index: number, photoId: string | null): void;
  (e: 'set-display-mode', index: number, mode: GuestDisplayMode): void;
  (e: 'set-honorific', index: number, suffix: string, immediate: boolean): void;
  (e: 'set-nickname', index: number, nickname: string): void;
  (e: 'set-expectation', index: number, text: string): void;
}>();

function getDisplayTitle(cfg: BatchGuestConfig): string {
  if (cfg.displayMode === 'nickname') {
    const nick = cfg.customNickname.trim();
    if (nick) return nick;
  }
  return buildSurnameHonorificTitle(
    cfg.submission,
    cfg.honorific,
    props.includeBirthYear
  );
}
</script>

<template>
  <div class="space-y-3">
    <div
      v-for="(cfg, idx) in guestConfigs"
      :key="cfg.submission.id"
      class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-2xs"
    >
      <!-- Card Top Header: Live Masked Title + Reorder/Remove -->
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span
              class="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold tabular-nums"
            >
              NO.{{ String(idx + 1).padStart(2, '0') }}
            </span>
            <span
              v-if="cfg.submission.guestCode"
              class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[10px] font-semibold tracking-wide"
            >
              {{ cfg.submission.guestCode }}
            </span>
            <span class="text-sm font-bold text-slate-900">
              {{ getDisplayTitle(cfg) }}
            </span>
            <span
              class="px-1.5 py-0.5 rounded text-[11px] font-medium"
              :class="
                cfg.submission.gender === 'female'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-sky-50 text-sky-700'
              "
            >
              {{ cfg.submission.gender === 'female' ? '女' : '男' }}
            </span>
            <span
              v-if="showMaskedPhone && sanitizeMaskedPhone(cfg.submission.phoneMasked)"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono text-[11px]"
            >
              <Phone class="w-3 h-3 text-slate-400" />
              {{ sanitizeMaskedPhone(cfg.submission.phoneMasked) }}
            </span>
          </div>
          <p class="text-[11px] text-slate-400 mt-1">
            {{
              [
                cfg.submission.age ? `${cfg.submission.age}岁` : '',
                cfg.submission.heightCm ? `${cfg.submission.heightCm}cm` : '',
                cfg.submission.education,
                cfg.submission.maritalStatus,
                cfg.submission.city,
              ]
                .filter(Boolean)
                .join(' · ') || '档案 #' + cfg.submission.id
            }}
          </p>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <button
            type="button"
            :disabled="idx === 0"
            title="上移"
            class="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-35 transition"
            @click="emit('move', idx, -1)"
          >
            <ArrowUp class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            :disabled="idx === guestConfigs.length - 1"
            title="下移"
            class="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-35 transition"
            @click="emit('move', idx, 1)"
          >
            <ArrowDown class="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="移出本次导出"
            class="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition"
            @click="emit('remove', idx)"
          >
            <Trash2 class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <!-- Per-Guest Featured Photo Picker (Showcase First) -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-medium text-slate-500">
            红娘精选照片（展示照已优先排前，点击切换）
          </span>
          <span
            v-if="cfg.orderedPhotos.some((p) => p.photoType === 'showcase')"
            class="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded"
          >
            含公开展示照
          </span>
        </div>
        <div class="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            class="w-14 h-14 rounded-xl border-2 shrink-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition"
            :class="
              cfg.selectedPhotoId === null
                ? 'border-rose-500 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-rose-200'
            "
            @click="emit('select-photo', idx, null)"
          >
            <ImageOff class="w-3.5 h-3.5" />
            <span>无照片</span>
          </button>

          <button
            v-for="p in cfg.orderedPhotos"
            :key="p.id"
            type="button"
            class="relative w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-100 transition"
            :class="
              cfg.selectedPhotoId === p.id
                ? 'border-rose-500 ring-2 ring-rose-100'
                : 'border-slate-200 hover:border-rose-300'
            "
            @click="emit('select-photo', idx, p.id)"
          >
            <img
              v-if="photoBlobUrls[p.id]"
              :src="photoBlobUrls[p.id]"
              alt="嘉宾照片"
              class="w-full h-full object-cover"
            />
            <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
            </div>
            <span
              class="absolute bottom-0.5 left-0.5 px-1 py-0.5 rounded text-[9px] font-semibold leading-none"
              :class="
                p.photoType === 'showcase'
                  ? 'bg-emerald-600/95 text-white'
                  : 'bg-slate-800/80 text-slate-100'
              "
            >
              {{ p.photoType === 'showcase' ? '展示照' : '原图' }}
            </span>
            <span
              v-if="cfg.selectedPhotoId === p.id"
              class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center"
            >
              <Check class="w-2.5 h-2.5" />
            </span>
          </button>
        </div>
      </div>

      <!-- Per-Guest Display Mode & Title Customization -->
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[11px] font-medium text-slate-500">对外展示名称</span>
          <div class="inline-flex rounded-lg bg-slate-100 p-0.5">
            <button
              type="button"
              class="px-2 py-0.5 rounded-md text-[10px] font-semibold transition"
              :class="
                cfg.displayMode === 'surname'
                  ? 'bg-white text-rose-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              "
              @click="emit('set-display-mode', idx, 'surname')"
            >
              姓氏+称呼
            </button>
            <button
              type="button"
              class="px-2 py-0.5 rounded-md text-[10px] font-semibold transition"
              :class="
                cfg.displayMode === 'nickname'
                  ? 'bg-white text-rose-700 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              "
              @click="emit('set-display-mode', idx, 'nickname')"
            >
              完全自定义昵称
            </button>
          </div>
        </div>

        <div v-if="cfg.displayMode === 'surname'" class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-slate-400 mr-0.5">
            「{{ extractGuestSurname(cfg.submission) || '嘉宾' }}」+
          </span>
          <button
            v-for="preset in getHonorificPresets(cfg.submission.gender)"
            :key="preset"
            type="button"
            class="px-2 py-1 rounded-lg text-[11px] font-medium border transition"
            :class="
              cfg.honorific === preset
                ? 'bg-rose-600 border-rose-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
            "
            @click="emit('set-honorific', idx, preset, true)"
          >
            {{ preset }}
          </button>
          <input
            :value="cfg.honorific"
            type="text"
            maxlength="8"
            placeholder="自定义称呼"
            class="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="emit('set-honorific', idx, ($event.target as HTMLInputElement).value, false)"
          />
        </div>

        <div v-else>
          <input
            :value="cfg.customNickname"
            type="text"
            maxlength="24"
            placeholder="输入完全自定义对外昵称（如：95年·爱猫的建筑师）"
            class="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="emit('set-nickname', idx, ($event.target as HTMLInputElement).value)"
          />
        </div>
      </div>

      <!-- Per-Guest Temporary Partner Expectation -->
      <div class="space-y-1">
        <div class="flex items-center justify-between gap-2">
          <label class="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
            <Heart class="w-3 h-3 text-rose-500" />
            求偶标准 / 期望
          </label>
          <span class="text-[10px] text-slate-400">仅本次导出生效，不改原档案</span>
        </div>
        <textarea
          :value="cfg.expectationText"
          rows="2"
          maxlength="220"
          placeholder="填写或微调该嘉宾的择偶标准 / 红娘推荐亮点..."
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-slate-50/50 focus:bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
          @input="emit('set-expectation', idx, ($event.target as HTMLTextAreaElement).value)"
        />
      </div>
    </div>
  </div>
</template>
