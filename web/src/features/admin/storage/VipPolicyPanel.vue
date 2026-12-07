<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Crown,
  Lock,
  HeartHandshake,
  Save,
  Loader2,
  Sparkles,
  Eye,
  ShieldCheck,
  Globe,
  ChevronDown,
  RefreshCw,
} from 'lucide-vue-next';
import VipBoardQuotaCard from './VipBoardQuotaCard.vue';
import type { SystemSettings } from '@/types';

const settingsForm = defineModel<SystemSettings>({ required: true });

defineProps<{
  loading: boolean;
  saving: boolean;
  error?: string;
}>();

const emit = defineEmits<{
  (e: 'save', options: { syncActiveVipQuotas: boolean }): void;
}>();

// Default collapsed so the Admin Settings page stays clean and uncluttered
const expanded = ref(false);
const syncActiveVipQuotas = ref(false);

const summaryLabel = computed(() => {
  const s = settingsForm.value;
  const matchGate = s.vipRequireForMatchRequest ? '牵线限VIP' : '牵线全开放';
  const likedGate = s.vipRequireForLikedMe ? '喜欢我限VIP' : '喜欢我开放';
  const viewedGate = s.vipRequireForViewedMe ? '看过我限VIP' : '看过我开放';
  return `${matchGate} · ${likedGate} · ${viewedGate}`;
});

function handleSubmit() {
  const shouldSync = syncActiveVipQuotas.value;
  emit('save', { syncActiveVipQuotas: shouldSync });
  if (shouldSync) {
    syncActiveVipQuotas.value = false;
  }
}

interface VipTierRow {
  code: 'vip_quarter' | 'vip_year' | 'vip_exclusive';
  label: string;
  tag: string;
  badgeClass: string;
  daysKey: 'vipQuarterDays' | 'vipYearDays' | 'vipExclusiveDays';
  quotaKey: 'vipQuarterQuota' | 'vipYearQuota' | 'vipExclusiveQuota';
  meetupKey: 'vipQuarterMeetup' | 'vipYearMeetup' | 'vipExclusiveMeetup';
}

const VIP_TIER_ROWS: VipTierRow[] = [
  {
    code: 'vip_quarter',
    label: '季度 VIP',
    tag: '入门尊享',
    badgeClass: 'bg-sky-50 text-sky-700 ring-sky-600/20',
    daysKey: 'vipQuarterDays',
    quotaKey: 'vipQuarterQuota',
    meetupKey: 'vipQuarterMeetup',
  },
  {
    code: 'vip_year',
    label: '年度 VIP',
    tag: '主力推荐',
    badgeClass: 'bg-[#FDF8EE] text-[#9A6310] ring-[#E7C67E]',
    daysKey: 'vipYearDays',
    quotaKey: 'vipYearQuota',
    meetupKey: 'vipYearMeetup',
  },
  {
    code: 'vip_exclusive',
    label: '尊享一对一 VIP',
    tag: '高客单专属',
    badgeClass: 'bg-[#FEF2F2] text-[#9F0D0D] ring-[#FECACA]',
    daysKey: 'vipExclusiveDays',
    quotaKey: 'vipExclusiveQuota',
    meetupKey: 'vipExclusiveMeetup',
  },
];

function toggleMatchRequestPaywall() {
  settingsForm.value.vipRequireForMatchRequest = !(
    settingsForm.value.vipRequireForMatchRequest ?? true
  );
}

function toggleLikedMePaywall() {
  settingsForm.value.vipRequireForLikedMe = !(settingsForm.value.vipRequireForLikedMe ?? true);
}

function toggleViewedMePaywall() {
  settingsForm.value.vipRequireForViewedMe = !(settingsForm.value.vipRequireForViewedMe ?? true);
}

