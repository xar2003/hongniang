<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue';
import {
  KeyRound,
  ShieldCheck,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  Trash2,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { apiPost, ApiError } from '@/api/client';
import {
  CLIENT_LOGIN_URL,
  copyTextToClipboard,
  type ResetClientPasswordResponse,
} from './profileEditTypes';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
  detail: SubmissionItem;
}>();

const emit = defineEmits<{
  openDelete: [item: SubmissionItem];
  passwordReset: [updated: SubmissionItem];
  toast: [msg: string, tone?: 'success' | 'error'];
}>();

const expanded = ref(false);
const localHasPassword = ref(false);
const resetting = ref(false);
const resetError = ref('');
const resetResult = ref<{ guestCode: string; tempPassword: string } | null>(null);
const copied = ref(false);
let copyTimer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.detail.id,
  () => {
    expanded.value = false;
    localHasPassword.value = Boolean(props.detail.hasClientPassword);
    resetError.value = '';
    resetResult.value = null;
    copied.value = false;
  },
  { immediate: true }
);

watch(
  () => props.detail.hasClientPassword,
  (val) => {
    if (val) localHasPassword.value = true;
  }
);

async function handleResetPassword() {
  if (resetting.value) return;
  resetting.value = true;
  resetError.value = '';
  copied.value = false;

  try {
    const res = await apiPost<ResetClientPasswordResponse>(
      `/api/${props.mode}/submissions/${props.detail.id}/reset-client-password`,
      {}
    );
    resetResult.value = {
      guestCode: res.guestCode || props.detail.guestCode,
      tempPassword: res.tempPassword,
    };
    localHasPassword.value = true;
    emit('passwordReset', { ...props.detail, hasClientPassword: true });
    emit('toast', '交友圈临时密码已生成，请及时复制发给客户', 'success');
  } catch (err) {
    resetError.value =
      err instanceof ApiError ? err.message : '生成/重置交友圈密码失败，请重试';
  } finally {
    resetting.value = false;
  }
}

async function handleCopyCredentials() {
  if (!resetResult.value) return;
  const { guestCode, tempPassword } = resetResult.value;
  const text = [
    '您好！您的「非诚勿扰交友圈」专属登录凭证已开通/重置：',
    `登录地址：${CLIENT_LOGIN_URL}`,
    `登录账号：${guestCode}（或您登记的11位手机号）`,
    `临时密码：${tempPassword}`,
    '登录后可浏览实名精选嘉宾、发送心动与管理个人档案，建议首次登录后及时修改密码。',
  ].join('\n');

  const ok = await copyTextToClipboard(text);
  if (ok) {
    copied.value = true;
    emit('toast', '已复制登录凭证话术，可直接粘贴发给客户', 'success');
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 2200);
  } else {
    emit('toast', '复制失败，请手动选中复制', 'error');
  }
}

onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
    <button
      type="button"
      class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
      @click="expanded = !expanded"
    >
      <div class="flex items-center gap-2 min-w-0">
        <KeyRound class="w-4 h-4 text-slate-500 shrink-0" />
        <span class="text-xs sm:text-sm font-semibold text-slate-800 truncate">
          账号与安全管理（重置客户密码 / 清理删除）
        </span>
      </div>
      <ChevronUp v-if="expanded" class="w-4 h-4 text-slate-400 shrink-0" />
      <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
    </button>

    <div v-if="expanded" class="px-4 pb-4 pt-3 border-t border-slate-100 space-y-4">
      <!-- Reset Client Portal Password -->
      <div class="rounded-xl bg-amber-50/60 border border-amber-200/80 p-3.5 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="space-y-1">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-xs font-bold text-slate-900">客户交友圈登录密码</span>
              <span
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset"
                :class="
                  localHasPassword
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    : 'bg-amber-100/80 text-amber-800 ring-amber-600/25'
                "
              >
                <Check v-if="localHasPassword" class="w-3 h-3" />
                {{ localHasPassword ? '已开通密码' : '未设置密码' }}
              </span>
            </div>
            <p class="text-[11px] text-slate-500">
              客户忘密或首次开通时，一键生成临时密码发微信即可（账号为 {{ detail.guestCode }} 或手机号）
            </p>
          </div>
          <button
            type="button"
            :disabled="resetting"
            class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition shrink-0 min-h-[40px] cursor-pointer"
            @click="handleResetPassword"
          >
            <Loader2 v-if="resetting" class="w-3.5 h-3.5 animate-spin" />
            <KeyRound v-else class="w-3.5 h-3.5" />
            {{ resetting ? '生成中...' : '一键生成 / 重置密码' }}
          </button>
        </div>

        <div
          v-if="resetError"
          class="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center gap-2"
        >
          <AlertCircle class="w-4 h-4 shrink-0 text-rose-600" />
          <span>{{ resetError }}</span>
        </div>

        <div
          v-if="resetResult"
          class="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3 space-y-2.5"
        >
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="text-xs font-bold text-emerald-900 inline-flex items-center gap-1.5">
              <ShieldCheck class="w-4 h-4 text-emerald-600" />
              临时密码仅本次展示
            </span>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer"
              @click="handleCopyCredentials"
            >
              <Check v-if="copied" class="w-3.5 h-3.5" />
              <Copy v-else class="w-3.5 h-3.5" />
              {{ copied ? '已复制话术' : '复制发给客户' }}
            </button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div class="rounded-lg bg-white border border-emerald-100 px-3 py-2">
              <span class="text-slate-400 block text-[11px]">登录账号</span>
              <span class="font-mono font-bold text-slate-900 mt-0.5 block">
                {{ resetResult.guestCode }} / 手机号
              </span>
            </div>
            <div class="rounded-lg bg-white border border-emerald-200 px-3 py-2">
              <span class="text-slate-400 block text-[11px]">临时登录密码</span>
              <span class="font-mono font-bold text-rose-600 text-sm tracking-wider select-all mt-0.5 block">
                {{ resetResult.tempPassword }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Danger Zone: Slim Photos or Purge Submission -->
      <div class="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div class="text-xs text-slate-500">
          <span class="font-semibold text-slate-700 block">清理空间或注销档案</span>
          <span>可选择仅删图片释放空间（保留姓名性别联系方式）或彻底删除该档案</span>
        </div>
        <button
          type="button"
          class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-semibold transition shrink-0 min-h-[40px] cursor-pointer"
          @click="emit('openDelete', detail)"
        >
          <Trash2 class="w-3.5 h-3.5" />
          清理图片 / 删除档案
        </button>
      </div>
    </div>
  </section>
</template>
