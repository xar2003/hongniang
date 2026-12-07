<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Ban, ShieldCheck, X, Loader2, AlertTriangle } from 'lucide-vue-next';
import { apiPost, ApiError, formatDateTime } from '@/api/client';
import type { BoardBanDuration } from '@/types';

const props = defineProps<{
  open: boolean;
  submissionId: number | null;
  guestName: string;
  guestCode?: string;
  currentBannedUntil?: string;
  currentBanReason?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'updated', payload: { duration: BoardBanDuration; message: string }): void;
}>();

type BanTerm = Exclude<BoardBanDuration, 'unban'>;

const DURATION_OPTIONS: Array<{ key: BanTerm; label: string; desc: string }> = [
  { key: '3d', label: '禁言 3 天', desc: '轻度违规警示' },
  { key: '7d', label: '禁言 7 天', desc: '常见引流 / 刷屏' },
  { key: '30d', label: '禁言 30 天', desc: '较重违规处置' },
  { key: 'permanent', label: '永久禁言', desc: '恶意骚扰 / 严重违规' },
];

const REASON_PRESETS = ['发布广告引流', '言论不当', '涉嫌违规', '恶意骚扰他人'] as const;

const selectedDuration = ref<BanTerm>('7d');
const reason = ref('');
const submitting = ref(false);
const errorMsg = ref('');

const isCurrentlyBanned = computed(() => {
  const until = (props.currentBannedUntil || '').trim();
  if (!until) return false;
  if (until === 'permanent') return true;
  const ms = new Date(until).getTime();
  return !Number.isNaN(ms) && ms > Date.now();
});

const currentBanStatusText = computed(() => {
  const until = (props.currentBannedUntil || '').trim();
  if (!until) return '';
  if (until === 'permanent') return '当前处于永久禁言状态';
  return `当前禁言生效至 ${formatDateTime(until)}`;
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      selectedDuration.value = '7d';
      reason.value = (props.currentBanReason || '').trim();
      errorMsg.value = '';
    }
  }
);

function applyPreset(text: string) {
  reason.value = text;
}

const SUCCESS_MSG: Record<BoardBanDuration, string> = {
  '3d': '已对该嘉宾执行留言墙禁言 3 天',
  '7d': '已对该嘉宾执行留言墙禁言 7 天',
  '30d': '已对该嘉宾执行留言墙禁言 30 天',
  permanent: '已对该嘉宾执行留言墙永久禁言',
  unban: '已解除该嘉宾的留言墙禁言限制',
};

async function submitAction(duration: BoardBanDuration) {
  if (!props.submissionId || submitting.value) return;
  submitting.value = true;
  errorMsg.value = '';
  try {
    await apiPost(`/api/admin/submissions/${props.submissionId}/board-ban`, {
      duration,
      reason: duration === 'unban' ? '' : reason.value.trim(),
    });
    emit('updated', { duration, message: SUCCESS_MSG[duration] });
    emit('close');
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '提交禁言处置失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="!submitting && emit('close')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden">
        <!-- Header -->
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-rose-50 text-[#C41010] flex items-center justify-center shrink-0">
              <Ban class="w-4.5 h-4.5" />
            </div>
            <div class="min-w-0">
              <h3 class="font-semibold text-slate-900 truncate">留言墙禁言与解封处置</h3>
              <p class="text-xs text-slate-500 truncate mt-0.5">
                目标嘉宾：<strong class="text-slate-800">{{ guestName || '未命名嘉宾' }}</strong>
                <code v-if="guestCode" class="font-mono text-slate-500 ml-1">({{ guestCode }})</code>
              </p>
            </div>
          </div>
          <button
            v-if="!submitting"
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 shrink-0"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Body -->
        <div class="p-5 space-y-4">
          <!-- Active Ban Status Banner -->
          <div
            v-if="isCurrentlyBanned"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 space-y-1"
          >
            <div class="flex items-center gap-1.5 font-semibold text-rose-700">
              <AlertTriangle class="w-3.5 h-3.5 shrink-0" />
              <span>{{ currentBanStatusText }}</span>
            </div>
            <p v-if="currentBanReason" class="text-rose-700/90">
              原禁言原因：{{ currentBanReason }}
            </p>
          </div>

          <!-- Duration Selector -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-2">选择禁言时长</label>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                v-for="opt in DURATION_OPTIONS"
                :key="opt.key"
                type="button"
                :disabled="submitting"
                class="rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer disabled:opacity-50"
                :class="
                  selectedDuration === opt.key
                    ? 'border-[#C41010] bg-[#FEF2F2]/75 text-[#9F0D0D] ring-2 ring-rose-100'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                "
                @click="selectedDuration = opt.key"
              >
                <div class="text-sm font-semibold">{{ opt.label }}</div>
                <div class="text-[11px] opacity-75 mt-0.5">{{ opt.desc }}</div>
              </button>
            </div>
          </div>

          <!-- Reason Input -->
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <label class="text-sm font-medium text-slate-700">禁言原因（选填，将提示给被禁言嘉宾）</label>
              <span class="text-xs text-slate-400 tabular-nums">{{ reason.length }} / 200</span>
            </div>
            <input
              v-model="reason"
              type="text"
              maxlength="200"
              placeholder="发布广告引流 / 言论不当 / 涉嫌违规"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
            />
            <div class="flex items-center gap-1.5 flex-wrap mt-2">
              <span class="text-[11px] text-slate-400">快捷填入：</span>
              <button
                v-for="preset in REASON_PRESETS"
                :key="preset"
                type="button"
                class="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-rose-50 hover:text-[#C41010] text-[11px] text-slate-600 transition cursor-pointer"
                @click="applyPreset(preset)"
              >
                {{ preset }}
              </button>
            </div>
          </div>

          <p v-if="errorMsg" class="text-sm text-rose-600 bg-rose-50 border border-rose-200/80 px-3 py-2 rounded-xl">
            {{ errorMsg }}
          </p>

          <!-- Footer Actions -->
          <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
            <div>
              <button
                v-if="isCurrentlyBanned"
                type="button"
                :disabled="submitting"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
                @click="submitAction('unban')"
              >
                <Loader2 v-if="submitting" class="w-3.5 h-3.5 animate-spin" />
                <ShieldCheck v-else class="w-3.5 h-3.5" />
                解除禁言
              </button>
            </div>

            <div class="flex items-center gap-2 ml-auto">
              <button
                type="button"
                :disabled="submitting"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                @click="emit('close')"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="submitting || !submissionId"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white text-sm font-semibold shadow-2xs transition cursor-pointer"
                @click="submitAction(selectedDuration)"
              >
                <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
                <Ban v-else class="w-4 h-4" />
                {{ submitting ? '处理中...' : '确认执行禁言' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
