<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { X, Crown, Loader2, AlertCircle, CheckCircle2 } from 'lucide-vue-next';
import type {
  MemberTier,
  MembershipLogItem,
  MembershipUpdatePayload,
  SubmissionItem,
  SubmissionMembershipResponse,
  VipConfigResponse,
} from '@/types';
import { apiGet, apiPost, ApiError } from '@/api/client';
import { applyMembershipToSubmission, type VipPresetsMap } from './membershipHelpers';
import MembershipStatusSummaryCard from './MembershipStatusSummaryCard.vue';
import MembershipActionForms from './MembershipActionForms.vue';
import MembershipLogLedger from './MembershipLogLedger.vue';

export interface MembershipSavedEvent {
  submission: SubmissionItem;
  message: string;
}

interface MembershipPostResponse {
  ok?: boolean;
  message?: string;
  submission?: SubmissionItem;
  item?: SubmissionItem;
  log?: MembershipLogItem;
  membership?: SubmissionMembershipResponse;
}

const props = defineProps<{
  open: boolean;
  mode: 'matchmaker' | 'admin';
  submission: SubmissionItem | null;
}>();

const emit = defineEmits<{
  close: [];
  saved: [payload: MembershipSavedEvent];
}>();

const loading = ref(false);
const loadError = ref('');
const submitting = ref(false);
const actionError = ref('');
const actionSuccess = ref('');
const data = ref<SubmissionMembershipResponse | null>(null);
const vipPresets = ref<VipPresetsMap | null>(null);
const formResetSignal = ref(0);

const currentTier = computed<MemberTier>(
  () => data.value?.memberTier || props.submission?.memberTier || 'free'
);
const currentStatus = computed(
  () => data.value?.memberStatus || props.submission?.memberStatus || 'free'
);
const currentExpiresAt = computed(
  () => data.value?.memberExpiresAt || props.submission?.memberExpiresAt || ''
);
const currentDaysLeft = computed(
  () => data.value?.memberDaysLeft ?? props.submission?.memberDaysLeft ?? null
);
const currentQuotaTotal = computed(
  () => data.value?.memberQuotaTotal ?? props.submission?.memberQuotaTotal ?? 0
);
const currentQuotaUsed = computed(
  () => data.value?.memberQuotaUsed ?? props.submission?.memberQuotaUsed ?? 0
);
const currentMeetupTotal = computed(
  () => data.value?.memberMeetupTotal ?? props.submission?.memberMeetupTotal ?? 0
);
const currentMeetupUsed = computed(
  () => data.value?.memberMeetupUsed ?? props.submission?.memberMeetupUsed ?? 0
);
const currentMemberNote = computed(
  () => data.value?.memberNote ?? props.submission?.memberNote ?? ''
);

async function fetchVipConfig() {
  try {
    const res = await apiGet<VipConfigResponse>(`/api/${props.mode}/vip-config`);
    if (res?.presets) vipPresets.value = res.presets;
  } catch {
    // non-fatal, fallback defaults remain available
  }
}

async function fetchMembership(resetForms = false) {
  if (!props.submission) return;
  loading.value = true;
  loadError.value = '';
  try {
    const res = await apiGet<SubmissionMembershipResponse>(
      `/api/${props.mode}/submissions/${props.submission.id}/membership`
    );
    data.value = res;
    if (resetForms) formResetSignal.value += 1;
  } catch (err) {
    loadError.value = err instanceof ApiError ? err.message : '加载会员信息失败';
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    actionError.value = '';
    actionSuccess.value = '';
    if (isOpen && props.submission) {
      void Promise.all([fetchVipConfig(), fetchMembership(true)]);
    } else if (!isOpen) {
      data.value = null;
    }
  },
  { immediate: true }
);

