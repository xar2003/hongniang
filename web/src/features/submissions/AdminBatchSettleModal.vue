<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { BadgeCheck, X, Loader2 } from 'lucide-vue-next';
import type { BatchSettleResult, SubmissionItem } from '@/types';
import { apiPost, ApiError, formatMoney } from '@/api/client';
import { getDefaultSettlementBatch } from './submissionHelpers';

const props = defineProps<{
  open: boolean;
  settleableItems: SubmissionItem[];
}>();

const emit = defineEmits<{
  close: [];
  settled: [result: BatchSettleResult];
}>();

const submitting = ref(false);
const errorMsg = ref('');
const form = ref({
  settlementBatch: '',
  adminNote: '',
});

const commissionTotal = computed(() => {
  const totalFen = props.settleableItems.reduce(
    (acc, item) => acc + Math.round((item.commissionAmount || 0) * 100),
    0
  );
  return totalFen / 100;
});

const zeroCommissionCount = computed(
  () =>
    props.settleableItems.filter((item) => !item.commissionAmount || item.commissionAmount <= 0)
      .length
);

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      form.value = { settlementBatch: getDefaultSettlementBatch(), adminNote: '' };
      errorMsg.value = '';
    }
  }
);

async function submitBatchSettle() {
  if (submitting.value) return;
  errorMsg.value = '';
  const ids = props.settleableItems.map((item) => item.id);
  const settlementBatch = form.value.settlementBatch.trim();
  const adminNote = form.value.adminNote.trim();

  if (!ids.length) {
    errorMsg.value = '请至少勾选 1 条待结算客户';
    return;
  }
  if (!settlementBatch) {
    errorMsg.value = '请填写结算批次 / 单号（例如：2026-12月结）';
    return;
  }
  if (settlementBatch.length > 60) {
    errorMsg.value = '结算批次 / 单号不能超过 60 个字符';
    return;
  }

  submitting.value = true;
  try {
    const res = await apiPost<BatchSettleResult>('/api/admin/submissions/batch-settle', {
      submissionIds: ids,
      settlementBatch,
      adminNote: adminNote || undefined,
    });
    emit('settled', res);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '批量结清提成失败，请重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="!submitting && emit('close')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-rose-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <BadgeCheck class="w-4 h-4" />
            </div>
            <div>
              <h3 class="font-semibold text-slate-900">批量结清红娘提成</h3>
              <p class="text-[11px] text-slate-500">状态将统一变更为「已结提成」并记入审计日志</p>
            </div>
          </div>
          <button
            v-if="!submitting"
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form class="p-5 space-y-4" @submit.prevent="submitBatchSettle">
          <div class="rounded-xl bg-rose-50/75 border border-rose-200/80 px-4 py-3 space-y-2 text-xs">
            <div class="flex items-center justify-between">
              <span class="text-rose-900/80">本次拟结清客户数</span>
              <strong class="text-sm text-rose-700 tabular-nums">{{ settleableItems.length }} 单</strong>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-rose-900/80">涉及应发提成总额</span>
              <strong class="text-base font-bold text-rose-700 tabular-nums">
                {{ formatMoney(commissionTotal) }}
              </strong>
            </div>
            <p
              v-if="zeroCommissionCount > 0"
              class="pt-1.5 border-t border-rose-200/70 text-[11px] text-amber-800 leading-relaxed"
            >
              提示：其中 {{ zeroCommissionCount }} 条记录当前应发提成为 ¥0.00，确认后同样会标记为「已结提成」。
            </p>
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              结算批次 / 单号 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="form.settlementBatch"
              type="text"
              required
              maxlength="60"
              placeholder="例如：2026-12月结"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
            <p class="text-[11px] text-slate-400 mt-1">
              统一写入所选客户的结算批次字段，便于后续财务对账追踪（1~60 字）
            </p>
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              批量结算备注（选填）
            </label>
            <textarea
              v-model="form.adminNote"
              rows="2"
              maxlength="300"
              placeholder="例如：12月工资条对公转账结清，可留空"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <p v-if="errorMsg" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ errorMsg }}
          </p>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              :disabled="submitting"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="submitting"
              class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <BadgeCheck v-else class="w-4 h-4" />
              {{ submitting ? '结清处理中...' : '确认批量结清' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
