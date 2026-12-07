<script setup lang="ts">
import { ref } from 'vue';
import LegalPolicyModal from '@/components/LegalPolicyModal.vue';

withDefaults(
  defineProps<{
    icpNumber?: string;
    compact?: boolean;
    orgName?: string;
    showLegalLinks?: boolean;
  }>(),
  {
    icpNumber: '鲁ICP备2026008608号-1',
    compact: false,
    orgName: '非诚勿扰婚恋',
    showLegalLinks: true,
  }
);

const legalOpen = ref(false);
const legalTab = ref<'privacy' | 'terms'>('privacy');

function openLegal(tab: 'privacy' | 'terms') {
  legalTab.value = tab;
  legalOpen.value = true;
}
</script>

<template>
  <footer
    class="text-center text-xs text-slate-400"
    :class="compact ? 'pt-1.5' : 'py-4'"
  >
    <div class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
      <a
        href="https://beian.miit.gov.cn/"
        target="_blank"
        rel="noopener noreferrer"
        class="hover:text-slate-600 transition underline-offset-2 hover:underline"
      >
        {{ icpNumber }}
      </a>
      <template v-if="showLegalLinks">
        <span class="text-slate-300">·</span>
        <button
          type="button"
          class="hover:text-slate-600 transition underline-offset-2 hover:underline"
          @click="openLegal('privacy')"
        >
          隐私保护政策
        </button>
        <span class="text-slate-300">·</span>
        <button
          type="button"
          class="hover:text-slate-600 transition underline-offset-2 hover:underline"
          @click="openLegal('terms')"
        >
          用户服务协议
        </button>
      </template>
    </div>

    <LegalPolicyModal
      :open="legalOpen"
      :initial-tab="legalTab"
      :org-name="orgName"
      @close="legalOpen = false"
    />
  </footer>
</template>
