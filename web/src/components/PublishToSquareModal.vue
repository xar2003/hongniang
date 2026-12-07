<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { Loader2, RefreshCw, AlertCircle } from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { apiGet, apiPost, apiPut, ApiError, getStoredToken } from '@/api/client';
import { useAuthPhotoCache } from '@/composables/useAuthPhotoCache';
import { useToast } from '@/composables/useToast';
import {
  MAX_BATCH_SIZE,
  unwrapSubmission,
  createDraftFromSubmission,
  computeCompleteness,
  computePreviewDisplayTitle,
  validatePublishDraft,
  buildPublishProfilePayload,
  applySavedItemToDraft,
  type GuestDraft,
  type CompletenessReport,
  type BatchPublishResponse,
  type SubmissionDetailApiResponse,
} from '@/features/publish/publishTypes';
import PublishBatchHeader from '@/features/publish/PublishBatchHeader.vue';
import PublishStatusBanners from '@/features/publish/PublishStatusBanners.vue';
import PublishPhotoStudio from '@/features/publish/PublishPhotoStudio.vue';
import PublishDraftForm from '@/features/publish/PublishDraftForm.vue';
import PublishVisibilityControls from '@/features/publish/PublishVisibilityControls.vue';
import PublishLivePreview from '@/features/publish/PublishLivePreview.vue';
import PublishActionBar from '@/features/publish/PublishActionBar.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    submissionIds: number[];
    mode: 'matchmaker' | 'admin';
    orgName?: string;
    maxPhotos?: number;
  }>(),
  {
    orgName: '非诚勿扰婚恋',
    maxPhotos: 5,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'published'): void;
}>();

const mobileTab = ref<'edit' | 'preview'>('edit');
const drafts = ref<GuestDraft[]>([]);
const activeIndex = ref(0);
const loadingGuests = ref(false);
const loadError = ref('');
const loadingThumbs = ref(false);
const uploadingShowcase = ref(false);
const photosMutated = ref(false);

const batchSetFeatured = ref(false);
const submitting = ref(false);
const unpublishing = ref(false);
const actionError = ref('');
const { toastMsg: actionSuccess, showToast: showSuccess, clearToast: clearSuccess } = useToast(3600);
let loadEpoch = 0;

const { photoUrls, loadPhoto, prefetchPhotos, revokeAll } = useAuthPhotoCache({
  getToken: () => getStoredToken() || null,
});

const isMultiMode = computed(() => drafts.value.length > 1);
const showBatchStrip = computed(
  () => props.submissionIds.length > 1 || drafts.value.length > 1
);

const activeDraft = computed<GuestDraft | null>(() => {
  if (!drafts.value.length) return null;
  const idx = Math.min(Math.max(activeIndex.value, 0), drafts.value.length - 1);
  return drafts.value[idx] ?? null;
});

const anyAlreadyPublished = computed(() => drafts.value.some((d) => d.originalPublicVisible));
const publishedCount = computed(() => drafts.value.filter((d) => d.originalPublicVisible).length);
const pairedCount = computed(() => drafts.value.filter((d) => d.form.isPaired).length);
const publishableDrafts = computed(() => drafts.value.filter((d) => !d.form.isPaired));

const activeCompleteness = computed<CompletenessReport>(() =>
  activeDraft.value ? computeCompleteness(activeDraft.value) : { score: 0, total: 7, missing: [] }
);

const previewDisplayTitle = computed(() =>
  activeDraft.value ? computePreviewDisplayTitle(activeDraft.value) : ''
);

function selectGuestTab(index: number) {
  if (index < 0 || index >= drafts.value.length) return;
  activeIndex.value = index;
  actionError.value = '';
}

function clearActivePaired() {
  if (!activeDraft.value || !activeDraft.value.form.isPaired) return;
  activeDraft.value.form.isPaired = false;
  activeDraft.value.form.guestPublicVisible = true;
  activeDraft.value.dirty = true;
  actionError.value = '';
  showSuccess('已临时解除「已脱单」状态并允许上墙，点击下方保存发布后生效');
}

async function handleEnsurePhoto(payload: { photoId: string; fallbackBlob?: Blob }) {
  const url = await loadPhoto(payload.photoId, 'thumb');
  if (!url && payload.fallbackBlob && props.open) {
    photoUrls[payload.photoId] = URL.createObjectURL(payload.fallbackBlob);
  }
}

function handleRevokePhoto(photoId: string) {
  const old = photoUrls[photoId];
  if (old && old.startsWith('blob:')) URL.revokeObjectURL(old);
  delete photoUrls[photoId];
}

