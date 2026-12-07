<script setup lang="ts">
import { computed, watch } from 'vue';
import { X, ShieldCheck, AlertCircle, Calendar, Mail } from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  INCOME_OPTIONS,
  MARITAL_OPTIONS,
  HOUSING_OPTIONS,
  CAR_OPTIONS,
  type SubmissionItem,
} from '@/types';
import { validateIdCard, type IdCardValidationResult } from '@/utils/idcard';
import { buildSelectOptions, type EditFormState } from './profileEditTypes';

const props = defineProps<{
  form: EditFormState;
  submission: SubmissionItem;
  maxBirthYear: number;
}>();

const idCardValidation = computed<IdCardValidationResult | null>(() => {
  const trimmed = props.form.idCard.trim();
  if (!trimmed) return null;
  return validateIdCard(trimmed);
});

watch(idCardValidation, (res) => {
  if (res && res.valid) {
    if (res.birthDate) props.form.birthDate = res.birthDate;
    if (res.birthYear) props.form.birthYear = String(res.birthYear);
    if (res.gender) props.form.gender = res.gender;
  }
});

function handleBirthDateChange() {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(props.form.birthDate.trim());
  if (m) {
    const yr = Number(m[1]);
    if (yr >= 1940 && yr <= props.maxBirthYear) {
      props.form.birthYear = String(yr);
    }
  }
}

const phoneError = computed(() => {
  const trimmed = props.form.phone.trim();
  if (!trimmed) return '';
  if (!/^1[3-9]\d{9}$/.test(trimmed)) {
    return '请输入有效的11位中国大陆手机号';
  }
  return '';
});

