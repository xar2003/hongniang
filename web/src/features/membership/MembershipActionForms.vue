<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  Crown,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  AlertTriangle,
} from 'lucide-vue-next';
import type { MemberTier, MembershipUpdatePayload } from '@/types';
import {
  PAID_TIER_OPTIONS,
  DURATION_PRESET_DAYS,
  getTierPresetDefaults,
  type PaidMemberTier,
  type VipPresetsMap,
} from './membershipHelpers';

type ModalTab = 'activate_upgrade' | 'renew' | 'adjust_cancel';

const props = defineProps<{
  currentTier: MemberTier;
  currentQuotaTotal: number;
  currentMeetupTotal: number;
  presets?: VipPresetsMap | null;
  resetSignal: number;
  submitting: boolean;
}>();

const emit = defineEmits<{
  submit: [payload: MembershipUpdatePayload, fallbackSuccessMsg: string];
  validationError: [msg: string];
  clearError: [];
}>();

const isPaidTier = computed(() => props.currentTier !== 'free');
const activeTab = ref<ModalTab>('activate_upgrade');

// Activate / Upgrade form
const selectedTier = ref<PaidMemberTier>('vip_quarter');
const activateUseCustomDate = ref(false);
const activateDays = ref(90);
const activateExpiresAt = ref('');
const activateQuotaTotal = ref(3);
const activateMeetupTotal = ref(1);
const activateAmountYuan = ref('');
const activateNote = ref('');

// Renew form
const renewUseCustomDate = ref(false);
const renewDays = ref(90);
const renewExpiresAt = ref('');
const renewDeltaQuota = ref(0);
const renewDeltaMeetup = ref(0);
const renewAmountYuan = ref('');
const renewNote = ref('');

// Adjust quota / Cancel form
const adjustQuotaTotal = ref(0);
const adjustMeetupTotal = ref(0);
const adjustNote = ref('');
const confirmCancelStep = ref(false);
const cancelNote = ref('');

function syncForms() {
  if (props.currentTier !== 'free') {
    selectedTier.value = props.currentTier;
    activeTab.value = 'renew';
  } else {
    selectedTier.value = 'vip_quarter';
    activeTab.value = 'activate_upgrade';
  }
  const preset = getTierPresetDefaults(selectedTier.value, props.presets);
  activateDays.value = preset.days;
  activateQuotaTotal.value =
    props.currentTier === 'free' ? preset.quotaTotal : props.currentQuotaTotal;
  activateMeetupTotal.value =
    props.currentTier === 'free' ? preset.meetupTotal : props.currentMeetupTotal;
  activateUseCustomDate.value = false;
  activateExpiresAt.value = '';
  activateAmountYuan.value = '';
  activateNote.value = '';

  renewUseCustomDate.value = false;
  renewDays.value = preset.days;
  renewExpiresAt.value = '';
  renewDeltaQuota.value = 0;
  renewDeltaMeetup.value = 0;
  renewAmountYuan.value = '';
  renewNote.value = '';

  adjustQuotaTotal.value = props.currentQuotaTotal;
  adjustMeetupTotal.value = props.currentMeetupTotal;
  adjustNote.value = '';
  confirmCancelStep.value = false;
  cancelNote.value = '';
}

watch(() => props.resetSignal, syncForms, { immediate: true });

// When presets finish loading for a free guest, smoothly apply Admin defaults
watch(
  () => props.presets,
  (nextPresets) => {
    if (!nextPresets || isPaidTier.value) return;
    const preset = getTierPresetDefaults(selectedTier.value, nextPresets);
    if (!activateUseCustomDate.value) activateDays.value = preset.days;
    activateQuotaTotal.value = preset.quotaTotal;
    activateMeetupTotal.value = preset.meetupTotal;
  }
);

function handlePickTier(tier: PaidMemberTier) {
  selectedTier.value = tier;
  const preset = getTierPresetDefaults(tier, props.presets);
  if (!activateUseCustomDate.value) {
    activateDays.value = preset.days;
  }
  activateQuotaTotal.value = preset.quotaTotal;
  activateMeetupTotal.value = preset.meetupTotal;
}

function parseNonNegativeMoney(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n * 100) / 100;
}

