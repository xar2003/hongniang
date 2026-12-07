<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  Sparkles,
  Save,
  Loader2,
  Check,
  AlertCircle,
  Play,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
} from 'lucide-vue-next';
import type {
  CelebrationConfig,
  CelebrationScrollMode,
  CelebrationSortMode,
  SuccessStoryItem,
} from '@/types';
import { apiPut, ApiError } from '@/api/client';

const props = defineProps<{
  savedConfig: CelebrationConfig;
  items: SuccessStoryItem[];
}>();

const emit = defineEmits<{
  saved: [config: CelebrationConfig];
  toast: [msg: string];
}>();

const LIMIT_PRESETS: Array<{ value: number; label: string }> = [
  { value: 5, label: '5 条' },
  { value: 10, label: '10 条 (默认)' },
  { value: 15, label: '15 条' },
  { value: 20, label: '20 条' },
  { value: 30, label: '30 条' },
];

const configForm = reactive<CelebrationConfig>({
  enabled: props.savedConfig.enabled,
  limit: props.savedConfig.limit,
  mode: props.savedConfig.mode,
  sortMode: props.savedConfig.sortMode,
});

const savingConfig = ref(false);
const configError = ref('');

// Step preview ticker state
const previewStepIdx = ref(0);
let previewStepTimer: ReturnType<typeof setInterval> | null = null;

watch(
  () => props.savedConfig,
  (cfg) => {
    configForm.enabled = cfg.enabled;
    configForm.limit = cfg.limit;
    configForm.mode = cfg.mode;
    configForm.sortMode = cfg.sortMode;
  },
  { deep: true }
);

const configDirty = computed(() => {
  return (
    configForm.enabled !== props.savedConfig.enabled ||
    Number(configForm.limit) !== props.savedConfig.limit ||
    configForm.mode !== props.savedConfig.mode ||
    configForm.sortMode !== props.savedConfig.sortMode
  );
});

const previewStories = computed<string[]>(() => {
  const visible = props.items.filter((it) => it.isVisible);
  const sorted = [...visible].sort((a, b) => {
    if (configForm.sortMode === 'auto_first') {
      const srcA = a.source === 'auto' ? 0 : 1;
      const srcB = b.source === 'auto' ? 0 : 1;
      if (srcA !== srcB) return srcA - srcB;
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    } else {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (a.sortOrder !== b.sortOrder) return b.sortOrder - a.sortOrder;
    }
    const dateCmp = String(b.celebratedDate || '').localeCompare(String(a.celebratedDate || ''));
    if (dateCmp !== 0) return dateCmp;
    return b.id - a.id;
  });

  const safeLimit = Math.min(50, Math.max(1, Math.floor(Number(configForm.limit) || 10)));
  const sliced = sorted.slice(0, safeLimit).map((it) => it.message);
  if (sliced.length > 0) return sliced;

  return [
    '恭喜 95年林女士 与 93年张先生 在专属红娘牵线下顺利牵手！',
    '喜报！同城嘉宾王女士与陈先生线下约见情投意合，甜蜜官宣！',
    '祝贺李女士与周先生通过红娘精准推荐，成功步入恋爱阶段！',
  ];
});

const currentPreviewMessage = computed(() => {
  const list = previewStories.value;
  if (!list.length) return '';
  return list[previewStepIdx.value % list.length] || list[0];
});

function restartPreviewStepTimer() {
  if (previewStepTimer) {
    clearInterval(previewStepTimer);
    previewStepTimer = null;
  }
  if (configForm.enabled && configForm.mode === 'step' && previewStories.value.length > 1) {
    previewStepTimer = setInterval(() => {
      previewStepIdx.value = (previewStepIdx.value + 1) % previewStories.value.length;
    }, 3200);
  }
}

function stepPreviewPrev() {
  const len = previewStories.value.length;
  if (len <= 1) return;
  previewStepIdx.value = (previewStepIdx.value - 1 + len) % len;
  restartPreviewStepTimer();
}

