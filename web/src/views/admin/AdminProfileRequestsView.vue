<script setup lang="ts">
import { FileCheck2 } from 'lucide-vue-next';
import ProfileChangeRequestsPanel from '@/components/ProfileChangeRequestsPanel.vue';
</script>

<template>
  <div class="space-y-5">
    <div class="flex items-start gap-3">
      <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center shrink-0 mt-0.5">
        <FileCheck2 class="w-5 h-5" />
      </div>
      <div>
        <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          全公司资料变更审核
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          审核全公司嘉宾自助提交的档案补充与照片更新申请，严把信息真实性与隐私脱敏关。
        </p>
      </div>
    </div>

    <ProfileChangeRequestsPanel mode="admin" />
  </div>
</template>