const educationOptions = computed(() => buildSelectOptions(EDUCATION_OPTIONS, props.form.education));
const incomeOptions = computed(() => buildSelectOptions(INCOME_OPTIONS, props.form.annualIncome));
const maritalOptions = computed(() => buildSelectOptions(MARITAL_OPTIONS, props.form.maritalStatus));
const housingOptions = computed(() => buildSelectOptions(HOUSING_OPTIONS, props.form.housingStatus));
const carOptions = computed(() => buildSelectOptions(CAR_OPTIONS, props.form.carStatus));
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 space-y-4">
    <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
      <h4 class="text-sm font-bold text-slate-900">基础资料补录</h4>
      <span class="text-[11px] text-slate-400">带 * 为必填项</span>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">
          姓名 <span class="text-rose-500">*</span>
        </label>
        <input
          v-model="form.fullName"
          type="text"
          required
          minlength="2"
          maxlength="30"
          placeholder="请输入真实姓名"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">
          性别 <span class="text-rose-500">*</span>
        </label>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            class="py-2.5 rounded-xl border text-sm font-medium transition min-h-[42px]"
            :class="
              form.gender === 'male'
                ? 'bg-sky-50 border-sky-400 text-sky-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
            @click="form.gender = 'male'"
          >
            男
          </button>
          <button
            type="button"
            class="py-2.5 rounded-xl border text-sm font-medium transition min-h-[42px]"
            :class="
              form.gender === 'female'
                ? 'bg-rose-50 border-rose-400 text-rose-700'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            "
            @click="form.gender = 'female'"
          >
            女
          </button>
        </div>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">出生年份</label>
        <input
          v-model="form.birthYear"
          type="number"
          min="1940"
          :max="maxBirthYear"
          placeholder="如：1995"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">出生日期</label>
        <input
          v-model="form.birthDate"
          type="date"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
          @change="handleBirthDateChange"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">
          手机号
          <span class="text-[11px] font-normal text-slate-400 ml-1">
            (原：{{ submission.phoneMasked }})
          </span>
        </label>
        <input
          v-model="form.phone"
          type="tel"
          maxlength="11"
          placeholder="留空保持原手机号不变"
          class="w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-mono focus:ring-2 min-h-[42px]"
          :class="
            phoneError
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
              : 'border-slate-200 focus:border-rose-400 focus:ring-rose-100'
          "
        />
        <p v-if="phoneError" class="text-[11px] text-rose-600 mt-1">{{ phoneError }}</p>
        <p v-else class="text-[11px] text-slate-400 mt-1">
          留空保持原手机号不变；输入11位新号将覆盖
        </p>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">微信号</label>
        <input
          v-model="form.wechat"
          type="text"
          maxlength="64"
          placeholder="请输入客户微信号"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div class="sm:col-span-2">
        <label class="flex items-center gap-1 text-xs font-medium text-slate-600 mb-1">
          <Mail class="w-3.5 h-3.5 text-slate-400" />
          备用邮箱（选填）
        </label>
        <input
          v-model="form.clientEmail"
          type="email"
          maxlength="100"
          placeholder="选填，如：guest@example.com（仅内部联系与账号找回备用）"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div class="sm:col-span-2">
        <label class="block text-xs font-medium text-slate-600 mb-1">
          身份证号
          <span class="text-[11px] font-normal text-slate-400 ml-1">
            ({{ submission.idCardMasked ? `原：${submission.idCardMasked}` : '当前未填写' }})
          </span>
        </label>
        <input
          v-model="form.idCard"
          type="text"
          maxlength="18"
          placeholder="留空保持原值；输入18位新身份证号自动校验并回填出生年份与性别"
          class="w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-mono uppercase focus:ring-2 min-h-[42px]"
          :class="
            idCardValidation
              ? idCardValidation.valid
                ? 'border-emerald-400 focus:border-emerald-500 focus:ring-emerald-100'
                : 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
              : 'border-slate-200 focus:border-rose-400 focus:ring-rose-100'
          "
        />
        <div v-if="idCardValidation" class="mt-1.5">
          <p
            v-if="idCardValidation.valid"
            class="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1"
          >
            <ShieldCheck class="w-3.5 h-3.5 shrink-0" />
            国标校验通过 · {{ idCardValidation.region }} · {{ idCardValidation.birthDate }} ·
            {{ idCardValidation.gender === 'male' ? '男' : '女' }}（{{ idCardValidation.age }}岁，已自动回填）
          </p>
          <p v-else class="text-[11px] text-rose-600 flex items-center gap-1">
            <AlertCircle class="w-3.5 h-3.5 shrink-0" />
            {{ idCardValidation.error }}
          </p>
        </div>
        <p v-else class="text-[11px] text-slate-400 mt-1">
          留空保持原值；输入新18位号自动执行国标校验并回填年份性别
        </p>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">身高 (cm)</label>
        <input
          v-model="form.heightCm"
          type="number"
          min="120"
          max="230"
          placeholder="120 ~ 230"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">体重 (kg)</label>
        <input
          v-model="form.weightKg"
          type="number"
          min="30"
          max="200"
          placeholder="30 ~ 200"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">学历</label>
        <select
          v-model="form.education"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        >
          <option value="">请选择学历</option>
          <option v-for="opt in educationOptions" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">职业</label>
        <input
          v-model="form.occupation"
          type="text"
          maxlength="60"
          placeholder="如：互联网产品经理 / 公务员 / 教师"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">年收入</label>
        <select
          v-model="form.annualIncome"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        >
          <option value="">请选择年收入区间</option>
          <option v-for="opt in incomeOptions" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">婚姻状况</label>
        <select
          v-model="form.maritalStatus"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        >
          <option value="">请选择婚姻状况</option>
          <option v-for="opt in maritalOptions" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">现居城市</label>
        <input
          v-model="form.city"
          type="text"
          maxlength="40"
          placeholder="如：杭州 / 上海 / 成都"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        />
      </div>

      <div>
        <label class="flex items-center gap-1 text-xs font-medium text-slate-600 mb-1">
          <Calendar class="w-3.5 h-3.5 text-amber-500" />
          下次跟进提醒日期
        </label>
        <div class="flex items-center gap-1.5">
          <input
            v-model="form.nextFollowUpAt"
            type="date"
            class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
          />
          <button
            v-if="form.nextFollowUpAt"
            type="button"
            class="p-2.5 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition"
            title="清空提醒日期"
            @click="form.nextFollowUpAt = ''"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">房产状况</label>
        <select
          v-model="form.housingStatus"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        >
          <option value="">请选择房产状况</option>
          <option v-for="opt in housingOptions" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">购车状况</label>
        <select
          v-model="form.carStatus"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
        >
          <option value="">请选择购车状况</option>
          <option v-for="opt in carOptions" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>

      <div class="sm:col-span-2">
        <label class="block text-xs font-medium text-slate-600 mb-1">择偶期望</label>
        <textarea
          v-model="form.partnerExpectation"
          rows="3"
          maxlength="1000"
          placeholder="补充记录客户对另一半的年龄、身高、城市、性格、家庭观等期望..."
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
        />
      </div>
    </div>
  </section>
</template>
