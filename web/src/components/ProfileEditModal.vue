<script setup lang="ts">
import { ref, reactive, watch, onBeforeUnmount } from 'vue';
import {
  X,
  Save,
  Loader2,
  AlertCircle,
  Check,
  Copy,
  Camera,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next';
import type { SubmissionItem, SubmissionPhotoMeta } from '@/types';
import { apiPut, ApiError } from '@/api/client';
import {
  createEmptyEditForm,
  hydrateEditForm,
  validateProfileEditForm,
  buildProfileEditPayload,
  copyTextToClipboard,
} from '@/features/submissions/profileEditTypes';
import ProfileEditBasicSection from '@/features/submissions/ProfileEditBasicSection.vue';
import ProfileEditSquareSection from '@/features/submissions/ProfileEditSquareSection.vue';
import ProfileEditPhotoSection from '@/features/submissions/ProfileEditPhotoSection.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    submission: SubmissionItem | null;
    mode: 'matchmaker' | 'admin';
    maxPhotos?: number;
  }>(),
  {
    maxPhotos: 5,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', updated: SubmissionItem): void;
}>();

const maxBirthYear = new Date().getFullYear() - 18;
const form = reactive(createEmptyEditForm());

const saving = ref(false);
const formError = ref('');

// Progressive disclosure: secondary sections collapsed by default
const showSquareSettings = ref(false);
const showPhotos = ref(false);

// Header guestCode copy
const copiedGuestCode = ref(false);
let guestCodeCopyTimer: ReturnType<typeof setTimeout> | null = null;

// Photo state mirrored from ProfileEditPhotoSection
const photos = ref<SubmissionPhotoMeta[]>([]);
const photosDirty = ref(false);
const isUploadingPhotos = ref(false);

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    if (isOpen && props.submission) {
      hydrateEditForm(form, props.submission);
      copiedGuestCode.value = false;
      formError.value = '';
      photosDirty.value = false;
      showSquareSettings.value = false;
      showPhotos.value = false;
      photos.value = Array.isArray(props.submission.photos)
        ? [...props.submission.photos]
        : [];
    }
  },
  { immediate: true }
);

function handlePhotosChange(payload: { photos: SubmissionPhotoMeta[]; dirty: boolean }) {
  photos.value = payload.photos;
  if (payload.dirty) photosDirty.value = true;
}

async function handleCopyGuestCode() {
  const code = props.submission?.guestCode?.trim();
  if (!code) return;
  const ok = await copyTextToClipboard(code);
  if (ok) {
    copiedGuestCode.value = true;
    if (guestCodeCopyTimer) clearTimeout(guestCodeCopyTimer);
    guestCodeCopyTimer = setTimeout(() => {
      copiedGuestCode.value = false;
    }, 1800);
  }
}

async function handleSave() {
  if (!props.submission || saving.value) return;
  formError.value = '';

  const errMsg = validateProfileEditForm(form, maxBirthYear);
  if (errMsg) {
    formError.value = errMsg;
    return;
  }

  saving.value = true;
  try {
    const res = await apiPut<{ ok: true; item: SubmissionItem }>(
      `/api/${props.mode}/submissions/${props.submission.id}/profile`,
      buildProfileEditPayload(form)
    );

    const updated: SubmissionItem = {
      ...res.item,
      photos: res.item.photos ?? [...photos.value],
      photoCount: res.item.photoCount ?? photos.value.length,
    };

    photosDirty.value = false;
    emit('saved', updated);
    emit('close');
  } catch (err) {
    formError.value =
      err instanceof ApiError ? err.message : '保存客户资料失败，请稍后重试';
  } finally {
    saving.value = false;
  }
}

function handleClose() {
  if (saving.value || isUploadingPhotos.value) return;
  if (photosDirty.value && props.submission) {
    const synced: SubmissionItem = {
      ...props.submission,
      photos: [...photos.value],
      photoCount: photos.value.length,
    };
    photosDirty.value = false;
    emit('saved', synced);
  }
  emit('close');
}