function stepPreviewNext() {
  const len = previewStories.value.length;
  if (len <= 1) return;
  previewStepIdx.value = (previewStepIdx.value + 1) % len;
  restartPreviewStepTimer();
}

watch(
  () => [configForm.enabled, configForm.mode, previewStories.value.length] as const,
  () => {
    previewStepIdx.value = 0;
    restartPreviewStepTimer();
  }
);

function selectLimitPreset(val: number) {
  configForm.limit = val;
  configError.value = '';
}

function setScrollMode(mode: CelebrationScrollMode) {
  configForm.mode = mode;
  configError.value = '';
}

function setSortMode(sortMode: CelebrationSortMode) {
  configForm.sortMode = sortMode;
  configError.value = '';
}

async function handleSaveConfig() {
  if (savingConfig.value) return;
  configError.value = '';

  const parsedLimit = Math.floor(Number(configForm.limit));
  if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
    configError.value = '展示条数上限须为 1 ~ 50 之间的整数';
    return;
  }
  configForm.limit = parsedLimit;

  savingConfig.value = true;
  try {
    const res = await apiPut<{ ok: true; config: CelebrationConfig }>(
      '/api/admin/celebrations/config',
      {
        enabled: configForm.enabled,
        limit: parsedLimit,
        mode: configForm.mode,
        sortMode: configForm.sortMode,
      }
    );
    emit('saved', res.config ? { ...res.config } : { ...configForm });
    emit('toast', '交友圈喜报展示规则已保存生效');
  } catch (err) {
    configError.value =
      err instanceof ApiError ? err.message : '保存展示规则失败，请稍后重试';
  } finally {
    savingConfig.value = false;
  }
}

onMounted(() => {
  restartPreviewStepTimer();
});

