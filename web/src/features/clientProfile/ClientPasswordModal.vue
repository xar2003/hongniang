<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Lock, Eye, EyeOff, AlertCircle, Loader2, X } from 'lucide-vue-next';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

const props = defineProps<{
  open: boolean;
  ownerMatchmakerName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'changed', message: string): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const form = reactive({
  oldPassword: '',
  newPassword: '',
  confirmPassword: '',
});
const showOldPwd = ref(false);
const showNewPwd = ref(false);
const saving = ref(false);
const errorMsg = ref('');

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      form.oldPassword = '';
      form.newPassword = '';
      form.confirmPassword = '';
      showOldPwd.value = false;
      showNewPwd.value = false;
      errorMsg.value = '';
    }
  }
);

function handleClose() {
  if (saving.value) return;
  emit('close');
}

async function handleSubmit() {
  errorMsg.value = '';
  if (!form.oldPassword) {
    errorMsg.value = '请输入当前登录密码';
    return;
  }
  if (form.newPassword.length < 6 || form.newPassword.length > 32) {
    errorMsg.value = '新密码长度须为 6~32 位字符';
    return;
  }
  if (form.newPassword !== form.confirmPassword) {
    errorMsg.value = '两次输入的新密码不一致，请核对';
    return;
  }

  saving.value = true;
  try {
    await clientPost<{ ok: true }>('/api/client/auth/change-password', {
      oldPassword: form.oldPassword,
      newPassword: form.newPassword,
    });
    emit('changed', '交友圈登录密码已修改成功！');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    errorMsg.value = err instanceof ApiError ? err.message : '修改密码失败，请核对当前密码';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="handleClose"
      >
        <div class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-200" />
          </div>

          <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2 shrink-0">
            <div>
              <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
                <Lock class="w-4 h-4 text-[#c41010]" />
                <span>修改交友圈登录密码</span>
              </h3>
              <p class="text-xs text-stone-500 mt-0.5">
                如忘记原密码，请联系专属红娘（{{ ownerMatchmakerName || '红娘老师' }}）一键重置
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭弹窗"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[38px] min-h-[38px] flex items-center justify-center"
              @click="handleClose"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <form
            id="client-password-modal-form"
            class="flex-1 overflow-y-auto p-5 space-y-4"
            @submit.prevent="handleSubmit"
            novalidate
          >
            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">当前密码</label>
              <div class="relative">
                <input
                  v-model="form.oldPassword"
                  :type="showOldPwd ? 'text' : 'password'"
                  autocomplete="current-password"
                  placeholder="请输入当前密码"
                  class="w-full min-h-[44px] rounded-xl border border-stone-200 pl-3.5 pr-10 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                />
                <button
                  type="button"
                  class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-600"
                  :aria-label="showOldPwd ? '隐藏密码' : '显示密码'"
                  @click="showOldPwd = !showOldPwd"
                >
                  <EyeOff v-if="showOldPwd" class="w-4 h-4" />
                  <Eye v-else class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">新密码 (6~32位)</label>
              <div class="relative">
                <input
                  v-model="form.newPassword"
                  :type="showNewPwd ? 'text' : 'password'"
                  autocomplete="new-password"
                  placeholder="设置 6~32 位新密码"
                  class="w-full min-h-[44px] rounded-xl border border-stone-200 pl-3.5 pr-10 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                />
                <button
                  type="button"
                  class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-stone-400 hover:text-stone-600"
                  :aria-label="showNewPwd ? '隐藏新密码' : '显示新密码'"
                  @click="showNewPwd = !showNewPwd"
                >
                  <EyeOff v-if="showNewPwd" class="w-4 h-4" />
                  <Eye v-else class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">确认新密码</label>
              <input
                v-model="form.confirmPassword"
                :type="showNewPwd ? 'text' : 'password'"
                autocomplete="new-password"
                placeholder="再次输入新密码"
                class="w-full min-h-[44px] rounded-xl border border-stone-200 px-3.5 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              />
            </div>

            <div
              v-if="errorMsg"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ errorMsg }}</span>
            </div>
          </form>

          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              :disabled="saving"
              class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              form="client-password-modal-form"
              :disabled="saving"
              class="flex-1 min-h-[46px] rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
            >
              <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
              <span>{{ saving ? '正在修改...' : '确认修改密码' }}</span>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
