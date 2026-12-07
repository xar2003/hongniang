<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Upload,
  Trash2,
  Image as ImageIcon,
  Check,
  Copy,
} from 'lucide-vue-next';
import type { SubmissionPhotoMeta } from '@/types';
import { apiGet, apiPost, apiDelete, ApiError } from '@/api/client';
import { compressImageFile } from '@/utils/imageCompress';
import {
  getShowcasePhotos,
  getRawPhotos,
  unwrapSubmission,
  type GuestDraft,
  type AdoptShowcaseResponse,
  type SubmissionDetailApiResponse,
} from './publishTypes';

const props = defineProps<{
  draft: GuestDraft;
  mode: 'matchmaker' | 'admin';
  maxPhotos: number;
  thumbUrls: Record<string, string>;
  loadingThumbs: boolean;
  open: boolean;
}>();

const emit = defineEmits<{
  ensurePhoto: [payload: { photoId: string; fallbackBlob?: Blob }];
  revokePhoto: [photoId: string];
  mutated: [];
  uploadingChange: [uploading: boolean];
}>();

const showcaseFileInputRef = ref<HTMLInputElement | null>(null);
const uploadingShowcase = ref(false);
const adoptingPhotoId = ref<string | null>(null);
const deletingPhotoId = ref<string | null>(null);
const confirmDeletePhotoId = ref<string | null>(null);
const adoptedRawIds = ref<Record<string, boolean>>({});
const photoError = ref('');
const photoNotice = ref('');
const storageBlocked = ref(false);

const showcasePhotos = computed(() => getShowcasePhotos(props.draft));
const rawPhotos = computed(() => getRawPhotos(props.draft));
const remainingShowcaseSlots = computed(() =>
  Math.max(0, props.maxPhotos - showcasePhotos.value.length)
);

watch(uploadingShowcase, (val) => emit('uploadingChange', val));

watch(
  () => props.draft.id,
  () => {
    photoError.value = '';
    photoNotice.value = '';
    confirmDeletePhotoId.value = null;
  }
);

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      photoError.value = '';
      photoNotice.value = '';
      storageBlocked.value = false;
      confirmDeletePhotoId.value = null;
      adoptedRawIds.value = {};
    }
  }
);

function triggerShowcaseUpload() {
  if (uploadingShowcase.value || storageBlocked.value || remainingShowcaseSlots.value <= 0) {
    return;
  }
  showcaseFileInputRef.value?.click();
}

async function handleShowcaseFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = '';
  const draft = props.draft;
  if (!files.length || !draft) return;

  photoError.value = '';
  photoNotice.value = '';

  const slots = remainingShowcaseSlots.value;
  if (slots <= 0) {
    photoError.value = `对外公开展示照最多上传 ${props.maxPhotos} 张`;
    return;
  }

  const queue = files.slice(0, slots);
  if (files.length > slots) {
    photoNotice.value = `最多还可上传 ${slots} 张展示照，已自动选取前 ${slots} 张`;
  }

  uploadingShowcase.value = true;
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
          `/api/${props.mode}/submissions/${draft.id}/photos`,
          fd,
          { query: { photoType: 'showcase' } }
        );
        if (!props.open) return;

        if (res.photo) {
          const uploadedMeta: SubmissionPhotoMeta = {
            ...res.photo,
            photoType: 'showcase',
          };
          draft.photos = [...draft.photos, uploadedMeta];
          uploadedCount += 1;
          emit('ensurePhoto', { photoId: uploadedMeta.id, fallbackBlob: compressed });
        }
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 507 || err.code === 'STORAGE_FULL_BLOCKED') {
            storageBlocked.value = true;
            photoError.value =
              err.message ||
              '服务器磁盘空间已达熔断上限，已暂停上传新展示照，请联系管理员清理存储空间。';
            break;
          }
          photoError.value = err.message;
        } else {
          photoError.value = '上传展示照失败，请检查网络后重试';
        }
        break;
      }
    }

    if (uploadedCount > 0 && !photoError.value) {
      photoNotice.value = `已成功上传 ${uploadedCount} 张公开展示照，右侧预览已实时更新`;
      emit('mutated');
    }
  } finally {
    uploadingShowcase.value = false;
  }
}

