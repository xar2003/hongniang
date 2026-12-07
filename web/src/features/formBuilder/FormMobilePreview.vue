<script setup lang="ts">
import { Camera, Heart, ShieldCheck, Smartphone } from 'lucide-vue-next';
import {
  parseOptionsText,
  type EditableExtraField,
  type FormBasicState,
  type FormMetaState,
} from './formBuilderTypes';

defineProps<{
  meta: FormMetaState;
  formState: FormBasicState;
  extraFields: EditableExtraField[];
}>();
</script>

<template>
  <div class="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-3.5 max-w-[390px] mx-auto">
    <div class="flex items-center justify-between px-2 pb-2.5">
      <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
        <Smartphone class="w-4 h-4 text-rose-500" />
        客户扫码实时效果预览
      </span>
      <span class="text-[11px] text-slate-400">H5 手机端视图</span>
    </div>

    <!-- Simulated Phone Viewport -->
    <div class="rounded-2xl overflow-hidden border border-slate-200 bg-[#faf8f7] max-h-[640px] overflow-y-auto">
      <!-- Preview Header -->
      <div
        class="px-4 pt-5 pb-7 text-white space-y-2"
        :style="{ background: `linear-gradient(135deg, ${formState.themeColor}, ${formState.themeColor}d9)` }"
      >
        <div class="flex items-center justify-between gap-1 text-[10px]">
          <span class="inline-flex items-center gap-1 bg-white/20 px-2.5 py-0.5 rounded-full">
            <Heart class="w-3 h-3 fill-current" /> {{ meta.orgName }}
          </span>
          <span class="bg-black/15 px-2.5 py-0.5 rounded-full">
            专属红娘：{{ meta.displayName }}
          </span>
        </div>
        <h3 class="text-lg font-bold leading-snug">
          {{ formState.title || '缘分登记表' }}
        </h3>
        <p v-if="formState.subtitle" class="text-xs text-white/90 leading-relaxed">
          {{ formState.subtitle }}
        </p>
        <p
          v-if="formState.intro"
          class="text-[11px] text-white/90 bg-white/15 rounded-lg px-2.5 py-1.5 leading-relaxed"
        >
          {{ formState.intro }}
        </p>
      </div>

      <!-- Preview Body -->
      <div class="px-3 -mt-3 pb-4 space-y-3">
        <div class="bg-white rounded-xl p-2.5 border border-slate-100 flex items-center gap-1.5 text-[10px] text-slate-500">
          <ShieldCheck class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>资料加密存储，仅专属红娘可见</span>
        </div>

        <!-- Core Fields Compact Card -->
        <div class="bg-white rounded-xl p-3.5 border border-slate-100 space-y-2.5">
          <div class="flex items-center justify-between text-xs font-semibold text-slate-800">
            <span>系统锁定基础资料</span>
            <span class="text-[10px] font-normal text-slate-400">自动包含</span>
          </div>
          <div class="space-y-2 text-[11px] text-slate-400">
            <div class="rounded-lg border border-slate-200 px-2.5 py-2">真实姓名 *</div>
            <div class="grid grid-cols-2 gap-2">
              <div class="rounded-lg border border-slate-200 px-2.5 py-2 text-center">♂ 男士</div>
              <div class="rounded-lg border border-slate-200 px-2.5 py-2 text-center">♀ 女士</div>
            </div>
            <div class="rounded-lg border border-slate-200 px-2.5 py-2">11 位手机号 *</div>
            <div class="rounded-lg border border-slate-200 px-2.5 py-2">
              身份证号（选填 · 国标粗判）
            </div>
            <div class="rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] text-slate-500">
              + 出生年份、婚姻状况、身高体重、学历职业、年收入、城市、择偶期望
            </div>
            <div class="rounded-lg border border-dashed border-slate-200 px-2.5 py-2 flex items-center gap-1.5 text-slate-500">
              <Camera class="w-3.5 h-3.5" /> 个人生活照上传（最多 5 张）
            </div>
          </div>
        </div>

        <!-- Live Extra Fields Preview -->
        <div
          v-if="extraFields.length"
          class="bg-white rounded-xl p-3.5 border border-slate-100 space-y-3"
        >
          <p class="text-xs font-semibold text-slate-800">红娘补充问题</p>
          <div v-for="(field, i) in extraFields" :key="field.id" class="space-y-1">
            <p class="text-[11px] font-medium text-slate-700">
              {{ field.label || `未命名问题 ${i + 1}` }}
              <span v-if="field.required" class="text-rose-500">*</span>
            </p>
            <div
              v-if="field.type === 'text'"
              class="rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] text-slate-400"
            >
              {{ field.placeholder || '单行输入...' }}
            </div>
            <div
              v-else-if="field.type === 'textarea'"
              class="rounded-lg border border-slate-200 px-2.5 py-3 text-[11px] text-slate-400"
            >
              {{ field.placeholder || '多行文字说明...' }}
            </div>
            <div v-else class="flex flex-wrap gap-1.5">
              <span
                v-for="opt in parseOptionsText(field.optionsText).slice(0, 6)"
                :key="opt"
                class="px-2 py-1 rounded-lg border border-slate-200 text-[10px] text-slate-600 bg-slate-50/50"
              >
                {{ opt }}
              </span>
              <span
                v-if="!parseOptionsText(field.optionsText).length"
                class="text-[10px] text-amber-600"
              >
                待配置选项...
              </span>
            </div>
          </div>
        </div>

        <!-- Preview Submit Button -->
        <div
          class="rounded-xl py-2.5 text-center text-xs font-semibold text-white shadow-2xs"
          :style="{ backgroundColor: formState.themeColor }"
        >
          提交我的缘分资料
        </div>

        <p v-if="formState.contactWechat" class="text-center text-[10px] text-slate-400">
          提交后展示红娘微信：{{ formState.contactWechat }}
        </p>
      </div>
    </div>
  </div>
</template>
