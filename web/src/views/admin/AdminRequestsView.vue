<script setup lang="ts">
import { HeartHandshake } from 'lucide-vue-next';
import MatchRequestsPanel from '@/components/MatchRequestsPanel.vue';
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-start gap-3">
      <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center shrink-0 mt-0.5">
        <HeartHandshake class="w-5 h-5" />
      </div>
      <div>
        <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          全公司牵线意向单
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          全局查看全公司嘉宾在交友圈发起的牵线意向与双向奔赴提醒，支持跨红娘协调处理并同步客户端进度。
        </p>
      </div>
    </div>

    <MatchRequestsPanel mode="admin" />
  </div>
</template>