function switchTab(tab: ModalTab) {
  activeTab.value = tab;
  emit('clearError');
}

function handleSubmitActivateOrUpgrade() {
  const action = isPaidTier.value ? 'upgrade' : 'activate';
  const payload: MembershipUpdatePayload = {
    action,
    tier: selectedTier.value,
    quotaTotal: Math.max(0, Math.floor(Number(activateQuotaTotal.value) || 0)),
    meetupTotal: Math.max(0, Math.floor(Number(activateMeetupTotal.value) || 0)),
    amountYuan: parseNonNegativeMoney(activateAmountYuan.value),
    note: activateNote.value.trim() || undefined,
  };
  if (activateUseCustomDate.value) {
    if (!activateExpiresAt.value) {
      emit('validationError', '请选择自定义到期日期');
      return;
    }
    payload.expiresAt = activateExpiresAt.value;
  } else {
    payload.addDays = Math.max(1, Math.floor(Number(activateDays.value) || 90));
  }
  emit(
    'submit',
    payload,
    action === 'activate' ? '已成功开通 VIP 会员权益' : '已成功升级/变更 VIP 等级'
  );
}

function handleSubmitRenew() {
  const payload: MembershipUpdatePayload = {
    action: 'renew',
    deltaQuota: Math.max(0, Math.floor(Number(renewDeltaQuota.value) || 0)) || undefined,
    deltaMeetup: Math.max(0, Math.floor(Number(renewDeltaMeetup.value) || 0)) || undefined,
    amountYuan: parseNonNegativeMoney(renewAmountYuan.value),
    note: renewNote.value.trim() || undefined,
  };
  if (renewUseCustomDate.value) {
    if (!renewExpiresAt.value) {
      emit('validationError', '请选择续费后的到期日期');
      return;
    }
    payload.expiresAt = renewExpiresAt.value;
  } else {
    payload.addDays = Math.max(1, Math.floor(Number(renewDays.value) || 90));
  }
  emit('submit', payload, 'VIP 续费延期成功并已写入台账');
}

function handleSubmitAdjustQuota() {
  const nextQuota = Math.max(0, Math.floor(Number(adjustQuotaTotal.value) || 0));
  const nextMeetup = Math.max(0, Math.floor(Number(adjustMeetupTotal.value) || 0));
  emit(
    'submit',
    {
      action: 'adjust_quota',
      quotaTotal: nextQuota,
      meetupTotal: nextMeetup,
      note: adjustNote.value.trim() || undefined,
    },
    '已更新人工牵线与线下约见总次数额度'
  );
}

