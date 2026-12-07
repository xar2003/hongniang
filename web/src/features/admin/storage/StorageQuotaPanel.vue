<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  HardDrive,
  RefreshCw,
  Database,
  Image as ImageIcon,
  Fingerprint,
  Users,
  ChevronDown,
} from 'lucide-vue-next';
import { formatBytes } from '@/api/client';
import type { StorageStatus, StorageAlertLevel } from '@/types';

const props = defineProps<{
  storage: StorageStatus | null;
  loading: boolean;
  error: string;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
}>();

const expanded = ref(false);

const storageMeta = computed(() => {
  const level: StorageAlertLevel = props.storage?.level || 'ok';
  const map: Record<
    StorageAlertLevel,
    { label: string; badgeClass: string; barClass: string; accentText: string }
  > = {
    ok: {
      label: '空间充裕',
      badgeClass: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
      barClass: 'bg-emerald-500',
      accentText: 'text-emerald-700',
    },
    warn: {
      label: '黄色提醒 · 建议近期备份清理',
      badgeClass: 'bg-amber-50 text-amber-700 ring-amber-600/25',
      barClass: 'bg-amber-500',
      accentText: 'text-amber-700',
    },
    critical: {
      label: '红色预警 · 请尽快备份清理',
      badgeClass: 'bg-red-50 text-red-700 ring-red-600/25',
      barClass: 'bg-red-500',
      accentText: 'text-red-700',
    },
    blocked: {
      label: '严重熔断 · 已暂停客户传图',
      badgeClass: 'bg-rose-100 text-rose-800 ring-rose-700/30',
      barClass: 'bg-rose-700',
      accentText: 'text-rose-800',
    },
  };
  return map[level];
});

