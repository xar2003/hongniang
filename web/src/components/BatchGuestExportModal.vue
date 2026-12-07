<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, onMounted } from 'vue';
import {
  X,
  ShieldCheck,
  Loader2,
  RefreshCw,
  Layers,
  Eye,
  SlidersHorizontal,
} from 'lucide-vue-next';
import type { GuestDisplayMode } from '@/types';
import {
  buildSurnameHonorificTitle,
  getDefaultHonorific,
  generateMultiGuestCatalogDataUrl,
  type GuestCardStyle,
  type HonorificStylePair,
  type MultiGuestCatalogItem,
} from '@/utils/guestCardPoster';
import type { BatchGuestConfig } from '@/features/poster/posterTypes';
import { useBatchGuestLoader } from '@/features/poster/useBatchGuestLoader';
import { useBatchExportActions } from '@/features/poster/useBatchExportActions';
import BatchExportSettings from '@/features/poster/BatchExportSettings.vue';
import BatchGuestSelector from '@/features/poster/BatchGuestSelector.vue';
import BatchExportPreviewPane from '@/features/poster/BatchExportPreviewPane.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    submissionIds: number[];
    qrUrl: string;
    orgName: string;
    matchmakerName: string;
    contactWechat?: string;
    mode?: 'matchmaker' | 'admin';
  }>(),
  {
    mode: 'matchmaker',
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const mobileTab = ref<'config' | 'preview'>('config');

// Global export settings
const catalogTitle = ref('精选优质单身嘉宾推荐');
const style = ref<GuestCardStyle>('rose');
const showMaskedPhone = ref(true);
const showIncome = ref(true);
const showAssets = ref(true);
const includeBirthYear = ref(true);
const globalHonorificPair = ref<HonorificStylePair>('formal');

// Preview & feedback states
const catalogDataUrl = ref('');
const renderingCatalog = ref(false);
const renderError = ref('');
const actionFeedback = ref('');

let renderEpoch = 0;
let renderTimer: ReturnType<typeof setTimeout> | null = null;
let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

const {
  guestConfigs,
  photoBlobUrls,
  loadingGuests,
  loadingPhotos,
  loadError,
  loadSelectedGuests,
  reset: resetLoader,
} = useBatchGuestLoader({
  getMode: () => props.mode,
  isOpen: () => props.open,
  getHonorificPair: () => globalHonorificPair.value,
  onReadyToRender: () => scheduleCatalogRender(0),
});

function showFeedback(msg: string): void {
  actionFeedback.value = msg;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    actionFeedback.value = '';
  }, 3000);
}

function getGuestDisplayTitle(cfg: BatchGuestConfig): string {
  if (cfg.displayMode === 'nickname') {
    const nick = cfg.customNickname.trim();
    if (nick) return nick;
  }
  return buildSurnameHonorificTitle(cfg.submission, cfg.honorific, includeBirthYear.value);
}

const catalogItems = computed<MultiGuestCatalogItem[]>(() =>
  guestConfigs.value.map((cfg) => ({
    submission: cfg.submission,
    displayTitle: getGuestDisplayTitle(cfg),
    photoBlobUrl: cfg.selectedPhotoId ? photoBlobUrls.value[cfg.selectedPhotoId] || null : null,
    expectationText: cfg.expectationText,
  }))
);

function applyGlobalHonorificPair(pair: HonorificStylePair): void {
  globalHonorificPair.value = pair;
  for (const cfg of guestConfigs.value) {
    cfg.displayMode = 'surname';
    cfg.honorific = getDefaultHonorific(cfg.submission.gender, pair);
  }
  scheduleCatalogRender(0);
}

function moveGuest(index: number, delta: -1 | 1): void {
  const target = index + delta;
  if (target < 0 || target >= guestConfigs.value.length) return;
  const list = [...guestConfigs.value];
  const [moved] = list.splice(index, 1);
  list.splice(target, 0, moved);
  guestConfigs.value = list;
  scheduleCatalogRender(0);
}

function removeGuest(index: number): void {
  if (guestConfigs.value.length <= 1) {
    showFeedback('至少保留 1 位嘉宾进行导出');
    return;
  }
  guestConfigs.value = guestConfigs.value.filter((_, idx) => idx !== index);
  scheduleCatalogRender(0);
}

function handleSelectPhoto(index: number, photoId: string | null): void {
  const cfg = guestConfigs.value[index];
  if (!cfg) return;
  cfg.selectedPhotoId = photoId;
  scheduleCatalogRender(0);
}