function handleConfirmCancel() {
  emit(
    'submit',
    {
      action: 'cancel',
      note: cancelNote.value.trim() || '后台手动退回普通嘉宾',
    },
    '已取消 VIP 状态并退回普通嘉宾'
  );
}
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
    <div class="flex border-b border-slate-100 bg-slate-50/70 p-1.5 gap-1.5">
      <button
        type="button"
        class="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer min-h-[40px]"
        :class="
          activeTab === 'activate_upgrade'
            ? 'bg-gradient-to-r from-[#9f1239] to-[#c41010] text-white shadow-2xs'
            : 'text-slate-600 hover:bg-white'
        "
        @click="switchTab('activate_upgrade')"
      >
        <Crown class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">{{ isPaidTier ? '升级 / 变更' : '开通 VIP' }}</span>
      </button>
      <button
        v-if="isPaidTier"
        type="button"
        class="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer min-h-[40px]"
        :class="
          activeTab === 'renew'
            ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-2xs'
            : 'text-slate-600 hover:bg-white'
        "
        @click="switchTab('renew')"
      >
        <RefreshCw class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">续费延期</span>
      </button>
      <button
        v-if="isPaidTier"
        type="button"
        class="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer min-h-[40px]"
        :class="
          activeTab === 'adjust_cancel'
            ? 'bg-slate-900 text-white shadow-2xs'
            : 'text-slate-600 hover:bg-white'
        "
        @click="switchTab('adjust_cancel')"
      >
        <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" />
        <span class="truncate">调额 / 取消</span>
      </button>
    </div>

    <!-- Tab 1: Activate / Upgrade -->
    <form
      v-if="activeTab === 'activate_upgrade'"
      class="p-4 space-y-4"
      @submit.prevent="handleSubmitActivateOrUpgrade"
    >
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <label class="block text-xs font-semibold text-slate-700">选择 VIP 会员等级</label>
          <span v-if="presets" class="text-[11px] text-amber-700">切换等级将按系统预设自动填充</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            v-for="opt in PAID_TIER_OPTIONS"
            :key="opt.value"
            type="button"
            class="rounded-xl border p-3 text-left transition cursor-pointer"
            :class="
              selectedTier === opt.value
                ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-400/50'
                : 'border-slate-200 bg-white hover:border-amber-300'
            "
            @click="handlePickTier(opt.value)"
          >
            <div class="font-bold text-xs text-slate-900">👑 {{ opt.label }}</div>
            <p class="text-[11px] text-slate-500 mt-0.5">
              {{ getTierPresetDefaults(opt.value, presets).days }}天 · 牵线{{
                getTierPresetDefaults(opt.value, presets).quotaTotal || '不限'
              }} · 约见{{ getTierPresetDefaults(opt.value, presets).meetupTotal || '不限' }}
            </p>
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <label class="text-xs font-semibold text-slate-700">有效时长</label>
          <button
            type="button"
            class="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
            @click="activateUseCustomDate = !activateUseCustomDate"
          >
            {{ activateUseCustomDate ? '切回快捷天数' : '自定义到期日期' }}
          </button>
        </div>
        <div v-if="!activateUseCustomDate" class="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
          <button
            v-for="preset in DURATION_PRESET_DAYS"
            :key="preset.days"
            type="button"
            class="px-2.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer"
            :class="
              activateDays === preset.days
                ? 'border-rose-500 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300'
            "
            @click="activateDays = preset.days"
          >
            {{ preset.label }}
          </button>
        </div>
        <input
          v-else
          v-model="activateExpiresAt"
          type="date"
          class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400"
        />
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">
            人工牵线次数 <span class="text-slate-400 font-normal">(0不限)</span>
          </label>
          <input
            v-model.number="activateQuotaTotal"
            type="number"
            min="0"
            max="999"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">
            线下约见次数 <span class="text-slate-400 font-normal">(0不限)</span>
          </label>
          <input
            v-model.number="activateMeetupTotal"
            type="number"
            min="0"
            max="999"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-amber-400"
          />
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label class="block text-xs font-semibold text-slate-700 mb-1">实收金额（元）</label>
          <input
            v-model="activateAmountYuan"
            type="number"
            min="0"
            step="0.01"
            placeholder="选填，如 1980"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
          />
        </div>
      </div>

      <div>
        <label class="block text-xs font-semibold text-slate-700 mb-1">权益备注</label>
        <input
          v-model="activateNote"
          type="text"
          maxlength="200"
          placeholder="如：线下签约季度 VIP，赠送形象指导 1 次"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
        />
      </div>

      <div class="flex justify-end">
        <button
          type="submit"
          :disabled="submitting"
          class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#9f1239] to-[#c41010] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition cursor-pointer min-h-[44px]"
        >
          <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
          <Crown v-else class="w-4 h-4 text-amber-300" />
          {{ isPaidTier ? '确认升级 / 变更 VIP' : '确认开通 VIP 会员' }}
        </button>
      </div>
    </form>

    <!-- Tab 2: Renew -->
    <form v-else-if="activeTab === 'renew'" class="p-4 space-y-4" @submit.prevent="handleSubmitRenew">
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <label class="text-xs font-semibold text-slate-700">续费延期时长</label>
          <button
            type="button"
            class="text-[11px] font-medium text-rose-600 hover:underline cursor-pointer"
            @click="renewUseCustomDate = !renewUseCustomDate"
          >
            {{ renewUseCustomDate ? '切回快捷续期' : '指定新到期日期' }}
          </button>
        </div>
        <div v-if="!renewUseCustomDate" class="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
          <button
            v-for="preset in DURATION_PRESET_DAYS"
            :key="preset.days"
            type="button"
            class="px-2.5 py-2 rounded-xl border text-xs font-semibold transition cursor-pointer"
            :class="
              renewDays === preset.days
                ? 'border-amber-500 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300'
            "
            @click="renewDays = preset.days"
          >
            {{ preset.label }}
          </button>
        </div>
        <input
          v-else
          v-model="renewExpiresAt"
          type="date"
          class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-amber-400"
        />
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">追加牵线次数</label>
          <input
            v-model.number="renewDeltaQuota"
            type="number"
            min="0"
            max="999"
            placeholder="0"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-amber-400"
          />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-700 mb-1">追加约见次数</label>
          <input
            v-model.number="renewDeltaMeetup"
            type="number"
            min="0"
            max="999"
            placeholder="0"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-amber-400"
          />
        </div>
        <div class="col-span-2 sm:col-span-1">
          <label class="block text-xs font-semibold text-slate-700 mb-1">续费金额（元）</label>
          <input
            v-model="renewAmountYuan"
            type="number"
            min="0"
            step="0.01"
            placeholder="选填，如 1280"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-amber-400"
          />
        </div>
      </div>

      <div>
        <label class="block text-xs font-semibold text-slate-700 mb-1">续费备注</label>
        <input
          v-model="renewNote"
          type="text"
          maxlength="200"
          placeholder="如：老客户续费 90 天并赠送 2 次人工牵线 + 1 次约见"
          class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-amber-400"
        />
      </div>

      <div class="flex justify-end">
        <button
          type="submit"
          :disabled="submitting"
          class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition cursor-pointer min-h-[44px]"
        >
          <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
          <RefreshCw v-else class="w-4 h-4" />
          确认续费延期
        </button>
      </div>
    </form>

    <!-- Tab 3: Adjust Quota / Cancel -->
    <div v-else class="p-4 space-y-4">
      <form class="space-y-3" @submit.prevent="handleSubmitAdjustQuota">
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">
              牵线总次数 <span class="text-slate-400 font-normal">(0不限)</span>
            </label>
            <input
              v-model.number="adjustQuotaTotal"
              type="number"
              min="0"
              max="999"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-slate-400"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">
              约见总次数 <span class="text-slate-400 font-normal">(0不限)</span>
            </label>
            <input
              v-model.number="adjustMeetupTotal"
              type="number"
              min="0"
              max="999"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-slate-400"
            />
          </div>
          <div class="col-span-2 sm:col-span-1">
            <label class="block text-xs font-semibold text-slate-700 mb-1">调整说明</label>
            <input
              v-model="adjustNote"
              type="text"
              maxlength="200"
              placeholder="如：补偿赠送 1 次约见"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-slate-400"
            />
          </div>
        </div>
        <div class="flex justify-end">
          <button
            type="submit"
            :disabled="submitting"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition cursor-pointer min-h-[42px]"
          >
            保存额度调整
          </button>
        </div>
      </form>

      <div class="pt-4 border-t border-slate-100">
        <div class="rounded-xl bg-rose-50/80 border border-rose-200/90 p-3.5 space-y-2.5">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-start gap-2 text-xs text-rose-900">
              <AlertTriangle class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p class="font-bold">退回普通嘉宾（取消 VIP）</p>
                <p class="text-rose-700/85 mt-0.5">
                  将立即把会员等级重置为「普通嘉宾」，历史台账完整保留用于财务追溯。
                </p>
              </div>
            </div>
            <button
              v-if="!confirmCancelStep"
              type="button"
              class="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-100 text-rose-700 text-xs font-semibold shrink-0 cursor-pointer"
              @click="confirmCancelStep = true"
            >
              退回普通
            </button>
          </div>

          <div v-if="confirmCancelStep" class="space-y-2 pt-2 border-t border-rose-200/70">
            <input
              v-model="cancelNote"
              type="text"
              maxlength="200"
              placeholder="填写退回原因（如：退费解约 / 误操作回退）"
              class="w-full rounded-xl border border-rose-200 px-3 py-2 text-xs bg-white focus:border-rose-400"
            />
            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                class="px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-medium cursor-pointer"
                @click="confirmCancelStep = false"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="submitting"
                class="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                @click="handleConfirmCancel"
              >
                <Loader2 v-if="submitting" class="w-3.5 h-3.5 animate-spin" />
                确认退回普通嘉宾
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
