<script setup lang="ts">
import { HeartHandshake } from 'lucide-vue-next';
import MatchRequestsPanel from '@/components/MatchRequestsPanel.vue';
</script>

<template>
  <div class="space-y-5">
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
          <HeartHandshake class="w-5 h-5" />
        </div>
        <div>
          <h2 class="text-lg font-bold text-slate-900">我的牵线意向单</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            名下客户在「非诚勿扰交友圈」提交的一对一牵线请求将自动流转到此处，请及时跟进并回复进度。
          </p>
        </div>
      </div>
    </section>

    <MatchRequestsPanel mode="matchmaker" />
  </div>
</template>
