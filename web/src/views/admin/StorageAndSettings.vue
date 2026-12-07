<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { Settings, Save, CheckCircle2, AlertCircle, Loader2, ChevronDown } from 'lucide-vue-next';
import { apiGet, apiPut, ApiError } from '@/api/client';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import StorageQuotaPanel from '@/features/admin/storage/StorageQuotaPanel.vue';
import StorageCleanupPanel from '@/features/admin/storage/StorageCleanupPanel.vue';
import BackupDrPanel from '@/features/admin/storage/BackupDrPanel.vue';
import VipPolicyPanel from '@/features/admin/storage/VipPolicyPanel.vue';
import SystemPolicyPanel from '@/features/admin/storage/SystemPolicyPanel.vue';
import WebhookDigestPanel from '@/features/admin/storage/WebhookDigestPanel.vue';
import type { StorageStatus, SystemSettings, MatchmakerAdminItem } from '@/types';

const authStore = useAuthStore();
const { toastMsg, toastTone, showToast } = useToast(3800);

// ==================== Storage & Matchmakers ====================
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

async function handleStorageCleaned(nextStorage?: StorageStatus) {
  if (nextStorage) {
    storage.value = nextStorage;
    authStore.adminStorage = nextStorage;
  }
  await Promise.all([authStore.refreshAdminStorage(), loadStorage()]);
}

// ==================== System Settings ====================
type SettingsApiResponse =
  | (SystemSettings & { syncedVipCount?: number })
  | { ok?: boolean; settings: SystemSettings; syncedVipCount?: number };

function unwrapSettings(res: SettingsApiResponse): SystemSettings {
  return 'settings' in res && res.settings ? res.settings : (res as SystemSettings);
}

const settingsLoading = ref(false);
const settingsLoaded = ref(false);
const settingsSaving = ref(false);
const settingsError = ref('');
const systemSectionOpen = ref(false);

const VIP_DEFAULTS = {
  vipRequireForMatchRequest: true,
  freeMatchRequestQuota: 0,
  vipRequireForLikedMe: true,
  vipRequireForViewedMe: true,
  guestPreviewLimit: 6,
  boardRequireVerifiedId: true,
  freeDailyBoardPostLimit: 5,
  vipDailyBoardPostLimit: 40,
  freeDailyBoardReplyLimit: 30,
  vipDailyBoardReplyLimit: 200,
  freePostReplyCapacity: 5,
  vipPostReplyCapacity: 50,
  vipQuarterDays: 90,
  vipQuarterQuota: 3,
  vipQuarterMeetup: 2,
  vipYearDays: 365,
  vipYearQuota: 12,
  vipYearMeetup: 6,
  vipExclusiveDays: 365,
  vipExclusiveQuota: 0,
  vipExclusiveMeetup: 12,
} as const;

const WEBHOOK_NOTIFY_DEFAULTS = {
  webhookNotifyCollision: true,
  webhookNotifyProfileRequest: true,
  webhookNotifyWechatCopy: true,
  webhookNotifyBoardQa: true,
  webhookNotifyReport: true,
  webhookNotifyRiskIntercept: true,
  webhookNotifyClientPause: true,
  webhookNotifyCelebration: true,
  webhookNotifyMembership: true,
  webhookNotifyMembershipAmount: false,
  webhookNotifySecurityAudit: true,
} as const;

function parseIntRange(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

function parseBoolSetting(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === '1' || value === 1 || value === 'true') return true;
  if (value === '0' || value === 0 || value === 'false') return false;
  return fallback;
}

