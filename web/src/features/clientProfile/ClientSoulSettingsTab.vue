<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  Sparkles,
  User,
  Mail,
  Check,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-vue-next';
import {
  MBTI_OPTIONS,
  LIFESTYLE_OPTIONS,
  HOBBY_OPTIONS,
  LOVE_PACE_OPTIONS,
  MARRIAGE_VALUES_QUESTIONS,
  type ClientSelfProfile,
  type ValuesAnswersMap,
  type ValuesQuestionKey,
} from '@/types';
import ClientBlockedListCard from './ClientBlockedListCard.vue';
import { clientPost, clientPut } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

const props = defineProps<{
  profile: ClientSelfProfile;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const soulForm = reactive({
  guestNickname: '',
  clientEmail: '',
  mbti: '',
  lifestyle: [] as string[],
  hobbies: [] as string[],
  lovePace: '',
  bio: '',
  valuesAnswers: {} as ValuesAnswersMap,
});
const soulSaving = ref(false);
const soulError = ref('');
const soulSuccess = ref('');

const pwdForm = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
});
const showOldPwd = ref(false);
const showNewPwd = ref(false);
const pwdSaving = ref(false);
const pwdError = ref('');
const pwdSuccess = ref('');

function hydrateSoulForm(p: ClientSelfProfile) {
  soulForm.guestNickname = p.guestNickname || '';
  soulForm.clientEmail = p.clientEmail || '';
  soulForm.mbti = p.soulProfile?.mbti || '';
  soulForm.lifestyle = Array.isArray(p.soulProfile?.lifestyle) ? [...p.soulProfile.lifestyle] : [];
  soulForm.hobbies = Array.isArray(p.soulProfile?.hobbies) ? [...p.soulProfile.hobbies] : [];
  soulForm.lovePace = p.soulProfile?.lovePace || '';
  soulForm.bio = p.soulProfile?.bio || '';
  const nextValues: ValuesAnswersMap = {};
  const rawValues = p.soulProfile?.valuesAnswers;
  if (rawValues) {
    for (const q of MARRIAGE_VALUES_QUESTIONS) {
      const val = rawValues[q.key];
      if (typeof val === 'string' && val.trim()) {
        nextValues[q.key] = val.trim();
      }
    }
  }
  soulForm.valuesAnswers = nextValues;
}

function toggleValuesAnswer(key: ValuesQuestionKey, option: string) {
  if (soulForm.valuesAnswers[key] === option) {
    delete soulForm.valuesAnswers[key];
  } else {
    soulForm.valuesAnswers[key] = option;
  }
}

watch(
  () => props.profile,
  (p) => {
    hydrateSoulForm(p);
  },
  { immediate: true }
);

function toggleArrayItem(arr: string[], item: string, maxItems: number) {
  const idx = arr.indexOf(item);
  if (idx >= 0) {
    arr.splice(idx, 1);
  } else if (arr.length < maxItems) {
    arr.push(item);
  }
}

async function saveSoulProfile() {
  soulError.value = '';
  soulSuccess.value = '';

  const email = soulForm.clientEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    soulError.value = '请输入格式正确的备用邮箱地址';
    return;
  }

  soulSaving.value = true;
  try {
    const res = await clientPut<{ ok: true; profile: ClientSelfProfile }>(
      '/api/client/me/soul-profile',
      {
        guestNickname: soulForm.guestNickname.trim(),
        clientEmail: email,
        soulProfile: {
          mbti: soulForm.mbti,
          lifestyle: [...soulForm.lifestyle],
          hobbies: [...soulForm.hobbies],
          lovePace: soulForm.lovePace,
          bio: soulForm.bio.trim(),
          valuesAnswers: { ...soulForm.valuesAnswers },
        },
      }
    );
    clientAuth.profile = res.profile;
    hydrateSoulForm(res.profile);
    soulSuccess.value = '灵魂档案与个人设置已保存，广场契合度将实时生效！';
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    soulError.value = err instanceof ApiError ? err.message : '保存失败，请稍后重试';
  } finally {
    soulSaving.value = false;
  }
}

async function handleChangePassword() {
  pwdError.value = '';
  pwdSuccess.value = '';

  if (!pwdForm.oldPassword) {
    pwdError.value = '请输入当前登录密码';
    return;
  }
  if (pwdForm.newPassword.length < 6 || pwdForm.newPassword.length > 32) {
    pwdError.value = '新密码长度须为 6~32 位字符';
    return;
  }
  if (pwdForm.newPassword !== pwdForm.confirmPassword) {
    pwdError.value = '两次输入的新密码不一致，请核对';
    return;
  }

  pwdSaving.value = true;
  try {
    await clientPost<{ ok: true }>('/api/client/auth/change-password', {
      oldPassword: pwdForm.oldPassword,
      newPassword: pwdForm.newPassword,
    });
    pwdForm.oldPassword = '';
    pwdForm.newPassword = '';
    pwdForm.confirmPassword = '';
    pwdSuccess.value = '交友圈登录密码已修改成功！';
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    pwdError.value = err instanceof ApiError ? err.message : '修改密码失败，请核对当前密码';
  } finally {
    pwdSaving.value = false;
  }
}
</script>