const maxMonthlyPhotoBytes = computed(() => {
  const list = props.storage?.monthlyBreakdown || [];
  return list.reduce((max, row) => Math.max(max, row.photoBytes), 0);
});
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <button
      type="button"
      :aria-expanded="expanded"
      class="w-full px-5 py-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left cursor-pointer"
      :class="expanded ? 'border-b border-slate-100' : ''"
      @click="expanded = !expanded"
    >
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
          <HardDrive class="w-5 h-5" />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">一、40G 服务器空间实时监控</h2>
            <span
              v-if="storage"
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
              :class="storageMeta.badgeClass"
            >
              {{ storageMeta.label }}
            </span>
            <span
              v-if="storage"
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 tabular-nums"
            >
              已用 {{ storage.usagePercent.toFixed(1) }}% · 剩余 {{ formatBytes(storage.freeBytes) }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            默认折叠 · 照片采用 WebP 自动压缩存储，建议在空间使用达到 70% 时按季度归档备份
          </p>
        </div>
      </div>

      <span
        class="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200/90 rounded-lg px-2.5 py-1.5 shrink-0 self-start sm:self-center"
      >
        <span>{{ expanded ? '收起监控' : '点击展开查看' }}</span>
        <ChevronDown
          class="w-4 h-4 transition-transform duration-200"
          :class="expanded ? 'rotate-180' : ''"
        />
      </span>
    </button>

    <div v-if="expanded" class="p-5 space-y-5">
      <div class="flex items-center justify-end">
        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition cursor-pointer"
          @click="emit('refresh')"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
          刷新实时空间
        </button>
      </div>
      <div
        v-if="error"
        class="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700"
      >
        {{ error }}
      </div>

      <template v-if="storage">
        <!-- Large Visual Gauge -->
        <div class="rounded-2xl bg-slate-50/90 border border-slate-200/70 p-4 sm:p-5 space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
            <div class="text-sm text-slate-600">
              已使用
              <strong class="text-xl text-slate-900 tabular-nums mx-1">
                {{ formatBytes(storage.usedBytes) }}
              </strong>
              / 总配额
              <strong class="text-slate-800 tabular-nums">{{ formatBytes(storage.quotaBytes) }}</strong>
            </div>
            <div class="flex items-baseline gap-2">
              <span class="text-2xl font-extrabold tabular-nums" :class="storageMeta.accentText">
                {{ storage.usagePercent.toFixed(1) }}%
              </span>
              <span class="text-xs text-slate-500 tabular-nums">
                剩余可用 {{ formatBytes(storage.freeBytes) }}
              </span>
            </div>
          </div>

          <div class="relative w-full h-4 bg-slate-200/80 rounded-full overflow-hidden">
            <div
              class="h-full rounded-full transition-all duration-500"
              :class="storageMeta.barClass"
              :style="{ width: `${Math.min(100, Math.max(1.5, storage.usagePercent))}%` }"
            />
            <div
              class="absolute top-0 bottom-0 w-0.5 bg-amber-600/70"
              :style="{ left: `${storage.warnPercent}%` }"
              :title="`提醒线 ${storage.warnPercent}%`"
            />
            <div
              class="absolute top-0 bottom-0 w-0.5 bg-red-600/80"
              :style="{ left: `${storage.criticalPercent}%` }"
              :title="`预警线 ${storage.criticalPercent}%`"
            />
            <div
              class="absolute top-0 bottom-0 w-0.5 bg-rose-900/90"
              :style="{ left: `${storage.blockPercent}%` }"
              :title="`熔断线 ${storage.blockPercent}%`"
            />
          </div>

          <div class="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-slate-500">
            <span>提醒线：{{ storage.warnPercent }}%</span>
            <span>严重预警线：{{ storage.criticalPercent }}%</span>
            <span>熔断暂停传图线：{{ storage.blockPercent }}%</span>
          </div>
        </div>

        <!-- Exact Breakdown Grid -->
        <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div class="rounded-xl border border-slate-200/80 p-3.5 bg-white">
            <div class="flex items-center gap-1.5 text-xs text-slate-500">
              <ImageIcon class="w-3.5 h-3.5 text-rose-500" />
              照片总占用
            </div>
            <div class="text-base font-bold text-slate-900 tabular-nums mt-1.5">
              {{ formatBytes(storage.uploadsBytes) }}
            </div>
          </div>

          <div class="rounded-xl border border-slate-200/80 p-3.5 bg-white">
            <div class="flex items-center gap-1.5 text-xs text-slate-500">
              <Database class="w-3.5 h-3.5 text-sky-500" />
              SQLite 数据库
            </div>
            <div class="text-base font-bold text-slate-900 tabular-nums mt-1.5">
              {{ formatBytes(storage.dbBytes) }}
            </div>
          </div>

          <div class="rounded-xl border border-slate-200/80 p-3.5 bg-white">
            <div class="flex items-center gap-1.5 text-xs text-slate-500">
              <Users class="w-3.5 h-3.5 text-slate-500" />
              总客户记录
            </div>
            <div class="text-base font-bold text-slate-900 tabular-nums mt-1.5">
              {{ storage.totalSubmissions }} 条
            </div>
          </div>

          <div class="rounded-xl border border-slate-200/80 p-3.5 bg-white">
            <div class="flex items-center gap-1.5 text-xs text-slate-500">
              <ImageIcon class="w-3.5 h-3.5 text-amber-500" />
              总照片张数
            </div>
            <div class="text-base font-bold text-slate-900 tabular-nums mt-1.5">
              {{ storage.totalPhotos }} 张
            </div>
          </div>

          <div class="rounded-xl border border-emerald-200/80 p-3.5 bg-emerald-50/40 col-span-2 lg:col-span-1">
            <div class="flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <Fingerprint class="w-3.5 h-3.5" />
              保护期归属指纹
            </div>
            <div class="text-base font-bold text-emerald-800 tabular-nums mt-1.5">
              {{ storage.totalFingerprints }} 条
            </div>
          </div>
        </div>

        <!-- Monthly Breakdown Table -->
        <div>
          <h3 class="text-sm font-semibold text-slate-800 mb-2.5">按月客户数据与照片空间分布</h3>
          <div class="rounded-xl border border-slate-200/80 overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full min-w-[540px] text-left border-collapse text-sm">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
                    <th class="py-2.5 pl-4 pr-3">月份</th>
                    <th class="py-2.5 px-3 text-right">新增客户数</th>
                    <th class="py-2.5 px-3 text-right">照片张数</th>
                    <th class="py-2.5 px-3 text-right">照片占用空间</th>
                    <th class="py-2.5 pl-3 pr-4 w-44">空间占比参考</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  <tr v-if="!storage.monthlyBreakdown || !storage.monthlyBreakdown.length">
                    <td colspan="5" class="py-6 text-center text-xs text-slate-400">
                      暂无按月数据分布记录
                    </td>
                  </tr>
                  <tr
                    v-for="row in storage.monthlyBreakdown || []"
                    :key="row.month"
                    class="hover:bg-slate-50/80"
                  >
                    <td class="py-2.5 pl-4 pr-3 font-mono font-medium text-slate-800">
                      {{ row.month }}
                    </td>
                    <td class="py-2.5 px-3 text-right tabular-nums text-slate-700">
                      {{ row.submissionCount }}
                    </td>
                    <td class="py-2.5 px-3 text-right tabular-nums text-slate-700">
                      {{ row.photoCount }}
                    </td>
                    <td class="py-2.5 px-3 text-right font-semibold tabular-nums text-slate-900">
                      {{ formatBytes(row.photoBytes) }}
                    </td>
                    <td class="py-2.5 pl-3 pr-4">
                      <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          class="h-full bg-rose-500/80 rounded-full"
                          :style="{
                            width:
                              maxMonthlyPhotoBytes > 0
                                ? `${Math.max(3, Math.round((row.photoBytes / maxMonthlyPhotoBytes) * 100))}%`
                                : '0%',
                          }"
                        />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </template>

      <div v-else-if="loading" class="py-8 text-center text-sm text-slate-400">
        正在加载服务器磁盘信息...
      </div>
    </div>
  </section>
</template>
