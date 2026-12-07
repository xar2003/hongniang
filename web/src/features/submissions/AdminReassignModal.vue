<script setup lang="ts">
import { ref, watch } from 'vue';
import { ArrowRightLeft, X } from 'lucide-vue-next';
import type { MatchmakerAdminItem, SubmissionItem } from '@/types';
import { apiPost, ApiError } from '@/api/client';
import { formatMatchmakerOptionLabel } from './submissionHelpers';

const props = defineProps<{
  open: boolean;
  submission: SubmissionItem | null;
  matchmakers: MatchmakerAdminItem[];
}>();

const emit = defineEmits<{
  close: [];
  reassigned: [msg: string];
}>();

const submitting = ref(false);
const errorMsg = ref('');
const form = ref({
  toMatchmakerId: '',
  reason: '',
  refreshProtection: false,
});

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      form.value = { toMatchmakerId: '', reason: '', refreshProtection: false };
      errorMsg.value = '';
    }
  }
);

async function submitReassign() {
  if (!props.submission || submitting.value) return;
  errorMsg.value = '';
  const targetId = Number(form.value.toMatchmakerId);
  const reason = form.value.reason.trim();

  if (!targetId) {
    errorMsg.value = '请选择要改派的目标红娘';
    return;
  }
  if (targetId === props.submission.ownerMatchmakerId) {
    errorMsg.value = '目标红娘不能与当前归属红娘相同';
    return;
  }
  if (!reason) {
    errorMsg.value = '请填写改派原因，以便提成对账审计留痕';
    return;
  }

  submitting.value = true;
  try {
    await apiPost(`/api/admin/submissions/${props.submission.id}/reassign`, {
      toMatchmakerId: targetId,
      reason,
      refreshProtection: form.value.refreshProtection,
    });
    emit('reassigned', '已成功改派提成归属并写入审计日志');
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '改派归属失败';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="!submitting && emit('close')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <ArrowRightLeft class="w-4 h-4" />
            </div>
            <h3 class="font-semibold text-slate-900">手动改派提成归属红娘</h3>
          </div>
          <button
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form class="p-5 space-y-4" @submit.prevent="submitReassign">
          <div class="rounded-xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 text-xs text-slate-600 space-y-1">
            <div>
              客户：<strong>{{ submission.fullName }}</strong>（#{{ submission.id }}）
            </div>
            <div>
              当前归属红娘：<strong class="text-slate-900">{{ submission.ownerMatchmakerName }}</strong>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              改派给新红娘 <span class="text-rose-500">*</span>
            </label>
            <select
              v-model="form.toMatchmakerId"
              required
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-500"
            >
              <option value="" disabled>请选择目标红娘</option>
              <option
                v-for="m in matchmakers"
                :key="m.id"
                :value="String(m.id)"
                :disabled="m.id === submission.ownerMatchmakerId"
              >
                {{ formatMatchmakerOptionLabel(m) }}{{ !m.isActive ? ' [已停用]' : ''
                }}{{ m.id === submission.ownerMatchmakerId ? ' [当前归属]' : '' }}
              </option>
            </select>
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              改派原因（必填，写入审计日志） <span class="text-rose-500">*</span>
            </label>
            <textarea
              v-model="form.reason"
              rows="3"
              required
              placeholder="例如：原红娘离职交接 / 经团队协商由王老师继续跟进服务"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <label
            class="flex items-start gap-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 px-3.5 py-2.5 cursor-pointer"
          >
            <input
              v-model="form.refreshProtection"
              type="checkbox"
              class="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span class="text-xs text-amber-900 leading-relaxed">
              <strong>同步刷新保护期</strong>：勾选后将从当前时间重新计算该客户的防撞单保护期；不勾选则保持原有截止时间。
            </span>
          </label>

          <p v-if="errorMsg" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ errorMsg }}
          </p>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="submitting"
              class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
            >
              {{ submitting ? '改派中...' : '确认改派归属' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
