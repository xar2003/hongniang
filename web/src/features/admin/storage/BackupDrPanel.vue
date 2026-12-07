<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  Archive,
  RefreshCw,
  ShieldCheck,
  Database,
  Clock,
  Cloud,
  ChevronUp,
  ChevronDown,
  Terminal,
  Copy,
  Check,
} from 'lucide-vue-next';
import { apiGet, ApiError, formatBytes, formatDateTime } from '@/api/client';
import type { AdminBackupsResponse, BackupFileInfo } from '@/types';

const emit = defineEmits<{
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

const WORKBENCH_PULL_CMD = 'pwsh -File deploy/pull-backup-workbench.ps1 -RunFreshBackupFirst';
const OSS_SYNC_SCRIPT = '/opt/hongniang/deploy/backup-to-oss.sh';

const expanded = ref(false);
const backupsLoading = ref(false);
const backupsError = ref('');
const backups = ref<AdminBackupsResponse | null>(null);
const offsiteGuideOpen = ref(false);
const copiedCmdKey = ref('');

const sortedBackupItems = computed<BackupFileInfo[]>(() => {
  const list = backups.value?.items || [];
  return [...list].sort(
    (a, b) => new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime()
  );
});

const latestBackup = computed<BackupFileInfo | null>(() => sortedBackupItems.value[0] ?? null);

async function loadBackups() {
  backupsLoading.value = true;
  backupsError.value = '';
  try {
    backups.value = await apiGet<AdminBackupsResponse>('/api/admin/backups');
  } catch (err) {
    backupsError.value = err instanceof ApiError ? err.message : '获取数据库冷备清单失败';
  } finally {
    backupsLoading.value = false;
  }
}

async function copyCommand(text: string, key: string, label = '命令已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    copiedCmdKey.value = key;
    emit('toast', label, 'success');
    window.setTimeout(() => {
      if (copiedCmdKey.value === key) copiedCmdKey.value = '';
    }, 1800);
  } catch {
    emit('toast', '复制失败，请手动选中复制', 'error');
  }
}