async function handleAdoptRawPhoto(rawPhoto: SubmissionPhotoMeta) {
  const draft = props.draft;
  if (!draft || adoptingPhotoId.value || storageBlocked.value) return;

  if (remainingShowcaseSlots.value <= 0) {
    photoError.value = `对外公开展示照已达上限（${props.maxPhotos} 张），请先删除不需要的展示照`;
    return;
  }

  adoptingPhotoId.value = rawPhoto.id;
  photoError.value = '';
  photoNotice.value = '';

  try {
    const res = await apiPost<AdoptShowcaseResponse>(
      `/api/${props.mode}/submissions/${draft.id}/photos/${encodeURIComponent(rawPhoto.id)}/adopt-showcase`,
      {}
    );
    if (!props.open) return;

    if (res.photo) {
      const adoptedMeta: SubmissionPhotoMeta = {
        ...res.photo,
        photoType: 'showcase',
      };
      if (!draft.photos.some((p) => p.id === adoptedMeta.id)) {
        draft.photos = [...draft.photos, adoptedMeta];
      }
      emit('ensurePhoto', { photoId: adoptedMeta.id });
    } else {
      const freshRes = await apiGet<SubmissionDetailApiResponse>(
        `/api/${props.mode}/submissions/${draft.id}`
      );
      if (!props.open) return;
      const fresh = unwrapSubmission(freshRes);
      draft.photos = Array.isArray(fresh.photos) ? [...fresh.photos] : [];
      for (const p of draft.photos) {
        emit('ensurePhoto', { photoId: p.id });
      }
    }

    adoptedRawIds.value = { ...adoptedRawIds.value, [rawPhoto.id]: true };
    photoNotice.value = '已将该原始档案照复制为独立公开展示照（原档不受影响）';
    emit('mutated');
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 507 || err.code === 'STORAGE_FULL_BLOCKED') {
        storageBlocked.value = true;
        photoError.value =
          err.message ||
          '服务器存储空间已达熔断上限，暂停采纳新展示照，请联系管理员清理存储空间。';
      } else {
        photoError.value = err.message;
      }
    } else {
      photoError.value = '采纳为展示照失败，请重试';
    }
  } finally {
    adoptingPhotoId.value = null;
  }
}

