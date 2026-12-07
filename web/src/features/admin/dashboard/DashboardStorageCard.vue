<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import {
  HardDrive,
  Database,
  Image as ImageIcon,
  Fingerprint,
  ArrowRight,
} from 'lucide-vue-next';
import { formatBytes } from '@/api/client';
import type { StorageStatus, StorageAlertLevel } from '@/types';

const props = defineProps<{
  storage: StorageStatus | null;
}>();

const storageMeta = computed(() => {
  const level: StorageAlertLevel = props.storage?.level || 'ok';
  const map: Record<
    StorageAlertLevel,
    { label: string; badgeClass: string; barClass: string; textClass: string }
  > = {
    ok: {
      label: '状态健康',
      badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-700',
    },
    warn: {
      label: '预警 · 建议清理',
      badgeClass: 'bg-amber-50 text-amber-700 ring-amber-600/25',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-700',
    },
    critical: {
      label: '告急 · 尽快清理',
      badgeClass: 'bg-red-50 text-red-700 ring-red-600/25',
      barClass: 'bg-red-500',
      textClass: 'text-red-700',
    },
    blocked: {
      label: '已熔断 · 暂停传图',
      badgeClass: 'bg-rose-100 text-rose-800 ring-rose-700/30',
      barClass: 'bg-rose-700',
      textClass: 'text-rose-800',
    },
  };
  return map[level];
});
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
      <div class="flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
          <HardDrive class="w-5 h-5" />
        </div>
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">40G 服务器磁盘容量监控</h2>
            <span
              v-if="storage"
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
              :class="storageMeta.badgeClass"
            >
              {{ storageMeta.label }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            达到 {{ storage?.warnPercent ?? 70 }}% 提醒 · {{ storage?.criticalPercent ?? 85 }}% 红色预警 ·
            {{ storage?.blockPercent ?? 95 }}% 自动熔断暂停传图
          </p>
        </div>
      </div>

      <RouterLink
        to="/admin/storage"
        class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition shrink-0"
        :class="
          storage && storage.level !== 'ok'
            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-xs'
            : 'bg-slate-900 hover:bg-slate-800 text-white'
        "
      >
        导出与清理
        <ArrowRight class="w-3.5 h-3.5" />
      </RouterLink>
    </div>

    <div v-if="storage" class="space-y-4">
      <!-- Progress Bar -->
      <div>
        <div class="flex items-baseline justify-between text-sm mb-1.5">
          <span class="font-medium text-slate-700">
            已用 <strong class="text-slate-900 tabular-nums">{{ formatBytes(storage.usedBytes) }}</strong>
            <span class="text-slate-400 mx-1">/</span>
            配额 <span class="tabular-nums">{{ formatBytes(storage.quotaBytes) }}</span>
          </span>
          <span class="font-bold tabular-nums" :class="storageMeta.textClass">
            {{ storage.usagePercent.toFixed(1) }}%
            <span class="text-xs font-normal text-slate-500 ml-1">
              （剩余 {{ formatBytes(storage.freeBytes) }}）
            </span>
          </span>
        </div>

        <div class="relative w-full h-3.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/70">
          <div
            class="h-full rounded-full transition-all duration-500"
            :class="storageMeta.barClass"
            :style="{ width: `${Math.min(100, Math.max(1.5, storage.usagePercent))}%` }"
          />
          <div
            class="absolute top-0 bottom-0 w-px bg-amber-500/60"
            :style="{ left: `${storage.warnPercent}%` }"
            :title="`提醒线 ${storage.warnPercent}%`"
          />
          <div
            class="absolute top-0 bottom-0 w-px bg-red-500/70"
            :style="{ left: `${storage.criticalPercent}%` }"
            :title="`预警线 ${storage.criticalPercent}%`"
          />
        </div>
      </div>

      <!-- Storage Breakdown -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="rounded-xl bg-slate-50 border border-slate-200/60 px-4 py-3 flex items-center gap-3">
          <div class="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <ImageIcon class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <div class="text-xs text-slate-500">上传照片占用</div>
            <div class="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
              {{ formatBytes(storage.uploadsBytes) }}
              <span class="text-xs font-normal text-slate-500">({{ storage.totalPhotos }} 张)</span>
            </div>
          </div>
        </div>

        <div class="rounded-xl bg-slate-50 border border-slate-200/60 px-4 py-3 flex items-center gap-3">
          <div class="w-9 h-9 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
            <Database class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <div class="text-xs text-slate-500">SQLite 数据库占用</div>
            <div class="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
              {{ formatBytes(storage.dbBytes) }}
              <span class="text-xs font-normal text-slate-500">({{ storage.totalSubmissions }} 条档案)</span>
            </div>
          </div>
        </div>

        <div class="rounded-xl bg-slate-50 border border-slate-200/60 px-4 py-3 flex items-center gap-3">
          <div class="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Fingerprint class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <div class="text-xs text-slate-500">防撞单归属指纹</div>
            <div class="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
              {{ storage.totalFingerprints }} 条
              <span class="text-xs font-normal text-emerald-600">（清理不丢失）</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="py-6 text-center text-sm text-slate-400">正在获取磁盘容量数据...</div>
  </section>
</template>