async function submitMembershipAction(payload: MembershipUpdatePayload, fallbackSuccessMsg: string) {
  if (!props.submission || submitting.value) return;
  submitting.value = true;
  actionError.value = '';
  actionSuccess.value = '';

  try {
    const res = await apiPost<MembershipPostResponse | SubmissionMembershipResponse>(
      `/api/${props.mode}/submissions/${props.submission.id}/membership`,
      payload
    );

    let latestMembership: SubmissionMembershipResponse | null = null;
    if ('membership' in res && res.membership) {
      latestMembership = res.membership;
    } else if ('memberTier' in res && 'logs' in res) {
      latestMembership = res;
    }

    if (latestMembership) {
      data.value = latestMembership;
    } else {
      await fetchMembership(false);
      latestMembership = data.value;
    }

    const updatedSubmission: SubmissionItem =
      ('submission' in res && res.submission) ||
      ('item' in res && res.item) ||
      (latestMembership
        ? applyMembershipToSubmission(props.submission, latestMembership)
        : props.submission);

    const msg = ('message' in res && res.message) || fallbackSuccessMsg;
    actionSuccess.value = msg;
    formResetSignal.value += 1;
    emit('saved', { submission: updatedSubmission, message: msg });
  } catch (err) {
    actionError.value = err instanceof ApiError ? err.message : '保存会员变更失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}

async function handleConsumeOneQuota() {
  await submitMembershipAction(
    {
      action: 'consume_quota',
      note: '红娘手动核销 1 次人工牵线权益',
    },
    '已核销 1 次人工牵线额度并记入台账'
  );
}

async function handleConsumeOneMeetup() {
  await submitMembershipAction(
    {
      action: 'consume_meetup',
      note: '红娘手动核销 1 次线下约见权益',
    },
    '已核销 1 次线下约见额度并记入台账'
  );
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="emit('close')"
    >
      <div
        class="bg-[#faf8f7] w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-2xl border border-amber-200/60 flex flex-col overflow-hidden"
      >
        <!-- Sticky Header -->
        <div
          class="px-4 sm:px-5 py-3.5 sm:py-4 bg-gradient-to-r from-[#881337] via-[#9f1239] to-[#78350f] text-white flex items-center justify-between gap-3 shrink-0"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-amber-300/20 border border-amber-300/40 flex items-center justify-center shrink-0">
              <Crown class="w-5 h-5 text-amber-300" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm sm:text-base font-bold tracking-tight truncate">VIP 会员与双额度管理</h3>
                <span class="px-2 py-0.5 rounded bg-black/25 text-amber-200 font-mono text-[11px]">
                  {{ submission.guestCode || `#${submission.id}` }}
                </span>
              </div>
              <p class="text-xs text-rose-100/85 truncate mt-0.5">
                嘉宾：{{ submission.fullName }} · {{ submission.city || '未知城市' }}
              </p>
            </div>
          </div>

          <button
            type="button"
            class="p-2 rounded-xl text-rose-100 hover:bg-white/10 transition shrink-0 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="关闭会员弹窗"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Scrollable Body -->
        <div class="flex-1 overflow-y-auto p-4 sm:p-5 pb-safe space-y-4">
          <div v-if="loading && !data" class="py-16 text-center space-y-2 text-slate-400">
            <Loader2 class="w-7 h-7 animate-spin mx-auto text-amber-500" />
            <p class="text-xs">正在读取会员权益与台账...</p>
          </div>

          <div
            v-else-if="loadError && !data"
            class="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-center space-y-2"
          >
            <p class="text-sm text-rose-700 font-medium">{{ loadError }}</p>
            <button
              type="button"
              class="px-3.5 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              @click="fetchMembership(true)"
            >
              重新加载
            </button>
          </div>

          <template v-else>
            <MembershipStatusSummaryCard
              :tier="currentTier"
              :status="currentStatus"
              :expires-at="currentExpiresAt"
              :days-left="currentDaysLeft"
              :quota-total="currentQuotaTotal"
              :quota-used="currentQuotaUsed"
              :meetup-total="currentMeetupTotal"
              :meetup-used="currentMeetupUsed"
              :member-note="currentMemberNote"
              :submitting="submitting"
              @consume-one-quota="handleConsumeOneQuota"
              @consume-one-meetup="handleConsumeOneMeetup"
            />

            <div
              v-if="actionError"
              class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0" />
              <span>{{ actionError }}</span>
            </div>
            <div
              v-if="actionSuccess"
              class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-700 flex items-center gap-2"
            >
              <CheckCircle2 class="w-4 h-4 shrink-0" />
              <span>{{ actionSuccess }}</span>
            </div>

            <MembershipActionForms
              :current-tier="currentTier"
              :current-quota-total="currentQuotaTotal"
              :current-meetup-total="currentMeetupTotal"
              :presets="vipPresets"
              :reset-signal="formResetSignal"
              :submitting="submitting"
              @submit="submitMembershipAction"
              @validation-error="(msg) => (actionError = msg)"
              @clear-error="actionError = ''"
            />

            <MembershipLogLedger :logs="data?.logs || []" :loading="loading" />
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>
