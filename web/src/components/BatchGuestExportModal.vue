<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, onMounted } from 'vue';
import {
  X,
  Sparkles,
  ShieldCheck,
  Download,
  Copy,
  Check,
  Loader2,
  ImageOff,
  ArrowUp,
  ArrowDown,
  Trash2,
  Palette,
  RefreshCw,
  Layers,
  Heart,
  Phone,
  Eye,
  SlidersHorizontal,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { apiGet, apiFetchBlob, ApiError } from '@/api/client';
import {
  buildSurnameHonorificTitle,
  extractGuestSurname,
  getHonorificPresets,
  getDefaultHonorific,
  sanitizeMaskedPhone,
  generateGuestCardDataUrl,
  generateMultiGuestCatalogDataUrl,
  buildBatchGuestCopyText,
  downloadDataUrl,
  type GuestCardStyle,
  type HonorificStylePair,
  type MultiGuestCatalogItem,
} from '@/utils/guestCardPoster';

interface BatchGuestConfig {
  submission: SubmissionItem;
  selectedPhotoId: string | null;
  honorific: string;
  expectationText: string;
}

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

const MAX_BATCH_SIZE = 12;

// Mobile tab ('config' | 'preview') — desktop always renders side-by-side
const mobileTab = ref<'config' | 'preview'>('config');

// Global export settings
const catalogTitle = ref('精选优质单身嘉宾推荐');
const style = ref<GuestCardStyle>('rose');
const showMaskedPhone = ref(true);
const showIncome = ref(true);
const showAssets = ref(true);
const includeBirthYear = ref(true);
const globalHonorificPair = ref<HonorificStylePair>('formal');

// Per-guest configs + authenticated photo Blob URLs
const guestConfigs = ref<BatchGuestConfig[]>([]);
const photoBlobUrls = ref<Record<string, string>>({});
const loadingGuests = ref(false);
const loadingPhotos = ref(false);
const loadError = ref('');

// Preview & export states
const catalogDataUrl = ref('');
const renderingCatalog = ref(false);
const renderError = ref('');
const exportingSingles = ref(false);
const singleExportProgress = ref('');
const copiedText = ref(false);
const actionFeedback = ref('');

const allocatedUrls: string[] = [];
let loadEpoch = 0;
let renderEpoch = 0;
let renderTimer: ReturnType<typeof setTimeout> | null = null;
let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

function showFeedback(msg: string): void {
  actionFeedback.value = msg;
  if (feedbackTimer) clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => {
    actionFeedback.value = '';
  }, 3000);
}

function cleanupObjectUrls(): void {
  while (allocatedUrls.length > 0) {
    const u = allocatedUrls.pop();
    if (u) URL.revokeObjectURL(u);
  }
  photoBlobUrls.value = {};
}

function getGuestDisplayTitle(cfg: BatchGuestConfig): string {
  return buildSurnameHonorificTitle(
    cfg.submission,
    cfg.honorific,
    includeBirthYear.value
  );
}

const catalogItems = computed<MultiGuestCatalogItem[]>(() =>
  guestConfigs.value.map((cfg) => ({
    submission: cfg.submission,
    displayTitle: getGuestDisplayTitle(cfg),
    photoBlobUrl: cfg.selectedPhotoId
      ? photoBlobUrls.value[cfg.selectedPhotoId] || null
      : null,
    expectationText: cfg.expectationText,
  }))
);

