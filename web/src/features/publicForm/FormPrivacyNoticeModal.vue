<script setup lang="ts">
import { ShieldCheck, X } from 'lucide-vue-next';

defineProps<{
  open: boolean;
  orgName: string;
  privacyNotice?: string;
  themeColor: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'accept'): void;
}>();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="emit('close')"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-xl overflow-hidden">
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-slate-200" />
        </div>
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div class="flex items-center gap-2">
            <ShieldCheck class="w-5 h-5 text-emerald-600" />
            <h3 class="font-semibold text-slate-900 text-base">个人信息保护与隐私告知</h3>
          </div>
          <button
            type="button"
            aria-label="关闭隐私告知"
            class="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 min-w-[40px] min-h-[40px] flex items-center justify-center"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>
        <div class="flex-1 p-5 overflow-y-auto space-y-3.5 text-sm text-slate-600 leading-relaxed">
          <p>
            感谢您选择 <strong class="text-slate-900">{{ orgName }}</strong>。为向您提供精准、真实、安全的婚恋匹配服务，在您提交资料前请知悉以下隐私保护承诺：
          </p>
          <div class="space-y-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-4">
            <p><strong>1. 信息收集目的：</strong>您所填写的姓名、性别、联系方式、个人基本资料、选填身份证号及个人生活照，仅用于实名真实性核验及专属红娘为您牵线搭桥。</p>
            <p><strong>2. 敏感信息加密存储：</strong>系统对您的手机号与身份证号采用 AES-256 强加密与脱敏展示机制；个人生活照不对外网公开暴露，仅通过内部权限校验方可查看。</p>
            <p><strong>3. 严格限定访问范围：</strong>您的完整资料仅对为您服务的专属红娘及机构总管理员可见，未经您的明确同意，绝不向第三方无关机构出售或泄露。</p>
            <p><strong>4. 更正与删除权：</strong>您可随时联系您的专属红娘或机构客服申请更正资料或删除个人档案。</p>
          </div>
          <div
            v-if="privacyNotice"
            class="rounded-xl bg-[#fdf8ee] border border-[#e8cc92] p-4 text-xs text-stone-700 space-y-1"
          >
            <p class="font-semibold text-[#9a6b1f]">专属红娘补充说明：</p>
            <p class="whitespace-pre-wrap">{{ privacyNotice }}</p>
          </div>
        </div>
        <div class="px-5 py-3.5 border-t border-slate-100 bg-white pb-safe flex gap-3 shrink-0">
          <button
            type="button"
            class="flex-1 min-h-[46px] py-3 rounded-xl text-white text-sm font-semibold transition"
            :style="{ backgroundColor: themeColor }"
            @click="emit('accept')"
          >
            我已阅读并同意
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