async function handleDeleteShowcasePhoto(photoId: string) {
  const draft = props.draft;
  if (!draft || deletingPhotoId.value) return;

  deletingPhotoId.value = photoId;
  photoError.value = '';
  photoNotice.value = '';

  try {
    await apiDelete<{ ok: true }>(
      `/api/${props.mode}/submissions/${draft.id}/photos/${encodeURIComponent(photoId)}`
    );
    draft.photos = draft.photos.filter((p) => p.id !== photoId);
    emit('revokePhoto', photoId);
    confirmDeletePhotoId.value = null;
    photoNotice.value = '已移除该公开展示照';
    emit('mutated');
  } catch (err) {
    photoError.value =
      err instanceof ApiError ? err.message : '删除展示照失败，请重试';
  } finally {
    deletingPhotoId.value = null;
  }
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div class="flex items-center gap-2">
        <div class="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
          <ImageIcon class="w-4 h-4" />
        </div>
        <div>
          <h4 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            对外公开展示照
            <span
              class="text-[11px] font-semibold px-2 py-0.5 rounded-full"
              :class="
                showcasePhotos.length > 0
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-700'
              "
            >
              {{ showcasePhotos.length }} / {{ maxPhotos }} 张
            </span>
          </h4>
          <p class="text-[11px] text-slate-400">
            仅此处照片会展示在「非诚勿扰交友圈」，与内部原档物理隔离
          </p>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <input
          ref="showcaseFileInputRef"
          type="file"
          accept="image/*"
          multiple
          class="hidden"
          @change="handleShowcaseFileChange"
        />
        <button
          type="button"
          :disabled="uploadingShowcase || storageBlocked || remainingShowcaseSlots <= 0"
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-semibold shadow-2xs transition"
          @click="triggerShowcaseUpload"
        >
          <Loader2 v-if="uploadingShowcase" class="w-3.5 h-3.5 animate-spin" />
          <Upload v-else class="w-3.5 h-3.5" />
          <span>{{ uploadingShowcase ? '压缩上传中...' : '上传打码/精选展示照' }}</span>
        </button>
      </div>
    </div>

    <div
      v-if="photoError"
      class="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-start gap-2"
    >
      <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
      <span>{{ photoError }}</span>
    </div>
    <div
      v-if="photoNotice"
      class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-start gap-2"
    >
      <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
      <span>{{ photoNotice }}</span>
    </div>

    <div v-if="showcasePhotos.length > 0" class="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
      <div
        v-for="(p, idx) in showcasePhotos"
        :key="p.id"
        class="relative aspect-square rounded-xl overflow-hidden border bg-slate-100 group"
        :class="idx === 0 ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'"
      >
        <img
          v-if="thumbUrls[p.id]"
          :src="thumbUrls[p.id]"
          :alt="`展示照 ${idx + 1}`"
          class="w-full h-full object-cover"
        />
        <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
          <Loader2 v-if="loadingThumbs" class="w-4 h-4 animate-spin" />
          <ImageIcon v-else class="w-5 h-5" />
        </div>

        <span
          v-if="idx === 0"
          class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-rose-600/90 text-white text-[10px] font-bold"
        >
          封面
        </span>

        <div
          v-if="confirmDeletePhotoId === p.id"
          class="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-1.5 p-1.5"
        >
          <span class="text-[10px] text-white font-semibold">确认移除？</span>
          <div class="flex items-center gap-1">
            <button
              type="button"
              :disabled="deletingPhotoId === p.id"
              class="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold"
              @click="handleDeleteShowcasePhoto(p.id)"
            >
              {{ deletingPhotoId === p.id ? '...' : '删除' }}
            </button>
            <button
              type="button"
              :disabled="deletingPhotoId === p.id"
              class="px-2 py-1 rounded-md bg-white/90 text-slate-700 text-[10px] font-medium"
              @click="confirmDeletePhotoId = null"
            >
              取消
            </button>
          </div>
        </div>
        <button
          v-else
          type="button"
          title="移除该展示照"
          class="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-slate-900/70 hover:bg-rose-600 text-white flex items-center justify-center transition"
          @click="confirmDeletePhotoId = p.id"
        >
          <Trash2 class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    <div
      v-else
      class="rounded-xl border border-dashed border-amber-300 bg-amber-50/40 px-4 py-5 text-center space-y-1.5"
    >
      <p class="text-xs font-semibold text-amber-900">
        暂未设置公开展示照（无照片时交友圈将展示首字私密卡片）
      </p>
      <p class="text-[11px] text-slate-500">
        点击上方「上传打码/精选展示照」，或从下方客户原始档案照中一键采纳
      </p>
    </div>

    <!-- Quick Adopt from Customer Raw Archive Photos -->
    <div v-if="rawPhotos.length > 0" class="pt-3.5 border-t border-slate-100 space-y-2.5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
        <span class="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
          <Copy class="w-3.5 h-3.5 text-sky-600" />
          快捷采纳客户原始档案照（{{ rawPhotos.length }} 张）
        </span>
        <span class="text-[11px] text-amber-700 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-lg leading-snug">
          如原图含车牌/工牌/隐私信息，请先本地遮盖打码后再点上方「上传打码展示照」
        </span>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div
          v-for="(rp, rIdx) in rawPhotos"
          :key="rp.id"
          class="rounded-xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col"
        >
          <div class="relative aspect-[4/3] bg-slate-100">
            <img
              v-if="thumbUrls[rp.id]"
              :src="thumbUrls[rp.id]"
              :alt="`原始档照 ${rIdx + 1}`"
              class="w-full h-full object-cover"
            />
            <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
              <Loader2 v-if="loadingThumbs" class="w-4 h-4 animate-spin" />
              <ImageIcon v-else class="w-5 h-5" />
            </div>
            <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/65 text-white text-[10px]">
              原档 #{{ rIdx + 1 }}
            </span>
          </div>
          <button
            type="button"
            :disabled="adoptingPhotoId !== null || storageBlocked || remainingShowcaseSlots <= 0"
            class="w-full py-1.5 px-2 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition disabled:opacity-45"
            :class="
              adoptedRawIds[rp.id]
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'bg-white text-rose-700 hover:bg-rose-50 border-t border-slate-100'
            "
            @click="handleAdoptRawPhoto(rp)"
          >
            <Loader2 v-if="adoptingPhotoId === rp.id" class="w-3 h-3 animate-spin" />
            <Check v-else-if="adoptedRawIds[rp.id]" class="w-3 h-3" />
            <Sparkles v-else class="w-3 h-3" />
            <span>
              {{
                adoptingPhotoId === rp.id
                  ? '采纳中...'
                  : adoptedRawIds[rp.id]
                    ? '已采纳 · 再复制'
                    : '采纳为展示照'
              }}
            </span>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