function handleSetDisplayMode(index: number, mode: GuestDisplayMode): void {
  const cfg = guestConfigs.value[index];
  if (!cfg) return;
  cfg.displayMode = mode;
  if (mode === 'nickname' && !cfg.customNickname.trim()) {
    cfg.customNickname =
      (cfg.submission.guestNickname || '').trim() ||
      buildSurnameHonorificTitle(cfg.submission, cfg.honorific, includeBirthYear.value);
  }
  scheduleCatalogRender(0);
}

function handleSetHonorific(index: number, suffix: string, immediate: boolean): void {
  const cfg = guestConfigs.value[index];
  if (!cfg) return;
  cfg.honorific = suffix;
  scheduleCatalogRender(immediate ? 0 : 180);
}

function handleSetNickname(index: number, nickname: string): void {
  const cfg = guestConfigs.value[index];
  if (!cfg) return;
  cfg.customNickname = nickname;
  scheduleCatalogRender(180);
}

function handleSetExpectation(index: number, text: string): void {
  const cfg = guestConfigs.value[index];
  if (!cfg) return;
  cfg.expectationText = text;
  scheduleCatalogRender(200);
}

async function renderCatalogNow(): Promise<void> {
  if (!props.open || !catalogItems.value.length) return;
  renderEpoch += 1;
  const myEpoch = renderEpoch;
  renderingCatalog.value = true;
  renderError.value = '';

  try {
    const dataUrl = await generateMultiGuestCatalogDataUrl({
      items: catalogItems.value,
      qrUrl: props.qrUrl,
      orgName: props.orgName,
      matchmakerName: props.matchmakerName,
      contactWechat: props.contactWechat,
      style: style.value,
      catalogTitle: catalogTitle.value.trim() || '精选优质单身嘉宾推荐',
      showMaskedPhone: showMaskedPhone.value,
      showIncome: showIncome.value,
      showAssets: showAssets.value,
    });
    if (myEpoch === renderEpoch) catalogDataUrl.value = dataUrl;
  } catch (err) {
    if (myEpoch === renderEpoch) {
      renderError.value = err instanceof Error ? err.message : '生成合集长图失败，请重试';
    }
  } finally {
    if (myEpoch === renderEpoch) renderingCatalog.value = false;
  }
}

function scheduleCatalogRender(delayMs = 180): void {
  if (renderTimer) {
    clearTimeout(renderTimer);
    renderTimer = null;
  }
  if (!props.open || !guestConfigs.value.length) return;
  if (delayMs <= 0) {
    void renderCatalogNow();
  } else {
    renderTimer = setTimeout(() => {
      renderTimer = null;
      void renderCatalogNow();
    }, delayMs);
  }
}

const {
  exportingSingles,
  singleExportProgress,
  copiedText,
  handleDownloadCatalog,
  handleDownloadIndividualCards,
  handleCopyWechatText,
} = useBatchExportActions({
  getItems: () => catalogItems.value,
  getCatalogDataUrl: () => catalogDataUrl.value,
  isRenderingCatalog: () => renderingCatalog.value,
  ensureCatalogRendered: renderCatalogNow,
  getMeta: () => ({
    qrUrl: props.qrUrl,
    orgName: props.orgName,
    matchmakerName: props.matchmakerName,
    contactWechat: props.contactWechat,
    style: style.value,
    catalogTitle: catalogTitle.value,
    showMaskedPhone: showMaskedPhone.value,
    showIncome: showIncome.value,
    showAssets: showAssets.value,
  }),
  showFeedback,
});

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.open) emit('close');
}

watch(
  () => [props.open, props.submissionIds.join(',')] as const,
  ([isOpen]) => {
    if (!isOpen) {
      renderEpoch += 1;
      if (renderTimer) {
        clearTimeout(renderTimer);
        renderTimer = null;
      }
      resetLoader();
      catalogDataUrl.value = '';
      renderError.value = '';
      mobileTab.value = 'config';
      return;
    }
    catalogDataUrl.value = '';
    renderError.value = '';
    mobileTab.value = 'config';
    void loadSelectedGuests(props.submissionIds);
  },
  { immediate: true }
);

watch(
  [
    style,
    showMaskedPhone,
    showIncome,
    showAssets,
    includeBirthYear,
    () => props.qrUrl,
    () => props.orgName,
    () => props.matchmakerName,
    () => props.contactWechat,
  ],
  () => {
    if (props.open && guestConfigs.value.length) scheduleCatalogRender(0);
  }
);

watch(catalogTitle, () => {
  if (props.open && guestConfigs.value.length) scheduleCatalogRender(200);
});