<template>
  <div class="space-y-5">
    <form
      class="bg-white rounded-2xl border border-stone-200/70 shadow-xs p-5 sm:p-6 space-y-5"
      @submit.prevent="saveSoulProfile"
      novalidate
    >
      <div class="flex items-center justify-between gap-2 pb-3 border-b border-stone-100">
        <div>
          <h2 class="text-base sm:text-lg font-bold text-stone-900 flex items-center gap-2">
            <Sparkles class="w-5 h-5 text-[#c8923b]" />
            编辑我的灵魂档案
          </h2>
          <p class="text-xs text-stone-500 mt-0.5">
            完善个性标签与交友独白，让广场智能契合度更精准，也让有缘人更懂你
          </p>
        </div>
      </div>

      <!-- Nickname & Email -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">
            自定义昵称 <span class="text-xs font-normal text-stone-400">（选填，不超过 24 字）</span>
          </label>
          <div class="relative">
            <User class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="soulForm.guestNickname"
              type="text"
              maxlength="24"
              placeholder="如：95年·爱旅行的小林"
              class="w-full min-h-[46px] rounded-xl border border-stone-200 pl-10 pr-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
            />
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">
            备用邮箱 <span class="text-xs font-normal text-stone-400">（选填）</span>
          </label>
          <div class="relative">
            <Mail class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="soulForm.clientEmail"
              type="email"
              maxlength="80"
              placeholder="example@email.com"
              class="w-full min-h-[46px] rounded-xl border border-stone-200 pl-10 pr-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
            />
          </div>
        </div>
      </div>

      <!-- MBTI & Love Pace -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">MBTI 人格类型</label>
          <select
            v-model="soulForm.mbti"
            class="w-full min-h-[46px] rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          >
            <option value="">暂不填写</option>
            <option v-for="m in MBTI_OPTIONS" :key="m" :value="m">{{ m }}</option>
          </select>
        </div>

        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">婚恋节奏</label>
          <select
            v-model="soulForm.lovePace"
            class="w-full min-h-[46px] rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          >
            <option value="">暂不填写</option>
            <option v-for="pace in LOVE_PACE_OPTIONS" :key="pace" :value="pace">
              {{ pace }}
            </option>
          </select>
        </div>
      </div>

      <!-- Lifestyle Multi-select -->
      <div>
        <div class="flex items-center justify-between mb-2">
          <label class="text-sm font-medium text-stone-700">生活方式</label>
          <span class="text-xs text-stone-400">已选 {{ soulForm.lifestyle.length }} / 6</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="item in LIFESTYLE_OPTIONS"
            :key="item"
            type="button"
            class="min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs sm:text-sm font-medium transition inline-flex items-center gap-1"
            :class="
              soulForm.lifestyle.includes(item)
                ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
            "
            @click="toggleArrayItem(soulForm.lifestyle, item, 6)"
          >
            <Check v-if="soulForm.lifestyle.includes(item)" class="w-3.5 h-3.5" />
            <span>{{ item }}</span>
          </button>
        </div>
      </div>

      <!-- Hobbies Multi-select -->
      <div>
        <div class="flex items-center justify-between mb-2">
          <label class="text-sm font-medium text-stone-700">兴趣爱好</label>
          <span class="text-xs text-stone-400">已选 {{ soulForm.hobbies.length }} / 6</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="hobby in HOBBY_OPTIONS"
            :key="hobby"
            type="button"
            class="min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs sm:text-sm font-medium transition inline-flex items-center gap-1"
            :class="
              soulForm.hobbies.includes(hobby)
                ? 'border-[#c8923b] bg-[#fdf8ee] text-[#9a6b1f]'
                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
            "
            @click="toggleArrayItem(soulForm.hobbies, hobby, 6)"
          >
            <Check v-if="soulForm.hobbies.includes(hobby)" class="w-3.5 h-3.5" />
            <span>{{ hobby }}</span>
          </button>
        </div>
      </div>

      <!-- Bio -->
      <div>
        <label class="block text-sm font-medium text-stone-700 mb-1.5">关于我 / 交友独白</label>
        <textarea
          v-model="soulForm.bio"
          rows="4"
          maxlength="300"
          placeholder="聊聊你的性格特点、日常周末喜欢做什么，或对理想伴侣的小期待（请勿在独白中留微信号或手机号哦）"
          class="w-full rounded-xl border border-stone-200 px-3.5 py-3 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
        />
        <div class="text-right text-[11px] text-stone-400 mt-0.5">{{ soulForm.bio.length }} / 300</div>
      </div>

      <!-- Core 6 Marriage-Values Q&A -->
      <div class="rounded-2xl bg-gradient-to-br from-[#fdf8ee]/75 via-[#fbf8f5] to-[#fef2f2]/45 border border-[#e8cc92]/80 p-4 space-y-3.5">
        <div>
          <h3 class="text-sm font-bold text-[#7a5215]">
            ✨ 婚恋三观核心 6 题 <span class="text-xs font-normal text-[#9a6b1f]">（选填 · 帮红娘与心仪对象快速确认三观）</span>
          </h3>
          <p class="text-[11px] text-stone-500 mt-0.5">
            点击对应选项即可选择，再次点击可取消；填写后在查看嘉宾详情时将自动生成三观默契对碰！
          </p>
        </div>

        <div class="space-y-3">
          <div
            v-for="(q, qIdx) in MARRIAGE_VALUES_QUESTIONS"
            :key="q.key"
            class="rounded-xl bg-white/95 border border-stone-200/75 p-3 space-y-2"
          >
            <div class="text-xs font-bold text-stone-800">
              {{ qIdx + 1 }}. {{ q.label }}
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="opt in q.options"
                :key="opt"
                type="button"
                class="min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition inline-flex items-center gap-1 text-left"
                :class="
                  soulForm.valuesAnswers[q.key] === opt
                    ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010] font-semibold shadow-[0_1px_2px_rgba(196,16,16,0.08)]'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                "
                @click="toggleValuesAnswer(q.key, opt)"
              >
                <Check v-if="soulForm.valuesAnswers[q.key] === opt" class="w-3.5 h-3.5 shrink-0" />
                <span>{{ opt }}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        v-if="soulError"
        class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
      >
        <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
        <span>{{ soulError }}</span>
      </div>

      <div
        v-if="soulSuccess"
        class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm text-emerald-700 flex items-start gap-2"
      >
        <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5" />
        <span>{{ soulSuccess }}</span>
      </div>

      <button
        type="submit"
        :disabled="soulSaving"
        class="w-full sm:w-auto px-7 min-h-[48px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold shadow-xs inline-flex items-center justify-center gap-2 transition active:scale-[0.99]"
      >
        <Loader2 v-if="soulSaving" class="w-4 h-4 animate-spin" />
        <span>{{ soulSaving ? '正在保存...' : '保存灵魂档案' }}</span>
      </button>
    </form>

    <!-- Change Password Card -->
    <form
      class="bg-white rounded-2xl border border-stone-200/70 shadow-xs p-5 sm:p-6 space-y-4"
      @submit.prevent="handleChangePassword"
      novalidate
    >
      <div class="pb-2 border-b border-stone-100">
        <h2 class="text-base font-bold text-stone-900 flex items-center gap-2">
          <Lock class="w-4 h-4 text-[#c41010]" />
          修改交友圈登录密码
        </h2>
        <p class="text-xs text-stone-500 mt-0.5">
          如忘记当前密码，请联系您的专属红娘（{{ profile.ownerMatchmakerName }}）在后台一键重置
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">当前密码</label>
          <div class="relative">
            <input
              v-model="pwdForm.oldPassword"
              :type="showOldPwd ? 'text' : 'password'"
              autocomplete="current-password"
              placeholder="请输入当前密码"
              class="w-full min-h-[46px] rounded-xl border border-stone-200 pl-3.5 pr-10 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
            />
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-600"
              :aria-label="showOldPwd ? '隐藏密码' : '显示密码'"
              @click="showOldPwd = !showOldPwd"
            >
              <EyeOff v-if="showOldPwd" class="w-4 h-4" />
              <Eye v-else class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">新密码 (6~32位)</label>
          <div class="relative">
            <input
              v-model="pwdForm.newPassword"
              :type="showNewPwd ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="设置 6~32 位新密码"
              class="w-full min-h-[46px] rounded-xl border border-stone-200 pl-3.5 pr-10 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
            />
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-600"
              :aria-label="showNewPwd ? '隐藏新密码' : '显示新密码'"
              @click="showNewPwd = !showNewPwd"
            >
              <EyeOff v-if="showNewPwd" class="w-4 h-4" />
              <Eye v-else class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-stone-700 mb-1.5">确认新密码</label>
          <input
            v-model="pwdForm.confirmPassword"
            :type="showNewPwd ? 'text' : 'password'"
            autocomplete="new-password"
            placeholder="再次输入新密码"
            class="w-full min-h-[46px] rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          />
        </div>
      </div>

      <div
        v-if="pwdError"
        class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
      >
        <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
        <span>{{ pwdError }}</span>
      </div>

      <div
        v-if="pwdSuccess"
        class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-sm text-emerald-700 flex items-start gap-2"
      >
        <CheckCircle2 class="w-4 h-4 shrink-0 mt-0.5" />
        <span>{{ pwdSuccess }}</span>
      </div>

      <button
        type="submit"
        :disabled="pwdSaving"
        class="w-full sm:w-auto px-6 min-h-[46px] rounded-xl border border-stone-800 bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
      >
        <Loader2 v-if="pwdSaving" class="w-4 h-4 animate-spin" />
        <span>{{ pwdSaving ? '正在修改...' : '确认修改密码' }}</span>
      </button>
    </form>

    <!-- Default-Collapsed Mutual Blocked List Accordion -->
    <ClientBlockedListCard />
  </div>
</template>
