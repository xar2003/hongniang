<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import {
  CheckCircle2,
  Sparkles,
  Check,
  Copy,
  ArrowRight,
  ShieldCheck,
} from 'lucide-vue-next';
import type { PublicFormResponse, PublicSubmitResponse } from '@/types';

const props = defineProps<{
  receipt: PublicSubmitResponse;
  formMeta: PublicFormResponse;
  themeColor: string;
}>();

const wechatCopied = ref(false);
const guestCodeCopied = ref(false);

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyWechat() {
  if (!props.receipt.contactWechat) return;
  if (await copyText(props.receipt.contactWechat)) {
    wechatCopied.value = true;
    setTimeout(() => {
      wechatCopied.value = false;
    }, 2500);
  }
}

async function handleCopyGuestCode() {
  if (!props.receipt.guestCode) return;
  if (await copyText(props.receipt.guestCode)) {
    guestCodeCopied.value = true;
    setTimeout(() => {
      guestCodeCopied.value = false;
    }, 2500);
  }
}
</script>

<template>
  <div class="max-w-lg mx-auto px-4 pt-10">
    <div class="bg-white rounded-2xl shadow-xs border border-stone-200/70 overflow-hidden">
      <div
        class="px-6 py-9 text-center text-white relative overflow-hidden"
        :style="{ background: `linear-gradient(135deg, ${themeColor}, ${themeColor}dd)` }"
      >
        <div class="w-16 h-16 rounded-full bg-white/20 backdrop-blur-xs flex items-center justify-center mx-auto mb-4">
          <CheckCircle2 class="w-9 h-9 text-white" />
        </div>
        <h1 class="text-2xl font-bold tracking-tight">资料提交成功</h1>
        <p class="text-sm text-white/90 mt-2">
          {{ receipt.message || '您的资料已加密收录，红娘将尽快与您一对一联系' }}
        </p>
      </div>

      <div class="p-6 space-y-5">
        <!-- Prominent Guest Code Card -->
        <div
          v-if="receipt.guestCode"
          class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-white to-[#fef2f2]/80 border-2 border-[#e8cc92] p-4 space-y-2.5"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <p class="text-xs font-semibold text-[#c41010] flex items-center gap-1">
                <Sparkles class="w-3.5 h-3.5 text-[#c8923b]" />
                您的唯一嘉宾编号
              </p>
              <p class="text-2xl font-mono font-extrabold tracking-wider text-stone-900 mt-0.5 select-all">
                {{ receipt.guestCode }}
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition active:scale-[0.98]"
              :class="
                guestCodeCopied
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-[#e8cc92] text-[#c41010] hover:bg-[#fdf8ee]'
              "
              @click="handleCopyGuestCode"
            >
              <Check v-if="guestCodeCopied" class="w-4 h-4" />
              <Copy v-else class="w-4 h-4" />
              {{ guestCodeCopied ? '已复制编号' : '复制编号' }}
            </button>
          </div>
          <p class="text-xs text-stone-500 leading-relaxed">
            {{
              receipt.clientToken
                ? '已为您自动登录交友圈！凭此编号或手机号均可随时回访登录。'
                : '请妥善保存此编号，方便与专属红娘沟通或后续登录交友圈。'
            }}
          </p>
        </div>

        <!-- Prominent Square CTA Button -->
        <RouterLink
          to="/"
          class="w-full min-h-[50px] px-5 py-3.5 rounded-2xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-base font-semibold shadow-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
        >
          <span>立即进入非诚勿扰交友圈逛逛</span>
          <ArrowRight class="w-4 h-4" />
        </RouterLink>

        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-4 space-y-2.5 text-sm">
          <div class="flex items-center justify-between">
            <span class="text-slate-500">登记序号</span>
            <span class="font-mono font-semibold text-slate-800">#{{ receipt.submissionId }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500">服务机构</span>
            <span class="font-medium text-slate-800">{{ formMeta.orgName }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-slate-500">专属对接红娘</span>
            <span class="font-semibold" :style="{ color: themeColor }">
              {{ receipt.matchmakerName || formMeta.matchmaker.displayName }}
            </span>
          </div>
        </div>

        <div
          v-if="receipt.contactWechat"
          class="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <p class="text-xs text-slate-500">添加专属红娘微信，加快为您牵线</p>
              <p class="text-lg font-bold text-slate-900 mt-0.5 select-all break-all">
                {{ receipt.contactWechat }}
              </p>
            </div>
            <button
              type="button"
              class="shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-medium transition active:scale-[0.98]"
              :style="{ backgroundColor: wechatCopied ? '#059669' : themeColor }"
              @click="handleCopyWechat"
            >
              <Check v-if="wechatCopied" class="w-4 h-4" />
              <Copy v-else class="w-4 h-4" />
              {{ wechatCopied ? '已复制' : '一键复制' }}
            </button>
          </div>
          <p class="text-xs text-slate-400">
            复制微信号后，前往微信「添加朋友」粘贴搜索即可备注您的姓名。
          </p>
        </div>

        <div class="flex items-start gap-2.5 text-xs text-slate-500 bg-slate-50 rounded-xl p-3.5 leading-relaxed">
          <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>
            您的手机号、身份证号及生活照均采用加密方式妥善保存，仅限专属红娘及机构审核用于婚恋匹配服务，不会对外公开展示。
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
