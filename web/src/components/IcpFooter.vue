<script setup lang="ts">
withDefaults(
  defineProps<{
    icpNumber?: string;
    compact?: boolean;
  }>(),
  {
    icpNumber: '鲁ICP备2026008608号-1',
    compact: false,
  }
);
</script>

<template>
  <footer
    class="text-center text-xs text-slate-400"
    :class="compact ? 'pt-1.5' : 'py-4'"
  >
    <a
      href="https://beian.miit.gov.cn/"
      target="_blank"
      rel="noopener noreferrer"
      class="hover:text-slate-600 transition underline-offset-2 hover:underline"
    >
      {{ icpNumber }}
    </a>
  </footer>
</template>
