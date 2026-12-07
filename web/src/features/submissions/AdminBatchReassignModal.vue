<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { UserCheck, Search, X, Loader2 } from 'lucide-vue-next';
import type { BatchReassignResult, MatchmakerAdminItem, SubmissionItem } from '@/types';
import { apiPost, ApiError } from '@/api/client';

const props = defineProps<{
  open: boolean;
  selectedItems: SubmissionItem[];
  matchmakers: MatchmakerAdminItem[];
}>();

const emit = defineEmits<{
  close: [];
  reassigned: [result: BatchReassignResult];
}>();

const submitting = ref(false);
const errorMsg = ref('');
const searchKeyword = ref('');
const form = ref({
  toMatchmakerId: '',
  reason: '总管理员公海批量派单',
  refreshProtection: false,
});

const previewGuests = computed(() => props.selectedItems.slice(0, 6));
const overflowCount = computed(() => Math.max(0, props.selectedItems.length - 6));

const activeMatchmakers = computed(() => props.matchmakers.filter((m) => m.isActive));

const filteredMatchmakers = computed(() => {
  const q = searchKeyword.value.trim().toLowerCase();
  if (!q) return activeMatchmakers.value;
  return activeMatchmakers.value.filter(
    (m) =>
      m.displayName.toLowerCase().includes(q) ||
      m.username.toLowerCase().includes(q) ||
      (m.region || '').toLowerCase().includes(q) ||
      (m.note || '').toLowerCase().includes(q) ||
      String(m.id).includes(q)
  );
});

function formatTargetOption(m: MatchmakerAdminItem): string {
  const regionPart = m.region?.trim() ? ` · ${m.region.trim()}` : '';
  const noteText = m.note?.trim() || '';
  const notePart = noteText ? `（${noteText.slice(0, 14)}）` : '';
  return `${m.displayName}${regionPart} · #${m.id}${notePart}`;
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      searchKeyword.value = '';
      form.value = {
        toMatchmakerId: '',
        reason: '总管理员公海批量派单',
        refreshProtection: false,
      };
      errorMsg.value = '';
    }
  }
);

async function submitBatchReassign() {
  if (submitting.value) return;
  errorMsg.value = '';
  const ids = props.selectedItems.map((item) => item.id);
  const targetId = Number(form.value.toMatchmakerId);
  const reason = form.value.reason.trim() || '总管理员公海批量派单';

  if (!ids.length) {
    errorMsg.value = '请至少勾选 1 位待派单客户';
    return;
  }
  if (!targetId) {
    errorMsg.value = '请选择接收派单的目标红娘';
    return;
  }

  submitting.value = true;
  try {
    const res = await apiPost<BatchReassignResult>('/api/admin/submissions/batch-reassign', {
      submissionIds: ids,
      toMatchmakerId: targetId,
      reason,
      refreshProtection: form.value.refreshProtection,
    });
    emit('reassigned', res);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '批量派单失败，请稍后重试';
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
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-indigo-100 overflow-hidden">
        <!-- Header -->
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <UserCheck class="w-4 h-4" />
            </div>
            <div>
              <h3 class="font-semibold text-slate-900">批量派单给红娘</h3>
              <p class="text-[11px] text-slate-500">统一切换所选客户的归属红娘与防撞单指纹，并写入审计日志</p>
            </div>
          </div>
          <button
            v-if="!submitting"
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form class="p-5 space-y-4" @submit.prevent="submitBatchReassign">
          <!-- Selected Guests Preview -->
          <div class="rounded-xl bg-indigo-50/65 border border-indigo-200/80 px-3.5 py-3 space-y-2 text-xs">
            <div class="flex items-center justify-between">
              <span class="font-semibold text-indigo-950">已选 {{ selectedItems.length }} 位客户</span>
              <span class="text-[11px] text-indigo-700/80">已在目标红娘名下的客户将自动跳过</span>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                v-for="guest in previewGuests"
                :key="guest.id"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-indigo-200/70 text-slate-800 font-medium"
              >
                <span>{{ guest.fullName }}</span>
                <code class="font-mono text-[10px] text-indigo-700">{{ guest.guestCode }}</code>
              </span>
              <span
                v-if="overflowCount > 0"
                class="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 font-semibold"
              >
                +{{ overflowCount }} 位
              </span>
            </div>
          </div>

          <!-- Searchable Active Matchmaker Selector -->
          <div class="space-y-2">
            <label class="block text-sm font-medium text-slate-700">
              选择接收派单的目标红娘 <span class="text-rose-500">*</span>
            </label>
            <div class="relative">
              <Search class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="searchKeyword"
                type="text"
                placeholder="按姓名、负责地区、备注或编号快速筛选启用中红娘..."
                class="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
            <select
              v-model="form.toMatchmakerId"
              required
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            >
              <option value="" disabled>
                {{
                  filteredMatchmakers.length
                    ? `请选择目标红娘（共 ${filteredMatchmakers.length} 位启用中）`
                    : '未匹配到符合条件的启用中红娘'
                }}
              </option>
              <option
                v-for="m in filteredMatchmakers"
                :key="m.id"
                :value="String(m.id)"
              >
                {{ formatTargetOption(m) }}
              </option>
            </select>
          </div>

          <!-- Reason -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">派单原因（选填，写入审计日志）</label>
            <input
              v-model="form.reason"
              type="text"
              maxlength="200"
              placeholder="总管理员公海批量派单"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <!-- Refresh Protection Checkbox -->
          <label class="flex items-start gap-2.5 rounded-xl bg-amber-50/75 border border-amber-200/80 px-3.5 py-2.5 cursor-pointer">
            <input
              v-model="form.refreshProtection"
              type="checkbox"
              class="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span class="text-xs text-amber-900 leading-relaxed">
              <strong>同步刷新防撞单保护期</strong>：勾选后将从当前时间起为所选客户重新计算防撞单保护期。
            </span>
          </label>

          <p v-if="errorMsg" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ errorMsg }}
          </p>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              :disabled="submitting"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="submitting || !form.toMatchmakerId || !selectedItems.length"
              class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <UserCheck v-else class="w-4 h-4" />
              {{ submitting ? '派单处理中...' : `确认派单 (${selectedItems.length}人)` }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
