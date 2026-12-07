<script setup lang="ts">
import { ref, watch } from 'vue';
import { KeyRound, X, Check, Copy } from 'lucide-vue-next';
import { apiPost, ApiError } from '@/api/client';
import type { MatchmakerAdminItem } from '@/types';

const props = defineProps<{
  open: boolean;
  target: MatchmakerAdminItem | null;
  orgName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'reset'): void;
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

const resetCustomPassword = ref('');
const resetSubmitting = ref(false);
const resetError = ref('');
const resetTempPassword = ref('');
const copied = ref(false);

watch(
  () => [props.open, props.target?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      resetCustomPassword.value = '';
      resetError.value = '';
      resetTempPassword.value = '';
      copied.value = false;
    }
  }
);

function handleClose() {
  resetTempPassword.value = '';
  emit('close');
}

async function confirmResetPassword() {
  if (!props.target) return;
  resetError.value = '';
  const custom = resetCustomPassword.value.trim();
  if (custom && custom.length < 6) {
    resetError.value = '自定义临时密码长度不能少于 6 位';
    return;
  }
  resetSubmitting.value = true;
  try {
    const res = await apiPost<{ ok: true; tempPassword: string }>(
      `/api/admin/matchmakers/${props.target.id}/reset-password`,
      custom ? { newPassword: custom } : {}
    );
    resetTempPassword.value = res.tempPassword;
    emit('toast', `已为「${props.target.displayName}」重置登录密码`, 'success');
    emit('reset');
  } catch (err) {
    resetError.value = err instanceof ApiError ? err.message : '重置密码失败';
  } finally {
    resetSubmitting.value = false;
  }
}

function buildResetShareText(): string {
  if (!props.target || !resetTempPassword.value) return '';
  return [
    `【${props.orgName || '良缘婚恋工作室'}】密码已重置`,
    `登录地址：${window.location.origin}/login`,
    `登录账号：${props.target.username}`,
    `临时密码：${resetTempPassword.value}`,
    `请使用上述临时密码登录，登录后系统将提示设置新密码。`,
  ].join('\n');
}

async function copyTempPassword() {
  try {
    await navigator.clipboard.writeText(buildResetShareText());
    copied.value = true;
    emit('toast', '已复制临时密码与登录信息', 'success');
    window.setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    emit('toast', '复制失败，请手动选中复制', 'error');
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && target"
      class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="handleClose"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <KeyRound class="w-4 h-4" />
            </div>
            <h3 class="font-semibold text-slate-900">一键重置登录密码</h3>
          </div>
          <button
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            @click="handleClose"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Success State -->
        <div v-if="resetTempPassword" class="p-5 space-y-4">
          <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
            密码已重置！请复制下方临时密码发送给 <strong>{{ target.displayName }}</strong>，其下次登录后系统会自动提示修改新密码。
          </div>

          <div class="rounded-2xl bg-slate-900 text-white p-4 space-y-2.5">
            <div class="flex items-center justify-between text-xs text-slate-400">
              <span>登录账号</span>
              <span class="font-mono text-sm text-white select-all">{{ target.username }}</span>
            </div>
            <div class="flex items-center justify-between pt-2 border-t border-slate-800">
              <span class="text-xs text-slate-400">新临时密码</span>
              <code class="px-3 py-1 rounded-lg bg-amber-500/20 text-amber-200 text-base font-bold tracking-wider select-all">
                {{ resetTempPassword }}
              </code>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              class="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition"
              @click="copyTempPassword"
            >
              <Check v-if="copied" class="w-4 h-4" />
              <Copy v-else class="w-4 h-4" />
              复制新密码发给红娘
            </button>
            <button
              type="button"
              class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="handleClose"
            >
              关闭
            </button>
          </div>
        </div>

        <!-- Confirm Form -->
        <form v-else class="p-5 space-y-4" @submit.prevent="confirmResetPassword">
          <p class="text-sm text-slate-700 leading-relaxed">
            即将重置 <strong>{{ target.displayName }}</strong>（@{{ target.username }}）的登录密码。原密码将立即失效，无需短信验证码即可帮助红娘快速找回账号。
          </p>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              自定义临时密码（选填，留空自动生成）
            </label>
            <input
              v-model="resetCustomPassword"
              type="text"
              autocomplete="off"
              placeholder="留空自动生成随机强密码"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <p v-if="resetError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ resetError }}
          </p>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="resetSubmitting"
              class="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-semibold transition"
            >
              {{ resetSubmitting ? '重置中...' : '确认重置密码' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