function hydrateSettings(base: SystemSettings, incoming: Partial<SystemSettings>): SystemSettings {
  return {
    ...base,
    ...incoming,
    webhookNotifyCollision: parseBoolSetting(
      incoming.webhookNotifyCollision,
      base.webhookNotifyCollision ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyCollision
    ),
    webhookNotifyProfileRequest: parseBoolSetting(
      incoming.webhookNotifyProfileRequest,
      base.webhookNotifyProfileRequest ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyProfileRequest
    ),
    webhookNotifyWechatCopy: parseBoolSetting(
      incoming.webhookNotifyWechatCopy,
      base.webhookNotifyWechatCopy ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyWechatCopy
    ),
    webhookNotifyBoardQa: parseBoolSetting(
      incoming.webhookNotifyBoardQa,
      base.webhookNotifyBoardQa ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyBoardQa
    ),
    webhookNotifyReport: parseBoolSetting(
      incoming.webhookNotifyReport,
      base.webhookNotifyReport ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyReport
    ),
    webhookNotifyRiskIntercept: parseBoolSetting(
      incoming.webhookNotifyRiskIntercept,
      base.webhookNotifyRiskIntercept ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyRiskIntercept
    ),
    webhookNotifyClientPause: parseBoolSetting(
      incoming.webhookNotifyClientPause,
      base.webhookNotifyClientPause ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyClientPause
    ),
    webhookNotifyCelebration: parseBoolSetting(
      incoming.webhookNotifyCelebration,
      base.webhookNotifyCelebration ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyCelebration
    ),
    webhookNotifyMembership: parseBoolSetting(
      incoming.webhookNotifyMembership,
      base.webhookNotifyMembership ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyMembership
    ),
    webhookNotifyMembershipAmount: false,
    webhookNotifySecurityAudit: parseBoolSetting(
      incoming.webhookNotifySecurityAudit,
      base.webhookNotifySecurityAudit ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifySecurityAudit
    ),
    dailyDigestEnabled: parseBoolSetting(incoming.dailyDigestEnabled, base.dailyDigestEnabled),
    dailyDigestHour: parseIntRange(incoming.dailyDigestHour, 0, 23, base.dailyDigestHour),
    vipRequireForMatchRequest: parseBoolSetting(
      incoming.vipRequireForMatchRequest,
      base.vipRequireForMatchRequest ?? VIP_DEFAULTS.vipRequireForMatchRequest
    ),
    freeMatchRequestQuota: parseIntRange(
      incoming.freeMatchRequestQuota,
      0,
      99,
      base.freeMatchRequestQuota ?? VIP_DEFAULTS.freeMatchRequestQuota
    ),
    vipRequireForLikedMe: parseBoolSetting(
      incoming.vipRequireForLikedMe,
      base.vipRequireForLikedMe ?? VIP_DEFAULTS.vipRequireForLikedMe
    ),
    vipRequireForViewedMe: parseBoolSetting(
      incoming.vipRequireForViewedMe,
      base.vipRequireForViewedMe ?? VIP_DEFAULTS.vipRequireForViewedMe
    ),
    guestPreviewLimit: parseIntRange(
      incoming.guestPreviewLimit,
      1,
      100,
      base.guestPreviewLimit ?? VIP_DEFAULTS.guestPreviewLimit
    ),
    boardRequireVerifiedId: parseBoolSetting(
      incoming.boardRequireVerifiedId,
      base.boardRequireVerifiedId ?? VIP_DEFAULTS.boardRequireVerifiedId
    ),
    freeDailyBoardPostLimit: parseIntRange(
      incoming.freeDailyBoardPostLimit,
      1,
      500,
      base.freeDailyBoardPostLimit ?? VIP_DEFAULTS.freeDailyBoardPostLimit
    ),
    vipDailyBoardPostLimit: parseIntRange(
      incoming.vipDailyBoardPostLimit,
      1,
      500,
      base.vipDailyBoardPostLimit ?? VIP_DEFAULTS.vipDailyBoardPostLimit
    ),
    freeDailyBoardReplyLimit: parseIntRange(
      incoming.freeDailyBoardReplyLimit,
      1,
      2000,
      base.freeDailyBoardReplyLimit ?? VIP_DEFAULTS.freeDailyBoardReplyLimit
    ),
    vipDailyBoardReplyLimit: parseIntRange(
      incoming.vipDailyBoardReplyLimit,
      1,
      2000,
      base.vipDailyBoardReplyLimit ?? VIP_DEFAULTS.vipDailyBoardReplyLimit
    ),
    freePostReplyCapacity: parseIntRange(
      incoming.freePostReplyCapacity,
      1,
      500,
      base.freePostReplyCapacity ?? VIP_DEFAULTS.freePostReplyCapacity
    ),
    vipPostReplyCapacity: parseIntRange(
      incoming.vipPostReplyCapacity,
      1,
      500,
      base.vipPostReplyCapacity ?? VIP_DEFAULTS.vipPostReplyCapacity
    ),
    vipQuarterDays: parseIntRange(
      incoming.vipQuarterDays,
      1,
      3650,
      base.vipQuarterDays ?? VIP_DEFAULTS.vipQuarterDays
    ),
    vipQuarterQuota: parseIntRange(
      incoming.vipQuarterQuota,
      0,
      9999,
      base.vipQuarterQuota ?? VIP_DEFAULTS.vipQuarterQuota
    ),
    vipQuarterMeetup: parseIntRange(
      incoming.vipQuarterMeetup,
      0,
      9999,
      base.vipQuarterMeetup ?? VIP_DEFAULTS.vipQuarterMeetup
    ),
    vipYearDays: parseIntRange(
      incoming.vipYearDays,
      1,
      3650,
      base.vipYearDays ?? VIP_DEFAULTS.vipYearDays
    ),
    vipYearQuota: parseIntRange(
      incoming.vipYearQuota,
      0,
      9999,
      base.vipYearQuota ?? VIP_DEFAULTS.vipYearQuota
    ),
    vipYearMeetup: parseIntRange(
      incoming.vipYearMeetup,
      0,
      9999,
      base.vipYearMeetup ?? VIP_DEFAULTS.vipYearMeetup
    ),
    vipExclusiveDays: parseIntRange(
      incoming.vipExclusiveDays,
      1,
      3650,
      base.vipExclusiveDays ?? VIP_DEFAULTS.vipExclusiveDays
    ),
    vipExclusiveQuota: parseIntRange(
      incoming.vipExclusiveQuota,
      0,
      9999,
      base.vipExclusiveQuota ?? VIP_DEFAULTS.vipExclusiveQuota
    ),
    vipExclusiveMeetup: parseIntRange(
      incoming.vipExclusiveMeetup,
      0,
      9999,
      base.vipExclusiveMeetup ?? VIP_DEFAULTS.vipExclusiveMeetup
    ),
  };
}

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
  ...WEBHOOK_NOTIFY_DEFAULTS,
  dailyRevealLimit: 30,
  dailyDigestEnabled: false,
  dailyDigestHour: 9,
  celebrationEnabled: true,
  celebrationLimit: 10,
  celebrationMode: 'continuous',
  celebrationSortMode: 'auto_first',
  ...VIP_DEFAULTS,
});

