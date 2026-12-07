<script setup lang="ts">
import { ref, computed } from 'vue';
import { Camera, ImageOff, X, Loader2, AlertCircle } from 'lucide-vue-next';
import type { UploadedPhotoRef } from '@/types';
import { apiPost, ApiError } from '@/api/client';
import { compressImageFile } from '@/utils/imageCompress';

interface UploadingPhotoItem {
  tempId: string;
  previewUrl: string;
}

const props = defineProps<{
  uploadedPhotos: UploadedPhotoRef[];
  maxPhotos: number;
  uploadBlocked: boolean;
  themeColor: string;
}>();

const emit = defineEmits<{
  (e: 'update:uploadedPhotos', value: UploadedPhotoRef[]): void;
  (e: 'update:uploadBlocked', value: boolean): void;
  (e: 'uploading-change', count: number): void;
}>();

const uploadingQueue = ref<UploadingPhotoItem[]>([]);
const photoNotice = ref('');
const photoInputRef = ref<HTMLInputElement | null>(null);

const totalPhotoSlotsUsed = computed(
  () => props.uploadedPhotos.length + uploadingQueue.value.length
);
const canAddMorePhotos = computed(
  () => !props.uploadBlocked && totalPhotoSlotsUsed.value < props.maxPhotos
);

function triggerPhotoPick() {
  if (!canAddMorePhotos.value) return;
  photoInputRef.value?.click();
}

function removeUploadedPhoto(photoId: string) {
  emit(
    'update:uploadedPhotos',
    props.uploadedPhotos.filter((p) => p.photoId !== photoId)
  );
}

async function handlePhotoSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = '';
  if (!files.length) return;

  photoNotice.value = '';
  const remaining = props.maxPhotos - totalPhotoSlotsUsed.value;
  if (remaining <= 0) {
    photoNotice.value = `最多上传 ${props.maxPhotos} 张个人生活照`;
    return;
  }

  const chosen = files.slice(0, remaining);
  if (files.length > remaining) {
    photoNotice.value = `最多支持 ${props.maxPhotos} 张照片，已自动选取前 ${remaining} 张`;
  }

  let currentList = [...props.uploadedPhotos];
  let blocked = props.uploadBlocked;

  for (const file of chosen) {
    if (blocked) break;
    if (!file.type.startsWith('image/')) {
      photoNotice.value = '仅支持上传图片格式文件（JPG/PNG/WebP/HEIC）';
      continue;
    }
    if (file.size > 15 * 1024 * 1024) {
      photoNotice.value = '单张图片体积过大，请选择 10MB 以内的照片';
      continue;
    }

    const tempId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const localPreview = URL.createObjectURL(file);
    uploadingQueue.value.push({ tempId, previewUrl: localPreview });
    emit('uploading-change', uploadingQueue.value.length);

    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      if (compressed.size > 10 * 1024 * 1024) {
        photoNotice.value = '压缩后图片仍超过 10MB，请换一张清晰度适中的照片';
        continue;
      }

      const fd = new FormData();
      fd.append('file', compressed, compressed.name);

      const uploaded = await apiPost<UploadedPhotoRef>('/api/public/upload-photo', fd, {
        skipAuthRedirect: true,
      });
      currentList = [...currentList, uploaded];
      emit('update:uploadedPhotos', currentList);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 507 || err.code === 'STORAGE_FULL_BLOCKED')) {
        blocked = true;
        emit('update:uploadBlocked', true);
        photoNotice.value = '';
      } else {
        photoNotice.value =
          err instanceof ApiError ? err.message : '照片上传失败，请稍后重试或先提交文字资料';
      }
    } finally {
      uploadingQueue.value = uploadingQueue.value.filter((item) => item.tempId !== tempId);
      emit('uploading-change', uploadingQueue.value.length);
      URL.revokeObjectURL(localPreview);
    }
  }
}
</script>

<template>
  <section class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-5 space-y-3.5">
    <div class="flex items-center justify-between pb-1 border-b border-slate-100">
      <div class="flex items-center gap-2">
        <Camera class="w-4 h-4" :style="{ color: themeColor }" />
        <h2 class="text-base font-semibold text-slate-900">个人生活照</h2>
      </div>
      <span v-if="!uploadBlocked" class="text-xs text-slate-400">
        {{ uploadedPhotos.length }} / {{ maxPhotos }} 张（选填）
      </span>
    </div>

    <!-- Upload Blocked Graceful Notice -->
    <div
      v-if="uploadBlocked"
      class="rounded-xl bg-amber-50 border border-amber-200/80 px-4 py-3.5 flex items-start gap-2.5 text-sm text-amber-800"
    >
      <ImageOff class="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
      <div>
        <p class="font-medium">系统相册维护中，暂不支持上传照片，请直接提交文字信息</p>
        <p class="text-xs text-amber-700/80 mt-0.5">
          不影响本次报名登记，提交后您也可以直接发生活照给专属红娘微信。
        </p>
      </div>
    </div>

    <template v-else>
      <p class="text-xs text-slate-500">
        上传近期清晰生活照有助于红娘更精准为您推荐，照片将自动压缩并加密存储，仅专属红娘可见。
      </p>

      <input
        ref="photoInputRef"
        type="file"
        accept="image/*"
        multiple
        class="hidden"
        @change="handlePhotoSelected"
      />

      <div class="grid grid-cols-3 gap-3">
        <!-- Uploaded Thumbnails -->
        <div
          v-for="photo in uploadedPhotos"
          :key="photo.photoId"
          class="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
        >
          <img
            :src="photo.previewDataUrl"
            alt="已上传生活照"
            class="w-full h-full object-cover"
          />
          <button
            type="button"
            aria-label="删除照片"
            class="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-900/65 text-white flex items-center justify-center hover:bg-slate-900 transition"
            @click="removeUploadedPhoto(photo.photoId)"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Uploading Spinners -->
        <div
          v-for="item in uploadingQueue"
          :key="item.tempId"
          class="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
        >
          <img
            :src="item.previewUrl"
            alt="上传中"
            class="w-full h-full object-cover opacity-50"
          />
          <div class="absolute inset-0 bg-slate-900/35 flex flex-col items-center justify-center text-white gap-1">
            <Loader2 class="w-5 h-5 animate-spin" />
            <span class="text-[11px]">压缩上传中</span>
          </div>
        </div>

        <!-- Add Button Tile -->
        <button
          v-if="canAddMorePhotos"
          type="button"
          class="aspect-square rounded-xl border-2 border-dashed border-slate-200 hover:border-rose-300 bg-slate-50/70 hover:bg-rose-50/40 flex flex-col items-center justify-center gap-1.5 text-slate-500 transition active:scale-[0.98]"
          @click="triggerPhotoPick"
        >
          <Camera class="w-6 h-6 text-slate-400" />
          <span class="text-xs font-medium">添加照片</span>
        </button>
      </div>

      <p v-if="photoNotice" class="text-xs text-rose-600 flex items-center gap-1">
        <AlertCircle class="w-3.5 h-3.5 shrink-0" /> {{ photoNotice }}
      </p>
    </template>
  </section>
</template>
