<script setup lang="ts">
import { ref, watch } from 'vue';
import {
  ShieldAlert,
  Ban,
  Flag,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-vue-next';
import {
  REPORT_REASON_LABELS,
  type ReportReasonKey,
  type ReportTargetType,
} from '@/types';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';

const props = defineProps<{
  open: boolean;
  targetType: ReportTargetType;
  targetGuestCode?: string;
  targetBoardPostId?: number;
  targetLabel: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'reported', message: string): void;
  (e: 'blocked', guestCode: string): void;
}>();

const reasonKeys: ReportReasonKey[] = [
  'fake_info',
  'married_fraud',
  'harassment',
  'ads_spam',
  'inappropriate',
  'other',
];

const selectedReason = ref<ReportReasonKey>('fake_info');
const detail = ref('');
const reporting = ref(false);
const blocking = ref(false);
const errorMsg = ref('');

watch(
  () => [props.open, props.targetGuestCode, props.targetBoardPostId] as const,
  ([isOpen]) => {
    if (isOpen) {
      selectedReason.value = props.targetType === 'board_post' ? 'inappropriate' : 'fake_info';
      detail.value = '';
      errorMsg.value = '';
    }
  }
);

function handleClose() {
  if (reporting.value || blocking.value) return;
  emit('close');
}

async function handleBlockOnly() {
  if (!props.targetGuestCode || blocking.value || reporting.value) return;
  errorMsg.value = '';
  blocking.value = true;
  try {
    await clientPost<{ ok: true; blocked: boolean }>(
      `/api/client/blocks/${encodeURIComponent(props.targetGuestCode)}`
    );
    emit('blocked', props.targetGuestCode);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '屏蔽失败，请稍后重试';
  } finally {
    blocking.value = false;
  }
}

async function handleSubmitReport() {
  if (reporting.value || blocking.value) return;
  errorMsg.value = '';
  reporting.value = true;
  try {
    await clientPost<{ ok: true }>('/api/client/reports', {
      targetType: props.targetType,
      targetGuestCode: props.targetType === 'submission' ? props.targetGuestCode : undefined,
      targetBoardPostId: props.targetType === 'board_post' ? props.targetBoardPostId : undefined,
      reason: selectedReason.value,
      detail: detail.value.trim() || undefined,
    });
    emit('reported', '已收到您的安全反馈，红娘审核团队将尽快核查处理并严格保密！');
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '提交举报失败，请稍后重试';
  } finally {
    reporting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="handleClose"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        <!-- Mobile Sheet Handle -->
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-stone-200" />
        </div>

        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2 shrink-0">
          <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
            <ShieldAlert class="w-4 h-4 text-[#c41010]" />
            <span>{{ targetType === 'submission' ? '屏蔽或举报嘉宾' : '举报违规留言' }}</span>
          </h3>
          <button
            type="button"
            aria-label="关闭弹窗"
            class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[40px] min-h-[40px] flex items-center justify-center"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto p-5 space-y-4">
          <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/80 px-3.5 py-2.5 text-xs text-stone-600">
            反馈对象：<strong class="text-stone-900">{{ targetLabel }}</strong>
          </div>

          <!-- Dedicated Mutual Block Card (Submissions Only) -->
          <div
            v-if="targetType === 'submission' && targetGuestCode"
            class="rounded-2xl bg-[#fdf8ee] border border-[#e8cc92] p-3.5 space-y-2.5"
          >
            <div class="text-xs font-bold text-[#7a5215] flex items-center gap-1.5">
              <Ban class="w-4 h-4 text-[#c8923b] shrink-0" />
              <span>仅避开熟人 / 不感兴趣？直接双向屏蔽</span>
            </div>
            <p class="text-[11px] text-[#9a6b1f] leading-relaxed">
              屏蔽后双方在交友圈与留言墙中互不可见，不会通知对方，随时可在「我的 → 灵魂档案 → 已屏蔽名单」中解除。
            </p>
            <button
              type="button"
              :disabled="blocking || reporting"
              class="w-full min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-[#fef2f2] border border-[#e8cc92] hover:border-[#fecaca] text-[#9f0d0d] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-60"
              @click="handleBlockOnly"
            >
              <Loader2 v-if="blocking" class="w-3.5 h-3.5 animate-spin" />
              <Ban v-else class="w-3.5 h-3.5" />
              <span>🚫 仅屏蔽 TA（双向互不可见，适合避开熟人/同事）</span>
            </button>
          </div>

          <!-- Report Form -->
          <form id="safety-report-form" class="space-y-3.5" @submit.prevent="handleSubmitReport">
            <div class="space-y-2">
              <label class="block text-xs font-semibold text-stone-700 flex items-center gap-1.5">
                <Flag class="w-3.5 h-3.5 text-[#c41010]" />
                <span>选择举报原因（严格保密，红娘后台优先核查）</span>
              </label>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  v-for="rKey in reasonKeys"
                  :key="rKey"
                  type="button"
                  class="min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold text-left transition"
                  :class="
                    selectedReason === rKey
                      ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  "
                  @click="selectedReason = rKey"
                >
                  {{ REPORT_REASON_LABELS[rKey] }}
                </button>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="block text-xs font-semibold text-stone-700">
                  补充说明 <span class="font-normal text-stone-400">（选填，最多 300 字）</span>
                </label>
                <span class="text-[11px] font-mono text-stone-400 tabular-nums">{{ detail.length }} / 300</span>
              </div>
              <textarea
                v-model="detail"
                rows="3"
                maxlength="300"
                placeholder="请简述您发现的异常情况，帮助红娘老师快速核实..."
                class="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
              />
            </div>

            <div
              v-if="errorMsg"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ errorMsg }}</span>
            </div>
          </form>
        </div>

        <!-- Sticky Footer -->
        <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            :disabled="reporting || blocking"
            class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
            @click="handleClose"
          >
            取消
          </button>
          <button
            type="submit"
            form="safety-report-form"
            :disabled="reporting || blocking"
            class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition"
          >
            <Loader2 v-if="reporting" class="w-4 h-4 animate-spin" />
            <span>{{ reporting ? '正在提交反馈...' : '提交举报反馈' }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
