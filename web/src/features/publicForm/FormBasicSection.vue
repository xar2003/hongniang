<script setup lang="ts">
import { computed } from 'vue';
import { User, CheckCircle2, AlertCircle } from 'lucide-vue-next';
import type { IdCardValidationResult } from '@/utils/idcard';
import type { PublicFormState } from './formTypes';

const props = defineProps<{
  form: PublicFormState;
  themeColor: string;
  phoneTouched: boolean;
  idCardResult: IdCardValidationResult | null;
}>();

const emit = defineEmits<{
  (e: 'touch-phone'): void;
}>();

const phoneStatus = computed<'empty' | 'valid' | 'invalid'>(() => {
  const trimmed = props.form.phone.trim();
  if (!trimmed) return 'empty';
  return /^1[3-9]\d{9}$/.test(trimmed) ? 'valid' : 'invalid';
});
</script>

<template>
  <section class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-5 space-y-4">
    <div class="flex items-center gap-2 pb-1 border-b border-slate-100">
      <User class="w-4 h-4" :style="{ color: themeColor }" />
      <h2 class="text-base font-semibold text-slate-900">基本联系信息</h2>
      <span class="text-xs text-slate-400 ml-auto">* 为必填项</span>
    </div>

    <!-- Full Name -->
    <div>
      <label class="block text-sm font-medium text-slate-700 mb-1.5">
        真实姓名 <span class="text-rose-500">*</span>
      </label>
      <input
        v-model="form.fullName"
        type="text"
        maxlength="30"
        required
        placeholder="请输入您的真实姓名（2~30字）"
        class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
      />
    </div>

    <!-- Gender Card Switcher -->
    <div>
      <label class="block text-sm font-medium text-slate-700 mb-1.5">
        性别 <span class="text-rose-500">*</span>
      </label>
      <div class="grid grid-cols-2 gap-3">
        <button
          type="button"
          class="flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition"
          :class="
            form.gender === 'male'
              ? 'border-sky-500 bg-sky-50 text-sky-700'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          "
          @click="form.gender = 'male'"
        >
          <span class="text-base">♂</span> 男士
        </button>
        <button
          type="button"
          class="flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition"
          :class="
            form.gender === 'female'
              ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          "
          @click="form.gender = 'female'"
        >
          <span class="text-base">♀</span> 女士
        </button>
      </div>
    </div>

    <!-- Phone -->
    <div>
      <label class="block text-sm font-medium text-slate-700 mb-1.5">
        手机号 <span class="text-rose-500">*</span>
      </label>
      <input
        v-model="form.phone"
        type="tel"
        inputmode="numeric"
        maxlength="11"
        required
        placeholder="请输入 11 位大陆手机号"
        class="w-full rounded-xl border px-3.5 py-3 text-base sm:text-sm bg-white transition"
        :class="
          phoneStatus === 'valid'
            ? 'border-emerald-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'
            : phoneTouched && phoneStatus === 'invalid'
              ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100'
              : 'border-slate-200 focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10'
        "
        @blur="emit('touch-phone')"
      />
      <p
        v-if="phoneStatus === 'valid'"
        class="mt-1.5 text-xs text-emerald-600 flex items-center gap-1"
      >
        <CheckCircle2 class="w-3.5 h-3.5" /> 手机号格式正确
      </p>
      <p
        v-else-if="(phoneTouched || form.phone.length >= 11) && phoneStatus === 'invalid'"
        class="mt-1.5 text-xs text-rose-600 flex items-center gap-1"
      >
        <AlertCircle class="w-3.5 h-3.5" /> 请输入以 1 开头、共 11 位的有效大陆手机号
      </p>
    </div>

    <!-- WeChat -->
    <div>
      <label class="block text-sm font-medium text-slate-700 mb-1.5">
        微信号 <span class="text-xs font-normal text-slate-400">（选填，便于红娘快速沟通）</span>
      </label>
      <input
        v-model="form.wechat"
        type="text"
        maxlength="40"
        placeholder="请输入您的微信号"
        class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
      />
    </div>

    <!-- Optional ID Card with Real-time GB 11643-1999 Validation -->
    <div>
      <label class="block text-sm font-medium text-slate-700 mb-1.5">
        身份证号 <span class="text-xs font-normal text-slate-400">（选填 · 仅用于真实性核验并加密脱敏）</span>
      </label>
      <input
        v-model="form.idCard"
        type="text"
        maxlength="18"
        placeholder="选填 18 位身份证号，填写后自动识别年份与性别"
        class="w-full rounded-xl border px-3.5 py-3 text-base sm:text-sm font-mono uppercase bg-white transition"
        :class="
          idCardResult
            ? idCardResult.valid
              ? 'border-emerald-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'
              : 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100'
            : 'border-slate-200 focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10'
        "
      />
      <div
        v-if="idCardResult?.valid"
        class="mt-2 rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2 text-xs text-emerald-700 flex items-center gap-1.5"
      >
        <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-600" />
        <span>
          格式粗判通过 · 自动识别：{{ idCardResult.birthYear }}年 /
          {{ idCardResult.gender === 'male' ? '男' : '女' }} /
          {{ idCardResult.region }}
        </span>
      </div>
      <div
        v-else-if="idCardResult && !idCardResult.valid"
        class="mt-2 rounded-xl bg-rose-50 border border-rose-200/80 px-3 py-2 text-xs text-rose-600 flex items-center gap-1.5"
      >
        <AlertCircle class="w-4 h-4 shrink-0" />
        <span>{{ idCardResult.error }}</span>
      </div>
    </div>
  </section>
</template>
