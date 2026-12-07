<script setup lang="ts">
import { Ban, X } from 'lucide-vue-next';
import ClientBlockedListCard from './ClientBlockedListCard.vue';

defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="emit('close')"
      >
        <div class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-200" />
          </div>

          <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2 shrink-0">
            <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
              <Ban class="w-4 h-4 text-[#c41010]" />
              <span>已屏蔽名单管理</span>
            </h3>
            <button
              type="button"
              aria-label="关闭弹窗"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[38px] min-h-[38px] flex items-center justify-center"
              @click="emit('close')"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-4 sm:p-5 pb-safe">
            <ClientBlockedListCard always-expanded />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
