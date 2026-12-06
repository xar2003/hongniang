<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, onMounted } from 'vue';
import {
  X,
  Download,
  Sparkles,
  ShieldCheck,
  ImageOff,
  Loader2,
  RefreshCw,
  Check,
  Palette,
  Phone,
  Heart,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { apiFetchBlob } from '@/api/client';
import {
  buildMaskedGuestTitle,
  buildSurnameHonorificTitle,
  extractGuestSurname,
  getHonorificPresets,
  sanitizeMaskedPhone,
  generateGuestCardDataUrl,
  downloadDataUrl,
  type GuestCardStyle,
} from '@/utils/guestCardPoster';

const props = defineProps<{
  open: boolean;
  submission: SubmissionItem | null;
  qrUrl: string;
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

// Poster customization controls
const style = ref<GuestCardStyle>('rose');
const selectedPhotoId = ref<string | null>(null);
const showMaskedPhone = ref(true);
const showIncome = ref(true);
const showAssets = ref(true);
const includeBirthYear = ref(true);
const honorificSuffix = ref('');
const customTitle = ref('');
const customBio = ref('');

// Authenticated photo Blob URLs (orig quality for crisp canvas rendering)
const photoBlobUrls = ref<Record<string, string>>({});
const loadingPhotos = ref(false);
const allocatedUrls: string[] = [];
let photoLoadEpoch = 0;

// Poster rendering state
const posterDataUrl = ref('');
const rendering = ref(false);
const renderError = ref('');
let renderEpoch = 0;
let renderTimer: ReturnType<typeof setTimeout> | null = null;

const photos = computed(() => props.submission?.photos ?? []);

const honorificPresets = computed<readonly string[]>(() =>
  getHonorificPresets(props.submission?.gender === 'male' ? 'male' : 'female')
);

const guestSurname = computed(() =>
  props.submission ? extractGuestSurname(props.submission) : ''
);

const safePhonePreview = computed(() =>
  sanitizeMaskedPhone(props.submission?.phoneMasked)
);

const activePhotoBlobUrl = computed<string | null>(() => {
  if (!selectedPhotoId.value) return null;
  return photoBlobUrls.value[selectedPhotoId.value] || null;
});

function cleanupObjectUrls(): void {
  while (allocatedUrls.length > 0) {
    const u = allocatedUrls.pop();
    if (u) URL.revokeObjectURL(u);
  }
  photoBlobUrls.value = {};
}

function initFromSubmission(sub: SubmissionItem): void {
  const defaultSuffix = sub.gender === 'female' ? '女士' : '男士';
  honorificSuffix.value = defaultSuffix;
  includeBirthYear.value = true;
  customTitle.value = buildMaskedGuestTitle(sub);
  customBio.value = (sub.partnerExpectation || '').trim();
  showMaskedPhone.value = true;
  showIncome.value = Boolean(sub.annualIncome?.trim());
  showAssets.value = Boolean(sub.housingStatus?.trim() || sub.carStatus?.trim());

  const list = sub.photos ?? [];
  selectedPhotoId.value = list.length > 0 ? list[0].id : null;
}

function applyHonorificPreset(suffix: string): void {
  if (!props.submission) return;
  honorificSuffix.value = suffix;
  customTitle.value = buildSurnameHonorificTitle(
    props.submission,
    suffix,
    includeBirthYear.value
  );
}

function handleHonorificInput(): void {
  if (!props.submission) return;
  const trimmed = honorificSuffix.value.trim();
  if (!trimmed) return;
  customTitle.value = buildSurnameHonorificTitle(
    props.submission,
    trimmed,
    includeBirthYear.value
  );
}

function toggleIncludeBirthYear(): void {
  includeBirthYear.value = !includeBirthYear.value;
  if (!props.submission) return;
  const suffix =
    honorificSuffix.value.trim() ||
    (props.submission.gender === 'female' ? '女士' : '男士');
  customTitle.value = buildSurnameHonorificTitle(
    props.submission,
    suffix,
    includeBirthYear.value
  );
}

async function loadSubmissionPhotos(sub: SubmissionItem): Promise<void> {
  photoLoadEpoch += 1;
  const myEpoch = photoLoadEpoch;
  cleanupObjectUrls();

  const list = sub.photos ?? [];
  if (!list.length) {
    loadingPhotos.value = false;
    return;
  }

  loadingPhotos.value = true;
  try {
    await Promise.all(
      list.map(async (photo) => {
        try {
          const { blob } = await apiFetchBlob(
            `/api/media/${encodeURIComponent(photo.id)}`,
            { type: 'orig' }
          );
          if (myEpoch !== photoLoadEpoch || !props.open) {
            return;
          }
          const url = URL.createObjectURL(blob);
          allocatedUrls.push(url);
          photoBlobUrls.value = {
            ...photoBlobUrls.value,
            [photo.id]: url,
          };
        } catch {
          // Ignore single photo fetch failure gracefully
        }
      })
    );
  } finally {
    if (myEpoch === photoLoadEpoch) {
      loadingPhotos.value = false;
    }
  }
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
      qrUrl: props.qrUrl,
      orgName: props.orgName,
      matchmakerName: props.matchmakerName,
      contactWechat: props.contactWechat,
      style: style.value,
      photoBlobUrl: activePhotoBlobUrl.value,
      showMaskedPhone: showMaskedPhone.value,
      showIncome: showIncome.value,
      showAssets: showAssets.value,
      honorific: honorificSuffix.value.trim() || undefined,
      customTitle: customTitle.value.trim() || undefined,
      customBio: customBio.value,
    });
    if (myEpoch === renderEpoch) {
      posterDataUrl.value = dataUrl;
    }
  } catch (err) {
    if (myEpoch === renderEpoch) {
      renderError.value =
        err instanceof Error ? err.message : '生成推荐卡失败，请重试';
    }
  } finally {
    if (myEpoch === renderEpoch) {
      rendering.value = false;
    }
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

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' && props.open) {
    emit('close');
  }
}

