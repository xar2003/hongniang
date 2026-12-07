<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, onMounted } from 'vue';
import { X, Sparkles, ShieldCheck } from 'lucide-vue-next';
import type { GuestDisplayMode, SubmissionItem, SubmissionPhotoMeta } from '@/types';
import {
  buildMaskedGuestTitle,
  buildSurnameHonorificTitle,
  sortPhotosShowcaseFirst,
  generateGuestCardDataUrl,
  downloadDataUrl,
  type GuestCardStyle,
} from '@/utils/guestCardPoster';
import { copyTextToClipboard } from '@/features/poster/canvasPrimitives';
import { extractMatchmakerQrCode } from '@/features/poster/posterChrome';
import { useGuestPhotoBlobs } from '@/features/poster/useGuestPhotoBlobs';
import GuestCardPhotoPicker from '@/features/poster/GuestCardPhotoPicker.vue';
import GuestCardConfigForm from '@/features/poster/GuestCardConfigForm.vue';
import GuestCardPreviewPane from '@/features/poster/GuestCardPreviewPane.vue';

const props = defineProps<{
  open: boolean;
  submission: SubmissionItem | null;
  qrUrl: string;
  qrCode?: string;
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const style = ref<GuestCardStyle>('rose');
const selectedPhotoId = ref<string | null>(null);
const showMaskedPhone = ref(true);
const showIncome = ref(true);
const showAssets = ref(true);
const includeBirthYear = ref(true);
const displayMode = ref<GuestDisplayMode>('surname');
const honorificSuffix = ref('');
const customNickname = ref('');
const customTitle = ref('');
const customBio = ref('');
const useShareCardQr = ref(false);
const copiedShareLink = ref(false);
let copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

const {
  photoBlobUrls,
  loadingPhotos,
  loadPhotos: loadSubmissionPhotos,
  cancelAndCleanup: cleanupPhotos,
} = useGuestPhotoBlobs(() => props.open);

const posterDataUrl = ref('');
const rendering = ref(false);
const renderError = ref('');
let renderEpoch = 0;
let renderTimer: ReturnType<typeof setTimeout> | null = null;

const sortedPhotos = computed<SubmissionPhotoMeta[]>(() =>
  sortPhotosShowcaseFirst(props.submission?.photos)
);

const selectedPhotoMeta = computed<SubmissionPhotoMeta | null>(() => {
  if (!selectedPhotoId.value) return null;
  return sortedPhotos.value.find((p) => p.id === selectedPhotoId.value) ?? null;
});

const showcaseCount = computed(
  () => sortedPhotos.value.filter((p) => p.photoType === 'showcase').length
);

const activePhotoBlobUrl = computed<string | null>(() => {
  if (!selectedPhotoId.value) return null;
  return photoBlobUrls.value[selectedPhotoId.value] || null;
});

const canUseShareCard = computed(() =>
  Boolean(
    props.submission &&
      props.submission.guestCode?.trim() &&
      props.submission.guestPublicVisible &&
      !props.submission.isPaired
  )
);

const shareCardUrl = computed(() => {
  const guestCode = (props.submission?.guestCode || '').trim();
  if (!guestCode) return '';
  const refCode = (props.qrCode || '').trim() || extractMatchmakerQrCode(props.qrUrl);
  return `${window.location.origin}/g/${encodeURIComponent(guestCode)}${
    refCode ? `?ref=${encodeURIComponent(refCode)}` : ''
  }`;
});

const effectiveQrUrl = computed(() =>
  useShareCardQr.value && canUseShareCard.value && shareCardUrl.value
    ? shareCardUrl.value
    : props.qrUrl
);

const effectiveQrCtaText = computed(() =>
  useShareCardQr.value && canUseShareCard.value && shareCardUrl.value
    ? '扫码直看 TA 的专属名片 · 联系红娘牵线'
    : '微信长按识别 / 扫码登记联系红娘牵线'
);

function initFromSubmission(sub: SubmissionItem): void {
  const defaultSuffix =
    sub.guestHonorific?.trim() || (sub.gender === 'female' ? '女士' : '男士');
  honorificSuffix.value = defaultSuffix;
  includeBirthYear.value = true;
  customNickname.value = (sub.guestNickname || '').trim();

  if (sub.guestDisplayMode === 'nickname') {
    displayMode.value = 'nickname';
    customTitle.value =
      customNickname.value || buildSurnameHonorificTitle(sub, defaultSuffix, true);
  } else {
    displayMode.value = 'surname';
    customTitle.value = buildSurnameHonorificTitle(sub, defaultSuffix, true);
  }

  customBio.value = (sub.partnerExpectation || '').trim();
  showMaskedPhone.value = true;
  showIncome.value = Boolean(sub.annualIncome?.trim());
  showAssets.value = Boolean(sub.housingStatus?.trim() || sub.carStatus?.trim());
  useShareCardQr.value = Boolean(
    sub.guestCode?.trim() && sub.guestPublicVisible && !sub.isPaired
  );
  copiedShareLink.value = false;

  const ordered = sortPhotosShowcaseFirst(sub.photos);
  selectedPhotoId.value = ordered.length > 0 ? ordered[0].id : null;
}

function switchDisplayMode(mode: GuestDisplayMode): void {
  if (!props.submission) return;
  displayMode.value = mode;
  if (mode === 'nickname') {
    const nick =
      customNickname.value.trim() ||
      (props.submission.guestNickname || '').trim() ||
      customTitle.value.trim();
    customNickname.value = nick;
    customTitle.value = nick;
  } else {
    const suffix =
      honorificSuffix.value.trim() ||
      props.submission.guestHonorific?.trim() ||
      (props.submission.gender === 'female' ? '女士' : '男士');
    honorificSuffix.value = suffix;
    customTitle.value = buildSurnameHonorificTitle(
      props.submission,
      suffix,
      includeBirthYear.value
    );
  }
}

function handleNicknameInput(val: string): void {
  customNickname.value = val;
  customTitle.value = val;
}

function applyHonorificPreset(suffix: string): void {
  if (!props.submission) return;
  displayMode.value = 'surname';
  honorificSuffix.value = suffix;
  customTitle.value = buildSurnameHonorificTitle(
    props.submission,
    suffix,
    includeBirthYear.value
  );
}

function handleHonorificInput(val: string): void {
  honorificSuffix.value = val;
  if (!props.submission) return;
  displayMode.value = 'surname';
  const trimmed = val.trim();
  if (!trimmed) return;
  customTitle.value = buildSurnameHonorificTitle(
    props.submission,
    trimmed,
    includeBirthYear.value
  );
}

function toggleIncludeBirthYear(): void {
  includeBirthYear.value = !includeBirthYear.value;
  if (!props.submission || displayMode.value !== 'surname') return;
  const suffix =
    honorificSuffix.value.trim() ||
    props.submission.guestHonorific?.trim() ||
    (props.submission.gender === 'female' ? '女士' : '男士');
  customTitle.value = buildSurnameHonorificTitle(
    props.submission,
    suffix,
    includeBirthYear.value
  );
}

async function renderPosterNow(): Promise<void> {
  if (!props.open || !props.submission) return;
  renderEpoch += 1;
  const myEpoch = renderEpoch;
  rendering.value = true;
  renderError.value = '';

  try {
    const dataUrl = await generateGuestCardDataUrl({
      submission: props.submission,
      qrUrl: effectiveQrUrl.value,
      qrCtaText: effectiveQrCtaText.value,
      orgName: props.orgName,
      matchmakerName: props.matchmakerName,
      contactWechat: props.contactWechat,
      style: style.value,
      photoBlobUrl: activePhotoBlobUrl.value,
      showMaskedPhone: showMaskedPhone.value,
      showIncome: showIncome.value,
      showAssets: showAssets.value,
      honorific:
        displayMode.value === 'surname'
          ? honorificSuffix.value.trim() || undefined
          : undefined,
      customTitle: customTitle.value.trim() || undefined,
      customBio: customBio.value,
    });
    if (myEpoch === renderEpoch) posterDataUrl.value = dataUrl;
  } catch (err) {
    if (myEpoch === renderEpoch) {
      renderError.value = err instanceof Error ? err.message : '生成推荐卡失败，请重试';
    }
  } finally {
    if (myEpoch === renderEpoch) rendering.value = false;
  }
}

function scheduleRender(delayMs = 0): void {
  if (renderTimer) {
    clearTimeout(renderTimer);
    renderTimer = null;
  }
  if (!props.open || !props.submission) return;
  if (delayMs <= 0) {
    void renderPosterNow();
  } else {
    renderTimer = setTimeout(() => {
      renderTimer = null;
      void renderPosterNow();
    }, delayMs);
  }
}

function handleDownload(): void {
  if (!posterDataUrl.value || !props.submission) return;
  const safeLabel = (
    customTitle.value.trim() || buildMaskedGuestTitle(props.submission)
  ).replace(/[\\/:*?"<>|\s]+/g, '_');
  downloadDataUrl(posterDataUrl.value, `嘉宾推荐卡_${safeLabel}.png`);
}

async function handleCopyShareCardLink(): Promise<void> {
  if (!canUseShareCard.value || !shareCardUrl.value) return;
  const ok = await copyTextToClipboard(shareCardUrl.value);
  if (!ok) return;
  copiedShareLink.value = true;
  if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
  copyFeedbackTimer = setTimeout(() => {
    copiedShareLink.value = false;
    copyFeedbackTimer = null;
  }, 2400);
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.open) emit('close');
}

watch(
  () => [props.open, props.submission?.id] as const,
  async ([isOpen]) => {
    if (!isOpen || !props.submission) {
      renderEpoch += 1;
      if (renderTimer) clearTimeout(renderTimer);
      if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
      renderTimer = null;
      copyFeedbackTimer = null;
      copiedShareLink.value = false;
      cleanupPhotos();
      posterDataUrl.value = '';
      renderError.value = '';
      return;
    }

    initFromSubmission(props.submission);
    await loadSubmissionPhotos(props.submission.photos);
    if (props.open && props.submission) scheduleRender(0);
  },
  { immediate: true }
);

watch(
  [
    style,
    displayMode,
    selectedPhotoId,
    activePhotoBlobUrl,
    showMaskedPhone,
    showIncome,
    showAssets,
    useShareCardQr,
    effectiveQrUrl,
    effectiveQrCtaText,
    () => props.orgName,
    () => props.matchmakerName,
    () => props.contactWechat,
  ],
  () => {
    if (props.open && props.submission) scheduleRender(0);
  }
);

watch([customTitle, customBio], () => {
  if (props.open && props.submission) scheduleRender(160);
});

onMounted(() => window.addEventListener('keydown', handleKeydown));

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  renderEpoch += 1;
  if (renderTimer) clearTimeout(renderTimer);
  if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
  cleanupPhotos();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
      @click.self="emit('close')"
    >
      <div
        class="bg-[#faf8f7] w-full max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200/80 flex flex-col overflow-hidden"
      >
        <!-- Modal Header -->
        <div
          class="bg-white px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div
              class="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"
            >
              <Sparkles class="w-4.5 h-4.5" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">
                  生成脱敏嘉宾推荐卡
                </h3>
                <span
                  v-if="submission.guestCode"
                  class="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-semibold tracking-wide"
                >
                  编号 {{ submission.guestCode }}
                </span>
              </div>
              <p class="text-[11px] text-slate-400 truncate mt-0.5">
                自定义称呼、精选展示照与求偶标准，一键导出高清海报转发朋友圈/微信群
              </p>
            </div>
          </div>
          <button
            type="button"
            class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition shrink-0"
            aria-label="关闭弹窗"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Split Workspace -->
        <div class="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
          <!-- Left Controls Panel -->
          <div
            class="lg:col-span-6 p-4 sm:p-5 space-y-4 lg:overflow-y-auto lg:border-r border-slate-200/70"
          >
            <div
              class="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-800"
            >
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span class="leading-relaxed font-medium">
                已自动隐藏真实姓名、手机号明文、微信号与身份证号（仅支持展示脱敏称呼与星号脱敏手机号）
              </span>
            </div>

            <GuestCardConfigForm
              v-model:style="style"
              v-model:custom-title="customTitle"
              v-model:show-masked-phone="showMaskedPhone"
              v-model:show-income="showIncome"
              v-model:show-assets="showAssets"
              v-model:custom-bio="customBio"
              v-model:use-share-card-qr="useShareCardQr"
              :submission="submission"
              :display-mode="displayMode"
              :honorific-suffix="honorificSuffix"
              :custom-nickname="customNickname"
              :include-birth-year="includeBirthYear"
              :can-use-share-card="canUseShareCard"
              :effective-qr-url="effectiveQrUrl"
              @switch-display-mode="switchDisplayMode"
              @apply-honorific-preset="applyHonorificPreset"
              @input-honorific="handleHonorificInput"
              @input-nickname="handleNicknameInput"
              @toggle-birth-year="toggleIncludeBirthYear"
            >
              <template #photo-picker>
                <GuestCardPhotoPicker
                  :photos="sortedPhotos"
                  :selected-photo-id="selectedPhotoId"
                  :photo-blob-urls="photoBlobUrls"
                  :loading-photos="loadingPhotos"
                  :showcase-count="showcaseCount"
                  :selected-photo-meta="selectedPhotoMeta"
                  @select="selectedPhotoId = $event"
                />
              </template>
            </GuestCardConfigForm>
          </div>

          <!-- Right Live Poster Preview & Actions -->
          <GuestCardPreviewPane
            :poster-data-url="posterDataUrl"
            :rendering="rendering"
            :render-error="renderError"
            :can-use-share-card="canUseShareCard"
            :copied-share-link="copiedShareLink"
            @retry="scheduleRender(0)"
            @download="handleDownload"
            @copy-share-link="handleCopyShareCardLink"
            @close="emit('close')"
          />
        </div>
      </div>
    </div>
  </Teleport>
</template>