onMounted(() => {
  void loadBackups();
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
        <div class="w-10 h-10 rounded-xl bg-linear-to-br from-[#C41010] to-[#9F0D0D] text-white flex items-center justify-center shrink-0 shadow-xs">
          <Archive class="w-5 h-5" />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">三、📦 数据库冷备与异地灾备</h2>
            <span
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20"
            >
              每日 03:30 自动 SQLite WAL 冷备
            </span>
            <span
              v-if="backups"
              class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600 tabular-nums"
            >
              {{ sortedBackupItems.length }} 份 · {{ formatBytes(backups.totalBytes) }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            默认折叠 · 服务器每日自动生成一致性冷备，支持 Workbench 拉回本地或阿里云 OSS 异地容灾
          </p>
        </div>
      </div>

      <span
        class="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200/90 rounded-lg px-2.5 py-1.5 shrink-0 self-start sm:self-center"
      >
        <span>{{ expanded ? '收起冷备' : '点击展开查看' }}</span>
        <ChevronDown
          class="w-4 h-4 transition-transform duration-200"
          :class="expanded ? 'rotate-180' : ''"
        />
      </span>
    </button>

    <div v-if="expanded" class="p-5 space-y-5">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <span v-if="backups?.backupDir" class="text-xs font-mono text-slate-400">
          备份目录：{{ backups.backupDir }}
        </span>
        <span v-else class="text-xs text-slate-400">服务器自动冷备清单</span>
        <button
          type="button"
          :disabled="backupsLoading"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition cursor-pointer shrink-0"
          @click="loadBackups"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': backupsLoading }" />
          刷新备份清单
        </button>
      </div>
      <div
        v-if="backupsError"
        class="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-2"
      >
        <span>{{ backupsError }}</span>
        <button
          type="button"
          class="text-xs font-semibold underline hover:text-rose-900 shrink-0"
          @click="loadBackups"
        >
          重试
        </button>
      </div>

      <!-- Backup Status Summary Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-4 py-3.5">
          <div class="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
            <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
            自动冷备计划
          </div>
          <div class="text-sm font-bold text-slate-900 mt-1.5">
            每日 03:30 自动 SQLite WAL 冷备
          </div>
          <div class="text-[11px] text-emerald-700/85 mt-0.5">
            在线无锁快照，不中断业务访问
          </div>
        </div>

        <div class="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3.5">
          <div class="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Database class="w-4 h-4 text-[#C41010] shrink-0" />
            现有冷备份数与总占用
          </div>
          <div class="text-base font-bold text-slate-900 tabular-nums mt-1.5">
            {{ backups ? `${sortedBackupItems.length} 份` : '-' }}
            <span v-if="backups" class="text-xs font-semibold text-[#A87526] ml-1.5">
              ({{ formatBytes(backups.totalBytes) }})
            </span>
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5">
            按最近修改时间倒序展示
          </div>
        </div>

        <div class="rounded-xl border border-slate-200/80 bg-slate-50/70 px-4 py-3.5">
          <div class="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Clock class="w-4 h-4 text-amber-600 shrink-0" />
            最近一次冷备时间
          </div>
          <div class="text-sm font-bold text-slate-900 tabular-nums mt-1.5">
            {{ latestBackup ? formatDateTime(latestBackup.modifiedAt) : backups ? '暂无冷备文件' : '-' }}
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5 truncate" :title="latestBackup?.filename || ''">
            {{ latestBackup ? latestBackup.filename : '等待首次定时任务或手动冷备' }}
          </div>
        </div>
      </div>

      <!-- Existing Backup Files Compact Table -->
      <div>
        <h3 class="text-sm font-semibold text-slate-800 mb-2.5">服务器冷备文件清单</h3>
        <div class="rounded-xl border border-slate-200/80 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full min-w-[520px] text-left border-collapse text-sm">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
                  <th class="py-2.5 pl-4 pr-3">冷备文件名</th>
                  <th class="py-2.5 px-3 text-right">文件体积</th>
                  <th class="py-2.5 pl-3 pr-4 text-right">生成 / 修改时间</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-if="backupsLoading && !backups">
                  <td colspan="3" class="py-6 text-center text-xs text-slate-400">
                    正在读取服务器冷备文件清单...
                  </td>
                </tr>
                <tr v-else-if="!sortedBackupItems.length">
                  <td colspan="3" class="py-6 text-center text-xs text-slate-400">
                    当前备份目录暂无冷备文件，可等待 03:30 定时冷备或通过下方 Workbench 命令立即触发冷备并拉回本地
                  </td>
                </tr>
                <tr
                  v-for="(file, idx) in sortedBackupItems"
                  :key="file.filename"
                  class="hover:bg-slate-50/80"
                >
                  <td class="py-2.5 pl-4 pr-3 font-mono text-xs text-slate-800">
                    <div class="flex items-center gap-2">
                      <span class="truncate">{{ file.filename }}</span>
                      <span
                        v-if="idx === 0"
                        class="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[10px] font-sans font-semibold shrink-0"
                      >
                        最新
                      </span>
                    </div>
                  </td>
                  <td class="py-2.5 px-3 text-right font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                    {{ formatBytes(file.sizeBytes) }}
                  </td>
                  <td class="py-2.5 pl-3 pr-4 text-right text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {{ formatDateTime(file.modifiedAt) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Expandable Offsite Disaster Recovery One-Click Guide -->
      <div class="rounded-2xl border border-[#F0D7A3] bg-linear-to-br from-[#FDF8EE]/80 via-white to-slate-50/70 overflow-hidden">
        <button
          type="button"
          class="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#FDF8EE]/80 transition"
          @click="offsiteGuideOpen = !offsiteGuideOpen"
        >
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-[#FDF8EE] border border-[#F0D7A3] text-[#A87526] flex items-center justify-center shrink-0">
              <Cloud class="w-4 h-4" />
            </div>
            <div>
              <h3 class="text-sm font-semibold text-slate-900">异地灾备一键操作指引</h3>
              <p class="text-xs text-slate-500 mt-0.5">
                推荐配合本地拉回或阿里云 OSS 低频存储，确保即使单台 ECS 意外损坏也能分钟级完整恢复
              </p>
            </div>
          </div>
          <span class="inline-flex items-center gap-1 text-xs font-semibold text-[#A87526] shrink-0">
            {{ offsiteGuideOpen ? '收起指引' : '展开指引' }}
            <ChevronUp v-if="offsiteGuideOpen" class="w-4 h-4" />
            <ChevronDown v-else class="w-4 h-4" />
          </span>
        </button>

        <div
          v-if="offsiteGuideOpen"
          class="px-4 pb-4 pt-1 border-t border-[#F0D7A3]/60 grid grid-cols-1 lg:grid-cols-2 gap-3.5"
        >
          <!-- Option 1: Workbench Pull to Local PC -->
          <div class="rounded-xl bg-white border border-slate-200/90 p-3.5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-5 h-5 rounded-full bg-[#C41010] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <h4 class="text-xs sm:text-sm font-bold text-slate-900">
                  零成本拉回本地电脑（Workbench）
                </h4>
              </div>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold shrink-0">
                零费用推荐
              </span>
            </div>

            <div class="rounded-lg bg-slate-900 text-slate-100 px-3 py-2.5 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <Terminal class="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <code class="text-[11px] sm:text-xs font-mono truncate select-all">
                  {{ WORKBENCH_PULL_CMD }}
                </code>
              </div>
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white transition shrink-0"
                @click="copyCommand(WORKBENCH_PULL_CMD, 'workbench', '已复制 Workbench 异地拉取命令')"
              >
                <Check v-if="copiedCmdKey === 'workbench'" class="w-3 h-3 text-emerald-400" />
                <Copy v-else class="w-3 h-3" />
                {{ copiedCmdKey === 'workbench' ? '已复制' : '复制' }}
              </button>
            </div>

            <p class="text-xs text-slate-600 leading-relaxed">
              在本地 Windows 电脑执行上方命令：先在服务器触发一次即时 WAL 冷备，再通过阿里云 Workbench 加密通道自动拉回本地并滚动保留最近 <strong>14 份</strong>。
            </p>
          </div>

          <!-- Option 2: Aliyun OSS Low-Frequency Sync -->
          <div class="rounded-xl bg-white border border-slate-200/90 p-3.5 space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-5 h-5 rounded-full bg-[#C8923B] text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <h4 class="text-xs sm:text-sm font-bold text-slate-900">
                  阿里云 OSS 低频异地同步
                </h4>
              </div>
              <span class="text-[10px] px-1.5 py-0.5 rounded bg-[#FDF8EE] text-[#A87526] font-semibold shrink-0">
                全自动无人值守
              </span>
            </div>

            <div class="rounded-lg bg-slate-900 text-slate-100 px-3 py-2.5 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <Terminal class="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <code class="text-[11px] sm:text-xs font-mono truncate select-all">
                  {{ OSS_SYNC_SCRIPT }}
                </code>
              </div>
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-medium text-white transition shrink-0"
                @click="copyCommand(OSS_SYNC_SCRIPT, 'oss', '已复制 OSS 同步脚本路径')"
              >
                <Check v-if="copiedCmdKey === 'oss'" class="w-3 h-3 text-emerald-400" />
                <Copy v-else class="w-3 h-3" />
                {{ copiedCmdKey === 'oss' ? '已复制' : '复制' }}
              </button>
            </div>

            <p class="text-xs text-slate-600 leading-relaxed">
              在 ECS 配置 <code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">OSS_BUCKET_URI</code> 后启用
              <code class="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">/opt/hongniang/deploy/backup-to-oss.sh</code>
              定时任务，自动将每日冷备同步至阿里云 OSS 低频存储，实现跨地域异地容灾。
            </p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
