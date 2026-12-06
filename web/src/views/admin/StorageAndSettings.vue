<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  HardDrive,
  RefreshCw,
  Download,
  Trash2,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Settings,
  Save,
  Database,
  Image as ImageIcon,
  Fingerprint,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Lock,
  ArrowRight,
  Bell,
  Send,
  Eye,
  EyeOff,
  CalendarClock,
} from 'lucide-vue-next';
import {
  apiGet,
  apiPost,
  apiPut,
  apiFetchBlob,
  ApiError,
  formatBytes,
  formatMoney,
} from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import {
  STATUS_LABELS,
  WEBHOOK_TYPE_LABELS,
  type DailyDigestSummary,
  type StorageStatus,
  type StorageAlertLevel,
  type SystemSettings,
  type MatchmakerAdminItem,
  type SubmissionStatus,
  type WebhookType,
} from '@/types';

const authStore = useAuthStore();

const ALL_STATUSES: SubmissionStatus[] = [
  'new',
  'verified',
  'matched',
  'deal',
  'settled',
  'invalid',
];

// Toast
const toastMsg = ref('');
const toastType = ref<'success' | 'error'>('success');
let toastTimer: number | undefined;

function showToast(msg: string, type: 'success' | 'error' = 'success') {
  toastMsg.value = msg;
  toastType.value = type;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg.value = '';
  }, 3800);
}

// ==================== Section 1: Storage Monitor ====================
const storageLoading = ref(false);
const storageError = ref('');
const storage = ref<StorageStatus | null>(null);
const matchmakers = ref<MatchmakerAdminItem[]>([]);

async function loadStorage() {
  storageLoading.value = true;
  storageError.value = '';
  try {
    const data = await apiGet<StorageStatus>('/api/admin/storage');
    storage.value = data;
    authStore.adminStorage = data;
  } catch (err) {
    storageError.value = err instanceof ApiError ? err.message : '获取磁盘监控数据失败';
  } finally {
    storageLoading.value = false;
  }
}

async function loadMatchmakers() {
  try {
    const res = await apiGet<{ items: MatchmakerAdminItem[] }>('/api/admin/matchmakers');
    matchmakers.value = res.items || [];
  } catch {
    // ignore
  }
}

const storageMeta = computed(() => {
  const level: StorageAlertLevel = storage.value?.level || 'ok';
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
  const list = storage.value?.monthlyBreakdown || [];
  return list.reduce((max, row) => Math.max(max, row.photoBytes), 0);
});

// ==================== Section 2A: Export ZIP ====================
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
    showToast('ZIP 备份包导出成功');
  } catch (err) {
    exportError.value = err instanceof ApiError ? err.message : '打包导出失败，请稍后重试';
  } finally {
    exporting.value = false;
  }
}

// ==================== Section 2B: Safe Cleanup ====================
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
    showToast(`清理完成！共释放 ${formatBytes(res.freedBytes)} 空间`);
    if (res.storage) {
      storage.value = res.storage;
      authStore.adminStorage = res.storage;
    }
    await Promise.all([authStore.refreshAdminStorage(), loadStorage()]);
  } catch (err) {
    cleanupError.value = err instanceof ApiError ? err.message : '执行清理失败，请检查密码是否正确';
    cleanupConfirmOpen.value = false;
  } finally {
    cleanupSubmitting.value = false;
  }
}

// ==================== Section 3: System Settings ====================
type SettingsApiResponse = SystemSettings | { ok?: boolean; settings: SystemSettings };

function unwrapSettings(res: SettingsApiResponse): SystemSettings {
  return 'settings' in res && res.settings ? res.settings : (res as SystemSettings);
}

const ALL_WEBHOOK_TYPES: WebhookType[] = ['wecom', 'dingtalk', 'feishu', 'custom'];

const DAILY_DIGEST_HOURS: Array<{ value: number; label: string }> = Array.from(
  { length: 24 },
  (_, hour) => ({
    value: hour,
    label: `${String(hour).padStart(2, '0')}:00`,
  })
);

const WEBHOOK_URL_PLACEHOLDERS: Record<WebhookType, string> = {
  wecom: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=...',
  dingtalk: 'https://oapi.dingtalk.com/robot/send?access_token=...',
  feishu: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
  custom: 'https://your-domain.com/hooks/new-submission',
};

