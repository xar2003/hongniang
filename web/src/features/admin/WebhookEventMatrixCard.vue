<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  BellRing,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Award,
} from 'lucide-vue-next';
import { useAuthStore } from '@/stores/auth';
import type { SystemSettings } from '@/types';

const authStore = useAuthStore();
const settingsForm = defineModel<SystemSettings>({ required: true });

const expanded = ref(false);

type WebhookEventKey =
  | 'webhookNotifyCollision'
  | 'webhookNotifyProfileRequest'
  | 'webhookNotifyWechatCopy'
  | 'webhookNotifyBoardQa'
  | 'webhookNotifyClientPause'
  | 'webhookNotifyReport'
  | 'webhookNotifyRiskIntercept'
  | 'webhookNotifySecurityAudit'
  | 'webhookNotifyCelebration'
  | 'webhookNotifyMembership';

interface MatrixToggleItem {
  key: WebhookEventKey;
  label: string;
}

const SERVICE_ITEMS: MatrixToggleItem[] = [
  { key: 'webhookNotifyCollision', label: '撞单重复提交提醒' },
  { key: 'webhookNotifyProfileRequest', label: '客户提交资料 / 照片审核提醒' },
  {
    key: 'webhookNotifyWechatCopy',
    label: '客户复制红娘微信提醒（含 8 类意图与红娘编号，10 分钟防刷）',
  },
  { key: 'webhookNotifyBoardQa', label: '「红娘答疑」板块新留言提醒' },
  { key: 'webhookNotifyClientPause', label: '客户主动暂停展示 / 隐身挽留提醒' },
];

const RISK_ITEMS: MatrixToggleItem[] = [
  { key: 'webhookNotifyReport', label: '社区举报风控即时告警' },
  {
    key: 'webhookNotifyRiskIntercept',
    label: '留言墙跳单 / 违禁词高频拦截预警（单日 ≥ 2 次触发）',
  },
  {
    key: 'webhookNotifySecurityAudit',
    label: '敏感安全审计告警（明文查看触上限 / 彻底注销档案）',
  },
];

const MOTIVATION_ITEMS: MatrixToggleItem[] = [
  { key: 'webhookNotifyCelebration', label: '喜报脱单成双播报' },
  { key: 'webhookNotifyMembership', label: 'VIP 开通 / 续费成交捷报（隐私脱敏，绝不播报具体金额）' },
];

const ALL_EVENT_KEYS: WebhookEventKey[] = [
  ...SERVICE_ITEMS.map((i) => i.key),
  ...RISK_ITEMS.map((i) => i.key),
  ...MOTIVATION_ITEMS.map((i) => i.key),
];

function getFlag(key: WebhookEventKey): boolean {
  const value = settingsForm.value[key];
  return typeof value === 'boolean' ? value : true;
}

function toggleFlag(key: WebhookEventKey) {
  settingsForm.value[key] = !getFlag(key);
  settingsForm.value.webhookNotifyMembershipAmount = false;
}

const enabledCount = computed(() =>
  ALL_EVENT_KEYS.reduce((acc, key) => acc + (getFlag(key) ? 1 : 0), 0)
);

function applyRecommendedDefaults() {
  for (const key of ALL_EVENT_KEYS) {
    settingsForm.value[key] = true;
  }
  settingsForm.value.webhookNotifyMembershipAmount = false;
}

function applyCoreRiskOnly() {
  settingsForm.value.webhookNotifyCollision = true;
  settingsForm.value.webhookNotifyProfileRequest = false;
  settingsForm.value.webhookNotifyWechatCopy = false;
  settingsForm.value.webhookNotifyBoardQa = false;
  settingsForm.value.webhookNotifyClientPause = false;
  settingsForm.value.webhookNotifyReport = true;
  settingsForm.value.webhookNotifyRiskIntercept = true;
  settingsForm.value.webhookNotifySecurityAudit = true;
  settingsForm.value.webhookNotifyCelebration = false;
  settingsForm.value.webhookNotifyMembership = false;
  settingsForm.value.webhookNotifyMembershipAmount = false;
}
</script>