onMounted(() => window.addEventListener('keydown', handleKeydown));

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  renderEpoch += 1;
  if (renderTimer) clearTimeout(renderTimer);
  if (feedbackTimer) clearTimeout(feedbackTimer);
  resetLoader();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[65] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      @click.self="emit('close')"
    >
      <div
        class="bg-[#faf8f7] w-full max-w-6xl h-[93vh] rounded-2xl shadow-2xl border border-slate-200/80 flex flex-col overflow-hidden"
      >
        <!-- Header -->
        <div
          class="bg-white px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div
              class="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0"
            >
              <Layers class="w-4.5 h-4.5" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">
                  批量导出精选嘉宾推荐
                </h3>
                <span
                  class="inline-flex items-center rounded-full bg-rose-50 text-rose-700 px-2 py-0.5 text-[11px] font-semibold"
                >
                  已选 {{ guestConfigs.length || submissionIds.length }} 位
                </span>
              </div>
              <p class="text-[11px] text-slate-400 truncate">
                自定义每位嘉宾的精选照片、称呼后缀与求偶标准，支持合集长图 / 独立单卡 / 微信文案一键导出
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

        <!-- Mobile Segmented Switcher -->
        <div
          v-if="!loadingGuests && !loadError && guestConfigs.length"
          class="lg:hidden bg-white px-4 py-2 border-b border-slate-100 grid grid-cols-2 gap-2 shrink-0"
        >
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition"
            :class="mobileTab === 'config' ? 'bg-rose-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600'"
            @click="mobileTab = 'config'"
          >
            <SlidersHorizontal class="w-3.5 h-3.5" />
            配置嘉宾 ({{ guestConfigs.length }})
          </button>
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition"
            :class="mobileTab === 'preview' ? 'bg-rose-600 text-white shadow-2xs' : 'bg-slate-100 text-slate-600'"
            @click="mobileTab = 'preview'"
          >
            <Eye class="w-3.5 h-3.5" />
            合集预览与导出
          </button>
        </div>

        <!-- Loading / Error -->
        <div
          v-if="loadingGuests"
          class="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500 p-8"
        >
          <Loader2 class="w-8 h-8 animate-spin text-rose-500" />
          <p class="text-sm font-medium">正在读取所选嘉宾资料与生活照...</p>
        </div>

        <div
          v-else-if="loadError"
          class="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center"
        >
          <p class="text-sm text-rose-600 font-medium">{{ loadError }}</p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100"
            @click="loadSelectedGuests(submissionIds)"
          >
            <RefreshCw class="w-3.5 h-3.5" /> 重新加载
          </button>
        </div>

        <!-- Main Split Workspace -->
        <div v-else class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          <!-- Left: Global Controls + Per-Guest Cards -->
          <div
            class="lg:col-span-7 overflow-y-auto p-4 sm:p-5 space-y-4 lg:border-r border-slate-200/70"
            :class="mobileTab === 'config' ? 'block' : 'hidden lg:block'"
          >
            <div
              class="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-800"
            >
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span class="font-medium leading-relaxed">
                导出内容已严格脱敏：仅展示「姓氏+自定义称呼」与星号脱敏手机号，绝不泄露真实姓名、原手机号、微信号及身份证号。
              </span>
            </div>

            <BatchExportSettings
              v-model:catalog-title="catalogTitle"
              v-model:style="style"
              v-model:show-masked-phone="showMaskedPhone"
              v-model:show-income="showIncome"
              v-model:show-assets="showAssets"
              v-model:include-birth-year="includeBirthYear"
              :global-honorific-pair="globalHonorificPair"
              :loading-photos="loadingPhotos"
              @apply-honorific-pair="applyGlobalHonorificPair"
            />

            <BatchGuestSelector
              :guest-configs="guestConfigs"
              :photo-blob-urls="photoBlobUrls"
              :show-masked-phone="showMaskedPhone"
              :include-birth-year="includeBirthYear"
              @move="moveGuest"
              @remove="removeGuest"
              @select-photo="handleSelectPhoto"
              @set-display-mode="handleSetDisplayMode"
              @set-honorific="handleSetHonorific"
              @set-nickname="handleSetNickname"
              @set-expectation="handleSetExpectation"
            />
          </div>

          <!-- Right: Live Catalog Preview & 3 One-Click Export Actions -->
          <BatchExportPreviewPane
            :visible-on-mobile="mobileTab === 'preview'"
            :guest-count="guestConfigs.length"
            :catalog-data-url="catalogDataUrl"
            :rendering-catalog="renderingCatalog"
            :loading-photos="loadingPhotos"
            :render-error="renderError"
            :action-feedback="actionFeedback"
            :exporting-singles="exportingSingles"
            :single-export-progress="singleExportProgress"
            :copied-text="copiedText"
            @refresh="scheduleCatalogRender(0)"
            @download-catalog="handleDownloadCatalog"
            @download-singles="handleDownloadIndividualCards"
            @copy-text="handleCopyWechatText"
          />
        </div>
      </div>
    </div>
  </Teleport>
</template>
