<script setup lang="ts">
import { FileCheck2 } from 'lucide-vue-next';
import ProfileChangeRequestsPanel from '@/components/ProfileChangeRequestsPanel.vue';
</script>

<template>
  <div class="space-y-5">
    <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
          <FileCheck2 class="w-5 h-5" />
        </div>
        <div>
          <h2 class="text-lg font-bold text-slate-900">嘉宾资料变更审核</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            名下客户在交友圈主页自助提交的资料补充、昵称调整或新照片上传将流转到此处，审核通过后即时同步上墙。
          </p>
        </div>
      </div>
    </section>

    <ProfileChangeRequestsPanel mode="matchmaker" />
  </div>
</template>
