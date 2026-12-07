<script setup lang="ts">
import { ref, watch } from 'vue';
import { X } from 'lucide-vue-next';
import { apiPatch, ApiError } from '@/api/client';
import type { MatchmakerAdminItem } from '@/types';

const props = defineProps<{
  editOpen: boolean;
  editTarget: MatchmakerAdminItem | null;
  toggleOpen: boolean;
  toggleTarget: MatchmakerAdminItem | null;
}>();

const emit = defineEmits<{
  (e: 'close-edit'): void;
  (e: 'close-toggle'): void;
  (e: 'updated'): void;
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

// Edit Matchmaker state
const editForm = ref({ displayName: '', phone: '', region: '', note: '' });
const editSubmitting = ref(false);
const editError = ref('');

watch(
  () => [props.editOpen, props.editTarget?.id] as const,
  ([isOpen]) => {
    if (isOpen && props.editTarget) {
      editForm.value = {
        displayName: props.editTarget.displayName,
        phone: props.editTarget.phone || '',
        region: props.editTarget.region || '',
        note: props.editTarget.note || '',
      };
      editError.value = '';
    }
  }
);

async function submitEdit() {
  if (!props.editTarget) return;
  editError.value = '';
  const displayName = editForm.value.displayName.trim();
  if (!displayName) {
    editError.value = '展示姓名不能为空';
    return;
  }
  editSubmitting.value = true;
  try {
    await apiPatch(`/api/admin/matchmakers/${props.editTarget.id}`, {
      displayName,
      phone: editForm.value.phone.trim(),
      region: editForm.value.region.trim(),
      note: editForm.value.note.trim(),
    });
    emit('toast', `已更新「${displayName}」的资料`, 'success');
    emit('close-edit');
    emit('updated');
  } catch (err) {
    editError.value = err instanceof ApiError ? err.message : '更新红娘资料失败';
  } finally {
    editSubmitting.value = false;
  }
}

// Toggle Active state
const toggleSubmitting = ref(false);
const toggleError = ref('');

watch(
  () => [props.toggleOpen, props.toggleTarget?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      toggleError.value = '';
    }
  }
);

async function confirmToggleActive() {
  if (!props.toggleTarget) return;
  toggleSubmitting.value = true;
  toggleError.value = '';
  const nextActive = !props.toggleTarget.isActive;
  try {
    await apiPatch(`/api/admin/matchmakers/${props.toggleTarget.id}`, {
      isActive: nextActive,
    });
    emit(
      'toast',
      nextActive
        ? `已重新启用「${props.toggleTarget.displayName}」`
        : `已停用「${props.toggleTarget.displayName}」，历史数据已完整保留`,
      'success'
    );
    emit('close-toggle');
    emit('updated');
  } catch (err) {
    toggleError.value = err instanceof ApiError ? err.message : '操作失败，请重试';
  } finally {
    toggleSubmitting.value = false;
  }
}
</script>

<template>
  <!-- Edit Matchmaker Modal -->
  <Teleport to="body">
    <div
      v-if="editOpen && editTarget"
      class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="emit('close-edit')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 class="font-semibold text-slate-900">编辑红娘资料（@{{ editTarget.username }}）</h3>
          <button
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            @click="emit('close-edit')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form class="p-5 space-y-4" @submit.prevent="submitEdit">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              红娘展示姓名 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="editForm.displayName"
              type="text"
              required
              maxlength="30"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">联系电话</label>
            <input
              v-model="editForm.phone"
              type="text"
              maxlength="20"
              placeholder="内部联系备注"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">负责地区（选填）</label>
            <input
              v-model="editForm.region"
              type="text"
              maxlength="60"
              placeholder="例如：杭州·滨江 / 常州天宁"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">总管备注（选填）</label>
            <textarea
              v-model="editForm.note"
              rows="2"
              maxlength="300"
              placeholder="例如：擅长 90 后高学历资源 / 周末值班"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <p v-if="editError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ editError }}
          </p>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="emit('close-edit')"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="editSubmitting"
              class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
            >
              {{ editSubmitting ? '保存中...' : '保存修改' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>

  <!-- Toggle Active Confirmation Modal -->
  <Teleport to="body">
    <div
      v-if="toggleOpen && toggleTarget"
      class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="emit('close-toggle')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 class="font-semibold text-slate-900">
            {{ toggleTarget.isActive ? '确认停用红娘账号？' : '确认重新启用红娘账号？' }}
          </h3>
          <button
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            @click="emit('close-toggle')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-5 space-y-4">
          <p class="text-sm text-slate-700 leading-relaxed">
            目标红娘：<strong>{{ toggleTarget.displayName }}</strong>（@{{ toggleTarget.username }}）
          </p>

          <div
            v-if="toggleTarget.isActive"
            class="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3 text-xs text-amber-900 space-y-1.5 leading-relaxed"
          >
            <p><strong>停用说明：</strong></p>
            <p>1. 停用后该红娘将无法再登录系统工作台。</p>
            <p>2. 其名下<strong>所有历史客户资料、照片与提成记录均完整保留</strong>，不会被删除。</p>
            <p>3. 客户再扫描该红娘旧二维码时，将自动按系统设置中的「停用红娘旧码策略」执行（转入管理员公海或提示已停用）。</p>
          </div>
          <div
            v-else
            class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-800 leading-relaxed"
          >
            启用后，该红娘将恢复登录工作台权限，原专属短码（{{ toggleTarget.qrCode }}）和历史客户归属也将恢复正常使用。
          </div>

          <p v-if="toggleError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ toggleError }}
          </p>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="emit('close-toggle')"
            >
              取消
            </button>
            <button
              type="button"
              :disabled="toggleSubmitting"
              class="px-5 py-2 rounded-xl text-white text-sm font-semibold transition disabled:opacity-50"
              :class="
                toggleTarget.isActive
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              "
              @click="confirmToggleActive"
            >
              {{
                toggleSubmitting
                  ? '处理中...'
                  : toggleTarget.isActive
                    ? '确认停用'
                    : '确认启用'
              }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