watch(
  () => [props.open, props.submission?.id] as const,
  async ([isOpen]) => {
    if (!isOpen || !props.submission) {
      photoLoadEpoch += 1;
      renderEpoch += 1;
      if (renderTimer) {
        clearTimeout(renderTimer);
        renderTimer = null;
      }
      cleanupObjectUrls();
      posterDataUrl.value = '';
      renderError.value = '';
      return;
    }

    initFromSubmission(props.submission);
    // Render immediately (text-only or once photo arrives)
    await loadSubmissionPhotos(props.submission);
    if (props.open && props.submission) {
      scheduleRender(0);
    }
  },
  { immediate: true }
);

// Instant re-render on discrete controls
watch(
  [
    style,
    selectedPhotoId,
    activePhotoBlobUrl,
    showMaskedPhone,
    showIncome,
    showAssets,
    () => props.qrUrl,
    () => props.orgName,
    () => props.matchmakerName,
    () => props.contactWechat,
  ],
  () => {
    if (props.open && props.submission) {
      scheduleRender(0);
    }
  }
);

// Debounced re-render on text fields
watch([customTitle, customBio], () => {
  if (props.open && props.submission) {
    scheduleRender(160);
  }
});

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  photoLoadEpoch += 1;
  renderEpoch += 1;
  if (renderTimer) {
    clearTimeout(renderTimer);
    renderTimer = null;
  }
  cleanupObjectUrls();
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
              <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">
                生成脱敏嘉宾推荐卡
              </h3>
              <p class="text-[11px] text-slate-400 truncate">
                自定义称呼、精选生活照与求偶标准，一键导出高清海报转发朋友圈/微信群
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
            <!-- Strict Privacy Reminder Pill -->
            <div
              class="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-emerald-800"
            >
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span class="leading-relaxed font-medium">
                已自动隐藏真实姓名、手机号明文、微信号与身份证号（仅支持展示脱敏称呼与星号脱敏手机号）
              </span>
            </div>

            <!-- Theme Switcher -->
            <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
              <div class="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                <Palette class="w-3.5 h-3.5 text-rose-500" />
                <span>海报视觉风格</span>
              </div>
              <div class="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  class="rounded-xl border p-3 text-left transition flex items-center gap-2.5"
                  :class="
                    style === 'rose'
                      ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-100'
                      : 'border-slate-200 bg-white hover:border-rose-200'
                  "
                  @click="style = 'rose'"
                >
                  <span
                    class="w-7 h-7 rounded-lg shrink-0 bg-gradient-to-br from-rose-500 via-rose-400 to-amber-300 shadow-2xs"
                  />
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900">优雅玫瑰金</div>
                    <div class="text-[11px] text-slate-400 truncate">暖粉鎏金 · 高端浪漫</div>
                  </div>
                </button>
                <button
                  type="button"
                  class="rounded-xl border p-3 text-left transition flex items-center gap-2.5"
                  :class="
                    style === 'editorial'
                      ? 'border-slate-900 bg-slate-50 ring-2 ring-slate-200/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  "
                  @click="style = 'editorial'"
                >
                  <span
                    class="w-7 h-7 rounded-lg shrink-0 bg-gradient-to-br from-white via-slate-100 to-slate-800 border border-slate-200"
                  />
                  <div class="min-w-0">
                    <div class="text-xs font-bold text-slate-900">现代轻奢白</div>
                    <div class="text-[11px] text-slate-400 truncate">杂志留白 · 极简干练</div>
                  </div>
                </button>
              </div>
            </div>

            <!-- Photo Picker -->
            <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-slate-800">红娘精选照片</span>
                <span v-if="loadingPhotos" class="text-[11px] text-slate-400 inline-flex items-center gap-1">
                  <Loader2 class="w-3 h-3 animate-spin" /> 加载高清图中...
                </span>
                <span v-else class="text-[11px] text-slate-400">
                  {{ photos.length ? `共 ${photos.length} 张可选` : '该客户暂未上传照片' }}
                </span>
              </div>

              <div class="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                <!-- Text-only card option -->
                <button
                  type="button"
                  class="relative aspect-square rounded-xl border-2 flex flex-col items-center justify-center gap-1 p-2 text-center transition"
                  :class="
                    selectedPhotoId === null
                      ? 'border-rose-500 bg-rose-50/70 text-rose-700'
                      : 'border-slate-200 bg-slate-50/70 text-slate-500 hover:border-rose-200'
                  "
                  @click="selectedPhotoId = null"
                >
                  <ImageOff class="w-5 h-5" />
                  <span class="text-[11px] font-medium leading-tight">不展示照片<br />(纯文字卡)</span>
                  <span
                    v-if="selectedPhotoId === null"
                    class="absolute top-1.5 right-1.5 w-4.5 h-4.5 rounded-full bg-rose-600 text-white flex items-center justify-center"
                  >
                    <Check class="w-3 h-3" />
                  </span>
                </button>

                <!-- Client Photos -->
                <button
                  v-for="(p, idx) in photos"
                  :key="p.id"
                  type="button"
                  class="relative aspect-square rounded-xl overflow-hidden border-2 bg-slate-100 transition"
                  :class="
                    selectedPhotoId === p.id
                      ? 'border-rose-500 ring-2 ring-rose-100'
                      : 'border-slate-200 hover:border-rose-300'
                  "
                  @click="selectedPhotoId = p.id"
                >
                  <img
                    v-if="photoBlobUrls[p.id]"
                    :src="photoBlobUrls[p.id]"
                    :alt="`嘉宾照片 ${idx + 1}`"
                    class="w-full h-full object-cover"
                  />
                  <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
                    <Loader2 class="w-4 h-4 animate-spin" />
                  </div>
                  <span
                    v-if="selectedPhotoId === p.id"
                    class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-sm"
                  >
                    <Check class="w-3 h-3" />
                  </span>
                </button>
              </div>
            </div>

            <!-- Customizable Honorific Suffix & Masked Title -->
            <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-slate-800">
                  脱敏称呼自定义（姓氏 + 称呼）
                </span>
                <button
                  type="button"
                  class="text-[11px] font-medium px-2 py-0.5 rounded-full border transition"
                  :class="
                    includeBirthYear
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  "
                  @click="toggleIncludeBirthYear"
                >
                  {{ includeBirthYear ? '已含出生年份前缀' : '不含出生年份' }}
                </button>
              </div>

              <!-- Quick honorific preset pills -->
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  v-for="preset in honorificPresets"
                  :key="preset"
                  type="button"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
                  :class="
                    honorificSuffix === preset
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300 hover:bg-rose-50/60'
                  "
                  @click="applyHonorificPreset(preset)"
                >
                  {{ guestSurname ? `${guestSurname}${preset}` : preset }}
                </button>
                <input
                  v-model="honorificSuffix"
                  type="text"
                  maxlength="8"
                  placeholder="自定义后缀"
                  class="w-24 rounded-lg border border-slate-200 px-2.5 py-1 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
                  @input="handleHonorificInput"
                />
              </div>

              <div>
                <label class="block text-[11px] font-medium text-slate-500 mb-1">
                  海报展示称呼（仅影响本次海报，切勿填写客户全名）
                </label>
                <input
                  v-model="customTitle"
                  type="text"
                  maxlength="24"
                  placeholder="如：95年 · 张美女"
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
                />
              </div>
            </div>

            <!-- Display Toggles -->
            <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-2.5">
              <span class="text-xs font-semibold text-slate-800 block">展示字段控制</span>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label
                  class="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition text-xs"
                  :class="
                    showMaskedPhone
                      ? 'border-rose-300 bg-rose-50/50 text-rose-900'
                      : 'border-slate-200 bg-slate-50/50 text-slate-600'
                  "
                >
                  <input
                    v-model="showMaskedPhone"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span class="font-medium truncate">
                    脱敏手机号
                    <span v-if="safePhonePreview" class="block text-[10px] font-mono text-slate-400">
                      {{ safePhonePreview }}
                    </span>
                  </span>
                </label>

                <label
                  class="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition text-xs"
                  :class="
                    showIncome
                      ? 'border-rose-300 bg-rose-50/50 text-rose-900'
                      : 'border-slate-200 bg-slate-50/50 text-slate-600'
                  "
                >
                  <input
                    v-model="showIncome"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span class="font-medium truncate">
                    展示年收入
                    <span class="block text-[10px] text-slate-400 truncate">
                      {{ submission.annualIncome || '未填写' }}
                    </span>
                  </span>
                </label>

                <label
                  class="flex items-center gap-2 rounded-xl border px-3 py-2.5 cursor-pointer transition text-xs"
                  :class="
                    showAssets
                      ? 'border-rose-300 bg-rose-50/50 text-rose-900'
                      : 'border-slate-200 bg-slate-50/50 text-slate-600'
                  "
                >
                  <input
                    v-model="showAssets"
                    type="checkbox"
                    class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span class="font-medium truncate">
                    展示房车状况
                    <span class="block text-[10px] text-slate-400 truncate">
                      {{ [submission.housingStatus, submission.carStatus].filter(Boolean).join('·') || '未填写' }}
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <!-- Highlighted Partner Expectation / Matchmaker Bio -->
            <div class="bg-white rounded-2xl border border-rose-200/70 p-4 space-y-2">
              <div class="flex items-center justify-between gap-2">
                <label class="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                  <Heart class="w-3.5 h-3.5 text-rose-500" />
                  求偶标准 / 择偶期望（红娘推荐亮点）
                </label>
                <span class="text-[11px] text-slate-400">仅影响本次海报，不改原档案</span>
              </div>
              <textarea
                v-model="customBio"
                rows="3"
                maxlength="240"
                placeholder="例如：希望对方身高175+、本科及以上、情绪稳定有责任心，在本地有稳定工作..."
                class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
              />
              <div class="flex items-center justify-between text-[11px] text-slate-400">
                <span class="inline-flex items-center gap-1">
                  <Phone class="w-3 h-3" /> 底部自动附带您的专属活码二维码
                </span>
                <span>{{ customBio.length }} / 240</span>
              </div>
            </div>
          </div>

          <!-- Right Live Poster Preview -->
          <div
            class="lg:col-span-6 p-4 sm:p-5 flex flex-col items-center justify-between gap-4 bg-slate-100/70"
          >
            <div class="w-full flex-1 flex flex-col items-center justify-center min-h-[340px]">
              <div
                class="relative w-full max-w-[360px] rounded-2xl overflow-hidden shadow-xl border border-slate-200/90 bg-white aspect-[9/14] flex items-center justify-center"
              >
                <img
                  v-if="posterDataUrl"
                  :src="posterDataUrl"
                  alt="脱敏嘉宾推荐卡预览"
                  class="w-full h-full object-contain select-auto"
                />

                <div
                  v-if="rendering"
                  class="absolute inset-0 bg-white/75 backdrop-blur-[1px] flex flex-col items-center justify-center gap-2 text-slate-600"
                >
                  <Loader2 class="w-7 h-7 animate-spin text-rose-500" />
                  <span class="text-xs font-medium">正在渲染高清推荐卡...</span>
                </div>

                <div
                  v-else-if="renderError"
                  class="p-6 text-center space-y-3"
                >
                  <p class="text-xs text-rose-600">{{ renderError }}</p>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-medium hover:bg-rose-100"
                    @click="scheduleRender(0)"
                  >
                    <RefreshCw class="w-3.5 h-3.5" /> 重试生成
                  </button>
                </div>
              </div>

              <p class="text-[11px] text-slate-500 mt-2.5 text-center">
                微信/手机端可直接长按上方海报保存图片，发送好友或朋友圈
              </p>
            </div>

            <!-- Action Bar -->
            <div class="w-full max-w-[360px] flex items-center gap-2.5">
              <button
                type="button"
                class="px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition min-h-[46px]"
                @click="emit('close')"
              >
                关闭
              </button>
              <button
                type="button"
                :disabled="!posterDataUrl || rendering"
                class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition min-h-[46px]"
                @click="handleDownload"
              >
                <Download class="w-4 h-4" />
                下载高清推荐卡 (PNG)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