async function loadSelectedGuests() {
  const myEpoch = ++loadEpoch;
  revokeAll();
  drafts.value = [];
  activeIndex.value = 0;
  loadError.value = '';
  actionError.value = '';
  clearSuccess();
  photosMutated.value = false;
  batchSetFeatured.value = false;

  const uniqueIds = Array.from(
    new Set(props.submissionIds.filter((id) => Number.isInteger(id) && id > 0))
  ).slice(0, MAX_BATCH_SIZE);

  if (!uniqueIds.length) {
    loadError.value = '请先选择至少 1 位嘉宾';
    return;
  }

  loadingGuests.value = true;
  const apiBase = `/api/${props.mode}/submissions`;

  try {
    const results = await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          const res = await apiGet<SubmissionDetailApiResponse>(`${apiBase}/${id}`);
          return unwrapSubmission(res);
        } catch {
          return null;
        }
      })
    );

    if (myEpoch !== loadEpoch || !props.open) return;

    const loaded = results.filter((item): item is SubmissionItem => item !== null);
    if (!loaded.length) {
      loadError.value = '加载所选嘉宾档案失败，请重试';
      return;
    }

    drafts.value = loaded.map((sub) => createDraftFromSubmission(sub));
    loadingGuests.value = false;

    const allPhotoIds = loaded.flatMap((sub) => (sub.photos ?? []).map((p) => p.id));
    if (allPhotoIds.length > 0) {
      loadingThumbs.value = true;
      await prefetchPhotos(allPhotoIds, 'thumb');
      if (myEpoch === loadEpoch) loadingThumbs.value = false;
    }
  } catch (err) {
    if (myEpoch === loadEpoch) {
      loadError.value = err instanceof ApiError ? err.message : '加载嘉宾数据失败，请重试';
    }
  } finally {
    if (myEpoch === loadEpoch) {
      loadingGuests.value = false;
      loadingThumbs.value = false;
    }
  }
}

async function handleSingleSaveAndPublish() {
  const draft = activeDraft.value;
  if (!draft || submitting.value || unpublishing.value) return;

  actionError.value = '';
  if (draft.form.isPaired) {
    actionError.value =
      '该嘉宾当前为「💕 已脱单」状态，已禁止发布到交友圈大厅；如确需重新上墙请先解除脱单状态';
    return;
  }
  const errMsg = validatePublishDraft(draft);
  if (errMsg) {
    actionError.value = errMsg;
    return;
  }

  submitting.value = true;
  try {
    const targetVisible = draft.form.guestPublicVisible;
    const res = await apiPut<{ ok: true; item: SubmissionItem }>(
      `/api/${props.mode}/submissions/${draft.id}/profile`,
      buildPublishProfilePayload(draft, targetVisible)
    );
    if (res.item) {
      applySavedItemToDraft(draft, res.item);
    } else {
      draft.originalPublicVisible = targetVisible;
      draft.dirty = false;
    }
    photosMutated.value = false;
    emit('published');
    emit('close');
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '保存并发布失败，请重试';
  } finally {
    submitting.value = false;
  }
}

async function handleSingleUnpublish() {
  const draft = activeDraft.value;
  if (!draft || submitting.value || unpublishing.value) return;

  actionError.value = '';
  unpublishing.value = true;
  try {
    const res = await apiPut<{ ok: true; item: SubmissionItem }>(
      `/api/${props.mode}/submissions/${draft.id}/profile`,
      { guestPublicVisible: false }
    );
    if (res.item) {
      applySavedItemToDraft(draft, res.item);
    } else {
      draft.originalPublicVisible = false;
      draft.form.guestPublicVisible = false;
      draft.form.isFeatured = false;
      draft.dirty = false;
    }
    photosMutated.value = false;
    emit('published');
    emit('close');
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '撤回下架失败，请重试';
  } finally {
    unpublishing.value = false;
  }
}

