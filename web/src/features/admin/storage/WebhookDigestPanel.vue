<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  Bell,
  Send,
  Eye,
  EyeOff,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
} from 'lucide-vue-next';
import { apiPost, ApiError, formatMoney } from '@/api/client';
import WebhookEventMatrixCard from '@/features/admin/WebhookEventMatrixCard.vue';
import {
  WEBHOOK_TYPE_LABELS,
  type DailyDigestSummary,
  type SystemSettings,
  type WebhookType,
} from '@/types';

const settingsForm = defineModel<SystemSettings>({ required: true });

const props = defineProps<{
  settingsLoaded: boolean;
}>();

const emit = defineEmits<{
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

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

const showWebhookUrl = ref(false);
const testingWebhook = ref(false);
const webhookTestResult = ref<{ ok: boolean; message: string } | null>(null);
const sendingDailyDigest = ref(false);
const dailyDigestResult = ref<{
  ok: boolean;
  message: string;
  summary?: DailyDigestSummary;
} | null>(null);

const currentWebhookPlaceholder = computed(
  () => WEBHOOK_URL_PLACEHOLDERS[settingsForm.value.webhookType] || WEBHOOK_URL_PLACEHOLDERS.custom
);

watch(
  () => props.settingsLoaded,
  (loaded) => {
    if (loaded) {
      showWebhookUrl.value = !settingsForm.value.webhookUrl;
    }
  },
  { immediate: true }
);

// Auto-detect robot platform when pasting DingTalk / WeCom / Feishu webhook URL
watch(
  () => settingsForm.value.webhookUrl,
  (raw) => {
    const u = (raw || '').trim().toLowerCase();
    if (!u) return;
    if (u.includes('oapi.dingtalk.com') && settingsForm.value.webhookType !== 'dingtalk') {
      settingsForm.value.webhookType = 'dingtalk';
      emit('toast', '已根据地址自动切换为「钉钉群机器人」', 'success');
    } else if (u.includes('qyapi.weixin.qq.com') && settingsForm.value.webhookType !== 'wecom') {
      settingsForm.value.webhookType = 'wecom';
      emit('toast', '已根据地址自动切换为「企业微信群机器人」', 'success');
    } else if (
      (u.includes('open.feishu.cn') || u.includes('open.larksuite.com')) &&
      settingsForm.value.webhookType !== 'feishu'
    ) {
      settingsForm.value.webhookType = 'feishu';
      emit('toast', '已根据地址自动切换为「飞书群机器人」', 'success');
    }
  }
);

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
    emit('toast', 'Webhook 测试通知发送成功', 'success');
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : '测试通知发送失败，请检查地址与网络连通性';
    webhookTestResult.value = { ok: false, message: msg };
    emit('toast', msg, 'error');
  } finally {
    testingWebhook.value = false;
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
    const expiringHint =
      typeof digest.expiringSoonCount === 'number'
        ? ` · 7天保护期到期 ${digest.expiringSoonCount} 人`
        : '';
    const memberExpiringHint =
      typeof digest.memberExpiringSoonCount === 'number'
        ? ` · VIP 7天内到期续费 ${digest.memberExpiringSoonCount} 位`
        : '';
    const summaryText = `昨日新增 ${digest.yesterdayNewCount} 条${collisionHint} · 待跟进 ${digest.dueFollowUpCount} 人${expiringHint}${memberExpiringHint} · 待结提成 ${formatMoney(digest.pendingCommissionAmount)} · 磁盘 ${digest.storageUsagePercent.toFixed(1)}%`;
    dailyDigestResult.value = {
      ok: true,
      message: `今日早报推送成功 (HTTP ${res.statusCode})：${summaryText}`,
      summary: digest,
    };
    emit('toast', '今日运营早报已成功推送至工作群', 'success');
  } catch (err) {
    const msg =
      err instanceof ApiError
        ? err.message
        : '发送今日运营早报失败，请检查 Webhook 地址与机器人配置';
    dailyDigestResult.value = { ok: false, message: msg };
    emit('toast', msg, 'error');
  } finally {
    sendingDailyDigest.value = false;
  }
}
</script>

<template>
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
      <p class="text-xs text-slate-500">
        新客户首次登记自动播报；其余 10 类业务与风控事件可在下方控制矩阵中按需精细开关
      </p>

      <button
        type="button"
        :disabled="testingWebhook"
        class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 disabled:opacity-50 text-slate-800 text-xs font-semibold shadow-2xs transition shrink-0 cursor-pointer"
        @click="handleTestWebhook"
      >
        <Loader2 v-if="testingWebhook" class="w-3.5 h-3.5 animate-spin" />
        <Send v-else class="w-3.5 h-3.5 text-sky-600" />
        {{ testingWebhook ? '正在发送测试...' : '发送测试通知' }}
      </button>
    </div>

    <!-- Admin-Only Collapsible Webhook Event Control Matrix -->
    <WebhookEventMatrixCard v-model="settingsForm" />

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
              自动汇总昨日新增线索与撞单数、今日到期/逾期需跟进客户、7 天内保护期到期预警、VIP 7天内到期续费预警、待结提成总额与 40G 磁盘占用状态，按北京时间每日定时推送至工作群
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
</template>
