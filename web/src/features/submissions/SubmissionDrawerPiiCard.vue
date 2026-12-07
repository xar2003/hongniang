<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ShieldCheck,
  Eye,
  EyeOff,
  Copy,
  Check,
  Loader2,
  AlertTriangle,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { apiPost, ApiError } from '@/api/client';
import { copyTextToClipboard } from './profileEditTypes';
import { parseRevealLimitDetails } from './submissionHelpers';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
  detail: SubmissionItem;
}>();

const emit = defineEmits<{
  piiRevealed: [];
  revealQuotaUpdated: [payload: { used?: number; limit?: number }];
  toast: [msg: string, tone?: 'success' | 'error'];
}>();

interface RevealResponse {
  phone: string;
  idCard: string;
  dailyRevealUsed?: number;
  dailyRevealLimit?: number;
}

const revealedPii = ref<{ phone: string; idCard: string } | null>(null);
const revealing = ref(false);
const revealLimitAlert = ref('');
const copiedKey = ref('');

watch(
  () => props.detail.id,
  () => {
    revealedPii.value = null;
    revealLimitAlert.value = '';
  },
  { immediate: true }
);

async function copyAndToast(text: string, key: string, successMsg: string) {
  if (!text) return;
  const ok = await copyTextToClipboard(text);
  if (ok) {
    copiedKey.value = key;
    emit('toast', successMsg, 'success');
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1800);
  } else {
    emit('toast', '复制失败，请手动复制', 'error');
  }
}

async function revealSensitiveInfo(): Promise<{ phone: string; idCard: string } | null> {
  if (revealedPii.value) return revealedPii.value;
  if (revealing.value) return null;

  revealing.value = true;
  revealLimitAlert.value = '';
  try {
    const data = await apiPost<RevealResponse>(
      `/api/${props.mode}/submissions/${props.detail.id}/reveal`
    );
    revealedPii.value = { phone: data.phone || '', idCard: data.idCard || '' };

    if (props.mode === 'matchmaker') {
      emit('revealQuotaUpdated', {
        used: typeof data.dailyRevealUsed === 'number' ? data.dailyRevealUsed : undefined,
        limit: typeof data.dailyRevealLimit === 'number' ? data.dailyRevealLimit : undefined,
      });
      emit('toast', '已显示完整联系方式（系统已记录查看日志）', 'success');
    } else {
      emit('toast', '已解锁明文手机号/身份证，本次操作已记入审计日志', 'success');
      emit('piiRevealed');
    }
    return revealedPii.value;
  } catch (err) {
    if (
      props.mode === 'matchmaker' &&
      err instanceof ApiError &&
      (err.status === 429 || err.code === 'DAILY_REVEAL_LIMIT_EXCEEDED')
    ) {
      const parsed = parseRevealLimitDetails(err.details);
      if (parsed) emit('revealQuotaUpdated', parsed);
      revealLimitAlert.value =
        err.message ||
        '今日查看客户明文联系方式次数已达上限，系统已触发防飞单保护并记录审计日志，请明日再试或联系管理员调整额度。';
      emit('toast', '今日明文查看次数已达上限', 'error');
      return null;
    }
    emit('toast', err instanceof ApiError ? err.message : '获取明文失败', 'error');
    return null;
  } finally {
    revealing.value = false;
  }
}

async function handleCopyPhone() {
  const pii = revealedPii.value || (await revealSensitiveInfo());
  if (!pii?.phone) return;
  await copyAndToast(pii.phone, 'pii-phone', '已复制完整手机号');
}
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
    <div class="flex items-center justify-between gap-2 flex-wrap">
      <div>
        <h4 class="text-sm font-semibold text-slate-900">
          {{ mode === 'admin' ? '敏感隐私信息（加密存储）' : '联系方式与身份核验' }}
        </h4>
        <p v-if="mode === 'admin'" class="text-xs text-slate-400 mt-0.5">
          默认脱敏展示，点击查看明文将自动记入审计日志
        </p>
      </div>

      <button
        v-if="!revealedPii"
        type="button"
        :disabled="revealing"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
        @click="revealSensitiveInfo"
      >
        <Loader2 v-if="revealing" class="w-3.5 h-3.5 animate-spin" />
        <Eye v-else class="w-3.5 h-3.5" />
        {{ revealing ? '解密中...' : '查看完整手机号 / 身份证' }}
      </button>
      <button
        v-else-if="mode === 'admin'"
        type="button"
        class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium transition"
        @click="revealedPii = null"
      >
        <EyeOff class="w-3.5 h-3.5" />
        重新隐藏
      </button>
      <span
        v-else
        class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-medium"
      >
        <Check class="w-3.5 h-3.5" />
        已显示完整号码
      </span>
    </div>

    <div
      v-if="revealLimitAlert"
      class="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2"
    >
      <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
      <div class="space-y-0.5">
        <p class="font-semibold">已触发单日明文查看次数上限</p>
        <p class="leading-relaxed">{{ revealLimitAlert }}</p>
      </div>
    </div>

    <div class="space-y-2.5 text-sm">
      <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3.5 py-2.5">
        <div>
          <span class="text-xs text-slate-400 block">手机号</span>
          <span class="font-mono font-semibold text-slate-900 select-all">
            {{ revealedPii ? revealedPii.phone : detail.phoneMasked }}
          </span>
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs font-medium text-slate-700 transition"
          @click="handleCopyPhone"
        >
          <Check v-if="copiedKey === 'pii-phone'" class="w-3.5 h-3.5 text-emerald-600" />
          <Copy v-else class="w-3.5 h-3.5 text-rose-500" />
          一键复制
        </button>
      </div>

      <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-xl px-3.5 py-2.5">
        <div>
          <span class="text-xs text-slate-400 block">微信号</span>
          <span class="font-medium text-slate-900">{{ detail.wechat || '未填写' }}</span>
        </div>
        <button
          v-if="detail.wechat"
          type="button"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs font-medium text-slate-700 transition"
          @click="copyAndToast(detail.wechat, 'wechat', '已复制微信号')"
        >
          <Check v-if="copiedKey === 'wechat'" class="w-3.5 h-3.5 text-emerald-600" />
          <Copy v-else class="w-3.5 h-3.5 text-rose-500" />
          复制微信
        </button>
      </div>

      <div class="bg-slate-50 rounded-xl px-3.5 py-2.5 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs text-slate-400">身份证号</span>
          <span
            v-if="detail.idCardVerifiedFormat"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium"
          >
            <ShieldCheck class="w-3 h-3" />
            国标校验通过{{ detail.idCardRegion ? ` · ${detail.idCardRegion}` : '' }}
          </span>
        </div>
        <div class="flex items-center justify-between gap-2">
          <p class="font-mono text-sm text-slate-800 select-all break-all">
            {{ revealedPii ? revealedPii.idCard || '未填写' : detail.idCardMasked || '未填写' }}
          </p>
          <button
            v-if="revealedPii?.idCard"
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-xs text-slate-700 transition shrink-0"
            @click="copyAndToast(revealedPii.idCard, 'pii-idcard', '已复制完整身份证号')"
          >
            <Check v-if="copiedKey === 'pii-idcard'" class="w-3.5 h-3.5 text-emerald-600" />
            <Copy v-else class="w-3.5 h-3.5" />
            复制
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
