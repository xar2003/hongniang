<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Compass, Check, AlertCircle, Loader2, X } from 'lucide-vue-next';
import {
  MARRIAGE_VALUES_QUESTIONS,
  type ClientSelfProfile,
  type ValuesAnswersMap,
  type ValuesQuestionKey,
} from '@/types';
import { clientPut } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

const props = defineProps<{
  open: boolean;
  profile: ClientSelfProfile;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', message: string): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const answers = ref<ValuesAnswersMap>({});
const saving = ref(false);
const errorMsg = ref('');

const answeredCount = computed(() => {
  let count = 0;
  for (const q of MARRIAGE_VALUES_QUESTIONS) {
    if (answers.value[q.key]?.trim()) count += 1;
  }
  return count;
});

const progressPercent = computed(() =>
  Math.round((answeredCount.value / MARRIAGE_VALUES_QUESTIONS.length) * 100)
);

function hydrate(p: ClientSelfProfile) {
  const next: ValuesAnswersMap = {};
  const raw = p.soulProfile?.valuesAnswers;
  if (raw) {
    for (const q of MARRIAGE_VALUES_QUESTIONS) {
      const val = raw[q.key];
      if (typeof val === 'string' && val.trim()) {
        next[q.key] = val.trim();
      }
    }
  }
  answers.value = next;
  errorMsg.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) hydrate(props.profile);
  }
);

function handleClose() {
  if (saving.value) return;
  emit('close');
}

function toggleOption(key: ValuesQuestionKey, opt: string) {
  const next = { ...answers.value };
  if (next[key] === opt) {
    delete next[key];
  } else {
    next[key] = opt;
  }
  answers.value = next;
}

async function handleSave() {
  if (saving.value) return;
  errorMsg.value = '';
  saving.value = true;
  try {
    const res = await clientPut<{ ok: true; profile: ClientSelfProfile }>(
      '/api/client/me/soul',
      {
        soulProfile: {
          mbti: props.profile.soulProfile?.mbti || '',
          lifestyle: Array.isArray(props.profile.soulProfile?.lifestyle)
            ? [...props.profile.soulProfile.lifestyle]
            : [],
          hobbies: Array.isArray(props.profile.soulProfile?.hobbies)
            ? [...props.profile.soulProfile.hobbies]
            : [],
          lovePace: props.profile.soulProfile?.lovePace || '',
          bio: props.profile.soulProfile?.bio || '',
          valuesAnswers: { ...answers.value },
        },
      }
    );
    clientAuth.profile = res.profile;
    emit('saved', `婚恋三观核心问答已保存（已答 ${answeredCount.value} / 6 题），查看嘉宾时可实时对碰默契！`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    errorMsg.value = err instanceof ApiError ? err.message : '保存失败，请稍后重试';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="handleClose"
      >
        <div class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-[#fdf8ee]/70" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-300/80" />
          </div>

          <!-- Header with Progress -->
          <div class="px-5 py-3.5 border-b border-stone-100 bg-gradient-to-r from-[#fdf8ee]/80 to-white space-y-2.5 shrink-0">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
                <Compass class="w-4 h-4 text-[#c41010]" />
                <span>婚恋三观核心 6 题</span>
              </h3>
              <button
                type="button"
                aria-label="关闭弹窗"
                class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[38px] min-h-[38px] flex items-center justify-center"
                @click="handleClose"
              >
                <X class="w-5 h-5" />
              </button>
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs">
                <span class="text-stone-500">帮红娘与心仪对象快速确认三观同频度（选填）</span>
                <span class="font-bold text-[#c41010] tabular-nums">
                  已选 {{ answeredCount }} / {{ MARRIAGE_VALUES_QUESTIONS.length }}
                </span>
              </div>
              <div class="h-1.5 w-full rounded-full bg-stone-100 overflow-hidden">
                <div
                  class="h-full rounded-full bg-gradient-to-r from-[#c8923b] to-[#c41010] transition-all duration-300"
                  :style="{ width: `${progressPercent}%` }"
                />
              </div>
            </div>
          </div>

          <!-- Questions Body -->
          <div class="flex-1 overflow-y-auto p-5 space-y-3.5">
            <div
              v-for="(q, idx) in MARRIAGE_VALUES_QUESTIONS"
              :key="q.key"
              class="rounded-2xl bg-[#fbf8f5] border border-stone-200/75 p-3.5 space-y-2.5"
            >
              <div class="text-xs sm:text-sm font-bold text-stone-900">
                {{ idx + 1 }}. {{ q.label }}
              </div>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="opt in q.options"
                  :key="opt"
                  type="button"
                  class="min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium transition inline-flex items-center gap-1.5 text-left"
                  :class="
                    answers[q.key] === opt
                      ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010] font-semibold shadow-xs'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  "
                  @click="toggleOption(q.key, opt)"
                >
                  <Check v-if="answers[q.key] === opt" class="w-3.5 h-3.5 shrink-0" />
                  <span>{{ opt }}</span>
                </button>
              </div>
            </div>

            <div
              v-if="errorMsg"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ errorMsg }}</span>
            </div>
          </div>

          <!-- Sticky Footer -->
          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              :disabled="saving"
              class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="button"
              :disabled="saving"
              class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition"
              @click="handleSave"
            >
              <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
              <span>{{ saving ? '正在保存...' : '一键保存三观答案' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
