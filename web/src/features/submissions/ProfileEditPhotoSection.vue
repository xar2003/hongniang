<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  Loader2,
  AlertCircle,
  AlertTriangle,
  Image as ImageIcon,
  Upload,
  Trash2,
  Check,
  Lock,
  Globe,
} from 'lucide-vue-next';
import type { PhotoType, SubmissionItem, SubmissionPhotoMeta } from '@/types';
import { apiGet, apiPost, apiDelete, ApiError, getStoredToken } from '@/api/client';
import { compressImageFile } from '@/utils/imageCompress';
import { useAuthPhotoCache } from '@/composables/useAuthPhotoCache';

const props = defineProps<{
  open: boolean;
  submission: SubmissionItem | null;
  mode: 'matchmaker' | 'admin';
  maxPhotos: number;
}>();

const emit = defineEmits<{
  photosChange: [payload: { photos: SubmissionPhotoMeta[]; dirty: boolean }];
  uploadingChange: [uploading: boolean];
}>();

const photos = ref<SubmissionPhotoMeta[]>([]);
const loadingPhotos = ref(false);
const uploadingPhotoType = ref<PhotoType | null>(null);
const deletingPhotoId = ref<string | null>(null);
const confirmDeletePhotoId = ref<string | null>(null);
const photoError = ref('');
const photoNotice = ref('');
const storageBlocked = ref(false);
const showcaseFileInputRef = ref<HTMLInputElement | null>(null);
const rawFileInputRef = ref<HTMLInputElement | null>(null);

let loadSeq = 0;

const { photoUrls, loadPhoto, prefetchPhotos, revokeAll } = useAuthPhotoCache({
  getToken: () => getStoredToken() || null,
});

const isUploadingPhotos = computed(() => uploadingPhotoType.value !== null);

watch(isUploadingPhotos, (val) => {
  emit('uploadingChange', val);
});

const showcasePhotos = computed(() => photos.value.filter((p) => p.photoType === 'showcase'));
const rawPhotos = computed(() => photos.value.filter((p) => p.photoType !== 'showcase'));

const remainingShowcaseSlots = computed(() =>
  Math.max(0, props.maxPhotos - showcasePhotos.value.length)
);
const remainingRawSlots = computed(() =>
  Math.max(0, props.maxPhotos - rawPhotos.value.length)
);

const albums = computed(() => [
  {
    type: 'showcase' as PhotoType,
    title: '相册 A：对外公开展示照 (showcase)',
    subtitle: '红娘打码/精选后上传，专供交友圈广场与推荐海报展示！',
    badge: '展示照',
    uploadLabel: '上传展示照',
    deleteTitle: '删除此公开展示照',
    list: showcasePhotos.value,
    remaining: remainingShowcaseSlots.value,
    isShowcase: true,
  },
  {
    type: 'raw' as PhotoType,
    title: '相册 B：内部原始档案照 (raw)',
    subtitle: '仅内部红娘与管理员可见，绝对不会暴露在客户端交友圈！',
    badge: '内部原图',
    uploadLabel: '补传内部照',
    deleteTitle: '删除此内部原图',
    list: rawPhotos.value,
    remaining: remainingRawSlots.value,
    isShowcase: false,
  },
]);

async function loadPhotosForSubmission(sub: SubmissionItem) {
  const seq = ++loadSeq;
  photoError.value = '';
  photoNotice.value = '';
  storageBlocked.value = false;
  confirmDeletePhotoId.value = null;
  revokeAll();

  if (Array.isArray(sub.photos)) {
    photos.value = [...sub.photos];
    emit('photosChange', { photos: [...photos.value], dirty: false });
    if (photos.value.length) {
      loadingPhotos.value = true;
      try {
        await prefetchPhotos(photos.value.map((p) => p.id), 'thumb');
      } finally {
        if (seq === loadSeq) loadingPhotos.value = false;
      }
    }
  } else if (sub.photoCount > 0) {
    photos.value = [];
    loadingPhotos.value = true;
    try {
      const detail = await apiGet<SubmissionItem>(
        `/api/${props.mode}/submissions/${sub.id}`
      );
      if (seq !== loadSeq) return;
      photos.value = Array.isArray(detail.photos) ? [...detail.photos] : [];
      emit('photosChange', { photos: [...photos.value], dirty: false });
      await prefetchPhotos(photos.value.map((p) => p.id), 'thumb');
    } catch {
      // non-fatal
    } finally {
      if (seq === loadSeq) loadingPhotos.value = false;
    }
  } else {
    photos.value = [];
    emit('photosChange', { photos: [], dirty: false });
  }
}

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    if (isOpen && props.submission) {
      void loadPhotosForSubmission(props.submission);
    } else if (!isOpen) {
      loadSeq += 1;
      revokeAll();
      confirmDeletePhotoId.value = null;
    }
  },
  { immediate: true }
);