async function loadSettings() {
  settingsLoading.value = true;
  settingsError.value = '';
  try {
    const res = await apiGet<SettingsApiResponse>('/api/admin/settings');
    const loaded = unwrapSettings(res);
    settingsForm.value = hydrateSettings(settingsForm.value, loaded);
    settingsLoaded.value = true;
  } catch (err) {
    settingsError.value = err instanceof ApiError ? err.message : '加载系统设置失败';
  } finally {
    settingsLoading.value = false;
  }
}

async function saveSettings(
  successToast = '系统业务、安全与通知设置已保存生效',
  options?: { syncActiveVipQuotas?: boolean }
) {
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

  const freeQuota = Number(s.freeMatchRequestQuota ?? VIP_DEFAULTS.freeMatchRequestQuota);
  if (!Number.isInteger(freeQuota) || freeQuota < 0 || freeQuota > 99) {
    settingsError.value = '普通免费嘉宾可体验牵线次数须为 0 ~ 99 之间的整数';
    return;
  }
  const guestPreviewLimit = Number(s.guestPreviewLimit ?? VIP_DEFAULTS.guestPreviewLimit);
  if (!Number.isInteger(guestPreviewLimit) || guestPreviewLimit < 1 || guestPreviewLimit > 100) {
    settingsError.value = '未登录访客广场预览上限须为 1 ~ 100 之间的整数';
    return;
  }
  const boardLimits = [
    s.freeDailyBoardPostLimit ?? VIP_DEFAULTS.freeDailyBoardPostLimit,
    s.vipDailyBoardPostLimit ?? VIP_DEFAULTS.vipDailyBoardPostLimit,
    s.freePostReplyCapacity ?? VIP_DEFAULTS.freePostReplyCapacity,
    s.vipPostReplyCapacity ?? VIP_DEFAULTS.vipPostReplyCapacity,
  ];
  const replyLimits = [
    s.freeDailyBoardReplyLimit ?? VIP_DEFAULTS.freeDailyBoardReplyLimit,
    s.vipDailyBoardReplyLimit ?? VIP_DEFAULTS.vipDailyBoardReplyLimit,
  ];
  if (
    boardLimits.some((v) => !Number.isInteger(v) || v < 0 || v > 1000) ||
    replyLimits.some((v) => !Number.isInteger(v) || v < 0 || v > 1000)
  ) {
    settingsError.value = '留言墙发帖/回复/楼层容量配额须为 0 ~ 1000 之间的整数';
    return;
  }
  const vipDays = [
    s.vipQuarterDays ?? VIP_DEFAULTS.vipQuarterDays,
    s.vipYearDays ?? VIP_DEFAULTS.vipYearDays,
    s.vipExclusiveDays ?? VIP_DEFAULTS.vipExclusiveDays,
  ];
  if (vipDays.some((d) => !Number.isInteger(d) || d < 1 || d > 3650)) {
    settingsError.value = '三档 VIP 默认有效天数须为 1 ~ 3650 之间的整数';
    return;
  }
  const vipQuotas = [
    s.vipQuarterQuota ?? VIP_DEFAULTS.vipQuarterQuota,
    s.vipQuarterMeetup ?? VIP_DEFAULTS.vipQuarterMeetup,
    s.vipYearQuota ?? VIP_DEFAULTS.vipYearQuota,
    s.vipYearMeetup ?? VIP_DEFAULTS.vipYearMeetup,
    s.vipExclusiveQuota ?? VIP_DEFAULTS.vipExclusiveQuota,
    s.vipExclusiveMeetup ?? VIP_DEFAULTS.vipExclusiveMeetup,
  ];
  if (vipQuotas.some((q) => !Number.isInteger(q) || q < 0 || q > 9999)) {
    settingsError.value = 'VIP 人工牵线与线下约见默认次数须为 0 ~ 9999 之间的整数（0 = 不限次）';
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
      webhookNotifyCollision: Boolean(s.webhookNotifyCollision),
      webhookNotifyProfileRequest: Boolean(
        s.webhookNotifyProfileRequest ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyProfileRequest
      ),
      webhookNotifyWechatCopy: Boolean(
        s.webhookNotifyWechatCopy ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyWechatCopy
      ),
      webhookNotifyBoardQa: Boolean(
        s.webhookNotifyBoardQa ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyBoardQa
      ),
      webhookNotifyReport: Boolean(
        s.webhookNotifyReport ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyReport
      ),
      webhookNotifyRiskIntercept: Boolean(
        s.webhookNotifyRiskIntercept ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyRiskIntercept
      ),
      webhookNotifyClientPause: Boolean(
        s.webhookNotifyClientPause ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyClientPause
      ),
      webhookNotifyCelebration: Boolean(
        s.webhookNotifyCelebration ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyCelebration
      ),
      webhookNotifyMembership: Boolean(
        s.webhookNotifyMembership ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifyMembership
      ),
      webhookNotifyMembershipAmount: false,
      webhookNotifySecurityAudit: Boolean(
        s.webhookNotifySecurityAudit ?? WEBHOOK_NOTIFY_DEFAULTS.webhookNotifySecurityAudit
      ),
      dailyDigestEnabled: s.dailyDigestEnabled,
      dailyDigestHour: s.dailyDigestHour,
      vipRequireForMatchRequest: Boolean(s.vipRequireForMatchRequest),
      freeMatchRequestQuota: freeQuota,
      vipRequireForLikedMe: Boolean(s.vipRequireForLikedMe),
      vipRequireForViewedMe: Boolean(s.vipRequireForViewedMe ?? VIP_DEFAULTS.vipRequireForViewedMe),
      guestPreviewLimit,
      boardRequireVerifiedId: Boolean(
        s.boardRequireVerifiedId ?? VIP_DEFAULTS.boardRequireVerifiedId
      ),
      freeDailyBoardPostLimit: s.freeDailyBoardPostLimit ?? VIP_DEFAULTS.freeDailyBoardPostLimit,
      vipDailyBoardPostLimit: s.vipDailyBoardPostLimit ?? VIP_DEFAULTS.vipDailyBoardPostLimit,
      freeDailyBoardReplyLimit: s.freeDailyBoardReplyLimit ?? VIP_DEFAULTS.freeDailyBoardReplyLimit,
      vipDailyBoardReplyLimit: s.vipDailyBoardReplyLimit ?? VIP_DEFAULTS.vipDailyBoardReplyLimit,
      freePostReplyCapacity: s.freePostReplyCapacity ?? VIP_DEFAULTS.freePostReplyCapacity,
      vipPostReplyCapacity: s.vipPostReplyCapacity ?? VIP_DEFAULTS.vipPostReplyCapacity,
      vipQuarterDays: s.vipQuarterDays ?? VIP_DEFAULTS.vipQuarterDays,
      vipQuarterQuota: s.vipQuarterQuota ?? VIP_DEFAULTS.vipQuarterQuota,
      vipQuarterMeetup: s.vipQuarterMeetup ?? VIP_DEFAULTS.vipQuarterMeetup,
      vipYearDays: s.vipYearDays ?? VIP_DEFAULTS.vipYearDays,
      vipYearQuota: s.vipYearQuota ?? VIP_DEFAULTS.vipYearQuota,
      vipYearMeetup: s.vipYearMeetup ?? VIP_DEFAULTS.vipYearMeetup,
      vipExclusiveDays: s.vipExclusiveDays ?? VIP_DEFAULTS.vipExclusiveDays,
      vipExclusiveQuota: s.vipExclusiveQuota ?? VIP_DEFAULTS.vipExclusiveQuota,
      vipExclusiveMeetup: s.vipExclusiveMeetup ?? VIP_DEFAULTS.vipExclusiveMeetup,
      syncActiveVipQuotas: Boolean(options?.syncActiveVipQuotas),
    });
    const updated = unwrapSettings(res);
    settingsForm.value = hydrateSettings(settingsForm.value, updated);
    authStore.orgName = updated.orgName;
    if (options?.syncActiveVipQuotas) {
      const synced = typeof res.syncedVipCount === 'number' ? res.syncedVipCount : 0;
      showToast(
        synced > 0
          ? `VIP 规则已保存，并同步更新 ${synced} 位生效中老会员配额`
          : 'VIP 规则已保存（当前无需要变动的生效中老会员）'
      );
    } else {
      showToast(successToast);
    }
    await Promise.all([authStore.refreshAdminStorage(), loadStorage()]);
  } catch (err) {
    settingsError.value = err instanceof ApiError ? err.message : '保存系统设置失败';
  } finally {
    settingsSaving.value = false;
  }
}