const settingsLoading = ref(false);
const settingsSaving = ref(false);
const settingsError = ref('');
const showWebhookUrl = ref(false);
const testingWebhook = ref(false);
const webhookTestResult = ref<{ ok: boolean; message: string } | null>(null);
const sendingDailyDigest = ref(false);
const dailyDigestResult = ref<{
  ok: boolean;
  message: string;
  summary?: DailyDigestSummary;
} | null>(null);

const settingsForm = ref<SystemSettings>({
  orgName: '非诚勿扰婚恋',
  protectionDays: 90,
  disabledQrPolicy: 'fallback_admin',
  maxPhotos: 5,
  storageWarnPercent: 70,
  storageCriticalPercent: 85,
  storageBlockPercent: 95,
  webhookEnabled: false,
  webhookType: 'wecom',
  webhookUrl: '',
  webhookNotifyCollision: true,
  dailyRevealLimit: 30,
  dailyDigestEnabled: false,
  dailyDigestHour: 9,
});

const currentWebhookPlaceholder = computed(
  () => WEBHOOK_URL_PLACEHOLDERS[settingsForm.value.webhookType] || WEBHOOK_URL_PLACEHOLDERS.custom
);

// Auto-detect robot platform when pasting DingTalk / WeCom / Feishu webhook URL
watch(
  () => settingsForm.value.webhookUrl,
  (raw) => {
    const u = (raw || '').trim().toLowerCase();
    if (!u) return;
    if (u.includes('oapi.dingtalk.com') && settingsForm.value.webhookType !== 'dingtalk') {
      settingsForm.value.webhookType = 'dingtalk';
      showToast('已根据地址自动切换为「钉钉群机器人」');
    } else if (u.includes('qyapi.weixin.qq.com') && settingsForm.value.webhookType !== 'wecom') {
      settingsForm.value.webhookType = 'wecom';
      showToast('已根据地址自动切换为「企业微信群机器人」');
    } else if (
      (u.includes('open.feishu.cn') || u.includes('open.larksuite.com')) &&
      settingsForm.value.webhookType !== 'feishu'
    ) {
      settingsForm.value.webhookType = 'feishu';
      showToast('已根据地址自动切换为「飞书群机器人」');
    }
  }
);

async function loadSettings() {
  settingsLoading.value = true;
  settingsError.value = '';
  try {
    const res = await apiGet<SettingsApiResponse>('/api/admin/settings');
    const loaded = unwrapSettings(res);
    const parsedHour = Number(loaded.dailyDigestHour);
    settingsForm.value = {
      ...settingsForm.value,
      ...loaded,
      dailyDigestEnabled: Boolean(loaded.dailyDigestEnabled),
      dailyDigestHour:
        Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : 9,
    };
    showWebhookUrl.value = !loaded.webhookUrl;
  } catch (err) {
    settingsError.value = err instanceof ApiError ? err.message : '加载系统设置失败';
  } finally {
    settingsLoading.value = false;
  }
}

async function handleSendDailyDigest() {
  if (sendingDailyDigest.value) return;
  dailyDigestResult.value = null;
  const url = settingsForm.value.webhookUrl.trim();
  if (!url) {
    dailyDigestResult.value = {
      ok: false,
      message: '请先在上方填写 Webhook 回调地址后再发送今日早报',
    };
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    dailyDigestResult.value = {
      ok: false,
      message: 'Webhook 地址必须以 http:// 或 https:// 开头',
    };
    return;
  }

  sendingDailyDigest.value = true;
  try {
    const res = await apiPost<{
      ok: true;
      statusCode: number;
      summary: DailyDigestSummary;
    }>('/api/admin/settings/send-daily-digest', {
      webhookType: settingsForm.value.webhookType,
      webhookUrl: url,
    });
    const digest = res.summary;
    const collisionHint =
      digest.yesterdayCollisionCount > 0 ? `（含撞单 ${digest.yesterdayCollisionCount} 条）` : '';
    const summaryText = `昨日新增 ${digest.yesterdayNewCount} 条${collisionHint} · 待跟进 ${digest.dueFollowUpCount} 人 · 待结提成 ${formatMoney(digest.pendingCommissionAmount)} · 磁盘 ${digest.storageUsagePercent.toFixed(1)}%`;
    dailyDigestResult.value = {
      ok: true,
      message: `今日早报推送成功 (HTTP ${res.statusCode})：${summaryText}`,
      summary: digest,
    };
    showToast('今日运营早报已成功推送至工作群');
  } catch (err) {
    const msg =
      err instanceof ApiError
        ? err.message
        : '发送今日运营早报失败，请检查 Webhook 地址与机器人配置';
    dailyDigestResult.value = { ok: false, message: msg };
    showToast(msg, 'error');
  } finally {
    sendingDailyDigest.value = false;
  }
}

