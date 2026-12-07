<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  X,
  Trash2,
  HardDrive,
  AlertTriangle,
  AlertCircle,
  Lock,
  ShieldCheck,
  Loader2,
  Check,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { apiPost, ApiError } from '@/api/client';

export interface SubmissionDeletedEvent {
  mode: 'slim_photos' | 'delete_all';
  submissionId: number;
  message: string;
}

interface DeleteSubmissionResponse {
  ok: true;
  mode?: 'slim_photos' | 'delete_all';
  message?: string;
}

const props = defineProps<{
  open: boolean;
  mode: 'matchmaker' | 'admin';
  submission: SubmissionItem | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'deleted', payload: SubmissionDeletedEvent): void;
}>();

const deleteMode = ref<'slim_photos' | 'delete_all'>('slim_photos');
const password = ref('');
const keepCollisionHash = ref(true);
const reason = ref('');
const submitting = ref(false);
const errorMsg = ref('');

const isDeleteAllBlocked = computed(() => {
  if (props.mode !== 'matchmaker' || !props.submission) return false;
  return props.submission.status === 'deal' || props.submission.status === 'settled';
});

function resetForm() {
  deleteMode.value = 'slim_photos';
  password.value = '';
  keepCollisionHash.value = true;
  reason.value = '';
  errorMsg.value = '';
}

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      resetForm();
    }
  },
  { immediate: true }
);

function selectMode(next: 'slim_photos' | 'delete_all') {
  if (next === 'delete_all' && isDeleteAllBlocked.value) return;
  deleteMode.value = next;
  errorMsg.value = '';
}

function handleClose() {
  if (submitting.value) return;
  emit('close');
}

async function handleSubmit() {
  if (!props.submission || submitting.value) return;
  errorMsg.value = '';

  if (deleteMode.value === 'delete_all') {
    if (isDeleteAllBlocked.value) {
      errorMsg.value = '已成交/已结提成档案仅限总管理员删除';
      return;
    }
    if (!password.value.trim()) {
      errorMsg.value = '彻底删除档案前，请输入您当前的登录密码进行安全校验';
      return;
    }
  }

  const payload: {
    mode: 'slim_photos' | 'delete_all';
    password?: string;
    keepCollisionHash?: boolean;
    reason?: string;
  } = {
    mode: deleteMode.value,
  };

  if (reason.value.trim()) {
    payload.reason = reason.value.trim();
  }

  if (deleteMode.value === 'delete_all') {
    payload.password = password.value;
    if (props.mode === 'admin') {
      payload.keepCollisionHash = keepCollisionHash.value;
    }
  }

  submitting.value = true;
  try {
    const res = await apiPost<DeleteSubmissionResponse>(
      `/api/${props.mode}/submissions/${props.submission.id}/delete`,
      payload
    );

    const defaultMsg =
      deleteMode.value === 'slim_photos'
        ? `已清理「${props.submission.fullName}」的图片与冗余资料，基础联系方式已保留`
        : `已彻底删除「${props.submission.fullName}」的客户档案及全部图片`;

    emit('deleted', {
      mode: deleteMode.value,
      submissionId: props.submission.id,
      message: res?.message || defaultMsg,
    });
    emit('close');
  } catch (err) {
    errorMsg.value =
      err instanceof ApiError ? err.message : '执行删除操作失败，请核对后重试';
  } finally {
    submitting.value = false;
  }
}

function handleWindowKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open && !submitting.value) {
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-[65] bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="handleClose"
    >
      <div
        class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200/90 w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <!-- Header -->
        <div
          class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-rose-50/75 to-white"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div
              class="w-9 h-9 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-2xs"
            >
              <Trash2 class="w-4.5 h-4.5" />
            </div>
            <div class="min-w-0">
              <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">
                清理 / 删除客户档案 · {{ submission.guestCode }} {{ submission.fullName }}
              </h3>
              <p class="text-[11px] text-slate-500 truncate">
                档案 #{{ submission.id }} · 共 {{ submission.photoCount }} 张照片 · 请按需选择删除级别
              </p>
            </div>
          </div>

          <button
            type="button"
            :disabled="submitting"
            class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer disabled:opacity-40"
            aria-label="关闭弹窗"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Body -->
        <form class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4" @submit.prevent="handleSubmit">
          <!-- Mode Selection Cards -->
          <div class="space-y-2.5">
            <label class="block text-xs font-bold text-slate-700">选择删除方式</label>

            <!-- Option 1: slim_photos -->
            <button
              type="button"
              class="w-full text-left rounded-2xl border p-3.5 transition cursor-pointer space-y-1.5"
              :class="
                deleteMode === 'slim_photos'
                  ? 'bg-amber-50/75 border-amber-500 ring-1 ring-amber-400/35'
                  : 'bg-white border-slate-200 hover:border-amber-300'
              "
              @click="selectMode('slim_photos')"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <HardDrive
                    class="w-4 h-4 shrink-0"
                    :class="deleteMode === 'slim_photos' ? 'text-amber-600' : 'text-slate-400'"
                  />
                  <span class="text-xs sm:text-sm font-bold text-slate-900">
                    仅删除图片与冗余详情
                  </span>
                  <span
                    class="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold"
                  >
                    推荐省空间
                  </span>
                </div>
                <span
                  class="w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0"
                  :class="
                    deleteMode === 'slim_photos'
                      ? 'bg-amber-600 border-amber-600 text-white'
                      : 'border-slate-300'
                  "
                >
                  <Check v-if="deleteMode === 'slim_photos'" class="w-3 h-3 stroke-[3]" />
                </span>
              </div>
              <p class="text-xs text-slate-600 leading-relaxed pl-6">
                物理删除该嘉宾的全部原图与展示照文件，清空冗余扩展资料并撤出大厅，完整保留基础姓名、性别、手机号与微信号，大幅节省服务器空间。
              </p>
              <p
                v-if="submission.isSlimmed"
                class="text-[11px] text-amber-700 font-medium pl-6"
              >
                提示：该档案已执行过瘦身，再次执行将清理后续新增图片与扩展资料。
              </p>
            </button>

            <!-- Option 2: delete_all -->
            <button
              type="button"
              :disabled="isDeleteAllBlocked"
              class="w-full text-left rounded-2xl border p-3.5 transition space-y-1.5"
              :class="
                isDeleteAllBlocked
                  ? 'bg-slate-50 border-slate-200 opacity-65 cursor-not-allowed'
                  : deleteMode === 'delete_all'
                    ? 'bg-red-50/80 border-red-500 ring-1 ring-red-400/35 cursor-pointer'
                    : 'bg-white border-slate-200 hover:border-red-300 cursor-pointer'
              "
              @click="selectMode('delete_all')"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 flex-wrap">
                  <AlertTriangle
                    class="w-4 h-4 shrink-0"
                    :class="deleteMode === 'delete_all' ? 'text-red-600' : 'text-slate-400'"
                  />
                  <span class="text-xs sm:text-sm font-bold text-slate-900">
                    全部彻底删除 / 注销档案
                  </span>
                  <span
                    class="px-2 py-0.5 rounded-full bg-red-100 text-red-700 text-[10px] font-bold"
                  >
                    不可恢复
                  </span>
                </div>
                <span
                  class="w-4.5 h-4.5 rounded-full border flex items-center justify-center shrink-0"
                  :class="
                    deleteMode === 'delete_all'
                      ? 'bg-red-600 border-red-600 text-white'
                      : 'border-slate-300'
                  "
                >
                  <Check v-if="deleteMode === 'delete_all'" class="w-3 h-3 stroke-[3]" />
                </span>
              </div>
              <p class="text-xs text-slate-600 leading-relaxed pl-6">
                物理删除所有图片及客户主档案记录，从列表彻底移除。
              </p>
              <p
                v-if="isDeleteAllBlocked"
                class="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1.5 ml-6 inline-flex items-center gap-1.5 font-medium"
              >
                <Lock class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                已成交/已结提成档案仅限总管理员删除
              </p>
            </button>
          </div>

          <!-- Extra Security Fields for delete_all -->
          <div
            v-if="deleteMode === 'delete_all' && !isDeleteAllBlocked"
            class="rounded-2xl bg-red-50/55 border border-red-200/80 p-3.5 space-y-3"
          >
            <!-- Login Password Confirmation -->
            <div class="space-y-1">
              <label class="flex items-center gap-1.5 text-xs font-bold text-red-900">
                <Lock class="w-3.5 h-3.5 text-red-600" />
                输入当前登录密码以确认彻底删除 <span class="text-red-600">*</span>
              </label>
              <input
                v-model="password"
                type="password"
                autocomplete="current-password"
                placeholder="请输入您的系统登录密码"
                class="w-full rounded-xl border border-red-200 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>

            <!-- Admin-only keepCollisionHash checkbox -->
            <label
              v-if="mode === 'admin'"
              class="flex items-start gap-2.5 rounded-xl bg-white/90 border border-red-200/70 p-3 cursor-pointer select-none"
            >
              <input
                v-model="keepCollisionHash"
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
              />
              <span class="min-w-0">
                <span class="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                  <ShieldCheck class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  保留不可逆防撞单哈希（防止删档后被其他红娘重录飞单）
                </span>
                <span class="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  取消勾选将执行彻底遗忘权抹除，连同防撞单指纹一并清除，不可还原。
                </span>
              </span>
            </label>
          </div>

          <!-- Optional Operation Reason -->
          <div class="space-y-1">
            <label class="block text-xs font-bold text-slate-700">操作原因（选填，写入审计日志）</label>
            <input
              v-model="reason"
              type="text"
              maxlength="200"
              :placeholder="
                deleteMode === 'slim_photos'
                  ? '例如：客户暂缓相亲，先清理照片释放服务器空间'
                  : '例如：客户主动申请注销档案 / 重复无效录入'
              "
              class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <!-- Inline Error -->
          <div
            v-if="errorMsg"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2 font-medium"
          >
            <AlertCircle class="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>

          <!-- Footer Buttons -->
          <div class="sticky bottom-0 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3 bg-white border-t border-slate-100 flex items-center justify-end gap-2 pb-safe">
            <button
              type="button"
              :disabled="submitting"
              class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-600 transition cursor-pointer min-h-[44px]"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="submitting || (deleteMode === 'delete_all' && isDeleteAllBlocked)"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-semibold shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px]"
              :class="
                deleteMode === 'slim_photos'
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-red-600 hover:bg-red-700'
              "
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <HardDrive v-else-if="deleteMode === 'slim_photos'" class="w-4 h-4" />
              <Trash2 v-else class="w-4 h-4" />
              <span>
                {{
                  submitting
                    ? '处理中...'
                    : deleteMode === 'slim_photos'
                      ? '确认仅删图片释放空间'
                      : '确认彻底删除档案'
                }}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
