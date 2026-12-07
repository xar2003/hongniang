<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { ImagePlus, Camera, Loader2, X, AlertCircle } from 'lucide-vue-next';
import { clientRequest, getClientToken } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import { useAuthPhotoCache } from '@/composables/useAuthPhotoCache';
import { compressImageFile } from '@/utils/imageCompress';

export interface UploadedNewPhotoItem {
  photoId: string;
  fallbackPreviewUrl: string;
}

interface ClientUploadedPhotoResponse {
  ok?: boolean;
  photoId?: string;
  id?: string;
  photo?: { id: string };
  previewDataUrl?: string;
  sizeBytes?: number;
}

interface UploadingNewPhotoItem {
  tempId: string;
  localUrl: string;
}

const props = defineProps<{
  photos: UploadedNewPhotoItem[];
}>();

const emit = defineEmits<{
  (e: 'update:photos', value: UploadedNewPhotoItem[]): void;
  (e: 'uploading-change', count: number): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const { photoUrls, loadPhoto } = useAuthPhotoCache({
  getToken: getClientToken,
  buildUrl: (photoId, variant) =>
    `/api/client/me/media/${encodeURIComponent(photoId)}?type=${variant}&variant=${variant}`,
});

const photoInputRef = ref<HTMLInputElement | null>(null);
const uploadingPhotos = ref<UploadingNewPhotoItem[]>([]);
const uploadError = ref('');

const canAddMore = computed(
  () => props.photos.length + uploadingPhotos.value.length < 3
);

function triggerPick() {
  if (!canAddMore.value) return;
  photoInputRef.value?.click();
}

function removePhoto(photoId: string) {
  emit(
    'update:photos',
    props.photos.filter((p) => p.photoId !== photoId)
  );
}

async function handleSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = '';
  if (!files.length) return;

  uploadError.value = '';
  const remaining = 3 - (props.photos.length + uploadingPhotos.value.length);
  if (remaining <= 0) {
    uploadError.value = '每次变更申请最多补充 3 张新展示照';
    return;
  }

  const chosen = files.slice(0, remaining);
  if (files.length > remaining) {
    uploadError.value = `每次最多补充 3 张新照，已自动选取前 ${remaining} 张`;
  }

  let currentList = [...props.photos];

  for (const file of chosen) {
    if (!file.type.startsWith('image/')) {
      uploadError.value = '仅支持上传图片格式文件（JPG/PNG/WebP）';
      continue;
    }
    if (file.size > 15 * 1024 * 1024) {
      uploadError.value = '单张图片体积过大，请选择 10MB 以内的照片';
      continue;
    }

    const tempId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const localUrl = URL.createObjectURL(file);
    uploadingPhotos.value.push({ tempId, localUrl });
    emit('uploading-change', uploadingPhotos.value.length);

    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      if (compressed.size > 10 * 1024 * 1024) {
        uploadError.value = '压缩后图片仍超过 10MB，请换一张照片';
        continue;
      }

      const fd = new FormData();
      fd.append('file', compressed, compressed.name);

      const res = await clientRequest<ClientUploadedPhotoResponse>('/api/client/me/photos', {
        method: 'POST',
        body: fd,
      });
      const resolvedId = (res?.photoId || res?.id || res?.photo?.id || '').trim();
      if (!resolvedId) {
        uploadError.value = '照片上传成功但未返回有效编号，请重试';
        continue;
      }

      currentList = [
        ...currentList,
        { photoId: resolvedId, fallbackPreviewUrl: res.previewDataUrl || '' },
      ];
      emit('update:photos', currentList);
      void loadPhoto(resolvedId, 'thumb');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clientAuth.logout();
        await router.replace('/client/login');
        return;
      }
      uploadError.value = err instanceof ApiError ? err.message : '照片上传失败，请稍后重试';
    } finally {
      uploadingPhotos.value = uploadingPhotos.value.filter((item) => item.tempId !== tempId);
      emit('uploading-change', uploadingPhotos.value.length);
      URL.revokeObjectURL(localUrl);
    }
  }
}
</script>

<template>
  <div class="rounded-2xl bg-[#fbf8f5] border border-stone-200/75 p-4 space-y-3">
    <div class="flex items-center justify-between gap-2">
      <label class="text-sm font-bold text-stone-900 flex items-center gap-1.5">
        <ImagePlus class="w-4 h-4 text-[#c41010]" />
        补充新展示照（最多 3 张）
      </label>
      <span class="text-xs text-stone-400">已选 {{ photos.length }} / 3 张</span>
    </div>
    <p class="text-xs text-stone-500">
      照片将自动压缩加密上传，经红娘审核通过后展示在您的公开名片中。
    </p>

    <input
      ref="photoInputRef"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="handleSelected"
    />

    <div class="grid grid-cols-3 gap-3">
      <div
        v-for="photo in photos"
        :key="photo.photoId"
        class="relative aspect-[4/5] rounded-xl overflow-hidden border border-stone-200 bg-white"
      >
        <img
          v-if="photoUrls[photo.photoId] || photo.fallbackPreviewUrl"
          :src="photoUrls[photo.photoId] || photo.fallbackPreviewUrl"
          alt="待审核新展示照"
          class="w-full h-full object-cover object-top"
        />
        <div v-else class="w-full h-full flex items-center justify-center bg-stone-100">
          <Loader2 class="w-5 h-5 animate-spin text-stone-400" />
        </div>
        <button
          type="button"
          aria-label="移除此照片"
          class="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-stone-900/70 text-white flex items-center justify-center hover:bg-stone-900 transition"
          @click="removePhoto(photo.photoId)"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div
        v-for="item in uploadingPhotos"
        :key="item.tempId"
        class="relative aspect-[4/5] rounded-xl overflow-hidden border border-stone-200 bg-stone-100"
      >
        <img :src="item.localUrl" alt="上传中" class="w-full h-full object-cover opacity-50" />
        <div class="absolute inset-0 bg-stone-900/35 flex flex-col items-center justify-center text-white gap-1">
          <Loader2 class="w-5 h-5 animate-spin" />
          <span class="text-[11px]">上传中</span>
        </div>
      </div>

      <button
        v-if="canAddMore"
        type="button"
        class="aspect-[4/5] rounded-xl border-2 border-dashed border-stone-300 hover:border-[#c41010]/60 bg-white hover:bg-[#fef2f2]/40 flex flex-col items-center justify-center gap-1.5 text-stone-500 transition"
        @click="triggerPick"
      >
        <Camera class="w-6 h-6 text-stone-400" />
        <span class="text-xs font-medium">添加照片</span>
      </button>
    </div>

    <p v-if="uploadError" class="text-xs text-[#c41010] flex items-center gap-1">
      <AlertCircle class="w-3.5 h-3.5 shrink-0" />
      <span>{{ uploadError }}</span>
    </p>
  </div>
</template>
