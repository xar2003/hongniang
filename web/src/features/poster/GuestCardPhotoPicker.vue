<script setup lang="ts">
import { Check, ImageOff, Loader2 } from 'lucide-vue-next';
import type { SubmissionPhotoMeta } from '@/types';

defineProps<{
  photos: SubmissionPhotoMeta[];
  selectedPhotoId: string | null;
  photoBlobUrls: Record<string, string>;
  loadingPhotos: boolean;
  showcaseCount: number;
  selectedPhotoMeta: SubmissionPhotoMeta | null;
}>();

const emit = defineEmits<{
  (e: 'select', photoId: string | null): void;
}>();
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-1.5">
        <span class="text-xs font-semibold text-slate-800">红娘精选照片</span>
        <span
          v-if="showcaseCount > 0"
          class="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold"
        >
          已优先排序 {{ showcaseCount }} 张展示照
        </span>
      </div>
      <span
        v-if="loadingPhotos"
        class="text-[11px] text-slate-400 inline-flex items-center gap-1"
      >
        <Loader2 class="w-3 h-3 animate-spin" /> 加载高清图中...
      </span>
      <span v-else class="text-[11px] text-slate-400">
        {{ photos.length ? `共 ${photos.length} 张可选` : '该客户暂未上传照片' }}
      </span>
    </div>

    <div class="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
      <!-- Text-only card option -->
      <button
        type="button"
        class="relative aspect-square rounded-xl border-2 flex flex-col items-center justify-center gap-1 p-2 text-center transition"
        :class="
          selectedPhotoId === null
            ? 'border-rose-500 bg-rose-50/70 text-rose-700'
            : 'border-slate-200 bg-slate-50/70 text-slate-500 hover:border-rose-200'
        "
        @click="emit('select', null)"
      >
        <ImageOff class="w-5 h-5" />
        <span class="text-[11px] font-medium leading-tight">
          不展示照片<br />(纯文字卡)
        </span>
        <span
          v-if="selectedPhotoId === null"
          class="absolute top-1.5 right-1.5 w-4.5 h-4.5 rounded-full bg-rose-600 text-white flex items-center justify-center"
        >
          <Check class="w-3 h-3" />
        </span>
      </button>

      <!-- Client Photos (Showcase First) -->
      <button
        v-for="(p, idx) in photos"
        :key="p.id"
        type="button"
        class="relative aspect-square rounded-xl overflow-hidden border-2 bg-slate-100 transition"
        :class="
          selectedPhotoId === p.id
            ? 'border-rose-500 ring-2 ring-rose-100'
            : 'border-slate-200 hover:border-rose-300'
        "
        @click="emit('select', p.id)"
      >
        <img
          v-if="photoBlobUrls[p.id]"
          :src="photoBlobUrls[p.id]"
          :alt="`嘉宾照片 ${idx + 1}`"
          class="w-full h-full object-cover"
        />
        <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
          <Loader2 class="w-4 h-4 animate-spin" />
        </div>
        <span
          class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none shadow-xs"
          :class="
            p.photoType === 'showcase'
              ? 'bg-emerald-600/95 text-white'
              : 'bg-slate-800/80 text-slate-100'
          "
        >
          {{ p.photoType === 'showcase' ? '展示照' : '原图' }}
        </span>
        <span
          v-if="selectedPhotoId === p.id"
          class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-sm"
        >
          <Check class="w-3 h-3" />
        </span>
      </button>
    </div>

    <p
      v-if="selectedPhotoMeta && selectedPhotoMeta.photoType !== 'showcase'"
      class="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5"
    >
      提示：当前选中为内部「原图」，转发公开群聊建议优先使用已打码/精选的「展示照」。
    </p>
  </div>
</template>