onBeforeUnmount(() => {
  if (guestCodeCopyTimer) clearTimeout(guestCodeCopyTimer);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-[60] bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      @click.self="handleClose"
    >
      <div
        class="bg-[#faf8f7] w-full sm:max-w-3xl max-h-[92dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200/70"
      >
        <!-- Modal Header -->
        <div class="bg-white px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div class="min-w-0 space-y-0.5">
            <div class="flex items-center gap-2 flex-wrap">
              <h3 class="font-bold text-slate-900 text-base truncate">
                补录 / 编辑资料 · {{ submission.fullName }}
              </h3>
              <button
                v-if="submission.guestCode"
                type="button"
                class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-mono text-xs font-semibold tracking-wide transition shadow-2xs cursor-pointer"
                title="点击复制嘉宾唯一编号"
                @click="handleCopyGuestCode"
              >
                <span>{{ submission.guestCode }}</span>
                <Check v-if="copiedGuestCode" class="w-3.5 h-3.5 text-emerald-400" />
                <Copy v-else class="w-3 h-3 text-slate-300" />
              </button>
            </div>
            <p class="text-[11px] text-slate-400">
              档案 #{{ submission.id }} · 重置客户登录密码请在档案详情页最底部操作
            </p>
          </div>
          <button
            type="button"
            :disabled="saving || isUploadingPhotos"
            class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 transition shrink-0 cursor-pointer"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Scrollable Modal Body -->
        <form
          id="profile-edit-form"
          class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
          @submit.prevent="handleSave"
        >
          <div
            v-if="formError"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{{ formError }}</span>
          </div>

          <!-- Core Basic Profile (Always Exposed) -->
          <ProfileEditBasicSection
            :form="form"
            :submission="submission"
            :max-birth-year="maxBirthYear"
          />

          <!-- Collapsible Accordion: Square Display & Soul Profile -->
          <div class="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
            <button
              type="button"
              class="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
              @click="showSquareSettings = !showSquareSettings"
            >
              <span class="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                <Sparkles class="w-4 h-4 text-violet-500" />
                交友圈展示称呼、脱单状态与 Soul 灵魂画像（点击展开）
              </span>
              <ChevronUp v-if="showSquareSettings" class="w-4 h-4 text-slate-400 shrink-0" />
              <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
            </button>
            <div v-if="showSquareSettings" class="border-t border-slate-100 p-2 sm:p-3 bg-[#faf8f7]">
              <ProfileEditSquareSection :form="form" />
            </div>
          </div>

          <!-- Collapsible Accordion: Photo Management -->
          <div class="rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
            <button
              type="button"
              class="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
              @click="showPhotos = !showPhotos"
            >
              <span class="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
                <Camera class="w-4 h-4 text-rose-500" />
                嘉宾相册管理（当前 {{ photos.length }} 张 · 点击展开补传/删除）
              </span>
              <ChevronUp v-if="showPhotos" class="w-4 h-4 text-slate-400 shrink-0" />
              <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
            </button>
            <div v-show="showPhotos" class="border-t border-slate-100 p-2 sm:p-3 bg-[#faf8f7]">
              <ProfileEditPhotoSection
                :open="open"
                :submission="submission"
                :mode="mode"
                :max-photos="maxPhotos"
                @photos-change="handlePhotosChange"
                @uploading-change="isUploadingPhotos = $event"
              />
            </div>
          </div>
        </form>

        <!-- Modal Footer -->
        <div
          class="bg-white px-4 sm:px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0 pb-safe safe-bottom"
        >
          <span class="text-xs text-slate-400 hidden sm:inline">
            敏感字段留空不覆盖原值，保存后立即同步
          </span>
          <div class="flex items-center gap-2.5 ml-auto w-full sm:w-auto">
            <button
              type="button"
              :disabled="saving || isUploadingPhotos"
              class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-sm font-medium transition min-h-[44px] cursor-pointer"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              form="profile-edit-form"
              :disabled="saving || isUploadingPhotos"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-medium shadow-2xs transition min-h-[44px] cursor-pointer"
            >
              <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
              <Save v-else class="w-4 h-4" />
              {{ saving ? '保存中...' : '保存客户资料' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