function triggerPhotoPicker(photoType: PhotoType) {
  if (isUploadingPhotos.value || storageBlocked.value) return;
  if (photoType === 'showcase') {
    if (remainingShowcaseSlots.value <= 0) return;
    showcaseFileInputRef.value?.click();
  } else {
    if (remainingRawSlots.value <= 0) return;
    rawFileInputRef.value?.click();
  }
}

async function handlePhotoSelected(e: Event, photoType: PhotoType) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = '';
  if (!files.length || !props.submission) return;

  photoError.value = '';
  photoNotice.value = '';

  const albumLabel = photoType === 'showcase' ? '对外公开展示照' : '内部原始档案照';
  const slots = photoType === 'showcase' ? remainingShowcaseSlots.value : remainingRawSlots.value;

  if (slots <= 0) {
    photoError.value = `${albumLabel}最多上传 ${props.maxPhotos} 张`;
    return;
  }

  const queue = files.slice(0, slots);
  if (files.length > slots) {
    photoNotice.value = `${albumLabel}最多还可上传 ${slots} 张，已自动选取前 ${slots} 张`;
  }

  uploadingPhotoType.value = photoType;
  let uploadedCount = 0;

  try {
    for (const rawFile of queue) {
      if (!rawFile.type.startsWith('image/')) {
        photoError.value = `「${rawFile.name}」不是有效的图片格式`;
        continue;
      }

      const compressed = await compressImageFile(rawFile);
      const fd = new FormData();
      fd.append('file', compressed);

      try {
        const res = await apiPost<{ ok: true; photo: SubmissionPhotoMeta }>(
          `/api/${props.mode}/submissions/${props.submission.id}/photos`,
          fd,
          { query: { photoType } }
        );
        if (res.photo) {
          const uploadedMeta: SubmissionPhotoMeta = {
            ...res.photo,
            photoType: res.photo.photoType || photoType,
          };
          photos.value = [...photos.value, uploadedMeta];
          emit('photosChange', { photos: [...photos.value], dirty: true });
          uploadedCount += 1;

          const fetched = await loadPhoto(uploadedMeta.id, 'thumb');
          if (!fetched) {
            photoUrls[uploadedMeta.id] = URL.createObjectURL(compressed);
          }
        }
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 507 || err.code === 'STORAGE_FULL_BLOCKED') {
            storageBlocked.value = true;
            photoError.value =
              err.message ||
              '服务器磁盘空间已达熔断上限，已暂停上传新照片，请联系管理员清理存储空间。';
            break;
          }
          photoError.value = err.message;
        } else {
          photoError.value = '上传图片失败，请检查网络后重试';
        }
        break;
      }
    }

    if (uploadedCount > 0 && !photoError.value) {
      photoNotice.value = `已成功上传 ${uploadedCount} 张${albumLabel}`;
    }
  } finally {
    uploadingPhotoType.value = null;
  }
}

