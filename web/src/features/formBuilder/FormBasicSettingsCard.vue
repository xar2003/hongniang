<script setup lang="ts">
import { Check, Lock, Palette } from 'lucide-vue-next';
import {
  LOCKED_CORE_FIELDS,
  THEME_SWATCHES,
  type FormBasicState,
} from './formBuilderTypes';

defineProps<{
  formState: FormBasicState;
}>();
</script>

<template>
  <div class="space-y-5">
    <!-- Part 1: Basic Copy & Theme Display -->
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
      <div class="flex items-center gap-2 pb-2 border-b border-slate-100">
        <Palette class="w-4 h-4 text-rose-600" />
        <h2 class="font-bold text-slate-900 text-base">一、基础文案与展示配置</h2>
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">
          表单主标题 <span class="text-rose-500">*</span>
        </label>
        <input
          v-model="formState.title"
          type="text"
          maxlength="40"
          placeholder="如：缘分登记表 / 高端单身实名档案"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
        />
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">副标题 / 欢迎语</label>
        <input
          v-model="formState.subtitle"
          type="text"
          maxlength="120"
          placeholder="如：资料加密保护，专属红娘一对一为您精准匹配"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
        />
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">红娘自我介绍</label>
        <textarea
          v-model="formState.intro"
          rows="3"
          maxlength="300"
          placeholder="介绍一下您的从业经验、擅长客群与服务特色，增强客户信任感（选填）"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
        />
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">
          展示微信号
          <span class="text-xs font-normal text-slate-400">
            （客户提交成功后展示，支持一键复制添加）
          </span>
        </label>
        <input
          v-model="formState.contactWechat"
          type="text"
          maxlength="50"
          placeholder="请输入您的工作微信号"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
        />
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-2">主题配色方案</label>
        <div class="flex flex-wrap gap-2.5">
          <button
            v-for="swatch in THEME_SWATCHES"
            :key="swatch.hex"
            type="button"
            class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition min-h-[44px]"
            :class="
              formState.themeColor === swatch.hex
                ? 'border-slate-900 bg-slate-50 text-slate-900 shadow-2xs'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            "
            @click="formState.themeColor = swatch.hex"
          >
            <span
              class="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
              :style="{ backgroundColor: swatch.hex }"
            >
              <Check v-if="formState.themeColor === swatch.hex" class="w-3 h-3" />
            </span>
            <span>{{ swatch.name }}</span>
          </button>
        </div>
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1.5">
          隐私补充说明
          <span class="text-xs font-normal text-slate-400">（选填，追加显示在隐私协议弹窗中）</span>
        </label>
        <textarea
          v-model="formState.privacyNotice"
          rows="2"
          maxlength="300"
          placeholder="例如：本工作室承诺绝不外泄您的照片与联系方式，线下约见前需经双方同意。"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
        />
      </div>
    </section>

    <!-- Part 2: Locked Core Fields Read-Only Preview -->
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-3.5">
      <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <Lock class="w-4 h-4 text-slate-500" />
          <h2 class="font-bold text-slate-900 text-base">二、系统锁定核心字段（只读预览）</h2>
        </div>
        <span class="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
          全公司统一规范
        </span>
      </div>

      <p class="text-xs text-slate-500 leading-relaxed">
        以下核心资料由公司统一锁定配置，确保提成归属查重、身份证国标粗判与基础档案规范。
        <strong class="text-slate-700">您无需重复创建这些基础题</strong>，直接在下方添加个性化附加题即可。
      </p>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div
          v-for="core in LOCKED_CORE_FIELDS"
          :key="core.name"
          class="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 flex items-center justify-between gap-1.5"
        >
          <span class="text-xs font-medium text-slate-700 truncate">{{ core.name }}</span>
          <span class="text-[10px] text-slate-400 shrink-0">{{ core.tag }}</span>
        </div>
      </div>
    </section>
  </div>
</template>
