<script setup lang="ts">
import { FileText, Sparkles, Check } from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  INCOME_OPTIONS,
  type ExtraFieldDef,
} from '@/types';
import type { PublicFormState } from './formTypes';

const props = defineProps<{
  form: PublicFormState;
  extraFields: ExtraFieldDef[];
  extraValues: Record<string, string | string[]>;
  birthYearOptions: number[];
  currentYear: number;
  idCardAutoFilled: boolean;
  partnerExpectationPlaceholder: string;
  themeColor: string;
}>();

function toggleMultiselectOption(fieldId: string, option: string) {
  const current = Array.isArray(props.extraValues[fieldId])
    ? [...(props.extraValues[fieldId] as string[])]
    : [];
  const idx = current.indexOf(option);
  if (idx >= 0) {
    current.splice(idx, 1);
  } else {
    current.push(option);
  }
  props.extraValues[fieldId] = current;
}

function isMultiselectChecked(fieldId: string, option: string): boolean {
  const val = props.extraValues[fieldId];
  return Array.isArray(val) && val.includes(option);
}
</script>

<template>
  <!-- Section 2: Personal Profile Details -->
  <section class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-5 space-y-4">
    <div class="flex items-center gap-2 pb-1 border-b border-slate-100">
      <FileText class="w-4 h-4" :style="{ color: themeColor }" />
      <h2 class="text-base font-semibold text-slate-900">个人详细资料</h2>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <!-- Birth Year -->
      <div>
        <label class="flex items-center justify-between text-sm font-medium text-slate-700 mb-1.5">
          <span>出生年份</span>
          <span v-if="idCardAutoFilled" class="text-[11px] font-normal text-emerald-600">
            已由身份证回填
          </span>
        </label>
        <select
          v-model="form.birthYear"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        >
          <option value="">请选择出生年份</option>
          <option v-for="y in birthYearOptions" :key="y" :value="y">
            {{ y }} 年（{{ currentYear - y }} 岁）
          </option>
        </select>
      </div>

      <!-- Marital Status -->
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">婚姻状况</label>
        <select
          v-model="form.maritalStatus"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        >
          <option value="">请选择婚姻状况</option>
          <option v-for="opt in MARITAL_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>
    </div>

    <!-- Height & Weight -->
    <div class="grid grid-cols-2 gap-3">
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">身高 (cm)</label>
        <input
          v-model="form.heightCm"
          type="number"
          inputmode="numeric"
          min="120"
          max="230"
          placeholder="如 175"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        />
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">体重 (kg)</label>
        <input
          v-model="form.weightKg"
          type="number"
          inputmode="numeric"
          min="30"
          max="200"
          placeholder="如 65"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        />
      </div>
    </div>

    <!-- Education & Annual Income -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">最高学历</label>
        <select
          v-model="form.education"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        >
          <option value="">请选择学历</option>
          <option v-for="opt in EDUCATION_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">年收入范围</label>
        <select
          v-model="form.annualIncome"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        >
          <option value="">请选择年收入</option>
          <option v-for="opt in INCOME_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </div>
    </div>

    <!-- Occupation & City -->
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">从事职业</label>
        <input
          v-model="form.occupation"
          type="text"
          maxlength="40"
          placeholder="如：教师 / 互联网工程师 / 自主创业"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        />
      </div>
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">现居城市</label>
        <input
          v-model="form.city"
          type="text"
          maxlength="40"
          placeholder="如：上海市 / 杭州市"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        />
      </div>
    </div>

    <!-- Partner Expectation -->
    <div>
      <label class="block text-sm font-medium text-slate-700 mb-1.5">择偶期望</label>
      <textarea
        v-model="form.partnerExpectation"
        rows="3"
        maxlength="500"
        :placeholder="partnerExpectationPlaceholder"
        class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
      />
      <p class="text-right text-[11px] text-slate-400 mt-0.5">
        {{ form.partnerExpectation.length }} / 500
      </p>
    </div>
  </section>

  <!-- Slot for Photo Uploader to maintain exact original section order (Section 3 before Section 4) -->
  <slot name="photos" />

  <!-- Section 4: Dynamic Extra Questions -->
  <section
    v-if="extraFields.length"
    class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-5 space-y-4"
  >
    <div class="flex items-center gap-2 pb-1 border-b border-slate-100">
      <Sparkles class="w-4 h-4" :style="{ color: themeColor }" />
      <h2 class="text-base font-semibold text-slate-900">红娘补充问题</h2>
    </div>

    <div v-for="field in extraFields" :key="field.id" class="space-y-1.5">
      <label class="block text-sm font-medium text-slate-700">
        {{ field.label }}
        <span v-if="field.required" class="text-rose-500">*</span>
        <span v-if="field.type === 'multiselect'" class="text-xs font-normal text-slate-400 ml-1">
          （可多选）
        </span>
      </label>

      <!-- Text -->
      <input
        v-if="field.type === 'text'"
        v-model="extraValues[field.id]"
        type="text"
        maxlength="200"
        :placeholder="field.placeholder || '请填写'"
        class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
      />

      <!-- Textarea -->
      <textarea
        v-else-if="field.type === 'textarea'"
        v-model="extraValues[field.id]"
        rows="3"
        maxlength="500"
        :placeholder="field.placeholder || '请输入详细说明'"
        class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
      />

      <!-- Single Select -->
      <template v-else-if="field.type === 'select'">
        <div v-if="(field.options?.length || 0) <= 8" class="flex flex-wrap gap-2 pt-0.5">
          <button
            v-for="opt in field.options || []"
            :key="opt"
            type="button"
            class="px-3.5 py-2.5 rounded-xl border text-sm font-medium transition min-h-[44px]"
            :style="
              extraValues[field.id] === opt
                ? { borderColor: themeColor, backgroundColor: `${themeColor}14`, color: themeColor }
                : {}
            "
            :class="
              extraValues[field.id] === opt
                ? ''
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            "
            @click="extraValues[field.id] = extraValues[field.id] === opt ? '' : opt"
          >
            {{ opt }}
          </button>
        </div>
        <select
          v-else
          v-model="extraValues[field.id]"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
        >
          <option value="">请选择</option>
          <option v-for="opt in field.options || []" :key="opt" :value="opt">{{ opt }}</option>
        </select>
      </template>

      <!-- Multiselect Pills -->
      <div v-else-if="field.type === 'multiselect'" class="flex flex-wrap gap-2 pt-0.5">
        <button
          v-for="opt in field.options || []"
          :key="opt"
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium transition min-h-[44px]"
          :style="
            isMultiselectChecked(field.id, opt)
              ? { borderColor: themeColor, backgroundColor: `${themeColor}14`, color: themeColor }
              : {}
          "
          :class="
            isMultiselectChecked(field.id, opt)
              ? ''
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          "
          @click="toggleMultiselectOption(field.id, opt)"
        >
          <Check v-if="isMultiselectChecked(field.id, opt)" class="w-3.5 h-3.5" />
          <span>{{ opt }}</span>
        </button>
      </div>
    </div>
  </section>
</template>
