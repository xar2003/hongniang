<script setup lang="ts">
import { ref, watch } from 'vue';
import { Lock, Loader2, Save } from 'lucide-vue-next';
import type { FollowupItem, SubmissionItem, SubmissionStatus } from '@/types';
import { apiPatch, ApiError } from '@/api/client';
import FollowupTimeline from '@/components/FollowupTimeline.vue';
import { MATCHMAKER_EDITABLE_STATUSES } from './submissionHelpers';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
  detail: SubmissionItem;
}>();

const emit = defineEmits<{
  followupSaved: [updated: SubmissionItem];
  followupAdded: [item: FollowupItem];
}>();

const editStatus = ref<SubmissionStatus>('new');
const editNote = ref('');
const savingFollowup = ref(false);
const followupFeedback = ref('');

watch(
  () => props.detail.id,
  () => {
    followupFeedback.value = '';
    editStatus.value = props.detail.status;
    editNote.value = props.detail.matchmakerNote || '';
  },
  { immediate: true }
);

watch(
  () => [props.detail.status, props.detail.matchmakerNote] as const,
  ([st, note]) => {
    editStatus.value = st;
    editNote.value = note || '';
  }
);

async function handleSaveFollowup() {
  if (savingFollowup.value) return;
  savingFollowup.value = true;
  followupFeedback.value = '';

  try {
    const payload: { status?: SubmissionStatus; matchmakerNote: string } = {
      matchmakerNote: editNote.value.trim(),
    };
    if (props.detail.status !== 'settled' && editStatus.value !== 'settled') {
      payload.status = editStatus.value;
    }
    const res = await apiPatch<{ ok: boolean; item?: SubmissionItem }>(
      `/api/matchmaker/submissions/${props.detail.id}`,
      payload
    );
    const updated: SubmissionItem = res.item
      ? {
          ...props.detail,
          ...res.item,
          photos: props.detail.photos,
          extraAnswers: res.item.extraAnswers ?? props.detail.extraAnswers,
        }
      : {
          ...props.detail,
          status: payload.status ?? props.detail.status,
          matchmakerNote: payload.matchmakerNote,
        };
    followupFeedback.value = '跟进状态与备注已保存';
    emit('followupSaved', updated);
  } catch (err) {
    followupFeedback.value =
      err instanceof ApiError ? err.message : '保存失败，请稍后重试';
  } finally {
    savingFollowup.value = false;
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Matchmaker Status & Note Quick Editor -->
    <div v-if="mode === 'matchmaker'" class="bg-white rounded-2xl border border-rose-100 p-4 space-y-3.5">
      <h4 class="text-sm font-semibold text-slate-900">跟进状态与红娘备注</h4>
      <div
        v-if="detail.status === 'settled'"
        class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2"
      >
        <Lock class="w-4 h-4 shrink-0 mt-0.5" />
        <span>该客户已由总管理员标记为「已结提成」，状态已锁定不可自行更改；您仍可补充更新跟进备注。</span>
      </div>
      <div v-else>
        <label class="block text-xs font-medium text-slate-600 mb-1.5">客户跟进状态</label>
        <select
          v-model="editStatus"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
        >
          <option v-for="opt in MATCHMAKER_EDITABLE_STATUSES" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </option>
        </select>
        <p class="text-[11px] text-slate-400 mt-1">注：「已结提成」状态由总管理员核对成交后统一结算变更。</p>
      </div>
      <div>
        <label class="block text-xs font-medium text-slate-600 mb-1.5">红娘跟进备注</label>
        <textarea
          v-model="editNote"
          rows="3"
          maxlength="1000"
          placeholder="记录回访时间、客户意向度、约见进度等..."
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
        />
      </div>
      <div v-if="detail.adminNote" class="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
        <span class="font-medium text-slate-700">管理员备注：</span>{{ detail.adminNote }}
      </div>
      <div class="flex items-center justify-between gap-3 pt-1">
        <span v-if="followupFeedback" class="text-xs text-emerald-600 font-medium">{{ followupFeedback }}</span>
        <span v-else class="text-xs text-slate-400">修改后实时同步至后台</span>
        <button
          type="button"
          :disabled="savingFollowup"
          class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-medium transition min-h-[44px] cursor-pointer"
          @click="handleSaveFollowup"
        >
          <Loader2 v-if="savingFollowup" class="w-4 h-4 animate-spin" />
          <Save v-else class="w-4 h-4" />
          {{ savingFollowup ? '保存中...' : '保存跟进' }}
        </button>
      </div>
    </div>

    <div v-else-if="detail.matchmakerNote" class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-1.5">
      <div class="text-xs font-semibold text-slate-500">红娘跟进备注</div>
      <p class="text-sm text-slate-700 whitespace-pre-wrap bg-slate-50 rounded-xl px-3 py-2.5">
        {{ detail.matchmakerNote }}
      </p>
    </div>

    <!-- Timestamped Follow-up Timeline -->
    <div :class="mode === 'admin' ? 'bg-white rounded-2xl border border-slate-200/80 p-4' : ''">
      <FollowupTimeline
        :key="detail.id"
        :submission-id="detail.id"
        :mode="mode"
        @added="emit('followupAdded', $event)"
      />
    </div>
  </div>
</template>