onMounted(() => {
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
          toastTone === 'error'
            ? 'bg-rose-600 text-white border-rose-700'
            : 'bg-slate-900 text-white border-slate-800'
        "
      >
        <AlertCircle v-if="toastTone === 'error'" class="w-4 h-4 text-rose-100 shrink-0" />
        <CheckCircle2 v-else class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Page Header -->
    <div>
      <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">存储清理与系统设置</h1>
      <p class="text-sm text-slate-500 mt-1">
        全部 5 项运维与系统配置模块默认折叠，点击对应卡片即可按需展开查看或修改
      </p>
    </div>

    <!-- Section 1: 40G Disk Space Monitor -->
    <StorageQuotaPanel
      :storage="storage"
      :loading="storageLoading"
      :error="storageError"
      @refresh="loadStorage"
    />

    <!-- Section 2: Export Backup & Safe Cleanup -->
    <StorageCleanupPanel
      :matchmakers="matchmakers"
      :protection-days="settingsForm.protectionDays"
      @cleaned="handleStorageCleaned"
      @toast="(msg, tone) => showToast(msg, tone)"
    />

    <!-- Section 3: Cold Backups & Offsite DR -->
    <BackupDrPanel @toast="(msg, tone) => showToast(msg, tone)" />

    <!-- Section 4: VIP Commercialization Paywall & Tier Presets (Default Collapsed) -->
    <VipPolicyPanel
      v-model="settingsForm"
      :loading="settingsLoading"
      :saving="settingsSaving"
      :error="settingsError"
      @save="(opts) => saveSettings('VIP 商业化规则与全特权配额已保存生效', opts)"
    />

    <!-- Section 5: System Business & Alert Settings (Default Collapsed) -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <button
        type="button"
        :aria-expanded="systemSectionOpen"
        class="w-full px-5 py-4 hover:bg-slate-50/70 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left cursor-pointer"
        :class="systemSectionOpen ? 'border-b border-slate-100' : ''"
        @click="systemSectionOpen = !systemSectionOpen"
      >
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Settings class="w-5 h-5" />
          </div>
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <h2 class="text-base font-semibold text-slate-900">五、系统业务规则与机器人告警设置</h2>
              <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium bg-slate-100 text-slate-600">
                保护期 {{ settingsForm.protectionDays }} 天 · 机器人{{ settingsForm.webhookEnabled ? '已启用' : '未启用' }}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-0.5">
              低频全局配置（默认折叠）：机构名称、保护期、磁盘预警线、防飞单查看上限与群机器人控制矩阵
            </p>
          </div>
        </div>
        <span
          class="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200/90 rounded-lg px-2.5 py-1.5 shrink-0 self-start sm:self-center"
        >
          <span>{{ systemSectionOpen ? '收起配置' : '点击展开配置' }}</span>
          <ChevronDown
            class="w-4 h-4 transition-transform duration-200"
            :class="systemSectionOpen ? 'rotate-180' : ''"
          />
        </span>
      </button>

      <form v-if="systemSectionOpen" class="p-5 space-y-5" @submit.prevent="saveSettings()">
        <div v-if="settingsLoading" class="py-6 text-center text-sm text-slate-400">
          正在加载当前系统设置...
        </div>

        <template v-else>
          <SystemPolicyPanel v-model="settingsForm" />

          <WebhookDigestPanel
            v-model="settingsForm"
            :settings-loaded="settingsLoaded"
            @toast="(msg, tone) => showToast(msg, tone)"
          />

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
  </div>
</template>