function toggleBoardVerifiedGate() {
  settingsForm.value.boardRequireVerifiedId = !(settingsForm.value.boardRequireVerifiedId ?? true);
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-[#F0D7A3] shadow-2xs overflow-hidden">
    <!-- Collapsible Card Header (Default Collapsed) -->
    <button
      type="button"
      :aria-expanded="expanded"
      class="w-full px-5 py-4 bg-linear-to-r from-[#FDF8EE]/85 via-white to-[#FEF2F2]/40 hover:from-[#FDF8EE] transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left cursor-pointer"
      :class="expanded ? 'border-b border-[#F0D7A3]/60' : ''"
      @click="expanded = !expanded"
    >
      <div class="flex items-center gap-3 min-w-0">
        <div
          class="w-10 h-10 rounded-xl bg-linear-to-br from-[#D49B3E] to-[#A87526] text-white flex items-center justify-center shrink-0 shadow-xs"
        >
          <Crown class="w-5 h-5" />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <h2 class="text-base font-semibold text-slate-900">四、👑 VIP 商业化规则与全特权配额</h2>
            <span
              class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E]"
            >
              <Sparkles class="w-3 h-3" />
              {{ summaryLabel }}
            </span>
          </div>
          <p class="text-xs text-slate-500 mt-0.5">
            低频全局配置（默认折叠）：付费墙开关、三档 VIP 模板、老会员批量同步及社区留言互动配额
          </p>
        </div>
      </div>

      <span
        class="inline-flex items-center gap-1 text-xs font-semibold text-[#9A6310] bg-white/90 border border-[#E7C67E]/80 rounded-lg px-2.5 py-1.5 shrink-0 self-start sm:self-center"
      >
        <span>{{ expanded ? '收起配置' : '点击展开配置' }}</span>
        <ChevronDown
          class="w-4 h-4 transition-transform duration-200"
          :class="expanded ? 'rotate-180' : ''"
        />
      </span>
    </button>

    <div v-if="expanded">
      <div v-if="loading" class="p-6 text-center text-sm text-slate-400">
        正在加载 VIP 商业化规则与权益配置...
      </div>

      <form v-else class="p-5 space-y-6" @submit.prevent="handleSubmit">
      <!-- Section 1: VIP Commercialization Paywall Switches -->
      <div class="space-y-3">
        <div class="flex items-center gap-2">
          <Lock class="w-4 h-4 text-[#A87526]" />
          <h3 class="text-sm font-semibold text-slate-900">1. VIP 商业化付费墙开关</h3>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <!-- Paywall 1: Match Request -->
          <div
            class="rounded-2xl border p-4 space-y-3.5 transition"
            :class="
              settingsForm.vipRequireForMatchRequest
                ? 'border-[#E7C67E] bg-[#FDF8EE]/45'
                : 'border-slate-200/90 bg-slate-50/50'
            "
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-semibold text-slate-900">
                    人工牵线仅限生效中 VIP 会员
                  </span>
                  <span
                    class="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset"
                    :class="
                      settingsForm.vipRequireForMatchRequest
                        ? 'bg-[#FEF2F2] text-[#9F0D0D] ring-[#FECACA]'
                        : 'bg-slate-100 text-slate-600 ring-slate-300/80'
                    "
                  >
                    {{
                      settingsForm.vipRequireForMatchRequest
                        ? (settingsForm.freeMatchRequestQuota ?? 0) > 0
                          ? `免费可体验 ${settingsForm.freeMatchRequestQuota} 次`
                          : '严格仅 VIP'
                        : '全员开放'
                    }}
                  </span>
                </div>
                <p class="text-xs text-slate-500 mt-1 leading-relaxed">
                  开启后，非 VIP 或已过期嘉宾超出免费体验次数时将弹出开通 VIP 引导，保护红娘高价值牵线服务。
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-label="人工牵线仅限生效中 VIP 会员"
                :aria-checked="Boolean(settingsForm.vipRequireForMatchRequest)"
                class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#C8923B] focus:ring-offset-1 mt-0.5"
                :class="settingsForm.vipRequireForMatchRequest ? 'bg-[#C41010]' : 'bg-slate-300'"
                @click="toggleMatchRequestPaywall"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition"
                  :class="settingsForm.vipRequireForMatchRequest ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <div class="rounded-xl bg-white border border-slate-200/80 px-3.5 py-3 space-y-1.5">
              <div class="flex items-center justify-between gap-3">
                <label class="text-xs font-medium text-slate-700">
                  普通免费嘉宾可体验牵线次数
                </label>
                <div class="relative w-28 shrink-0">
                  <input
                    v-model.number="settingsForm.freeMatchRequestQuota"
                    type="number"
                    min="0"
                    max="99"
                    step="1"
                    required
                    class="w-full rounded-lg border border-slate-200 bg-white pl-3 pr-7 py-1.5 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                  />
                  <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                    次
                  </span>
                </div>
              </div>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                填 0 表示严格仅 VIP 可申请人工牵线；填 1 表示允许免费体验 1 次
              </p>
            </div>
          </div>

          <!-- Paywall 2: Liked Me -->
          <div
            class="rounded-2xl border p-4 flex flex-col justify-between gap-3.5 transition"
            :class="
              settingsForm.vipRequireForLikedMe
                ? 'border-[#E7C67E] bg-[#FDF8EE]/45'
                : 'border-slate-200/90 bg-slate-50/50'
            "
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-sm font-semibold text-slate-900">
                    「谁心动了我」仅限生效中 VIP 解锁查看
                  </span>
                  <span
                    class="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset"
                    :class="
                      settingsForm.vipRequireForLikedMe
                        ? 'bg-[#FDF8EE] text-[#9A6310] ring-[#E7C67E]'
                        : 'bg-slate-100 text-slate-600 ring-slate-300/80'
                    "
                  >
                    {{ settingsForm.vipRequireForLikedMe ? '已开启付费解锁' : '免费可见' }}
                  </span>
                </div>
                <p class="text-xs text-slate-500 mt-1 leading-relaxed">
                  开启后免费嘉宾仅可见心动人数与模糊卡片，引导联系红娘开通 VIP 解锁
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-label="「谁心动了我」仅限生效中 VIP 解锁查看"
                :aria-checked="Boolean(settingsForm.vipRequireForLikedMe)"
                class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#C8923B] focus:ring-offset-1 mt-0.5"
                :class="settingsForm.vipRequireForLikedMe ? 'bg-[#C41010]' : 'bg-slate-300'"
                @click="toggleLikedMePaywall"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition"
                  :class="settingsForm.vipRequireForLikedMe ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <div class="rounded-xl bg-white border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed flex items-start gap-2">
              <HeartHandshake class="w-4 h-4 text-[#C8923B] shrink-0 mt-0.5" />
              <span>
                {{
                  settingsForm.vipRequireForLikedMe
                    ? '当前生效：免费嘉宾在「谁心动了我」页面看到心动总数与高斯模糊预览卡，引导联系红娘开通 VIP。'
                    : '当前生效：所有已登录嘉宾均可直接查看向自己表达心动的嘉宾完整脱敏卡片。'
                }}
              </span>
            </div>
          </div>

          <!-- Paywall 3: Who Viewed Me (Independent) -->
          <div
            class="rounded-2xl border p-4 flex flex-col justify-between gap-3 transition"
            :class="
              settingsForm.vipRequireForViewedMe
                ? 'border-[#E7C67E] bg-[#FDF8EE]/45'
                : 'border-slate-200/90 bg-slate-50/50'
            "
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <Eye class="w-4 h-4 text-[#C8923B] shrink-0" />
                  <span class="text-sm font-semibold text-slate-900">查看「谁看过我」仅限 VIP</span>
                  <span
                    class="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset"
                    :class="settingsForm.vipRequireForViewedMe ? 'bg-[#FDF8EE] text-[#9A6310] ring-[#E7C67E]' : 'bg-slate-100 text-slate-600 ring-slate-300/80'"
                  >
                    {{ settingsForm.vipRequireForViewedMe ? '仅 VIP 可见' : '免费可见' }}
                  </span>
                </div>
                <p class="text-xs text-slate-500 mt-1 leading-relaxed">
                  与「谁心动了我」独立控制；开启后免费嘉宾仅见近期访客数与模糊足迹预览，引导升级 VIP 解锁完整访客。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="查看「谁看过我」仅限 VIP"
                :aria-checked="Boolean(settingsForm.vipRequireForViewedMe)"
                class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#C8923B] focus:ring-offset-1 mt-0.5 cursor-pointer"
                :class="settingsForm.vipRequireForViewedMe ? 'bg-[#C41010]' : 'bg-slate-300'"
                @click="toggleViewedMePaywall"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition"
                  :class="settingsForm.vipRequireForViewedMe ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>
          </div>

          <!-- Access Gate 4: Board Verified ID + Guest Square Preview Limit -->
          <div class="rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-3">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <ShieldCheck class="w-4 h-4 text-[#C41010] shrink-0" />
                  <span class="text-sm font-semibold text-slate-900">留言墙发言/回复需红娘核验+身份证</span>
                </div>
                <p class="text-xs text-slate-500 mt-1 leading-relaxed">
                  开启后仅完成红娘身份核验且已登记身份证号的嘉宾可在留言墙发帖与回复，严防虚假引流。
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-label="留言墙发言/回复需红娘核验+身份证"
                :aria-checked="Boolean(settingsForm.boardRequireVerifiedId)"
                class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-[#C8923B] focus:ring-offset-1 mt-0.5 cursor-pointer"
                :class="settingsForm.boardRequireVerifiedId ? 'bg-[#C41010]' : 'bg-slate-300'"
                @click="toggleBoardVerifiedGate"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition"
                  :class="settingsForm.boardRequireVerifiedId ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <div class="rounded-xl bg-white border border-slate-200/80 px-3.5 py-2.5 space-y-1">
              <div class="flex items-center justify-between gap-3">
                <label class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                  <Globe class="w-3.5 h-3.5 text-slate-400" />
                  未登录访客广场预览上限
                </label>
                <div class="relative w-28 shrink-0">
                  <input
                    v-model.number="settingsForm.guestPreviewLimit"
                    type="number"
                    min="1"
                    max="100"
                    step="1"
                    required
                    class="w-full rounded-lg border border-slate-200 bg-white pl-3 pr-7 py-1.5 text-sm font-semibold text-right tabular-nums text-slate-900 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                  />
                  <span class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">位</span>
                </div>
              </div>
              <p class="text-[11px] text-slate-500">
                范围 1 ~ 100 位（默认 6 位）；超出后引导访客登录或扫码登记以浏览更多嘉宾
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- Section 2: Three VIP Tier Default Entitlement Templates -->
      <div class="space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <div class="flex items-center gap-2">
            <Crown class="w-4 h-4 text-[#C8923B]" />
            <h3 class="text-sm font-semibold text-slate-900">
              2. 三档 VIP 默认权益模板（总管理员统一配置，红娘开卡自动带出）
            </h3>
          </div>
          <span class="text-xs text-slate-400">人工牵线 / 线下约见填 0 表示不限次</span>
        </div>

        <div class="rounded-xl border border-slate-200/90 overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full min-w-[680px] text-left border-collapse">
              <thead>
                <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
                  <th class="py-3 pl-4 pr-3">等级名称</th>
                  <th class="py-3 px-3">默认有效天数</th>
                  <th class="py-3 px-3">
                    默认人工牵线次数
                    <span class="font-normal text-slate-400 ml-1">(0 = 不限次)</span>
                  </th>
                  <th class="py-3 pl-3 pr-4">
                    默认线下约见次数
                    <span class="font-normal text-slate-400 ml-1">(0 = 不限次)</span>
                  </th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 text-sm">
                <tr
                  v-for="tier in VIP_TIER_ROWS"
                  :key="tier.code"
                  class="hover:bg-[#FDF8EE]/40 transition-colors"
                >
                  <td class="py-3.5 pl-4 pr-3 whitespace-nowrap">
                    <div class="flex items-center gap-2">
                      <span class="font-semibold text-slate-900">{{ tier.label }}</span>
                      <span
                        class="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset"
                        :class="tier.badgeClass"
                      >
                        {{ tier.tag }}
                      </span>
                    </div>
                    <div class="text-[11px] font-mono text-slate-400 mt-0.5">{{ tier.code }}</div>
                  </td>

                  <td class="py-3.5 px-3">
                    <div class="relative w-36">
                      <input
                        v-model.number="settingsForm[tier.daysKey]"
                        type="number"
                        min="1"
                        max="3650"
                        step="1"
                        required
                        class="w-full rounded-xl border border-slate-200 bg-white pl-3 pr-9 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                      />
                      <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                        天
                      </span>
                    </div>
                  </td>

                  <td class="py-3.5 px-3">
                    <div class="flex items-center gap-2">
                      <div class="relative w-32">
                        <input
                          v-model.number="settingsForm[tier.quotaKey]"
                          type="number"
                          min="0"
                          max="9999"
                          step="1"
                          required
                          class="w-full rounded-xl border border-slate-200 bg-white pl-3 pr-8 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                        />
                        <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                          次
                        </span>
                      </div>
                      <span
                        v-if="(settingsForm[tier.quotaKey] ?? 0) === 0"
                        class="inline-flex items-center rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                      >
                        不限次
                      </span>
                    </div>
                  </td>

                  <td class="py-3.5 pl-3 pr-4">
                    <div class="flex items-center gap-2">
                      <div class="relative w-32">
                        <input
                          v-model.number="settingsForm[tier.meetupKey]"
                          type="number"
                          min="0"
                          max="9999"
                          step="1"
                          required
                          class="w-full rounded-xl border border-slate-200 bg-white pl-3 pr-8 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                        />
                        <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                          次
                        </span>
                      </div>
                      <span
                        v-if="(settingsForm[tier.meetupKey] ?? 0) === 0"
                        class="inline-flex items-center rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                      >
                        不限次
                      </span>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- Section 3: Community Board & Interaction Quotas (Default Collapsed, Admin Only) -->
      <VipBoardQuotaCard v-model="settingsForm" />

      <p v-if="error" class="text-sm text-rose-600 bg-rose-50 px-3.5 py-2.5 rounded-xl">
        {{ error }}
      </p>

      <!-- Optional Sync to Existing Active VIP Members -->
      <label
        class="flex items-start gap-3 rounded-xl border px-4 py-3 cursor-pointer transition select-none"
        :class="
          syncActiveVipQuotas
            ? 'border-[#C8923B] bg-[#FDF8EE]/80'
            : 'border-slate-200/80 bg-slate-50/60 hover:bg-slate-50'
        "
      >
        <input
          v-model="syncActiveVipQuotas"
          type="checkbox"
          class="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#C41010] focus:ring-[#C41010]"
        />
        <div class="min-w-0 flex-1 space-y-0.5">
          <div class="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-900">
            <RefreshCw class="w-3.5 h-3.5 text-[#C8923B] shrink-0" />
            <span>保存时同步三档 VIP「人工牵线 / 线下约见」配额至全部生效中的老会员</span>
          </div>
          <p class="text-[11px] text-slate-500 leading-relaxed">
            默认仅对新开卡/续费生效；勾选后按各老会员当前等级批量同步总次数（不低于已用次数，0=不限次，不改原到期时间），并自动记录会员变动流水。社区留言与回复配额保存后自动对全体会员即时生效。
          </p>
        </div>
      </label>

      <!-- Footer Save Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
        <p class="text-xs text-slate-500">
          保存后立即生效；红娘在客户详情开通/续费 VIP 时将自动填充上述默认值，仍可按单客协议灵活微调。
        </p>
        <button
          type="submit"
          :disabled="saving"
          class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-linear-to-r from-[#C41010] to-[#9F0D0D] hover:from-[#B20E0E] hover:to-[#8C0B0B] disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition shrink-0"
        >
          <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
          <Save v-else class="w-4 h-4" />
          {{
            saving
              ? '正在保存...'
              : syncActiveVipQuotas
                ? '保存并同步老会员配额'
                : '保存 VIP 规则与权益配置'
          }}
        </button>
      </div>
    </form>
    </div>
  </section>
</template>