async function handleDeletePhoto(photoId: string) {
  if (!props.submission || deletingPhotoId.value) return;
  deletingPhotoId.value = photoId;
  photoError.value = '';
  photoNotice.value = '';

  try {
    await apiDelete<{ ok: true }>(
      `/api/${props.mode}/submissions/${props.submission.id}/photos/${encodeURIComponent(photoId)}`
    );
    photos.value = photos.value.filter((p) => p.id !== photoId);
    const oldUrl = photoUrls[photoId];
    if (oldUrl && oldUrl.startsWith('blob:')) {
      URL.revokeObjectURL(oldUrl);
    }
    delete photoUrls[photoId];
    confirmDeletePhotoId.value = null;
    emit('photosChange', { photos: [...photos.value], dirty: true });
    photoNotice.value = '已删除该照片';
  } catch (err) {
    photoError.value =
      err instanceof ApiError ? err.message : '删除照片失败，请稍后重试';
  } finally {
    deletingPhotoId.value = null;
  }
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-4">
    <div class="flex items-center justify-between border-b border-slate-100 pb-2.5 flex-wrap gap-2">
      <div class="flex items-center gap-2">
        <ImageIcon class="w-4 h-4 text-rose-500" />
        <h4 class="text-sm font-bold text-slate-900">双相册分栏管理（公开照 / 内部原图安全隔离）</h4>
      </div>
      <Loader2 v-if="loadingPhotos" class="w-4 h-4 animate-spin text-rose-500" />
    </div>

    <div
      v-if="storageBlocked"
      class="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2"
    >
      <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
      <span>{{ photoError }}</span>
    </div>
    <div
      v-else-if="photoError"
      class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700 flex items-start gap-2"
    >
      <AlertCircle class="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
      <span>{{ photoError }}</span>
    </div>
    <div
      v-else-if="photoNotice"
      class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-700 flex items-center gap-1.5"
    >
      <Check class="w-3.5 h-3.5 shrink-0" />
      <span>{{ photoNotice }}</span>
    </div>

    <div
      v-for="album in albums"
      :key="album.type"
      class="rounded-2xl border p-3.5 sm:p-4 space-y-3"
      :class="
        album.isShowcase
          ? 'border-emerald-200/90 bg-emerald-50/40'
          : 'border-slate-200 bg-slate-50/70'
      "
    >
      <div class="flex items-start justify-between gap-2 flex-wrap">
        <div class="space-y-0.5">
          <div class="flex items-center gap-1.5">
            <Globe v-if="album.isShowcase" class="w-4 h-4 text-emerald-600 shrink-0" />
            <Lock v-else class="w-4 h-4 text-slate-600 shrink-0" />
            <h5
              class="text-xs sm:text-sm font-bold"
              :class="album.isShowcase ? 'text-emerald-950' : 'text-slate-800'"
            >
              {{ album.title }}
            </h5>
          </div>
          <p
            class="text-[11px] leading-relaxed"
            :class="album.isShowcase ? 'text-emerald-800/90' : 'text-slate-500'"
          >
            {{ album.subtitle }}
          </p>
        </div>
        <span
          class="px-2 py-0.5 rounded-full bg-white border text-[11px] font-semibold tabular-nums shrink-0"
          :class="
            album.isShowcase
              ? 'border-emerald-200 text-emerald-700'
              : 'border-slate-200 text-slate-600'
          "
        >
          {{ album.list.length }} / {{ maxPhotos }} 张
        </span>
      </div>

      <div class="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
        <div
          v-for="photo in album.list"
          :key="photo.id"
          class="relative aspect-square rounded-xl overflow-hidden bg-white border group"
          :class="album.isShowcase ? 'border-emerald-200' : 'border-slate-200'"
        >
          <img
            v-if="photoUrls[photo.id]"
            :src="photoUrls[photo.id]"
            :alt="album.badge"
            class="w-full h-full object-cover"
          />
          <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
            <Loader2 class="w-5 h-5 animate-spin" />
          </div>

          <span
            class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none"
            :class="album.isShowcase ? 'bg-emerald-600/95 text-white' : 'bg-slate-800/80 text-slate-100'"
          >
            {{ album.badge }}
          </span>

          <div
            v-if="confirmDeletePhotoId === photo.id"
            class="absolute inset-0 bg-slate-900/75 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 p-2 text-center"
          >
            <span class="text-[11px] font-medium text-white">确认删除？</span>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                :disabled="deletingPhotoId === photo.id"
                class="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium"
                @click="handleDeletePhoto(photo.id)"
              >
                <Loader2 v-if="deletingPhotoId === photo.id" class="w-3 h-3 animate-spin" />
                <template v-else>删除</template>
              </button>
              <button
                type="button"
                :disabled="deletingPhotoId === photo.id"
                class="px-2 py-1 rounded-md bg-white/20 hover:bg-white/30 text-white text-[11px]"
                @click="confirmDeletePhotoId = null"
              >
                取消
              </button>
            </div>
          </div>

          <button
            v-else
            type="button"
            :disabled="Boolean(deletingPhotoId)"
            class="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-slate-900/65 hover:bg-rose-600 text-white flex items-center justify-center transition shadow-xs"
            :title="album.deleteTitle"
            @click="confirmDeletePhotoId = photo.id"
          >
            <Trash2 class="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          v-if="album.remaining > 0"
          type="button"
          :disabled="isUploadingPhotos || storageBlocked"
          class="aspect-square rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1.5 p-2 text-center transition"
          :class="
            storageBlocked
              ? 'border-amber-200 bg-amber-50/40 text-amber-500 cursor-not-allowed'
              : album.isShowcase
                ? 'border-emerald-300 bg-white/80 hover:border-emerald-500 hover:bg-emerald-50 text-emerald-700 cursor-pointer'
                : 'border-slate-300 bg-white/80 hover:border-rose-400 hover:bg-rose-50/40 text-slate-600 hover:text-rose-600 cursor-pointer'
          "
          @click="triggerPhotoPicker(album.type)"
        >
          <Loader2
            v-if="uploadingPhotoType === album.type"
            class="w-5 h-5 animate-spin"
            :class="album.isShowcase ? 'text-emerald-600' : 'text-rose-500'"
          />
          <Upload v-else class="w-5 h-5" />
          <span class="text-[11px] font-semibold leading-tight">
            {{
              uploadingPhotoType === album.type
                ? '上传中...'
                : storageBlocked
                  ? '已暂停上传'
                  : album.uploadLabel
            }}
          </span>
        </button>
      </div>
    </div>

    <input
      ref="showcaseFileInputRef"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="(e) => handlePhotoSelected(e, 'showcase')"
    />
    <input
      ref="rawFileInputRef"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="(e) => handlePhotoSelected(e, 'raw')"
    />

    <p class="text-[11px] text-slate-400">
      图片自动压缩后安全存储，展示照与内部原图分别独立上限 {{ maxPhotos }} 张；增删立即生效。
    </p>
  </section>
</template>
