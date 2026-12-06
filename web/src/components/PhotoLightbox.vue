<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue';
import { X, ZoomIn, Loader2 } from 'lucide-vue-next';
import type { SubmissionPhotoMeta } from '@/types';
import { apiFetchBlob } from '@/api/client';

const props = defineProps<{
  photos: SubmissionPhotoMeta[];
}>();

const thumbUrls = ref<Record<string, string>>({});
const loadingThumbs = ref(false);
const activePhotoId = ref<string | null>(null);
const activeOrigUrl = ref<string>('');
const loadingOrig = ref(false);

const allocatedUrls: string[] = [];

function trackUrl(url: string) {
  allocatedUrls.push(url);
  return url;
}

function cleanupUrls() {
  while (allocatedUrls.length > 0) {
    const u = allocatedUrls.pop();
    if (u) URL.revokeObjectURL(u);
  }
  thumbUrls.value = {};
  activeOrigUrl.value = '';
}

async function loadThumbs() {
  cleanupUrls();
  if (!props.photos?.length) return;
  loadingThumbs.value = true;
  try {
    await Promise.all(
      props.photos.map(async (p) => {
        try {
          const { blob } = await apiFetchBlob(`/api/media/${encodeURIComponent(p.id)}`, { type: 'thumb' });
          thumbUrls.value[p.id] = trackUrl(URL.createObjectURL(blob));
        } catch {
          // ignore individual image failure
        }
      })
    );
  } finally {
    loadingThumbs.value = false;
  }
}

async function openOriginal(photoId: string) {
  activePhotoId.value = photoId;
  activeOrigUrl.value = thumbUrls.value[photoId] || '';
  loadingOrig.value = true;
  try {
    const { blob } = await apiFetchBlob(`/api/media/${encodeURIComponent(photoId)}`, { type: 'orig' });
    activeOrigUrl.value = trackUrl(URL.createObjectURL(blob));
  } catch {
    // keep thumbnail fallback
  } finally {
    loadingOrig.value = false;
  }
}

function closeModal() {
  activePhotoId.value = null;
}

watch(
  () => props.photos,
  () => {
    void loadThumbs();
  },
  { immediate: true, deep: true }
);

onBeforeUnmount(cleanupUrls);
</script>

<template>
  <div>
    <div v-if="!photos.length" class="text-sm text-slate-400">未上传生活照</div>
    <div v-else class="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
      <button
        v-for="p in photos"
        :key="p.id"
        type="button"
        class="group relative aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200 hover:border-rose-300 transition"
        @click="openOriginal(p.id)"
      >
        <img
          v-if="thumbUrls[p.id]"
          :src="thumbUrls[p.id]"
          alt="生活照"
          class="w-full h-full object-cover"
        />
        <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
          <Loader2 class="w-5 h-5 animate-spin" />
        </div>
        <div
          class="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition flex items-center justify-center"
        >
          <ZoomIn class="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition" />
        </div>
      </button>
    </div>

    <Teleport to="body">
      <div
        v-if="activePhotoId"
        class="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        @click.self="closeModal"
      >
        <button
          type="button"
          class="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition"
          @click="closeModal"
        >
          <X class="w-5 h-5" />
        </button>
        <div class="relative max-w-4xl max-h-[85vh] flex items-center justify-center">
          <img
            v-if="activeOrigUrl"
            :src="activeOrigUrl"
            alt="高清生活照"
            class="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain"
          />
          <div
            v-if="loadingOrig"
            class="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/60 text-white text-xs px-3 py-1 rounded-full flex items-center gap-1.5"
          >
            <Loader2 class="w-3.5 h-3.5 animate-spin" /> 加载高清图...
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
