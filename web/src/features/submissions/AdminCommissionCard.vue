<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { Coins, Calculator, BadgeCheck, Save, Loader2 } from 'lucide-vue-next';
import { STATUS_LABELS, type SubmissionItem, type SubmissionStatus } from '@/types';
import { apiPatch, ApiError, formatDateTime, formatMoney } from '@/api/client';
import { ALL_SUBMISSION_STATUSES, roundMoney } from './submissionHelpers';

const props = defineProps<{
  submission: SubmissionItem;
}>();

const emit = defineEmits<{
  saved: [msg: string];
  error: [msg: string];
}>();

const editStatus = ref<SubmissionStatus>('new');
const editDealAmount = ref<number>(0);
const editCommissionRate = ref<number>(0);
const editCommissionAmount = ref<number>(0);
const editSettlementBatch = ref('');
const editAdminNote = ref('');
const commissionManuallyEdited = ref(false);
const saving = ref(false);

function syncFromSubmission(data: SubmissionItem) {
  editStatus.value = data.status;
  editDealAmount.value = Number.isFinite(data.dealAmount) ? data.dealAmount : 0;
  editCommissionRate.value = Number.isFinite(data.commissionRate) ? data.commissionRate : 0;
  editCommissionAmount.value = Number.isFinite(data.commissionAmount) ? data.commissionAmount : 0;
  editSettlementBatch.value = data.settlementBatch || '';
  editAdminNote.value = data.adminNote || '';
  commissionManuallyEdited.value = false;
}

watch(
  () => [
    props.submission.id,
    props.submission.status,
    props.submission.dealAmount,
    props.submission.commissionRate,
    props.submission.commissionAmount,
    props.submission.settlementBatch,
    props.submission.adminNote,
  ],
  () => syncFromSubmission(props.submission),
  { immediate: true }
);

const autoCalculatedCommission = computed<number | null>(() => {
  const deal = Number(editDealAmount.value);
  const rate = Number(editCommissionRate.value);
  if (!Number.isFinite(deal) || !Number.isFinite(rate) || deal <= 0 || rate <= 0) {
    return null;
  }
  return roundMoney((deal * rate) / 100);
});

const hasCommissionCalcDiff = computed(() => {
  if (autoCalculatedCommission.value === null) return false;
  const current = Number(editCommissionAmount.value) || 0;
  return Math.abs(autoCalculatedCommission.value - current) >= 0.01;
});

function handleDealOrRateInput() {
  if (commissionManuallyEdited.value) return;
  const deal = Number(editDealAmount.value);
  const rate = Number(editCommissionRate.value);
  if (Number.isFinite(deal) && Number.isFinite(rate) && deal >= 0 && rate > 0) {
    editCommissionAmount.value = roundMoney((deal * rate) / 100);
  }
}

function applyAutoCalculatedCommission() {
  if (autoCalculatedCommission.value === null) return;
  editCommissionAmount.value = autoCalculatedCommission.value;
  commissionManuallyEdited.value = false;
}