onBeforeUnmount(() => {
  if (previewStepTimer) clearInterval(previewStepTimer);
});
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <div
      class="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-amber-50/60 via-rose-50/40 to-white"
    >
      <div class="flex items-center gap-2">
        <SlidersHorizontal class="w-4 h-4 text-rose-600" />
        <h2 class="text-sm sm:text-base font-bold text-slate-900">交友圈喜报展示规则</h2>
        <span
          v-if="configDirty"
          class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold"
        >
          有未保存更改
        </span>
      </div>

      <button
        type="button"
        :disabled="savingConfig"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50"
        :class="
          configDirty
            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs'
            : 'bg-slate-900 hover:bg-slate-800 text-white'
        "
        @click="handleSaveConfig"
      >
        <Loader2 v-if="savingConfig" class="w-4 h-4 animate-spin" />
        <Save v-else class="w-4 h-4" />
        {{ savingConfig ? '保存中...' : '保存展示规则' }}
      </button>
    </div>

    <div class="p-5 space-y-5">
      <!-- Row 1: Enable Toggle & Limit Selector -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          class="lg:col-span-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 flex items-center justify-between gap-3"
        >
          <div class="space-y-0.5">
            <div class="text-sm font-bold text-slate-900">开启交友圈喜报展示</div>
            <p class="text-xs text-slate-500">
              关闭后，交友圈广场顶部将隐藏喜报滚动栏
            </p>
          </div>
          <button
            type="button"
            role="switch"
            :aria-checked="configForm.enabled"
            class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
            :class="configForm.enabled ? 'bg-rose-600' : 'bg-slate-300'"
            @click="configForm.enabled = !configForm.enabled"
          >
            <span
              class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200"
              :class="configForm.enabled ? 'translate-x-5' : 'translate-x-0'"
            />
          </button>
        </div>

        <div class="lg:col-span-8 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-sm font-bold text-slate-900">前台展示条数上限</span>
            <span class="text-xs text-slate-400">支持 1 ~ 50 条，默认显示最新前 10 条</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-for="preset in LIMIT_PRESETS"
              :key="preset.value"
              type="button"
              class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer min-h-[34px]"
              :class="
                Number(configForm.limit) === preset.value
                  ? 'bg-rose-600 border-rose-600 text-white shadow-2xs'
                  : 'bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
              "
              @click="selectLimitPreset(preset.value)"
            >
              {{ preset.label }}
            </button>

            <div class="inline-flex items-center gap-1.5 ml-auto sm:ml-2">
              <span class="text-xs text-slate-500">自定义</span>
              <input
                v-model.number="configForm.limit"
                type="number"
                min="1"
                max="50"
                class="w-20 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 text-center tabular-nums focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[34px]"
              />
              <span class="text-xs text-slate-500">条</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Row 2: Scroll Mode & Sort Priority -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="space-y-2">
          <label class="block text-xs font-bold text-slate-700">滚动播放方式</label>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              class="text-left rounded-xl border p-3.5 transition cursor-pointer space-y-1"
              :class="
                configForm.mode === 'continuous'
                  ? 'bg-rose-50/70 border-rose-500 ring-1 ring-rose-500/30'
                  : 'bg-white border-slate-200 hover:border-rose-300'
              "
              @click="setScrollMode('continuous')"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-900">连续无缝滚动（跑马灯）</span>
                <span
                  class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
                  :class="
                    configForm.mode === 'continuous'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'border-slate-300'
                  "
                >
                  <Check v-if="configForm.mode === 'continuous'" class="w-2.5 h-2.5 stroke-[3]" />
                </span>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                横向平滑不间断滚动播报，喜庆氛围感强，悬停可暂停阅读。
              </p>
            </button>

            <button
              type="button"
              class="text-left rounded-xl border p-3.5 transition cursor-pointer space-y-1"
              :class="
                configForm.mode === 'step'
                  ? 'bg-rose-50/70 border-rose-500 ring-1 ring-rose-500/30'
                  : 'bg-white border-slate-200 hover:border-rose-300'
              "
              @click="setScrollMode('step')"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-900">非连续逐条切换（轮播）</span>
                <span
                  class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
                  :class="
                    configForm.mode === 'step'
                      ? 'bg-rose-600 border-rose-600 text-white'
                      : 'border-slate-300'
                  "
                >
                  <Check v-if="configForm.mode === 'step'" class="w-2.5 h-2.5 stroke-[3]" />
                </span>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                每次静止展示 1 条喜报并定时淡入切换，清晰易读不眼花。
              </p>
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <label class="block text-xs font-bold text-slate-700">展示排序优先级</label>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              class="text-left rounded-xl border p-3.5 transition cursor-pointer space-y-1"
              :class="
                configForm.sortMode === 'auto_first'
                  ? 'bg-amber-50/70 border-amber-500 ring-1 ring-amber-500/30'
                  : 'bg-white border-slate-200 hover:border-amber-300'
              "
              @click="setSortMode('auto_first')"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-900">自动牵手优先 + 线下补齐（推荐）</span>
                <span
                  class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
                  :class="
                    configForm.sortMode === 'auto_first'
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'border-slate-300'
                  "
                >
                  <Check v-if="configForm.sortMode === 'auto_first'" class="w-2.5 h-2.5 stroke-[3]" />
                </span>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                优先展示系统内红娘标记「牵线成功」自动生成的真实喜报，不足上限再以线下录入补齐。
              </p>
            </button>

            <button
              type="button"
              class="text-left rounded-xl border p-3.5 transition cursor-pointer space-y-1"
              :class="
                configForm.sortMode === 'pinned_first'
                  ? 'bg-amber-50/70 border-amber-500 ring-1 ring-amber-500/30'
                  : 'bg-white border-slate-200 hover:border-amber-300'
              "
              @click="setSortMode('pinned_first')"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-900">管理员置顶/排序优先</span>
                <span
                  class="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
                  :class="
                    configForm.sortMode === 'pinned_first'
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'border-slate-300'
                  "
                >
                  <Check v-if="configForm.sortMode === 'pinned_first'" class="w-2.5 h-2.5 stroke-[3]" />
                </span>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                按「置顶标志 &gt; 排序权重 &gt; 牵手日期」统一排布，便于总管理员完全掌控首屏顺序。
              </p>
            </button>
          </div>
        </div>
      </div>

      <!-- Config Error -->
      <div
        v-if="configError"
        class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2 font-medium"
      >
        <AlertCircle class="w-4 h-4 shrink-0 text-rose-600" />
        <span>{{ configError }}</span>
      </div>

      <!-- Live Mini Preview Bar -->
      <div class="space-y-2 pt-1">
        <div class="flex items-center justify-between gap-2 text-xs">
          <span class="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <Play class="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
            前台喜报条实时效果预览
          </span>
          <span class="text-[11px] text-slate-400">
            {{
              !configForm.enabled
                ? '已关闭'
                : configForm.mode === 'continuous'
                  ? `连续跑马灯 · 展示前 ${configForm.limit} 条`
                  : `非连续逐条轮播 · 展示前 ${configForm.limit} 条`
            }}
          </span>
        </div>

        <div
          v-if="!configForm.enabled"
          class="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-center text-xs text-slate-400"
        >
          当前已关闭喜报展示，交友圈广场将不渲染顶部喜报栏。
        </div>

        <div
          v-else-if="configForm.mode === 'continuous'"
          class="rounded-xl bg-gradient-to-r from-rose-50 via-amber-50/90 to-rose-50 border border-amber-200/80 px-3 py-2.5 flex items-center gap-3 overflow-hidden"
        >
          <span
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-rose-600 to-amber-500 text-white text-[11px] font-bold shrink-0 shadow-2xs"
          >
            <Sparkles class="w-3 h-3" />
            牵手喜报
          </span>
          <div class="relative flex-1 overflow-hidden">
            <div class="celebration-marquee-track flex items-center gap-8 whitespace-nowrap text-xs font-medium text-rose-900">
              <span
                v-for="(msg, i) in previewStories"
                :key="`a-${i}`"
                class="inline-flex items-center gap-1.5"
              >
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <span>{{ msg }}</span>
              </span>
              <span
                v-for="(msg, i) in previewStories"
                :key="`b-${i}`"
                class="inline-flex items-center gap-1.5"
                aria-hidden="true"
              >
                <span class="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                <span>{{ msg }}</span>
              </span>
            </div>
          </div>
        </div>

        <div
          v-else
          class="rounded-xl bg-gradient-to-r from-rose-50 via-amber-50/90 to-rose-50 border border-amber-200/80 px-3 py-2.5 flex items-center justify-between gap-3"
        >
          <div class="flex items-center gap-2.5 min-w-0 flex-1">
            <span
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-rose-600 to-amber-500 text-white text-[11px] font-bold shrink-0 shadow-2xs"
            >
              <Sparkles class="w-3 h-3" />
              牵手喜报
            </span>
            <p class="text-xs font-medium text-rose-900 truncate">
              {{ currentPreviewMessage }}
            </p>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <span class="text-[11px] font-semibold text-amber-700 tabular-nums mr-1">
              {{ (previewStepIdx % previewStories.length) + 1 }} / {{ previewStories.length }}
            </span>
            <button
              type="button"
              class="p-1 rounded-lg bg-white/80 hover:bg-white border border-amber-200 text-amber-800 transition cursor-pointer"
              title="上一条"
              @click="stepPreviewPrev"
            >
              <ChevronLeft class="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              class="p-1 rounded-lg bg-white/80 hover:bg-white border border-amber-200 text-amber-800 transition cursor-pointer"
              title="下一条"
              @click="stepPreviewNext"
            >
              <ChevronRight class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
@keyframes celebration-marquee {
  0% {
    transform: translateX(0);
  }
  100% {
    transform: translateX(-50%);
  }
}

.celebration-marquee-track {
  display: inline-flex;
  width: max-content;
  animation: celebration-marquee 24s linear infinite;
}

.celebration-marquee-track:hover {
  animation-play-state: paused;
}
</style>