async function handleMultiSaveCurrent() {
  const draft = activeDraft.value;
  if (!draft || submitting.value || unpublishing.value) return;

  actionError.value = '';
  if (draft.form.isPaired) {
    actionError.value = '该嘉宾当前为「💕 已脱单」状态，不可发布上墙；请先解除脱单状态或切换其他嘉宾';
    return;
  }
  const errMsg = validatePublishDraft(draft);
  if (errMsg) {
    actionError.value = errMsg;
    return;
  }

  submitting.value = true;
  try {
    const res = await apiPut<{ ok: true; item: SubmissionItem }>(
      `/api/${props.mode}/submissions/${draft.id}/profile`,
      buildPublishProfilePayload(draft, draft.form.guestPublicVisible)
    );
    if (res.item) {
      applySavedItemToDraft(draft, res.item);
    } else {
      draft.originalPublicVisible = draft.form.guestPublicVisible;
      draft.dirty = false;
    }
    showSuccess(
      draft.originalPublicVisible
        ? `已保存并发布「${draft.submission.fullName}」到交友圈`
        : `已保存「${draft.submission.fullName}」（当前设为暂不公开）`
    );
    photosMutated.value = false;
    emit('published');
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '保存当前嘉宾失败，请重试';
  } finally {
    submitting.value = false;
  }
}

async function handleMultiPublishAll() {
  if (!drafts.value.length || submitting.value || unpublishing.value) return;
  actionError.value = '';

  const eligibleDrafts = drafts.value.filter((d) => !d.form.isPaired);
  if (!eligibleDrafts.length) {
    actionError.value = '所选嘉宾均处于「💕 已脱单」状态，已禁止发布到交友圈大厅';
    return;
  }

  for (let i = 0; i < drafts.value.length; i += 1) {
    const d = drafts.value[i];
    if (d.form.isPaired || !d.dirty) continue;
    const errMsg = validatePublishDraft(d);
    if (errMsg) {
      activeIndex.value = i;
      actionError.value = errMsg;
      return;
    }
  }

  const dirtyDrafts = eligibleDrafts.filter((d) => d.dirty);
  const untouchedIds = eligibleDrafts.filter((d) => !d.dirty).map((d) => d.id);

  submitting.value = true;
  try {
    for (const d of dirtyDrafts) {
      const targetFeatured = batchSetFeatured.value ? true : d.form.isFeatured;
      const res = await apiPut<{ ok: true; item: SubmissionItem }>(
        `/api/${props.mode}/submissions/${d.id}/profile`,
        buildPublishProfilePayload(d, true, targetFeatured)
      );
      if (res.item) {
        applySavedItemToDraft(d, res.item);
      } else {
        d.originalPublicVisible = true;
        d.form.guestPublicVisible = true;
        d.form.isFeatured = targetFeatured;
        d.dirty = false;
      }
    }

    if (untouchedIds.length > 0) {
      const batchPayload: { submissionIds: number[]; visible: boolean; isFeatured?: boolean } = {
        submissionIds: untouchedIds,
        visible: true,
      };
      if (batchSetFeatured.value) batchPayload.isFeatured = true;
      const batchRes = await apiPost<BatchPublishResponse>(
        `/api/${props.mode}/submissions/batch-publish`,
        batchPayload
      );
      const updatedSet = new Set(batchRes.updatedIds || []);
      for (const d of drafts.value) {
        if (updatedSet.has(d.id)) {
          d.originalPublicVisible = true;
          d.form.guestPublicVisible = true;
          if (batchSetFeatured.value) d.form.isFeatured = true;
        }
      }
    }

    photosMutated.value = false;
    emit('published');
    emit('close');
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '批量发布上墙失败，请重试';
  } finally {
    submitting.value = false;
  }
}

async function handleBatchUnpublishAll() {
  if (!drafts.value.length || submitting.value || unpublishing.value) return;
  actionError.value = '';
  unpublishing.value = true;
  try {
    const targetIds = drafts.value.map((d) => d.id);
    const res = await apiPost<BatchPublishResponse>(
      `/api/${props.mode}/submissions/batch-publish`,
      { submissionIds: targetIds, visible: false }
    );
    const updatedSet = new Set(res.updatedIds || []);
    for (const d of drafts.value) {
      if (updatedSet.has(d.id) || targetIds.includes(d.id)) {
        d.originalPublicVisible = false;
        d.form.guestPublicVisible = false;
        d.form.isFeatured = false;
      }
    }
    showSuccess(`已将所选 ${res.updatedCount} 位嘉宾全部从交友圈下架`);
    photosMutated.value = false;
    emit('published');
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '批量下架失败，请重试';
  } finally {
    unpublishing.value = false;
  }
}

function handleRequestClose() {
  if (submitting.value || unpublishing.value || uploadingShowcase.value) return;
  if (photosMutated.value) {
    photosMutated.value = false;
    emit('published');
  }
  emit('close');
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open) handleRequestClose();
}