async function handleSave() {
  if (saving.value) return;
  const dealAmount = Number(editDealAmount.value);
  const commissionRate = Number(editCommissionRate.value);
  const commissionAmount = Number(editCommissionAmount.value);

  if (!Number.isFinite(dealAmount) || dealAmount < 0) {
    emit('error', '成交合同金额不能为负数');
    return;
  }
  if (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 100) {
    emit('error', '提成比例须在 0 ~ 100% 之间');
    return;
  }
  if (!Number.isFinite(commissionAmount) || commissionAmount < 0) {
    emit('error', '应发提成金额不能为负数');
    return;
  }
  if (editSettlementBatch.value.trim().length > 60) {
    emit('error', '结算批次 / 单号不能超过 60 个字符');
    return;
  }

  saving.value = true;
  try {
    await apiPatch<{ ok: true; item?: SubmissionItem }>(
      `/api/admin/submissions/${props.submission.id}`,
      {
        status: editStatus.value,
        adminNote: editAdminNote.value.trim(),
        dealAmount: roundMoney(dealAmount),
        commissionRate: Math.round(commissionRate * 100) / 100,
        commissionAmount: roundMoney(commissionAmount),
        settlementBatch: editSettlementBatch.value.trim(),
      }
    );
    emit('saved', `客户 #${props.submission.id} 状态、提成核算与备注已更新`);
  } catch (err) {
    emit('error', err instanceof ApiError ? err.message : '保存失败，请重试');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="bg-white rounded-2xl border border-rose-200/80 p-4 space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Coins class="w-4 h-4 text-rose-600" />
        <h3 class="text-sm font-semibold text-slate-900">状态、成交与提成核算</h3>
      </div>
      <span class="text-[11px] text-rose-600 font-medium">含「已结提成」终审权限</span>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">跟进 / 提成状态</label>
        <select
          v-model="editStatus"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
        >
          <option v-for="st in ALL_SUBMISSION_STATUSES" :key="st" :value="st">
            {{ STATUS_LABELS[st] }}{{ st === 'settled' ? '（仅管理员可设）' : '' }}
          </option>
        </select>
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">结算批次 / 单号</label>
        <input
          v-model="editSettlementBatch"
          type="text"
          maxlength="60"
          placeholder="例如：2026-12月结"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
        />
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">成交合同金额 (元)</label>
        <input
          v-model.number="editDealAmount"
          type="number"
          min="0"
          step="0.01"
          placeholder="0.00"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
          @input="handleDealOrRateInput"
        />
      </div>

      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1">提成比例 (%)</label>
        <input
          v-model.number="editCommissionRate"
          type="number"
          min="0"
          max="100"
          step="0.1"
          placeholder="如 15"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
          @input="handleDealOrRateInput"
        />
      </div>

      <div>
        <div class="flex items-center justify-between gap-1 mb-1">
          <label class="text-xs font-medium text-slate-600">应发提成金额 (元)</label>
          <button
            v-if="autoCalculatedCommission !== null"
            type="button"
            class="inline-flex items-center gap-0.5 text-[11px] font-medium text-rose-600 hover:text-rose-700 hover:underline"
            @click="applyAutoCalculatedCommission"
          >
            <Calculator class="w-3 h-3" />
            按比例计算
          </button>
        </div>
        <input
          v-model.number="editCommissionAmount"
          type="number"
          min="0"
          step="0.01"
          placeholder="0.00"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-rose-700 tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
          @input="commissionManuallyEdited = true"
        />
      </div>
    </div>

    <div
      class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 tabular-nums">
        <span>
          合同额：<strong class="text-slate-900">{{ formatMoney(editDealAmount) }}</strong>
        </span>
        <span>
          应发提成：<strong class="text-rose-700">{{ formatMoney(editCommissionAmount) }}</strong>
        </span>
        <span v-if="hasCommissionCalcDiff && autoCalculatedCommission !== null" class="text-amber-700">
          （当前为手动固定额，按比例参考 {{ formatMoney(autoCalculatedCommission) }}）
        </span>
      </div>

      <div
        v-if="submission.settledAt"
        class="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0 tabular-nums"
      >
        <BadgeCheck class="w-3.5 h-3.5" />
        结算时间：{{ formatDateTime(submission.settledAt) }}
      </div>
      <div v-else-if="editStatus === 'settled'" class="text-amber-700 shrink-0">
        保存后将自动写入结算打款时间
      </div>
    </div>

    <div>
      <label class="block text-xs font-medium text-slate-600 mb-1">
        管理员备注（仅管理员可见）
      </label>
      <textarea
        v-model="editAdminNote"
        rows="2"
        placeholder="可记录核实结论、特殊提成约定、打款凭证说明等..."
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
      />
    </div>

    <div class="flex justify-end">
      <button
        type="button"
        :disabled="saving"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold transition"
        @click="handleSave"
      >
        <Loader2 v-if="saving" class="w-3.5 h-3.5 animate-spin" />
        <Save v-else class="w-3.5 h-3.5" />
        {{ saving ? '保存中...' : '保存状态与提成核算' }}
      </button>
    </div>
  </div>
</template>