async function handleTestWebhook() {
  if (testingWebhook.value) return;
  webhookTestResult.value = null;
  const url = settingsForm.value.webhookUrl.trim();
  if (!url) {
    webhookTestResult.value = {
      ok: false,
      message: '请先填写 Webhook 地址后再发送测试通知',
    };
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    webhookTestResult.value = {
      ok: false,
      message: 'Webhook 地址必须以 http:// 或 https:// 开头',
    };
    return;
  }

  testingWebhook.value = true;
  try {
    const res = await apiPost<{ ok: true; statusCode: number; message: string }>(
      '/api/admin/settings/test-webhook',
      {
        webhookType: settingsForm.value.webhookType,
        webhookUrl: url,
      }
    );
    const msg = res.message
      ? `测试通知发送成功 (HTTP ${res.statusCode})：${res.message}`
      : `测试通知发送成功 (HTTP ${res.statusCode})，请在目标工作群查收测试消息`;
    webhookTestResult.value = { ok: true, message: msg };
    showToast('Webhook 测试通知发送成功');
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : '测试通知发送失败，请检查地址与网络连通性';
    webhookTestResult.value = { ok: false, message: msg };
    showToast(msg, 'error');
  } finally {
    testingWebhook.value = false;
  }
}

async function saveSettings() {
  settingsError.value = '';
  const s = settingsForm.value;
  if (!s.orgName.trim()) {
    settingsError.value = '请填写机构名称';
    return;
  }
  if (!Number.isInteger(s.protectionDays) || s.protectionDays < 1 || s.protectionDays > 3650) {
    settingsError.value = '撞单保护期天数须在 1 ~ 3650 天之间';
    return;
  }
  if (!Number.isInteger(s.maxPhotos) || s.maxPhotos < 1 || s.maxPhotos > 9) {
    settingsError.value = '单客户最多上传照片数须在 1 ~ 9 张之间';
    return;
  }
  if (
    s.storageWarnPercent < 10 ||
    s.storageBlockPercent > 99 ||
    !(s.storageWarnPercent < s.storageCriticalPercent && s.storageCriticalPercent < s.storageBlockPercent)
  ) {
    settingsError.value = '三级存储告警阈值必须满足：提醒 < 严重预警 < 熔断阈值（且在 10% ~ 99% 之间）';
    return;
  }
  if (!Number.isInteger(s.dailyRevealLimit) || s.dailyRevealLimit < 0 || s.dailyRevealLimit > 5000) {
    settingsError.value = '红娘单日查看客户明文上限须为 0 ~ 5000 之间的整数（0 表示不限制）';
    return;
  }
  const trimmedWebhookUrl = s.webhookUrl.trim();
  if (s.webhookEnabled && !trimmedWebhookUrl) {
    settingsError.value = '启用 Webhook 即时通知时，必须填写 Webhook 地址';
    return;
  }
  if (trimmedWebhookUrl && !/^https?:\/\//i.test(trimmedWebhookUrl)) {
    settingsError.value = 'Webhook 地址必须以 http:// 或 https:// 开头';
    return;
  }
  if (!Number.isInteger(s.dailyDigestHour) || s.dailyDigestHour < 0 || s.dailyDigestHour > 23) {
    settingsError.value = '每日定时运营早报推送时间须在 00:00 ~ 23:00 之间';
    return;
  }

  settingsSaving.value = true;
  try {
    const res = await apiPut<SettingsApiResponse>('/api/admin/settings', {
      orgName: s.orgName.trim(),
      protectionDays: s.protectionDays,
      disabledQrPolicy: s.disabledQrPolicy,
      maxPhotos: s.maxPhotos,
      storageWarnPercent: s.storageWarnPercent,
      storageCriticalPercent: s.storageCriticalPercent,
      storageBlockPercent: s.storageBlockPercent,
      dailyRevealLimit: s.dailyRevealLimit,
      webhookEnabled: s.webhookEnabled,
      webhookType: s.webhookType,
      webhookUrl: trimmedWebhookUrl,
      webhookNotifyCollision: s.webhookNotifyCollision,
      dailyDigestEnabled: s.dailyDigestEnabled,
      dailyDigestHour: s.dailyDigestHour,
    });
    const updated = unwrapSettings(res);
    const parsedHour = Number(updated.dailyDigestHour);
    settingsForm.value = {
      ...settingsForm.value,
      ...updated,
      dailyDigestEnabled: Boolean(updated.dailyDigestEnabled),
      dailyDigestHour:
        Number.isInteger(parsedHour) && parsedHour >= 0 && parsedHour <= 23
          ? parsedHour
          : s.dailyDigestHour,
    };
    authStore.orgName = updated.orgName;
    showToast('系统业务、安全与通知设置已保存生效');
    await Promise.all([authStore.refreshAdminStorage(), loadStorage()]);
  } catch (err) {
    settingsError.value = err instanceof ApiError ? err.message : '保存系统设置失败';
  } finally {
    settingsSaving.value = false;
  }
}

