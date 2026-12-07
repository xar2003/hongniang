<script setup lang="ts">
import { ref, onMounted } from 'vue';
import {
  Download,
  Trash2,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  Lock,
  ArrowRight,
  FolderArchive,
  ChevronDown,
} from 'lucide-vue-next';
import { apiPost, apiFetchBlob, ApiError, formatBytes } from '@/api/client';
import CleanupConfirmModal from '@/features/admin/storage/CleanupConfirmModal.vue';
import {
  STATUS_LABELS,
  type StorageStatus,
  type MatchmakerAdminItem,
  type SubmissionStatus,
} from '@/types';

defineProps<{
  matchmakers: MatchmakerAdminItem[];
  protectionDays: number;
}>();

const emit = defineEmits<{
  (e: 'cleaned', storage?: StorageStatus): void;
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

const expanded = ref(false);

const ALL_STATUSES: SubmissionStatus[] = [
  'new',
  'verified',
  'matched',
  'deal',
  'settled',
  'invalid',
];

// ==================== Step 1: Export ZIP ====================
const exportForm = ref({
  dateFrom: '',
  dateTo: '',
  ownerId: '',
  status: '' as '' | SubmissionStatus,
  includePhotos: true,
});
const exporting = ref(false);
const exportSuccessTip = ref('');
const exportError = ref('');

function buildTodayCompact(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

async function handleExportZip() {
  exporting.value = true;
  exportError.value = '';
  exportSuccessTip.value = '';
  try {
    const { blob, filename } = await apiFetchBlob('/api/admin/export', {
      dateFrom: exportForm.value.dateFrom || undefined,
      dateTo: exportForm.value.dateTo || undefined,
      ownerId: exportForm.value.ownerId || undefined,
      status: exportForm.value.status || undefined,
      includePhotos: exportForm.value.includePhotos,
    });
    const downloadName = filename || `hongniang-export-${buildTodayCompact()}.zip`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    exportSuccessTip.value = `备份压缩包「${downloadName}」已开始下载，请解压核对 Excel 与照片确认无误后再执行清理。`;
    emit('toast', 'ZIP 备份包导出成功', 'success');
  } catch (err) {
    exportError.value = err instanceof ApiError ? err.message : '打包导出失败，请稍后重试';
  } finally {
    exporting.value = false;
  }
}

// ==================== Step 2: Safe Cleanup ====================
type CleanupMode = 'photos_only' | 'records_and_photos';

interface CleanupResponse {
  ok: true;
  deletedSubmissions: number;
  deletedPhotos: number;
  freedBytes: number;
  storage?: StorageStatus;
}

const cleanupForm = ref({
  beforeDate: '',
  mode: 'photos_only' as CleanupMode,
  adminPassword: '',
});
const cleanupConfirmOpen = ref(false);
const cleanupSubmitting = ref(false);
const cleanupError = ref('');
const cleanupResult = ref<CleanupResponse | null>(null);

function setCleanupMonthsAgo(months: number) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  const pad = (n: number) => String(n).padStart(2, '0');
  cleanupForm.value.beforeDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function openCleanupConfirm() {
  cleanupError.value = '';
  if (!cleanupForm.value.beforeDate) {
    cleanupError.value = '请先选择清理截止日期';
    return;
  }
  if (!cleanupForm.value.adminPassword) {
    cleanupError.value = '请输入当前管理员登录密码以验证身份';
    return;
  }
  cleanupConfirmOpen.value = true;
}

async function executeCleanup() {
  cleanupSubmitting.value = true;
  cleanupError.value = '';
  const deleteRecords = cleanupForm.value.mode === 'records_and_photos';
  const deletePhotosOnly = cleanupForm.value.mode === 'photos_only';

  try {
    const res = await apiPost<CleanupResponse>('/api/admin/storage/cleanup', {
      beforeDate: cleanupForm.value.beforeDate,
      adminPassword: cleanupForm.value.adminPassword,
      deleteRecords,
      deletePhotosOnly,
    });
    cleanupResult.value = res;
    cleanupConfirmOpen.value = false;
    cleanupForm.value.adminPassword = '';
    emit('toast', `清理完成！共释放 ${formatBytes(res.freedBytes)} 空间`, 'success');
    emit('cleaned', res.storage);
  } catch (err) {
    cleanupError.value = err instanceof ApiError ? err.message : '执行清理失败，请检查密码是否正确';
    cleanupConfirmOpen.value = false;
  } finally {
    cleanupSubmitting.value = false;
  }
}

onMounted(() => {
  setCleanupMonthsAgo(6);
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
        <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
          <FolderArchive class="w-5 h-5" />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">二、数据归档导出与安全清理工作流</h2>
            <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600">
              先备份 ZIP · 后安全清理
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            默认折叠 · 一键打包导出客户 Excel 与生活照，或按日期清理旧文件释放空间（保留防撞单指纹）
          </p>
        </div>
      </div>

      <span
        class="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200/90 rounded-lg px-2.5 py-1.5 shrink-0 self-start sm:self-center"
      >
        <span>{{ expanded ? '收起工作流' : '点击展开操作' }}</span>
        <ChevronDown
          class="w-4 h-4 transition-transform duration-200"
          :class="expanded ? 'rotate-180' : ''"
        />
      </span>
    </button>

    <div v-if="expanded" class="p-5 space-y-5">
      <div
        class="rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center gap-2"
      >
        <span class="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
          <span class="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-400/40 inline-flex items-center justify-center text-[11px]">
            1
          </span>
          第一步：先打包下载 ZIP 备份
        </span>
        <ArrowRight class="w-4 h-4 text-slate-400" />
        <span class="inline-flex items-center gap-1.5 font-semibold text-amber-300">
          <span class="w-5 h-5 rounded-full bg-amber-500/20 border border-amber-400/40 inline-flex items-center justify-center text-[11px]">
            2
          </span>
          第二步：本地解压确认 Excel 与照片完整无误后再清理释放空间
        </span>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <!-- Step 1: ZIP Export -->
      <div class="rounded-2xl border border-slate-200/90 bg-slate-50/40 p-4 sm:p-5 flex flex-col justify-between space-y-4">
        <div class="space-y-4">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-sm shrink-0">
              1
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">一键打包导出 ZIP 备份</h3>
              <p class="text-xs text-slate-500">
                含明文客户 Excel 汇总表，可选同步打包对应客户生活照文件夹
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-medium text-slate-600 mb-1">开始日期（留空不限）</label>
              <input
                v-model="exportForm.dateFrom"
                type="date"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 mb-1">结束日期（留空不限）</label>
              <input
                v-model="exportForm.dateTo"
                type="date"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 mb-1">按归属红娘筛选</label>
              <select
                v-model="exportForm.ownerId"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
              >
                <option value="">全部红娘</option>
                <option v-for="m in matchmakers" :key="m.id" :value="String(m.id)">
                  {{ m.region ? `${m.displayName}（${m.region}）` : m.displayName }}
                </option>
              </select>
            </div>
            <div>
              <label class="block text-xs font-medium text-slate-600 mb-1">按客户状态筛选</label>
              <select
                v-model="exportForm.status"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
              >
                <option value="">全部状态</option>
                <option v-for="st in ALL_STATUSES" :key="st" :value="st">
                  {{ STATUS_LABELS[st] }}
                </option>
              </select>
            </div>
          </div>

          <label
            class="flex items-start gap-2.5 rounded-xl bg-white border border-slate-200 px-3.5 py-3 cursor-pointer"
          >
            <input
              v-model="exportForm.includePhotos"
              type="checkbox"
              class="mt-0.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
            />
            <span class="text-xs text-slate-700 leading-relaxed">
              <strong>同时打包客户生活照</strong>（推荐归档时勾选；若只需对账统计可取消勾选以秒级导出 Excel）
            </span>
          </label>

          <p v-if="exportError" class="text-xs text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ exportError }}
          </p>
          <p
            v-if="exportSuccessTip"
            class="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg flex items-start gap-1.5"
          >
            <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{{ exportSuccessTip }}</span>
          </p>
        </div>

        <button
          type="button"
          :disabled="exporting"
          class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold transition"
          @click="handleExportZip"
        >
          <Loader2 v-if="exporting" class="w-4 h-4 animate-spin" />
          <Download v-else class="w-4 h-4" />
          {{ exporting ? '正在服务器打包 ZIP，请稍候...' : '一键打包导出 ZIP' }}
        </button>
      </div>

      <!-- Step 2: Safe Cleanup -->
      <div class="rounded-2xl border border-rose-200/80 bg-rose-50/20 p-4 sm:p-5 flex flex-col justify-between space-y-4">
        <div class="space-y-4">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-sm shrink-0">
              2
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">安全清理旧数据释放空间</h3>
              <p class="text-xs text-slate-500">
                自动删除磁盘旧文件并执行 SQLite 空间回收（VACUUM）
              </p>
            </div>
          </div>

          <div
            class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2 leading-relaxed"
          >
            <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              <strong>防撞单保护承诺：</strong>清理后仍将严格保留保护期归属指纹，完全不影响
              {{ protectionDays || 90 }} 天防撞单与红娘提成归属规则！
            </span>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-xs font-medium text-slate-700">
                清理此日期之前的历史数据 <span class="text-rose-500">*</span>
              </label>
              <div class="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-rose-300 text-slate-600"
                  @click="setCleanupMonthsAgo(3)"
                >
                  3个月前
                </button>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-rose-300 text-slate-600"
                  @click="setCleanupMonthsAgo(6)"
                >
                  6个月前
                </button>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-rose-300 text-slate-600"
                  @click="setCleanupMonthsAgo(12)"
                >
                  1年前
                </button>
              </div>
            </div>
            <input
              v-model="cleanupForm.beforeDate"
              type="date"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
            />
          </div>

          <div class="space-y-2">
            <div class="text-xs font-medium text-slate-700">清理范围选择</div>
            <label
              class="flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition"
              :class="
                cleanupForm.mode === 'photos_only'
                  ? 'bg-white border-rose-500 ring-2 ring-rose-100'
                  : 'bg-white/70 border-slate-200 hover:border-slate-300'
              "
            >
              <input
                v-model="cleanupForm.mode"
                type="radio"
                value="photos_only"
                class="mt-0.5 text-rose-600 focus:ring-rose-500"
              />
              <div class="text-xs leading-relaxed">
                <div class="font-semibold text-slate-900">
                  仅清理旧照片，保留客户文字记录
                  <span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                    推荐
                  </span>
                </div>
                <div class="text-slate-500 mt-0.5">
                  可释放 90% 以上磁盘占用，同时在后台完整保留所有客户资料与提成历史记录。
                </div>
              </div>
            </label>

            <label
              class="flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition"
              :class="
                cleanupForm.mode === 'records_and_photos'
                  ? 'bg-white border-rose-500 ring-2 ring-rose-100'
                  : 'bg-white/70 border-slate-200 hover:border-slate-300'
              "
            >
              <input
                v-model="cleanupForm.mode"
                type="radio"
                value="records_and_photos"
                class="mt-0.5 text-rose-600 focus:ring-rose-500"
              />
              <div class="text-xs leading-relaxed">
                <div class="font-semibold text-rose-700">同时删除旧记录与照片</div>
                <div class="text-slate-500 mt-0.5">
                  彻底清理早于截止日期的客户记录及对应照片（未过期保护指纹仍完整保留）。
                </div>
              </div>
            </label>
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-700 mb-1">
              当前管理员登录密码验证 <span class="text-rose-500">*</span>
            </label>
            <div class="relative">
              <Lock class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                v-model="cleanupForm.adminPassword"
                type="password"
                autocomplete="current-password"
                placeholder="请输入管理员当前密码以确认高危操作"
                class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          <p v-if="cleanupError" class="text-xs text-rose-700 bg-rose-100/80 px-3 py-2 rounded-lg">
            {{ cleanupError }}
          </p>

          <div
            v-if="cleanupResult"
            class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-900 space-y-1"
          >
            <div class="font-semibold flex items-center gap-1.5">
              <CheckCircle2 class="w-4 h-4 text-emerald-600" />
              清理执行完成！已刷新全局磁盘状态
            </div>
            <div class="tabular-nums">
              释放空间：<strong>{{ formatBytes(cleanupResult.freedBytes) }}</strong> · 删除照片：
              <strong>{{ cleanupResult.deletedPhotos }}</strong> 张 · 删除客户记录：
              <strong>{{ cleanupResult.deletedSubmissions }}</strong> 条
            </div>
          </div>
        </div>

        <button
          type="button"
          :disabled="cleanupSubmitting"
          class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
          @click="openCleanupConfirm"
        >
          <Trash2 class="w-4 h-4" />
          执行安全清理并释放空间
        </button>
      </div>
      </div>
    </div>

    <!-- Cleanup Secondary Confirmation Modal -->
    <CleanupConfirmModal
      :open="cleanupConfirmOpen"
      :submitting="cleanupSubmitting"
      :before-date="cleanupForm.beforeDate"
      :mode="cleanupForm.mode"
      @close="cleanupConfirmOpen = false"
      @confirm="executeCleanup"
    />
  </section>
</template>
