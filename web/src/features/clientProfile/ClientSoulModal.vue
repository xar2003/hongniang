<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  Sparkles,
  User,
  Mail,
  Check,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-vue-next';
import {
  MBTI_OPTIONS,
  LIFESTYLE_OPTIONS,
  HOBBY_OPTIONS,
  LOVE_PACE_OPTIONS,
  type ClientSelfProfile,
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

const form = reactive({
  guestNickname: '',
  clientEmail: '',
  mbti: '',
  lifestyle: [] as string[],
  hobbies: [] as string[],
  lovePace: '',
  bio: '',
});

const saving = ref(false);
const errorMsg = ref('');

function hydrate(p: ClientSelfProfile) {
  form.guestNickname = p.guestNickname || '';
  form.clientEmail = p.clientEmail || '';
  form.mbti = p.soulProfile?.mbti || '';
  form.lifestyle = Array.isArray(p.soulProfile?.lifestyle) ? [...p.soulProfile.lifestyle] : [];
  form.hobbies = Array.isArray(p.soulProfile?.hobbies) ? [...p.soulProfile.hobbies] : [];
  form.lovePace = p.soulProfile?.lovePace || '';
  form.bio = p.soulProfile?.bio || '';
  errorMsg.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      hydrate(props.profile);
    }
  }
);

function handleClose() {
  if (saving.value) return;
  emit('close');
}

function toggleArrayItem(arr: string[], item: string, maxItems: number) {
  const idx = arr.indexOf(item);
  if (idx >= 0) {
    arr.splice(idx, 1);
  } else if (arr.length < maxItems) {
    arr.push(item);
  }
}

async function handleSave() {
  errorMsg.value = '';
  const email = form.clientEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errorMsg.value = '请输入格式正确的备用邮箱地址';
    return;
  }

  saving.value = true;
  try {
    const res = await clientPut<{ ok: true; profile: ClientSelfProfile }>(
      '/api/client/me/soul',
      {
        guestNickname: form.guestNickname.trim(),
        clientEmail: email,
        soulProfile: {
          mbti: form.mbti,
          lifestyle: [...form.lifestyle],
          hobbies: [...form.hobbies],
          lovePace: form.lovePace,
          bio: form.bio.trim(),
          valuesAnswers: props.profile.soulProfile?.valuesAnswers
            ? { ...props.profile.soulProfile.valuesAnswers }
            : undefined,
        },
      }
    );
    clientAuth.profile = res.profile;
    emit('saved', '灵魂档案与个人偏好已保存，广场契合度将实时生效！');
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
        <div class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-[#fdf8ee]/70" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-300/80" />
          </div>

          <!-- Header -->
          <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2 shrink-0 bg-gradient-to-r from-[#fdf8ee]/70 to-white">
            <div>
              <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
                <Sparkles class="w-4 h-4 text-[#c8923b]" />
                <span>编辑灵魂档案</span>
              </h3>
              <p class="text-xs text-stone-500 mt-0.5">
                完善个性标签与交友独白，让广场智能契合度更精准
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭弹窗"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[38px] min-h-[38px] flex items-center justify-center"
              @click="handleClose"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <!-- Form Body -->
          <form
            id="client-soul-modal-form"
            class="flex-1 overflow-y-auto p-5 space-y-5"
            @submit.prevent="handleSave"
            novalidate
          >
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label class="block text-xs font-semibold text-stone-700 mb-1.5">
                  自定义昵称 <span class="font-normal text-stone-400">（选填，≤24字）</span>
                </label>
                <div class="relative">
                  <User class="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    v-model="form.guestNickname"
                    type="text"
                    maxlength="24"
                    placeholder="如：95年·爱旅行的小林"
                    class="w-full min-h-[44px] rounded-xl border border-stone-200 pl-9 pr-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                  />
                </div>
              </div>

              <div>
                <label class="block text-xs font-semibold text-stone-700 mb-1.5">
                  备用邮箱 <span class="font-normal text-stone-400">（选填）</span>
                </label>
                <div class="relative">
                  <Mail class="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    v-model="form.clientEmail"
                    type="email"
                    maxlength="80"
                    placeholder="example@email.com"
                    class="w-full min-h-[44px] rounded-xl border border-stone-200 pl-9 pr-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                  />
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label class="block text-xs font-semibold text-stone-700 mb-1.5">MBTI 人格类型</label>
                <select
                  v-model="form.mbti"
                  class="w-full min-h-[44px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                >
                  <option value="">暂不填写</option>
                  <option v-for="m in MBTI_OPTIONS" :key="m" :value="m">{{ m }}</option>
                </select>
              </div>

              <div>
                <label class="block text-xs font-semibold text-stone-700 mb-1.5">婚恋节奏</label>
                <select
                  v-model="form.lovePace"
                  class="w-full min-h-[44px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                >
                  <option value="">暂不填写</option>
                  <option v-for="pace in LOVE_PACE_OPTIONS" :key="pace" :value="pace">
                    {{ pace }}
                  </option>
                </select>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-2">
                <label class="text-xs font-semibold text-stone-700">生活方式</label>
                <span class="text-xs text-stone-400">已选 {{ form.lifestyle.length }} / 6</span>
              </div>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="item in LIFESTYLE_OPTIONS"
                  :key="item"
                  type="button"
                  class="min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition inline-flex items-center gap-1"
                  :class="
                    form.lifestyle.includes(item)
                      ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  "
                  @click="toggleArrayItem(form.lifestyle, item, 6)"
                >
                  <Check v-if="form.lifestyle.includes(item)" class="w-3.5 h-3.5" />
                  <span>{{ item }}</span>
                </button>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-2">
                <label class="text-xs font-semibold text-stone-700">兴趣爱好</label>
                <span class="text-xs text-stone-400">已选 {{ form.hobbies.length }} / 6</span>
              </div>
              <div class="flex flex-wrap gap-2">
                <button
                  v-for="hobby in HOBBY_OPTIONS"
                  :key="hobby"
                  type="button"
                  class="min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition inline-flex items-center gap-1"
                  :class="
                    form.hobbies.includes(hobby)
                      ? 'border-[#c8923b] bg-[#fdf8ee] text-[#9a6b1f]'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  "
                  @click="toggleArrayItem(form.hobbies, hobby, 6)"
                >
                  <Check v-if="form.hobbies.includes(hobby)" class="w-3.5 h-3.5" />
                  <span>{{ hobby }}</span>
                </button>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label class="text-xs font-semibold text-stone-700">关于我 / 交友独白</label>
                <span class="text-[11px] font-mono text-stone-400">{{ form.bio.length }} / 300</span>
              </div>
              <textarea
                v-model="form.bio"
                rows="4"
                maxlength="300"
                placeholder="聊聊你的性格特点、日常周末喜欢做什么，或对理想伴侣的小期待（请勿留微信号或手机号）"
                class="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
              />
            </div>

            <div
              v-if="errorMsg"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ errorMsg }}</span>
            </div>
          </form>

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
              type="submit"
              form="client-soul-modal-form"
              :disabled="saving"
              class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition"
            >
              <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
              <span>{{ saving ? '正在保存...' : '保存灵魂档案' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
