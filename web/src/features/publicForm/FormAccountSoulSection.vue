<script setup lang="ts">
import { ref } from 'vue';
import {
  KeyRound,
  ChevronUp,
  ChevronDown,
  Lock,
  Eye,
  EyeOff,
  Mail,
  Check,
} from 'lucide-vue-next';
import { MBTI_OPTIONS, HOBBY_OPTIONS, LOVE_PACE_OPTIONS } from '@/types';
import type { PublicFormState } from './formTypes';

const props = defineProps<{
  form: PublicFormState;
}>();

const expanded = ref(true);
const showClientPassword = ref(false);

function toggleSoulHobby(hobby: string) {
  const idx = props.form.soulHobbies.indexOf(hobby);
  if (idx >= 0) {
    props.form.soulHobbies.splice(idx, 1);
  } else if (props.form.soulHobbies.length < 5) {
    props.form.soulHobbies.push(hobby);
  }
}
</script>

<template>
  <section class="bg-gradient-to-br from-[#fdf8ee]/75 via-white to-[#fef2f2]/65 rounded-2xl shadow-xs border border-[#e8cc92]/80 overflow-hidden">
    <button
      type="button"
      class="w-full px-5 py-4 flex items-start justify-between gap-3 text-left hover:bg-[#fdf8ee]/60 transition"
      @click="expanded = !expanded"
    >
      <div class="space-y-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <KeyRound class="w-4 h-4 text-[#c41010] shrink-0" />
          <h2 class="text-base font-bold text-stone-900">
            顺手开通『非诚勿扰交友圈』账号（选填）
          </h2>
        </div>
        <p class="text-xs text-stone-600 leading-relaxed">
          设一个 6 位登录密码，提交后立即解锁交友圈，可浏览更多红娘核验的优质单身嘉宾并一键申请牵线！
        </p>
      </div>
      <span class="shrink-0 mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#9a6b1f] bg-[#fdf8ee] border border-[#e8cc92] px-2.5 py-1 rounded-full">
        <span>{{ expanded ? '收起' : '展开' }}</span>
        <ChevronUp v-if="expanded" class="w-3.5 h-3.5" />
        <ChevronDown v-else class="w-3.5 h-3.5" />
      </span>
    </button>

    <div
      v-show="expanded"
      class="px-5 pb-5 pt-2 border-t border-[#e8cc92]/50 space-y-4"
    >
      <!-- Optional Login Password & Email -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1.5">
            交友圈登录密码 <span class="text-xs font-normal text-slate-400">（6~32位，选填）</span>
          </label>
          <div class="relative">
            <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="form.clientPassword"
              :type="showClientPassword ? 'text' : 'password'"
              maxlength="32"
              autocomplete="new-password"
              placeholder="设 6 位以上密码即刻解锁交友圈"
              class="w-full rounded-xl border border-slate-200 pl-10 pr-11 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
            />
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600"
              :aria-label="showClientPassword ? '隐藏密码' : '显示密码'"
              @click="showClientPassword = !showClientPassword"
            >
              <EyeOff v-if="showClientPassword" class="w-4 h-4" />
              <Eye v-else class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1.5">
            备用邮箱 <span class="text-xs font-normal text-slate-400">（选填）</span>
          </label>
          <div class="relative">
            <Mail class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="form.clientEmail"
              type="email"
              maxlength="80"
              placeholder="如：example@qq.com"
              class="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
            />
          </div>
        </div>
      </div>

      <!-- Quick Soul Profile Picker: MBTI & Love Pace -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1.5">
            MBTI 性格 <span class="text-xs font-normal text-slate-400">（选填）</span>
          </label>
          <select
            v-model="form.soulMbti"
            class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          >
            <option value="">暂不选择</option>
            <option v-for="m in MBTI_OPTIONS" :key="m" :value="m">{{ m }}</option>
          </select>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1.5">
            婚恋节奏 <span class="text-xs font-normal text-slate-400">（选填）</span>
          </label>
          <select
            v-model="form.soulLovePace"
            class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          >
            <option value="">暂不选择</option>
            <option v-for="pace in LOVE_PACE_OPTIONS" :key="pace" :value="pace">
              {{ pace }}
            </option>
          </select>
        </div>
      </div>

      <!-- Quick Soul Hobbies Picker (max 5) -->
      <div>
        <div class="flex items-center justify-between mb-2">
          <label class="text-sm font-medium text-slate-700">
            兴趣爱好标签 <span class="text-xs font-normal text-slate-400">（选填，最多选 5 个）</span>
          </label>
          <span class="text-xs font-medium text-[#c41010]">
            已选 {{ form.soulHobbies.length }} / 5
          </span>
        </div>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="hobby in HOBBY_OPTIONS"
            :key="hobby"
            type="button"
            class="inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs sm:text-sm font-medium transition min-h-[40px]"
            :class="
              form.soulHobbies.includes(hobby)
                ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
                : form.soulHobbies.length >= 5
                  ? 'border-stone-100 bg-stone-50 text-stone-400 cursor-not-allowed'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-[#fef2f2]/50'
            "
            :disabled="!form.soulHobbies.includes(hobby) && form.soulHobbies.length >= 5"
            @click="toggleSoulHobby(hobby)"
          >
            <Check v-if="form.soulHobbies.includes(hobby)" class="w-3.5 h-3.5" />
            <span>{{ hobby }}</span>
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
