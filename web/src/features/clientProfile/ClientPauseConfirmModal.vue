<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { PauseCircle, X, AlertCircle, Loader2 } from 'lucide-vue-next';
import type { ClientSelfProfile } from '@/types';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

interface ClientPauseResponse {
  ok: true;
  profile?: ClientSelfProfile;
  message?: string;
}

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'paused', message: string): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const submitting = ref(false);
const errorMsg = ref('');

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      errorMsg.value = '';
    }
  }
);

function handleClose() {
  if (submitting.value) return;
  emit('close');
}

async function confirmSelfPause() {
  if (submitting.value) return;
  errorMsg.value = '';
  submitting.value = true;
  try {
    const res = await clientPost<ClientPauseResponse>('/api/client/me/pause', {});
    if (res.profile) {
      clientAuth.profile = res.profile;
    }
    await clientAuth.fetchMe(true);
    emit(
      'paused',
      res.message ||
        '已开启「暂时隐身」，您的卡片已立即从交友圈大厅下架保护。后续如需重新上墙请联系专属红娘。'
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    errorMsg.value = err instanceof ApiError ? err.message : '操作失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="handleClose"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-stone-200" />
        </div>
        <div class="px-5 py-4 border-b border-stone-100 flex items-center justify-between shrink-0">
          <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
            <PauseCircle class="w-5 h-5 text-[#c8923b]" />
            确认开启「暂时隐身」？
          </h3>
          <button
            type="button"
            aria-label="关闭弹窗"
            class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[40px] min-h-[40px] flex items-center justify-center"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-5 pb-safe space-y-4">
          <div class="rounded-2xl bg-[#fdf8ee] border border-[#e8cc92]/80 p-4 text-xs sm:text-sm text-[#7a5215] leading-relaxed">
            开启暂时隐身后，您的卡片将立即从交友圈大厅下架不再对外展示；后续如需重新上墙，请联系专属红娘核验开启。
          </div>

          <div
            v-if="errorMsg"
            class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>

          <div class="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              :disabled="submitting"
              class="flex-1 min-h-[46px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-600 text-sm font-semibold transition"
              @click="handleClose"
            >
              暂不隐身
            </button>
            <button
              type="button"
              :disabled="submitting"
              class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition"
              @click="confirmSelfPause"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <span>{{ submitting ? '处理中...' : '确认暂时隐身' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