<template>
  <div
    v-if="authStore.isAdmin"
    class="rounded-xl bg-white border border-slate-200/90 overflow-hidden transition"
  >
    <!-- Default Collapsed Summary Bar -->
    <button
      type="button"
      :aria-expanded="expanded"
      class="w-full px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left hover:bg-slate-50/80 transition cursor-pointer"
      @click="expanded = !expanded"
    >
      <div class="flex items-center gap-2.5 min-w-0 flex-wrap">
        <div class="w-7 h-7 rounded-lg bg-[#FEF2F2] text-[#C41010] flex items-center justify-center shrink-0">
          <BellRing class="w-4 h-4" />
        </div>
        <span class="text-xs sm:text-sm font-semibold text-slate-900">
          群机器人播报事件控制矩阵（仅总管理员）
        </span>
        <span class="inline-flex items-center px-2 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[11px] font-semibold tabular-nums">
          已开启 {{ enabledCount }} / 10 项
        </span>
      </div>

      <span class="inline-flex items-center gap-1 text-xs font-semibold text-[#C41010] shrink-0">
        <span>{{ expanded ? '收起配置' : '点击展开配置' }}</span>
        <ChevronUp v-if="expanded" class="w-4 h-4" />
        <ChevronDown v-else class="w-4 h-4" />
      </span>
    </button>

    <!-- Expandable Grouped Toggle Matrix -->
    <div v-if="expanded" class="border-t border-slate-100 p-4 space-y-4 bg-[#FBF8F5]/55">
      <!-- Quick Presets Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <span class="text-slate-500">
          按业务事件精细控制群机器人播报开关，修改后请点击下方「保存系统设置」统一生效
        </span>
        <div class="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#C41010]/40 hover:text-[#C41010] text-slate-700 font-semibold transition cursor-pointer"
            @click="applyRecommendedDefaults"
          >
            <RotateCcw class="w-3.5 h-3.5" /> 恢复推荐默认
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50/80 hover:bg-amber-100 text-amber-900 font-semibold transition cursor-pointer"
            @click="applyCoreRiskOnly"
          >
            <ShieldAlert class="w-3.5 h-3.5 text-amber-700" /> 仅保留核心风控
          </button>
        </div>
      </div>

      <!-- Group 1: High-Intent Conversion & Daily Service -->
      <div class="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-2.5">
        <div class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Sparkles class="w-3.5 h-3.5 text-rose-600" />
          <span>1. 高意向转化与日常服务</span>
        </div>
        <div class="divide-y divide-slate-100">
          <div
            v-for="item in SERVICE_ITEMS"
            :key="item.key"
            class="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-3"
          >
            <span class="text-xs text-slate-700 leading-relaxed">{{ item.label }}</span>
            <button
              type="button"
              role="switch"
              :aria-checked="getFlag(item.key)"
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer"
              :class="getFlag(item.key) ? 'bg-[#C41010]' : 'bg-slate-300'"
              @click="toggleFlag(item.key)"
            >
              <span
                class="pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-2xs transform transition"
                :class="getFlag(item.key) ? 'translate-x-4' : 'translate-x-0'"
              />
            </button>
          </div>
        </div>
      </div>

      <!-- Group 2: Compliance Risk Control & Asset Security -->
      <div class="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-2.5">
        <div class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <ShieldAlert class="w-3.5 h-3.5 text-amber-600" />
          <span>2. 合规风控与资产安全</span>
        </div>
        <div class="divide-y divide-slate-100">
          <div
            v-for="item in RISK_ITEMS"
            :key="item.key"
            class="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-3"
          >
            <span class="text-xs text-slate-700 leading-relaxed">{{ item.label }}</span>
            <button
              type="button"
              role="switch"
              :aria-checked="getFlag(item.key)"
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer"
              :class="getFlag(item.key) ? 'bg-[#C41010]' : 'bg-slate-300'"
              @click="toggleFlag(item.key)"
            >
              <span
                class="pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-2xs transform transition"
                :class="getFlag(item.key) ? 'translate-x-4' : 'translate-x-0'"
              />
            </button>
          </div>
        </div>
      </div>

      <!-- Group 3: Team Motivation & Deal Celebrations -->
      <div class="rounded-xl bg-white border border-slate-200/80 p-3.5 space-y-2.5">
        <div class="flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Award class="w-3.5 h-3.5 text-[#C8923B]" />
          <span>3. 团队激励与成交喜报</span>
        </div>
        <div class="divide-y divide-slate-100">
          <div
            v-for="item in MOTIVATION_ITEMS"
            :key="item.key"
            class="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-3"
          >
            <span class="text-xs text-slate-700 leading-relaxed">{{ item.label }}</span>
            <button
              type="button"
              role="switch"
              :aria-checked="getFlag(item.key)"
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer"
              :class="getFlag(item.key) ? 'bg-[#C41010]' : 'bg-slate-300'"
              @click="toggleFlag(item.key)"
            >
              <span
                class="pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-2xs transform transition"
                :class="getFlag(item.key) ? 'translate-x-4' : 'translate-x-0'"
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
