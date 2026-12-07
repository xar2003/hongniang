<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { ShieldAlert, Save, X, Loader2 } from 'lucide-vue-next';
import { apiGet, apiPut, ApiError } from '@/api/client';
import type { SystemSettings } from '@/types';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'toast', message: string, tone?: 'success' | 'error'): void;
}>();

type SettingsApiResponse = SystemSettings | { ok?: boolean; settings: SystemSettings };

function unwrapSettings(res: SettingsApiResponse): SystemSettings {
  return 'settings' in res && res.settings ? res.settings : (res as SystemSettings);
}

const wordsText = ref('');
const loading = ref(false);
const saving = ref(false);
const errorMsg = ref('');

const parsedWordCount = computed(() => {
  const parts = wordsText.value
    .split(/[\n,，、;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return new Set(parts).size;
});

async function loadBannedWords() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<SettingsApiResponse>('/api/admin/settings');
    const settings = unwrapSettings(res);
    wordsText.value = String(settings.boardBannedWords ?? '');
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载违禁词库失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

async function saveBannedWords() {
  if (saving.value) return;
  saving.value = true;
  errorMsg.value = '';
  try {
    const res = await apiPut<SettingsApiResponse>('/api/admin/settings', {
      boardBannedWords: wordsText.value,
    });
    const settings = unwrapSettings(res);
    wordsText.value = String(settings.boardBannedWords ?? wordsText.value);
    emit('toast', `违禁词库已保存（当前生效 ${parsedWordCount.value} 个词条）`);
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : '保存违禁词库失败，请重试';
    errorMsg.value = msg;
    emit('toast', msg, 'error');
  } finally {
    saving.value = false;
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      void loadBannedWords();
    }
  },
  { immediate: true }
);
</script>

<template>
  <section
    v-if="open"
    class="rounded-2xl border border-[#F0D7A3] bg-linear-to-br from-[#FDF8EE]/90 via-white to-white shadow-2xs p-4 sm:p-5 space-y-3.5"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="flex items-start gap-2.5">
        <div class="w-8 h-8 rounded-xl bg-amber-100 text-[#9A6310] flex items-center justify-center shrink-0 mt-0.5">
          <ShieldAlert class="w-4.5 h-4.5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-sm sm:text-base font-bold text-slate-900">违禁词与敏感词风控</h2>
            <span class="px-2 py-0.5 rounded-full bg-amber-100/90 text-[#8A5A10] text-[11px] font-semibold tabular-nums">
              当前 {{ parsedWordCount }} 个拦截词
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            支持每行一个词，或使用中英文逗号分隔；嘉宾发帖及回复命中任一词条将被系统即时拦截（官方置顶话题与红娘答疑不受限制）。
          </p>
        </div>
      </div>

      <button
        type="button"
        class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0 cursor-pointer"
        title="收起面板"
        @click="emit('close')"
      >
        <X class="w-4 h-4" />
      </button>
    </div>

    <div v-if="loading" class="py-4 text-center text-xs text-slate-400">
      正在读取当前违禁词配置...
    </div>

    <template v-else>
      <textarea
        v-model="wordsText"
        rows="4"
        placeholder="例如：&#10;加微信&#10;杀猪盘&#10;刷单, 兼职, 博彩"
        class="w-full rounded-xl border border-amber-200/90 bg-white px-3.5 py-2.5 text-sm text-slate-800 font-mono leading-relaxed focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
      />

      <p v-if="errorMsg" class="text-xs text-rose-600 bg-rose-50 border border-rose-200/70 px-3 py-2 rounded-lg">
        {{ errorMsg }}
      </p>

      <div class="flex items-center justify-between gap-3 flex-wrap text-xs">
        <span class="text-slate-500">
          提示：保存后立即对前台所有新发留言与楼层回复生效，无需重启服务。
        </span>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-medium transition cursor-pointer"
            @click="emit('close')"
          >
            收起
          </button>
          <button
            type="button"
            :disabled="saving"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white font-semibold shadow-2xs transition cursor-pointer"
            @click="saveBannedWords"
          >
            <Loader2 v-if="saving" class="w-3.5 h-3.5 animate-spin" />
            <Save v-else class="w-3.5 h-3.5" />
            {{ saving ? '保存中...' : '保存违禁词库' }}
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