onMounted(() => {
  setCleanupMonthsAgo(6);
  void Promise.all([loadStorage(), loadSettings(), loadMatchmakers()]);
});
</script>

<template>
  <div class="space-y-6">
    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed top-5 right-5 z-60 max-w-sm rounded-xl px-4 py-3 shadow-lg border text-sm font-medium flex items-center gap-2"
        :class="
          toastType === 'success'
            ? 'bg-slate-900 text-white border-slate-800'
            : 'bg-rose-600 text-white border-rose-700'
        "
      >
        <CheckCircle2 v-if="toastType === 'success'" class="w-4 h-4 text-emerald-400 shrink-0" />
        <AlertCircle v-else class="w-4 h-4 text-rose-100 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Page Header -->
    <div>
      <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">存储清理与系统设置</h1>
      <p class="text-sm text-slate-500 mt-1">
        40G 服务器空间实时监控、先备份后清理安全工作流，以及保护期与告警阈值全局配置
      </p>
    </div>

    <!-- ==================== Section 1: 40G Disk Space Monitor ==================== -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <HardDrive class="w-5 h-5" />
          </div>
          <div>
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base font-semibold text-slate-900">一、40G 服务器空间实时监控</h2>
              <span
                v-if="storage"
                class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
                :class="storageMeta.badgeClass"
              >
                {{ storageMeta.label }}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              照片采用 WebP 自动压缩存储，建议在空间使用达到 70% 时按季度归档备份
            </p>
          </div>
        </div>

        <button
          type="button"
          :disabled="storageLoading"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition self-start sm:self-auto"
          @click="loadStorage"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': storageLoading }" />
          刷新实时空间
        </button>
      </div>

      <div class="p-5 space-y-5">
        <div
          v-if="storageError"
          class="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700"
        >
          {{ storageError }}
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

        <div v-else-if="storageLoading" class="py-8 text-center text-sm text-slate-400">
          正在加载服务器磁盘信息...
        </div>
      </div>
    </section>

    <!-- ==================== Section 2: Export Backup & Safe Cleanup ==================== -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100">
        <h2 class="text-base font-semibold text-slate-900">二、数据归档导出与安全清理工作流</h2>
        <div
          class="mt-2.5 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center gap-2"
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
      </div>

      <div class="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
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
                    {{ m.displayName }}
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

            <!-- Fingerprint Protection Guarantee -->
            <div
              class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2 leading-relaxed"
            >
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                <strong>防撞单保护承诺：</strong>清理后仍将严格保留保护期归属指纹，完全不影响
                {{ settingsForm.protectionDays || 90 }} 天防撞单与红娘提成归属规则！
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
    </section>

    <!-- ==================== Section 3: System Business & Alert Settings ==================== -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
        <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
          <Settings class="w-5 h-5" />
        </div>
        <div>
          <h2 class="text-base font-semibold text-slate-900">三、系统业务规则与告警设置</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            修改机构名称、保护期天数、三级磁盘预警线、防飞单查看上限与群机器人即时通知
          </p>
        </div>
      </div>

      <form class="p-5 space-y-5" @submit.prevent="saveSettings">
        <div v-if="settingsLoading" class="py-6 text-center text-sm text-slate-400">
          正在加载当前系统设置...
        </div>

        <template v-else>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                机构 / 工作室名称 <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="settingsForm.orgName"
                type="text"
                required
                maxlength="40"
                placeholder="非诚勿扰婚恋"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
              <p class="text-[11px] text-slate-400 mt-1">展示在后台标题、红娘推广海报与公开表单页</p>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                撞单保护期天数 <span class="text-rose-500">*</span>
              </label>
              <div class="relative">
                <input
                  v-model.number="settingsForm.protectionDays"
                  type="number"
                  min="1"
                  max="3650"
                  required
                  class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                />
                <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">天</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-1">默认 90 天（允许 1 ~ 3650 天），期内重复扫码自动锁定原红娘</p>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                单客户最多上传照片张数 <span class="text-rose-500">*</span>
              </label>
              <div class="relative">
                <input
                  v-model.number="settingsForm.maxPhotos"
                  type="number"
                  min="1"
                  max="9"
                  required
                  class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                />
                <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">张</span>
              </div>
              <p class="text-[11px] text-slate-400 mt-1">范围 1 ~ 9 张，推荐 5 张以兼顾展示效果与 40G 磁盘容量</p>
            </div>
          </div>

          <!-- Disabled QR Policy -->
          <div class="space-y-2">
            <label class="block text-sm font-medium text-slate-700">停用红娘旧二维码处理策略</label>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                class="flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition"
                :class="
                  settingsForm.disabledQrPolicy === 'fallback_admin'
                    ? 'border-rose-500 bg-rose-50/30 ring-2 ring-rose-100'
                    : 'border-slate-200 hover:border-slate-300'
                "
              >
                <input
                  v-model="settingsForm.disabledQrPolicy"
                  type="radio"
                  value="fallback_admin"
                  class="mt-0.5 text-rose-600 focus:ring-rose-500"
                />
                <div class="text-xs leading-relaxed">
                  <div class="font-semibold text-slate-900">
                    自动转入公海管理员（推荐，不流失客户）
                  </div>
                  <div class="text-slate-500 mt-0.5">
                    离职红娘流落在外的旧海报仍可正常填表，新线索自动落入总管理员名下由老板二次分配。
                  </div>
                </div>
              </label>

              <label
                class="flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition"
                :class="
                  settingsForm.disabledQrPolicy === 'reject'
                    ? 'border-rose-500 bg-rose-50/30 ring-2 ring-rose-100'
                    : 'border-slate-200 hover:border-slate-300'
                "
              >
                <input
                  v-model="settingsForm.disabledQrPolicy"
                  type="radio"
                  value="reject"
                  class="mt-0.5 text-rose-600 focus:ring-rose-500"
                />
                <div class="text-xs leading-relaxed">
                  <div class="font-semibold text-slate-900">拦截并提示二维码已停用</div>
                  <div class="text-slate-500 mt-0.5">
                    客户扫码后直接展示“该红娘二维码已停用，请联系客服”，禁止继续提交表单。
                  </div>
                </div>
              </label>
            </div>
          </div>

          <!-- Three-level Storage Thresholds -->
          <div class="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
            <div>
              <h3 class="text-sm font-semibold text-slate-900">三级存储空间告警阈值（%）</h3>
              <p class="text-xs text-slate-500 mt-0.5">
                必须严格递增：黄色提醒 &lt; 红色预警 &lt; 熔断止损阈值
              </p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-medium text-amber-800 mb-1">黄色提醒阈值（Warn）</label>
                <div class="relative">
                  <input
                    v-model.number="settingsForm.storageWarnPercent"
                    type="number"
                    min="10"
                    max="95"
                    required
                    class="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2 pr-8 text-sm focus:border-amber-500"
                  />
                  <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                </div>
                <p class="text-[11px] text-slate-500 mt-1">顶部展示温和提示条</p>
              </div>

              <div>
                <label class="block text-xs font-medium text-red-700 mb-1">红色预警阈值（Critical）</label>
                <div class="relative">
                  <input
                    v-model.number="settingsForm.storageCriticalPercent"
                    type="number"
                    min="15"
                    max="98"
                    required
                    class="w-full rounded-xl border border-red-200 bg-white px-3.5 py-2 pr-8 text-sm focus:border-red-500"
                  />
                  <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                </div>
                <p class="text-[11px] text-slate-500 mt-1">红色横幅 + 登录弹窗提醒</p>
              </div>

              <div>
                <label class="block text-xs font-medium text-rose-800 mb-1">熔断止损阈值（Block）</label>
                <div class="relative">
                  <input
                    v-model.number="settingsForm.storageBlockPercent"
                    type="number"
                    min="20"
                    max="99"
                    required
                    class="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2 pr-8 text-sm focus:border-rose-600"
                  />
                  <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                </div>
                <p class="text-[11px] text-slate-500 mt-1">暂停公开传图以防写满崩溃</p>
              </div>
            </div>
          </div>

          <!-- Anti-Poaching Security Controls -->
          <div class="rounded-2xl bg-amber-50/45 border border-amber-200/80 p-4 sm:p-5 space-y-3.5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div class="flex items-center gap-2.5">
                <div class="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <ShieldAlert class="w-4 h-4" />
                </div>
                <div>
                  <h3 class="text-sm font-semibold text-slate-900">防飞单安全控制</h3>
                  <p class="text-xs text-slate-500 mt-0.5">
                    限制单个红娘每日解密查看客户明文手机号/身份证次数，防范批量导出与飞单流失
                  </p>
                </div>
              </div>

              <RouterLink
                to="/admin/audit"
                class="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-rose-700 hover:underline self-start sm:self-auto"
              >
                查看安全审计中心
                <ArrowRight class="w-3.5 h-3.5" />
              </RouterLink>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">
                  红娘单日查看客户明文上限 (次)
                </label>
                <div class="relative">
                  <input
                    v-model.number="settingsForm.dailyRevealLimit"
                    type="number"
                    min="0"
                    max="5000"
                    step="1"
                    required
                    class="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 pr-16 text-sm tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                  />
                  <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    次 / 日
                  </span>
                </div>
                <p class="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                  填 <strong class="text-slate-700">0</strong> 表示不限制，推荐设置为
                  <strong class="text-slate-700">30</strong> 次。总管理员不受此上限限制；红娘触及上限时将被立即拦截并在「安全审计中心」生成红色高危告警日志。
                </p>
              </div>
            </div>
          </div>

          <!-- Instant Webhook Notification (Zero SMS Cost) -->
          <div class="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 sm:p-5 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="flex items-start sm:items-center gap-2.5">
                <div class="w-8 h-8 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                  <Bell class="w-4 h-4" />
                </div>
                <div>
                  <h3 class="text-sm font-semibold text-slate-900">
                    新客户提交即时通知（Webhook 群机器人，零短信费）
                  </h3>
                  <p class="text-xs text-slate-500 mt-0.5">
                    新客户扫码登记成功后异步推送脱敏提醒至工作群，零短信成本且不影响客户提交速度
                  </p>
                </div>
              </div>

              <!-- Enable Toggle Switch -->
              <label class="inline-flex items-center gap-2.5 cursor-pointer shrink-0 select-none">
                <span
                  class="text-xs font-semibold"
                  :class="settingsForm.webhookEnabled ? 'text-emerald-700' : 'text-slate-500'"
                >
                  {{ settingsForm.webhookEnabled ? '已启用推送' : '未启用' }}
                </span>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="settingsForm.webhookEnabled"
                  class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-1"
                  :class="settingsForm.webhookEnabled ? 'bg-rose-600' : 'bg-slate-300'"
                  @click="settingsForm.webhookEnabled = !settingsForm.webhookEnabled"
                >
                  <span
                    class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition"
                    :class="settingsForm.webhookEnabled ? 'translate-x-5' : 'translate-x-0'"
                  />
                </button>
              </label>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label class="block text-xs font-medium text-slate-700 mb-1">机器人类型</label>
                <select
                  v-model="settingsForm.webhookType"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-rose-500"
                >
                  <option v-for="wt in ALL_WEBHOOK_TYPES" :key="wt" :value="wt">
                    {{ WEBHOOK_TYPE_LABELS[wt] }}
                  </option>
                </select>
              </div>

              <div class="md:col-span-2">
                <label class="block text-xs font-medium text-slate-700 mb-1">
                  Webhook 回调地址
                  <span v-if="settingsForm.webhookEnabled" class="text-rose-500">*</span>
                </label>
                <div class="relative">
                  <input
                    v-model="settingsForm.webhookUrl"
                    :type="showWebhookUrl ? 'text' : 'password'"
                    autocomplete="off"
                    :placeholder="currentWebhookPlaceholder"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-11 text-sm font-mono focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                  />
                  <button
                    type="button"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                    :title="showWebhookUrl ? '隐藏 Webhook 地址' : '显示 Webhook 地址'"
                    @click="showWebhookUrl = !showWebhookUrl"
                  >
                    <EyeOff v-if="showWebhookUrl" class="w-4 h-4" />
                    <Eye v-else class="w-4 h-4" />
                  </button>
                </div>
                <p class="text-[11px] text-slate-400 mt-1">
                  仅支持 http:// 或 https:// 公网群机器人地址；推送内容仅含脱敏手机号，不泄露敏感原文
                </p>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <label class="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  v-model="settingsForm.webhookNotifyCollision"
                  type="checkbox"
                  class="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>
                  <strong>撞单重复提交时也发送通知</strong>
                  <span class="text-slate-500">（取消勾选则仅推送首次登记的新客户）</span>
                </span>
              </label>

              <button
                type="button"
                :disabled="testingWebhook"
                class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-50 text-slate-800 text-xs font-semibold shadow-2xs transition shrink-0"
                @click="handleTestWebhook"
              >
                <Loader2 v-if="testingWebhook" class="w-3.5 h-3.5 animate-spin" />
                <Send v-else class="w-3.5 h-3.5 text-sky-600" />
                {{ testingWebhook ? '正在发送测试...' : '发送测试通知' }}
              </button>
            </div>

            <div
              v-if="webhookTestResult"
              class="rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border"
              :class="
                webhookTestResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              "
            >
              <CheckCircle2 v-if="webhookTestResult.ok" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <AlertCircle v-else class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{{ webhookTestResult.message }}</span>
            </div>

            <!-- Sub-card: Daily Scheduled Operational Digest -->
            <div class="rounded-xl bg-white border border-slate-200/90 p-4 space-y-3.5">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div class="flex items-start sm:items-center gap-2.5">
                  <div class="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                    <CalendarClock class="w-4 h-4" />
                  </div>
                  <div>
                    <h4 class="text-sm font-semibold text-slate-900">每日定时运营早报</h4>
                    <p class="text-xs text-slate-500 mt-0.5 leading-relaxed">
                      自动汇总昨日新增线索与撞单数、今日到期/逾期需跟进客户、待结提成总额与 40G 磁盘占用状态，按北京时间每日定时推送至工作群
                    </p>
                  </div>
                </div>

                <!-- Daily Digest Toggle Switch -->
                <label class="inline-flex items-center gap-2.5 cursor-pointer shrink-0 select-none">
                  <span
                    class="text-xs font-semibold"
                    :class="settingsForm.dailyDigestEnabled ? 'text-emerald-700' : 'text-slate-500'"
                  >
                    开启每日定时运营早报
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-label="开启每日定时运营早报"
                    :aria-checked="settingsForm.dailyDigestEnabled"
                    class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-1"
                    :class="settingsForm.dailyDigestEnabled ? 'bg-rose-600' : 'bg-slate-300'"
                    @click="settingsForm.dailyDigestEnabled = !settingsForm.dailyDigestEnabled"
                  >
                    <span
                      class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition"
                      :class="settingsForm.dailyDigestEnabled ? 'translate-x-5' : 'translate-x-0'"
                    />
                  </button>
                </label>
              </div>

              <div
                v-if="
                  settingsForm.dailyDigestEnabled &&
                  (!settingsForm.webhookEnabled || !settingsForm.webhookUrl.trim())
                "
                class="rounded-lg bg-amber-50 border border-amber-200/90 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
              >
                <AlertTriangle class="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  定时早报复用上方群机器人通道，需同时开启「Webhook 推送」并填写有效 Webhook 回调地址后才会按时自动触发。
                </span>
              </div>

              <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-0.5">
                <div class="w-full sm:w-64">
                  <label class="block text-xs font-medium text-slate-700 mb-1">
                    每日推送时间（北京时间）
                  </label>
                  <select
                    v-model.number="settingsForm.dailyDigestHour"
                    class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm tabular-nums focus:border-rose-500"
                  >
                    <option
                      v-for="item in DAILY_DIGEST_HOURS"
                      :key="item.value"
                      :value="item.value"
                    >
                      {{ item.label }}（北京时间）
                    </option>
                  </select>
                </div>

                <button
                  type="button"
                  :disabled="sendingDailyDigest"
                  class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 text-rose-700 text-xs font-semibold transition shrink-0"
                  @click="handleSendDailyDigest"
                >
                  <Loader2 v-if="sendingDailyDigest" class="w-3.5 h-3.5 animate-spin" />
                  <Send v-else class="w-3.5 h-3.5" />
                  {{ sendingDailyDigest ? '正在推送今日早报...' : '立即发送一条今日早报' }}
                </button>
              </div>

              <div
                v-if="dailyDigestResult"
                class="rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border"
                :class="
                  dailyDigestResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                "
              >
                <CheckCircle2 v-if="dailyDigestResult.ok" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <AlertCircle v-else class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span class="leading-relaxed">{{ dailyDigestResult.message }}</span>
              </div>
            </div>
          </div>

          <p v-if="settingsError" class="text-sm text-rose-600 bg-rose-50 px-3.5 py-2.5 rounded-xl">
            {{ settingsError }}
          </p>

          <div class="flex justify-end">
            <button
              type="submit"
              :disabled="settingsSaving"
              class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition"
            >
              <Loader2 v-if="settingsSaving" class="w-4 h-4 animate-spin" />
              <Save v-else class="w-4 h-4" />
              {{ settingsSaving ? '正在保存...' : '保存系统设置' }}
            </button>
          </div>
        </template>
      </form>
    </section>

    <!-- ==================== Cleanup Secondary Confirmation Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="cleanupConfirmOpen"
        class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="!cleanupSubmitting && (cleanupConfirmOpen = false)"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-rose-100 overflow-hidden">
          <div class="px-5 py-4 bg-rose-600 text-white flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <AlertTriangle class="w-5 h-5 shrink-0" />
              <h3 class="font-bold text-base">高危操作二次确认</h3>
            </div>
            <button
              v-if="!cleanupSubmitting"
              type="button"
              class="p-1 rounded-lg text-rose-100 hover:bg-white/15"
              @click="cleanupConfirmOpen = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-5 space-y-4">
            <p class="text-sm text-slate-700 leading-relaxed">
              请最后核对以下清理参数，<strong>删除后的文件无法从服务器恢复</strong>，请务必确保您已完成第一步 ZIP 备份下载并核对无误：
            </p>

            <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs text-slate-700">
              <div class="flex justify-between">
                <span class="text-slate-500">清理截止日期</span>
                <strong class="font-mono text-slate-900">{{ cleanupForm.beforeDate }} 之前</strong>
              </div>
              <div class="flex justify-between">
                <span class="text-slate-500">执行清理模式</span>
                <strong
                  :class="
                    cleanupForm.mode === 'records_and_photos' ? 'text-rose-700' : 'text-slate-900'
                  "
                >
                  {{
                    cleanupForm.mode === 'records_and_photos'
                      ? '同时删除旧记录与照片'
                      : '仅清理旧照片（保留文字记录）'
                  }}
                </strong>
              </div>
              <div class="flex justify-between">
                <span class="text-slate-500">保护期防撞单指纹</span>
                <strong class="text-emerald-700">完整保留，不受影响</strong>
              </div>
            </div>

            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                :disabled="cleanupSubmitting"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                @click="cleanupConfirmOpen = false"
              >
                返回再检查
              </button>
              <button
                type="button"
                :disabled="cleanupSubmitting"
                class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
                @click="executeCleanup"
              >
                <Loader2 v-if="cleanupSubmitting" class="w-4 h-4 animate-spin" />
                {{ cleanupSubmitting ? '正在清理并压缩数据库...' : '已备份，确认清理' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