watch(
  () => [props.open, props.submissionIds.join(',')] as const,
  ([isOpen]) => {
    if (!isOpen) {
      loadEpoch += 1;
      revokeAll();
      drafts.value = [];
      activeIndex.value = 0;
      mobileTab.value = 'edit';
      batchSetFeatured.value = false;
      return;
    }
    mobileTab.value = 'edit';
    void loadSelectedGuests();
  },
  { immediate: true }
);

onMounted(() => window.addEventListener('keydown', handleKeydown));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  loadEpoch += 1;
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[65] bg-slate-900/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="handleRequestClose"
    >
      <div
        class="bg-[#faf8f7] w-full sm:max-w-6xl h-[92dvh] sm:h-[94vh] rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200/80 flex flex-col overflow-hidden"
      >
        <PublishBatchHeader
          v-model:mobile-tab="mobileTab"
          :drafts="drafts"
          :submission-ids-count="submissionIds.length"
          :active-index="activeIndex"
          :published-count="publishedCount"
          :has-published-guest="anyAlreadyPublished"
          :show-batch-strip="showBatchStrip"
          :loading-guests="loadingGuests"
          :load-error="loadError"
          :has-active-draft="Boolean(activeDraft)"
          :batch-set-featured="batchSetFeatured"
          :submitting="submitting"
          :unpublishing="unpublishing"
          :uploading-showcase="uploadingShowcase"
          @close="handleRequestClose"
          @batch-unpublish="handleBatchUnpublishAll"
          @select-tab="selectGuestTab"
        />

        <!-- Loading / Error -->
        <div v-if="loadingGuests" class="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500 p-8">
          <Loader2 class="w-8 h-8 animate-spin text-rose-500" />
          <p class="text-sm font-medium">正在读取所选嘉宾完整资料与相册缩略图...</p>
        </div>

        <div v-else-if="loadError" class="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
          <AlertCircle class="w-9 h-9 text-rose-500" />
          <p class="text-sm text-rose-600 font-medium">{{ loadError }}</p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 transition"
            @click="loadSelectedGuests"
          >
            <RefreshCw class="w-3.5 h-3.5" /> 重新加载
          </button>
        </div>

        <!-- Main Split Workspace -->
        <div v-else-if="activeDraft" class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          <div
            class="lg:col-span-7 overflow-y-auto p-4 sm:p-5 space-y-4 lg:border-r border-slate-200/70"
            :class="mobileTab === 'edit' ? 'block' : 'hidden lg:block'"
          >
            <PublishStatusBanners
              :draft="activeDraft"
              :completeness="activeCompleteness"
              @clear-paired="clearActivePaired"
            />
            <PublishPhotoStudio
              :draft="activeDraft"
              :mode="mode"
              :max-photos="maxPhotos"
              :thumb-urls="photoUrls"
              :loading-thumbs="loadingThumbs"
              :open="open"
              @ensure-photo="handleEnsurePhoto"
              @revoke-photo="handleRevokePhoto"
              @mutated="photosMutated = true"
              @uploading-change="uploadingShowcase = $event"
            />
            <PublishDraftForm :draft="activeDraft" @dirty="actionError = ''" />
            <PublishVisibilityControls :draft="activeDraft" @dirty="actionError = ''" />
          </div>

          <div
            class="lg:col-span-5 overflow-y-auto p-4 sm:p-5 bg-gradient-to-b from-[#fff7f7] via-[#faf8f7] to-[#f8f5f4] flex flex-col items-center"
            :class="mobileTab === 'preview' ? 'flex' : 'hidden lg:flex'"
          >
            <PublishLivePreview
              :draft="activeDraft"
              :org-name="orgName"
              :thumb-urls="photoUrls"
              :batch-set-featured="batchSetFeatured"
              :is-multi-mode="isMultiMode"
            />
          </div>
        </div>

        <PublishActionBar
          v-if="!loadingGuests && !loadError && activeDraft"
          v-model:batch-set-featured="batchSetFeatured"
          :active-draft="activeDraft"
          :active-index="activeIndex"
          :drafts-count="drafts.length"
          :is-multi-mode="isMultiMode"
          :preview-display-title="previewDisplayTitle"
          :publishable-count="publishableDrafts.length"
          :paired-count="pairedCount"
          :submitting="submitting"
          :unpublishing="unpublishing"
          :action-error="actionError"
          :action-success="actionSuccess"
          @close="handleRequestClose"
          @single-unpublish="handleSingleUnpublish"
          @single-save-and-publish="handleSingleSaveAndPublish"
          @multi-save-current="handleMultiSaveCurrent"
          @multi-publish-all="handleMultiPublishAll"
        />
      </div>
    </div>
  </Teleport>
</template>
