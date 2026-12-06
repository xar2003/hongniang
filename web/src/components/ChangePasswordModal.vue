<script setup lang="ts">
import { ref } from 'vue';
import { X, Lock, CheckCircle2 } from 'lucide-vue-next';
import { apiPost, ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';

const props = defineProps<{
  open: boolean;
  forced?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const authStore = useAuthStore();
const oldPassword = ref('');
const newPassword = ref('');
const confirmPassword = ref('');
const submitting = ref(false);
const errorMsg = ref('');
const successMsg = ref('');

async function handleSubmit() {
  errorMsg.value = '';
  successMsg.value = '';

  if (newPassword.value.length < 6) {
    errorMsg.value = '新密码长度不能少于 6 位';
    return;
  }
  if (newPassword.value !== confirmPassword.value) {
    errorMsg.value = '两次输入的新密码不一致';
    return;
  }

  submitting.value = true;
  try {
    await apiPost('/api/auth/change-password', {
      oldPassword: oldPassword.value,
      newPassword: newPassword.value,
    });
    await authStore.fetchMe(true);
    successMsg.value = '密码修改成功！请妥善牢记新密码。';
    oldPassword.value = '';
    newPassword.value = '';
    confirmPassword.value = '';
    setTimeout(() => {
      successMsg.value = '';
      emit('close');
    }, 1000);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '修改密码失败，请重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="!forced && emit('close')"
    >
      <div class="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <Lock class="w-4 h-4" />
            </div>
            <div>
              <h3 class="font-semibold text-slate-900 text-base">修改登录密码</h3>
              <p v-if="forced" class="text-xs text-amber-600">管理员已重置您的密码，请设置新密码</p>
            </div>
          </div>
          <button
            v-if="!forced"
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form class="p-5 space-y-4" @submit.prevent="handleSubmit">
          <div class="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
            提示：本系统无短信验证码功能，修改后请妥善牢记新密码；红娘如忘记密码可联系总管理员后台一键重置。
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">当前密码</label>
            <input
              v-model="oldPassword"
              type="password"
              required
              autocomplete="current-password"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              placeholder="请输入当前使用的密码"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">新密码（至少 6 位）</label>
            <input
              v-model="newPassword"
              type="password"
              required
              minlength="6"
              autocomplete="new-password"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              placeholder="建议使用字母 + 数字组合"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">确认新密码</label>
            <input
              v-model="confirmPassword"
              type="password"
              required
              minlength="6"
              autocomplete="new-password"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              placeholder="请再次输入新密码"
            />
          </div>

          <p v-if="errorMsg" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ errorMsg }}
          </p>
          <p
            v-if="successMsg"
            class="text-sm text-emerald-700 bg-emerald-50 px-3 py-2 rounded-lg flex items-center gap-1.5"
          >
            <CheckCircle2 class="w-4 h-4" /> {{ successMsg }}
          </p>

          <div class="flex justify-end gap-2 pt-2">
            <button
              v-if="!forced"
              type="button"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="submitting"
              class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-medium transition"
            >
              {{ submitting ? '保存中...' : '确认修改' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