function applyGlobalHonorificPair(pair: HonorificStylePair): void {
  globalHonorificPair.value = pair;
  for (const cfg of guestConfigs.value) {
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

async function loadSelectedGuests(): Promise<void> {
  loadEpoch += 1;
  const myEpoch = loadEpoch;
  cleanupObjectUrls();
  guestConfigs.value = [];
  catalogDataUrl.value = '';
  loadError.value = '';
  renderError.value = '';

  const uniqueIds = Array.from(
    new Set(props.submissionIds.filter((id) => Number.isInteger(id) && id > 0))
  ).slice(0, MAX_BATCH_SIZE);

  if (!uniqueIds.length) {
    loadError.value = '请先勾选至少 1 位嘉宾';
    return;
  }

  loadingGuests.value = true;
  const apiBase =
    props.mode === 'admin'
      ? '/api/admin/submissions'
      : '/api/matchmaker/submissions';

  try {
    const results = await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          return await apiGet<SubmissionItem>(`${apiBase}/${id}`);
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

    guestConfigs.value = loaded.map((sub) => {
      const photos = sub.photos ?? [];
      return {
        submission: sub,
        selectedPhotoId: photos.length > 0 ? photos[0].id : null,
        honorific: getDefaultHonorific(sub.gender, globalHonorificPair.value),
        expectationText: (sub.partnerExpectation || '').trim(),
      };
    });

    loadingGuests.value = false;

    // Fetch all uploaded photos for selected guests in parallel
    const allPhotoIds: string[] = [];
    for (const sub of loaded) {
      for (const p of sub.photos ?? []) {
        allPhotoIds.push(p.id);
      }
    }

    if (allPhotoIds.length > 0) {
      loadingPhotos.value = true;
      await Promise.all(
        allPhotoIds.map(async (photoId) => {
          try {
            const { blob } = await apiFetchBlob(
              `/api/media/${encodeURIComponent(photoId)}`,
              { type: 'orig' }
            );
            if (myEpoch !== loadEpoch || !props.open) return;
            const url = URL.createObjectURL(blob);
            allocatedUrls.push(url);
            photoBlobUrls.value = {
              ...photoBlobUrls.value,
              [photoId]: url,
            };
          } catch {
            // Skip failed photo gracefully
          }
        })
      );
      if (myEpoch === loadEpoch) {
        loadingPhotos.value = false;
      }
    }

    if (myEpoch === loadEpoch && props.open) {
      scheduleCatalogRender(0);
    }
  } catch (err) {
    if (myEpoch === loadEpoch) {
      loadError.value =
        err instanceof ApiError ? err.message : '加载嘉宾数据失败，请重试';
    }
  } finally {
    if (myEpoch === loadEpoch) {
      loadingGuests.value = false;
      loadingPhotos.value = false;
    }
  }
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
    if (myEpoch === renderEpoch) {
      catalogDataUrl.value = dataUrl;
    }
  } catch (err) {
    if (myEpoch === renderEpoch) {
      renderError.value =
        err instanceof Error ? err.message : '生成合集长图失败，请重试';
    }
  } finally {
    if (myEpoch === renderEpoch) {
      renderingCatalog.value = false;
    }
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

async function handleDownloadCatalog(): Promise<void> {
  if (!catalogItems.value.length) return;
  if (!catalogDataUrl.value || renderingCatalog.value) {
    await renderCatalogNow();
  }
  if (!catalogDataUrl.value) return;
  const cleanTitle = (catalogTitle.value.trim() || '精选嘉宾合集').replace(
    /[\\/:*?"<>|\s]+/g,
    '_'
  );
  downloadDataUrl(
    catalogDataUrl.value,
    `${cleanTitle}_${catalogItems.value.length}位.png`
  );
  showFeedback(`已下载 ${catalogItems.value.length} 位嘉宾合集长图`);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function handleDownloadIndividualCards(): Promise<void> {
  if (!catalogItems.value.length || exportingSingles.value) return;
  exportingSingles.value = true;
  const total = catalogItems.value.length;

  try {
    for (let i = 0; i < total; i += 1) {
      const entry = catalogItems.value[i];
      singleExportProgress.value = `${i + 1} / ${total}`;
      const dataUrl = await generateGuestCardDataUrl({
        submission: entry.submission,
        qrUrl: props.qrUrl,
        orgName: props.orgName,
        matchmakerName: props.matchmakerName,
        contactWechat: props.contactWechat,
        style: style.value,
        photoBlobUrl: entry.photoBlobUrl ?? null,
        showMaskedPhone: showMaskedPhone.value,
        showIncome: showIncome.value,
        showAssets: showAssets.value,
        customTitle: entry.displayTitle,
        customBio: entry.expectationText,
      });

      const safeTitle = entry.displayTitle.replace(/[\\/:*?"<>|\s]+/g, '_');
      downloadDataUrl(
        dataUrl,
        `嘉宾推荐卡_${String(i + 1).padStart(2, '0')}_${safeTitle}.png`
      );

      if (i < total - 1) {
        await delay(260);
      }
    }
    showFeedback(`已完成 ${total} 张独立高清推荐卡导出`);
  } catch (err) {
    showFeedback(err instanceof Error ? err.message : '逐张导出失败，请重试');
  } finally {
    exportingSingles.value = false;
    singleExportProgress.value = '';
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyWechatText(): Promise<void> {
  if (!catalogItems.value.length) return;
  const text = buildBatchGuestCopyText({
    items: catalogItems.value,
    orgName: props.orgName,
    matchmakerName: props.matchmakerName,
    contactWechat: props.contactWechat,
    qrUrl: props.qrUrl,
    catalogTitle: catalogTitle.value.trim() || '精选优质单身嘉宾推荐',
    showMaskedPhone: showMaskedPhone.value,
    showIncome: showIncome.value,
    showAssets: showAssets.value,
  });

  const ok = await copyTextToClipboard(text);
  if (ok) {
    copiedText.value = true;
    showFeedback('已复制脱敏嘉宾推荐文案，可直接粘贴发送微信！');
    setTimeout(() => {
      copiedText.value = false;
    }, 2200);
  } else {
    showFeedback('复制失败，请检查浏览器剪贴板权限');
  }
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.open) {
    emit('close');
  }
}

watch(
  () => [props.open, props.submissionIds.join(',')] as const,
  ([isOpen]) => {
    if (!isOpen) {
      loadEpoch += 1;
      renderEpoch += 1;
      if (renderTimer) {
        clearTimeout(renderTimer);
        renderTimer = null;
      }
      cleanupObjectUrls();
      guestConfigs.value = [];
      catalogDataUrl.value = '';
      mobileTab.value = 'config';
      return;
    }
    mobileTab.value = 'config';
    void loadSelectedGuests();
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
    if (props.open && guestConfigs.value.length) {
      scheduleCatalogRender(0);
    }
  }
);

watch(catalogTitle, () => {
  if (props.open && guestConfigs.value.length) {
    scheduleCatalogRender(200);
  }
});

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  loadEpoch += 1;
  renderEpoch += 1;
  if (renderTimer) clearTimeout(renderTimer);
  if (feedbackTimer) clearTimeout(feedbackTimer);
  cleanupObjectUrls();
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
            :class="
              mobileTab === 'config'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600'
            "
            @click="mobileTab = 'config'"
          >
            <SlidersHorizontal class="w-3.5 h-3.5" />
            配置嘉宾 ({{ guestConfigs.length }})
          </button>
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition"
            :class="
              mobileTab === 'preview'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600'
            "
            @click="mobileTab = 'preview'"
          >
            <Eye class="w-3.5 h-3.5" />
            合集预览与导出
          </button>
        </div>

        <!-- Loading Guests -->
        <div
          v-if="loadingGuests"
          class="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500 p-8"
        >
          <Loader2 class="w-8 h-8 animate-spin text-rose-500" />
          <p class="text-sm font-medium">正在读取所选嘉宾资料与生活照...</p>
        </div>

        <!-- Load Error -->
        <div
          v-else-if="loadError"
          class="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center"
        >
          <p class="text-sm text-rose-600 font-medium">{{ loadError }}</p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100"
            @click="loadSelectedGuests"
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
            <!-- Privacy Guarantee Notice -->
            <div
              class="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-800"
            >
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span class="font-medium leading-relaxed">
                导出内容已严格脱敏：仅展示「姓氏+自定义称呼」与星号脱敏手机号，绝不泄露真实姓名、原手机号、微信号及身份证号。
              </span>
            </div>

            <!-- Global Settings Card -->
            <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3.5">
              <div class="flex items-center justify-between gap-2 flex-wrap">
                <span class="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                  <Palette class="w-3.5 h-3.5 text-rose-500" /> 全局合集设置
                </span>
                <span v-if="loadingPhotos" class="text-[11px] text-slate-400 inline-flex items-center gap-1">
                  <Loader2 class="w-3 h-3 animate-spin" /> 加载高清生活照中...
                </span>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div class="sm:col-span-7">
                  <label class="block text-[11px] font-medium text-slate-500 mb-1">
                    合集顶部主标题
                  </label>
                  <input
                    v-model="catalogTitle"
                    type="text"
                    maxlength="32"
                    placeholder="精选优质单身嘉宾推荐"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
                  />
                </div>
                <div class="sm:col-span-5">
                  <label class="block text-[11px] font-medium text-slate-500 mb-1">
                    视觉主题风格
                  </label>
                  <div class="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      class="py-2 px-2.5 rounded-xl border text-xs font-semibold transition"
                      :class="
                        style === 'rose'
                          ? 'border-rose-500 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
                      "
                      @click="style = 'rose'"
                    >
                      优雅玫瑰金
                    </button>
                    <button
                      type="button"
                      class="py-2 px-2.5 rounded-xl border text-xs font-semibold transition"
                      :class="
                        style === 'editorial'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      "
                      @click="style = 'editorial'"
                    >
                      现代轻奢白
                    </button>
                  </div>
                </div>
              </div>

              <!-- Global Default Honorific Style Switcher -->
              <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                <span class="text-[11px] font-medium text-slate-500">一键统一称呼风格：</span>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
                  :class="
                    globalHonorificPair === 'formal'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                  "
                  @click="applyGlobalHonorificPair('formal')"
                >
                  女士 / 男士
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
                  :class="
                    globalHonorificPair === 'charming'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                  "
                  @click="applyGlobalHonorificPair('charming')"
                >
                  美女 / 帅哥
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
                  :class="
                    globalHonorificPair === 'youth'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                  "
                  @click="applyGlobalHonorificPair('youth')"
                >
                  小姐姐 / 小哥哥
                </button>
              </div>

              <!-- Global Visibility Toggles -->
              <div class="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 border-t border-slate-100 text-xs text-slate-700">
                <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    v-model="showMaskedPhone"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>显示脱敏手机号</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    v-model="showIncome"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>显示年收入</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    v-model="showAssets"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>显示房车状况</span>
                </label>
                <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    v-model="includeBirthYear"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span>称呼带出生年份</span>
                </label>
              </div>
            </div>

            <!-- Per-Guest Customizable Cards -->
            <div class="space-y-3">
              <div
                v-for="(cfg, idx) in guestConfigs"
                :key="cfg.submission.id"
                class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-2xs"
              >
                <!-- Card Top Header: Live Masked Title + Reorder/Remove -->
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span
                        class="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold tabular-nums"
                      >
                        NO.{{ String(idx + 1).padStart(2, '0') }}
                      </span>
                      <span class="text-sm font-bold text-slate-900">
                        {{ getGuestDisplayTitle(cfg) }}
                      </span>
                      <span
                        class="px-1.5 py-0.5 rounded text-[11px] font-medium"
                        :class="
                          cfg.submission.gender === 'female'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-sky-50 text-sky-700'
                        "
                      >
                        {{ cfg.submission.gender === 'female' ? '女' : '男' }}
                      </span>
                      <span
                        v-if="showMaskedPhone && sanitizeMaskedPhone(cfg.submission.phoneMasked)"
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-mono text-[11px]"
                      >
                        <Phone class="w-3 h-3 text-slate-400" />
                        {{ sanitizeMaskedPhone(cfg.submission.phoneMasked) }}
                      </span>
                    </div>
                    <p class="text-[11px] text-slate-400 mt-1">
                      {{
                        [
                          cfg.submission.age ? `${cfg.submission.age}岁` : '',
                          cfg.submission.heightCm ? `${cfg.submission.heightCm}cm` : '',
                          cfg.submission.education,
                          cfg.submission.maritalStatus,
                          cfg.submission.city,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '档案 #' + cfg.submission.id
                      }}
                    </p>
                  </div>

                  <div class="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      :disabled="idx === 0"
                      title="上移"
                      class="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-35 transition"
                      @click="moveGuest(idx, -1)"
                    >
                      <ArrowUp class="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      :disabled="idx === guestConfigs.length - 1"
                      title="下移"
                      class="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-35 transition"
                      @click="moveGuest(idx, 1)"
                    >
                      <ArrowDown class="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="移出本次导出"
                      class="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition"
                      @click="removeGuest(idx)"
                    >
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <!-- Per-Guest Featured Photo Picker -->
                <div class="space-y-1.5">
                  <span class="text-[11px] font-medium text-slate-500 block">
                    红娘精选照片（点击切换）
                  </span>
                  <div class="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      type="button"
                      class="w-14 h-14 rounded-xl border-2 shrink-0 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition"
                      :class="
                        cfg.selectedPhotoId === null
                          ? 'border-rose-500 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:border-rose-200'
                      "
                      @click="
                        cfg.selectedPhotoId = null;
                        scheduleCatalogRender(0);
                      "
                    >
                      <ImageOff class="w-3.5 h-3.5" />
                      <span>无照片</span>
                    </button>

                    <button
                      v-for="p in cfg.submission.photos || []"
                      :key="p.id"
                      type="button"
                      class="relative w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-100 transition"
                      :class="
                        cfg.selectedPhotoId === p.id
                          ? 'border-rose-500 ring-2 ring-rose-100'
                          : 'border-slate-200 hover:border-rose-300'
                      "
                      @click="
                        cfg.selectedPhotoId = p.id;
                        scheduleCatalogRender(0);
                      "
                    >
                      <img
                        v-if="photoBlobUrls[p.id]"
                        :src="photoBlobUrls[p.id]"
                        alt="嘉宾照片"
                        class="w-full h-full object-cover"
                      />
                      <div
                        v-else
                        class="w-full h-full flex items-center justify-center text-slate-400"
                      >
                        <Loader2 class="w-3.5 h-3.5 animate-spin" />
                      </div>
                      <span
                        v-if="cfg.selectedPhotoId === p.id"
                        class="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center"
                      >
                        <Check class="w-2.5 h-2.5" />
                      </span>
                    </button>
                  </div>
                </div>

                <!-- Per-Guest Honorific Suffix Customization -->
                <div class="space-y-1.5">
                  <span class="text-[11px] font-medium text-slate-500 block">
                    称呼后缀（姓氏「{{ extractGuestSurname(cfg.submission) || '嘉宾' }}」+ 称呼）
                  </span>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <button
                      v-for="preset in getHonorificPresets(cfg.submission.gender)"
                      :key="preset"
                      type="button"
                      class="px-2 py-1 rounded-lg text-[11px] font-medium border transition"
                      :class="
                        cfg.honorific === preset
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                      "
                      @click="
                        cfg.honorific = preset;
                        scheduleCatalogRender(0);
                      "
                    >
                      {{ preset }}
                    </button>
                    <input
                      v-model="cfg.honorific"
                      type="text"
                      maxlength="8"
                      placeholder="自定义称呼"
                      class="w-24 rounded-lg border border-slate-200 px-2 py-1 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
                      @input="scheduleCatalogRender(180)"
                    />
                  </div>
                </div>

                <!-- Per-Guest Temporary Partner Expectation -->
                <div class="space-y-1">
                  <div class="flex items-center justify-between gap-2">
                    <label class="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                      <Heart class="w-3 h-3 text-rose-500" />
                      求偶标准 / 期望
                    </label>
                    <span class="text-[10px] text-slate-400">仅本次导出生效，不改原档案</span>
                  </div>
                  <textarea
                    v-model="cfg.expectationText"
                    rows="2"
                    maxlength="220"
                    placeholder="填写或微调该嘉宾的择偶标准 / 红娘推荐亮点..."
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-slate-50/50 focus:bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
                    @input="scheduleCatalogRender(200)"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- Right: Live Catalog Preview & 3 One-Click Export Actions -->
          <div
            class="lg:col-span-5 flex flex-col min-h-0 bg-slate-100/80 p-4 sm:p-5 gap-3.5"
            :class="mobileTab === 'preview' ? 'flex' : 'hidden lg:flex'"
          >
            <div class="flex items-center justify-between gap-2 shrink-0">
              <div class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Sparkles class="w-3.5 h-3.5 text-rose-500" />
                <span>多嘉宾合集长图预览</span>
              </div>
              <button
                type="button"
                :disabled="renderingCatalog"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
                @click="scheduleCatalogRender(0)"
              >
                <RefreshCw class="w-3 h-3" :class="renderingCatalog ? 'animate-spin' : ''" />
                刷新预览
              </button>
            </div>

            <!-- Scrollable Live Long-Poster Preview -->
            <div
              class="relative flex-1 min-h-[260px] rounded-2xl border border-slate-200/90 bg-white overflow-y-auto shadow-inner p-2.5"
            >
              <img
                v-if="catalogDataUrl"
                :src="catalogDataUrl"
                alt="多嘉宾精选推荐合集长图预览"
                class="w-full h-auto rounded-xl shadow-xs select-auto"
              />

              <div
                v-if="renderingCatalog || (loadingPhotos && !catalogDataUrl)"
                class="absolute inset-0 bg-white/80 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-slate-600"
              >
                <Loader2 class="w-7 h-7 animate-spin text-rose-500" />
                <span class="text-xs font-medium">
                  {{
                    loadingPhotos && !catalogDataUrl
                      ? '正在加载嘉宾高清照片...'
                      : `正在合成 ${guestConfigs.length} 位嘉宾合集长图...`
                  }}
                </span>
              </div>

              <div
                v-else-if="renderError"
                class="h-full flex flex-col items-center justify-center gap-2 p-6 text-center"
              >
                <p class="text-xs text-rose-600">{{ renderError }}</p>
                <button
                  type="button"
                  class="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 text-xs font-medium"
                  @click="scheduleCatalogRender(0)"
                >
                  重试合成
                </button>
              </div>
            </div>

            <p class="text-[11px] text-slate-500 text-center shrink-0">
              微信/手机端可长按上方预览图直接保存，或点击下方按钮一键导出
            </p>

            <!-- Feedback Pill -->
            <div
              v-if="actionFeedback"
              class="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-700 flex items-center gap-1.5 shrink-0"
            >
              <Check class="w-3.5 h-3.5 shrink-0" />
              <span>{{ actionFeedback }}</span>
            </div>

            <!-- 3 One-Click Export Actions -->
            <div class="space-y-2 shrink-0">
              <button
                type="button"
                :disabled="!guestConfigs.length || renderingCatalog"
                class="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition min-h-[46px]"
                @click="handleDownloadCatalog"
              >
                <Download class="w-4 h-4" />
                生成并下载「多嘉宾精选合集长图 (PNG)」
              </button>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  :disabled="!guestConfigs.length || exportingSingles"
                  class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-rose-200 bg-rose-50/80 hover:bg-rose-100 disabled:opacity-50 text-rose-700 text-xs font-semibold transition min-h-[42px]"
                  @click="handleDownloadIndividualCards"
                >
                  <Loader2 v-if="exportingSingles" class="w-3.5 h-3.5 animate-spin" />
                  <Layers v-else class="w-3.5 h-3.5" />
                  {{
                    exportingSingles
                      ? `逐张导出中 ${singleExportProgress}`
                      : '逐张导出独立高清卡 (PNG)'
                  }}
                </button>

                <button
                  type="button"
                  :disabled="!guestConfigs.length"
                  class="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-semibold transition min-h-[42px]"
                  @click="handleCopyWechatText"
                >
                  <Check v-if="copiedText" class="w-3.5 h-3.5 text-emerald-600" />
                  <Copy v-else class="w-3.5 h-3.5 text-rose-500" />
                  {{ copiedText ? '已复制微信文案' : '一键复制脱敏推荐文案' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
