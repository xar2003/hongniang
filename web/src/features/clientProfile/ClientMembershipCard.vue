<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Crown,
  CalendarClock,
  HeartHandshake,
  Sparkles,
  Copy,
  Check,
  Clock,
} from 'lucide-vue-next';
import {
  MEMBER_TIER_LABELS,
  MEMBER_STATUS_LABELS,
  type ClientSelfProfile,
  type MemberStatus,
  type MemberTier,
} from '@/types';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

const props = defineProps<{
  profile: ClientSelfProfile;
}>();

const emit = defineEmits<{
  (e: 'copied', message: string): void;
}>();

const copied = ref(false);

const memberStatus = computed<MemberStatus>(() => props.profile.memberStatus ?? 'free');
const memberTier = computed<MemberTier>(() => props.profile.memberTier ?? 'free');

const tierLabel = computed(() => MEMBER_TIER_LABELS[memberTier.value] || 'VIP 会员');
const statusLabel = computed(() => MEMBER_STATUS_LABELS[memberStatus.value] || '');

const expiresDate = computed(() => {
  const raw = (props.profile.memberExpiresAt || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
});

const daysLeft = computed<number | null>(() => {
  const v = props.profile.memberDaysLeft;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.max(0, Math.floor(v));
});

const quotaTotal = computed(() => Math.max(0, Number(props.profile.memberQuotaTotal ?? 0)));
const quotaUsed = computed(() => Math.max(0, Number(props.profile.memberQuotaUsed ?? 0)));
const hasFiniteQuota = computed(() => quotaTotal.value > 0);
const quotaPercent = computed(() =>
  hasFiniteQuota.value ? Math.min(100, Math.round((quotaUsed.value / quotaTotal.value) * 100)) : 100
);
const quotaExhausted = computed(() => hasFiniteQuota.value && quotaUsed.value >= quotaTotal.value);

const meetupTotal = computed(() => Math.max(0, Number(props.profile.memberMeetupTotal ?? 0)));
const meetupUsed = computed(() => Math.max(0, Number(props.profile.memberMeetupUsed ?? 0)));
const hasFiniteMeetup = computed(() => meetupTotal.value > 0);
const meetupPercent = computed(() =>
  hasFiniteMeetup.value ? Math.min(100, Math.round((meetupUsed.value / meetupTotal.value) * 100)) : 100
);
const meetupExhausted = computed(() => hasFiniteMeetup.value && meetupUsed.value >= meetupTotal.value);
const isPaidTier = computed(() => memberTier.value !== 'free');

const showCard = computed(() => {
  if (memberStatus.value === 'active' || memberStatus.value === 'expiring_soon') return true;
  if (memberStatus.value === 'expired') return true;
  return !props.profile.isPaired;
});

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyMatchmakerWechat(
  actionHint: string,
  purpose: 'vip_renew' | 'vip_upgrade'
) {
  const wx = (props.profile.ownerMatchmakerWechat || '').trim();
  if (!wx) {
    emit(
      'copied',
      `请联系您的专属红娘（${props.profile.ownerMatchmakerName || '专属红娘'}）${actionHint}`
    );
    return;
  }
  if (await copyText(wx)) {
    copied.value = true;
    reportWechatCopyEvent({ purpose, contextNote: actionHint });
    emit('copied', `已复制专属红娘微信号（${wx}），打开微信添加即可${actionHint}`);
    setTimeout(() => {
      copied.value = false;
    }, 2400);
  }
}
</script>

<template>
  <section v-if="showCard" aria-label="会员权益信息">
    <!-- Case 1: Active or Expiring Soon VIP -->
    <div
      v-if="memberStatus === 'active' || memberStatus === 'expiring_soon'"
      class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-[#fffdf8] to-[#fef2f2]/85 border border-[#e8cc92] shadow-xs overflow-hidden"
    >
      <div class="h-1 w-full bg-gradient-to-r from-[#c8923b] via-[#f0d7a3] to-[#c41010]" />

      <div class="p-4 sm:p-5 space-y-3.5">
        <!-- Header Row + Expiration Chip -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#c8923b] via-[#b87b22] to-[#c41010] text-[#fdf8ee] flex items-center justify-center shadow-xs ring-2 ring-[#f0d7a3]/75 shrink-0">
              <Crown class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-sm sm:text-base font-bold text-[#7a5215]">
                  👑 {{ tierLabel }}
                </h2>
                <span
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                  :class="
                    memberStatus === 'expiring_soon'
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : 'bg-white/90 text-[#c41010] border-[#e8cc92]'
                  "
                >
                  {{ statusLabel }}
                </span>
              </div>
              <p class="text-[11px] text-[#9a6b1f]/85 mt-0.5">
                尊享交友圈优先曝光 · 专属红娘一对一人工牵线与线下约见
              </p>
            </div>
          </div>

          <div class="inline-flex items-center gap-1.5 self-start sm:self-auto px-3 py-1.5 rounded-xl bg-white/90 border border-[#e8cc92]/80 text-xs text-stone-700 shrink-0">
            <CalendarClock class="w-3.5 h-3.5 text-[#c8923b] shrink-0" />
            <span class="text-stone-500">有效期至</span>
            <span class="font-mono font-bold text-stone-900">{{ expiresDate || '长期有效' }}</span>
            <span
              v-if="daysLeft !== null"
              class="font-semibold tabular-nums"
              :class="memberStatus === 'expiring_soon' ? 'text-[#c41010]' : 'text-[#9a6b1f]'"
            >
              (剩{{ daysLeft }}天)
            </span>
          </div>
        </div>

        <!-- Dual Quota Cards Grid: Match Requests + Offline Meetups -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <!-- Quota 1: Manual Match Requests -->
          <div class="rounded-xl bg-white/95 border border-[#e8cc92]/80 px-3.5 py-3 space-y-2 shadow-[0_1px_4px_rgba(200,146,59,0.06)]">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                <HeartHandshake class="w-3.5 h-3.5 text-[#c41010] shrink-0" />
                <span>💌 人工牵线额度</span>
              </span>
              <span
                v-if="hasFiniteQuota"
                class="text-xs sm:text-sm font-bold tabular-nums"
                :class="quotaExhausted ? 'text-[#c41010]' : 'text-stone-900'"
              >
                已用 {{ quotaUsed }} / 总 {{ quotaTotal }} 次
              </span>
              <span v-else class="text-xs font-bold text-[#c41010] inline-flex items-center gap-1">
                <Sparkles class="w-3.5 h-3.5 text-[#c8923b]" />
                不限次专属牵线
              </span>
            </div>
            <div class="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                class="h-full rounded-full transition-all duration-300"
                :class="
                  quotaExhausted
                    ? 'bg-[#c41010]'
                    : hasFiniteQuota
                      ? 'bg-gradient-to-r from-[#c8923b] to-[#c41010]'
                      : 'bg-gradient-to-r from-[#f0d7a3] via-[#c8923b] to-[#c41010]'
                "
                :style="{ width: `${quotaPercent}%` }"
              />
            </div>
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-stone-400">
                {{ hasFiniteQuota ? (quotaExhausted ? '当前额度已用完，可联系红娘追加' : `剩余 ${Math.max(0, quotaTotal - quotaUsed)} 次人工牵线`) : '红娘全程一对一跟进撮合' }}
              </span>
              <span v-if="hasFiniteQuota" class="font-mono text-[#9a6b1f] font-semibold tabular-nums">
                {{ quotaPercent }}%
              </span>
            </div>
          </div>

          <!-- Quota 2: Offline Meetups -->
          <div class="rounded-xl bg-white/95 border border-[#e8cc92]/80 px-3.5 py-3 space-y-2 shadow-[0_1px_4px_rgba(200,146,59,0.06)]">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                <span>☕ 线下约见额度</span>
              </span>
              <span
                v-if="hasFiniteMeetup"
                class="text-xs sm:text-sm font-bold tabular-nums"
                :class="meetupExhausted ? 'text-[#c41010]' : 'text-stone-900'"
              >
                已用 {{ meetupUsed }} / 总 {{ meetupTotal }} 次
              </span>
              <span
                v-else-if="isPaidTier"
                class="text-xs font-bold text-[#9a6b1f] inline-flex items-center gap-1"
              >
                <Sparkles class="w-3.5 h-3.5 text-[#c8923b]" />
                不限次线下约见
              </span>
              <span v-else class="text-xs font-semibold text-stone-500">
                按套餐协商
              </span>
            </div>
            <div class="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
              <div
                class="h-full rounded-full transition-all duration-300"
                :class="
                  meetupExhausted
                    ? 'bg-[#c41010]'
                    : hasFiniteMeetup || isPaidTier
                      ? 'bg-gradient-to-r from-[#d6a653] via-[#c8923b] to-[#9a6b1f]'
                      : 'bg-stone-200'
                "
                :style="{ width: `${hasFiniteMeetup ? meetupPercent : isPaidTier ? 100 : 0}%` }"
              />
            </div>
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-stone-400">
                {{
                  hasFiniteMeetup
                    ? meetupExhausted
                      ? '线下约见次数已用完，联系红娘续约'
                      : `剩余 ${Math.max(0, meetupTotal - meetupUsed)} 次专属线下见面`
                    : isPaidTier
                      ? '专属红娘协助安排高品质线下约见'
                      : '升级 VIP 解锁专属线下见面安排'
                }}
              </span>
              <span v-if="hasFiniteMeetup" class="font-mono text-[#9a6b1f] font-semibold tabular-nums">
                {{ meetupPercent }}%
              </span>
            </div>
          </div>
        </div>

        <!-- Optional Matchmaker Member Note -->
        <div
          v-if="profile.memberNote?.trim()"
          class="rounded-xl bg-white/75 border border-[#e8cc92]/60 px-3.5 py-2 text-xs text-stone-600 leading-relaxed"
        >
          <span class="font-semibold text-[#9a6b1f]">专属权益说明：</span>
          <span>{{ profile.memberNote.trim() }}</span>
        </div>
      </div>

      <!-- Expiring Soon Renewal Banner -->
      <div
        v-if="memberStatus === 'expiring_soon'"
        class="px-4 sm:px-5 py-3 bg-amber-50/95 border-t border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
      >
        <p class="text-xs sm:text-sm text-amber-950 font-medium leading-relaxed">
          ⏰ 您的 VIP 会员即将于 <strong class="text-[#c41010] tabular-nums">{{ daysLeft ?? 0 }}</strong> 天后到期，联系专属红娘续费保持优先曝光与牵线权益
        </p>
        <button
          type="button"
          class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] sm:min-h-[40px] rounded-xl text-xs font-semibold transition active:scale-[0.98]"
          :class="
            copied
              ? 'bg-emerald-600 text-white'
              : 'bg-[#c41010] hover:bg-[#9f0d0d] text-white shadow-xs'
          "
          @click="handleCopyMatchmakerWechat('办理 VIP 续费', 'vip_renew')"
        >
          <Check v-if="copied" class="w-3.5 h-3.5" />
          <Copy v-else class="w-3.5 h-3.5" />
          <span>
            {{
              copied
                ? '已复制红娘微信'
                : profile.ownerMatchmakerWechat
                  ? `复制微信续费（${profile.ownerMatchmakerWechat}）`
                  : '联系红娘续费'
            }}
          </span>
        </button>
      </div>
    </div>

    <!-- Case 2: Expired VIP -->
    <div
      v-else-if="memberStatus === 'expired'"
      class="rounded-2xl bg-white border border-stone-200/80 shadow-xs px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="flex items-start gap-2.5 min-w-0">
        <div class="w-9 h-9 rounded-xl bg-stone-100 text-stone-500 flex items-center justify-center shrink-0 mt-0.5">
          <Clock class="w-4 h-4" />
        </div>
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-semibold text-stone-800 leading-relaxed">
            您的 VIP 会员已于 <span class="font-mono">{{ expiresDate || '近期' }}</span> 到期，当前自动转为普通嘉宾权益
          </div>
          <p class="text-[11px] text-stone-400 mt-0.5">
            续费后立即恢复广场优先展示与专属人工牵线服务
          </p>
        </div>
      </div>

      <button
        type="button"
        class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] sm:min-h-[40px] rounded-xl border text-xs font-semibold transition active:scale-[0.98]"
        :class="
          copied
            ? 'bg-emerald-600 border-emerald-600 text-white'
            : 'bg-[#fdf8ee] hover:bg-[#f9edd4] border-[#e8cc92] text-[#9a6b1f] hover:text-[#c41010]'
        "
        @click="handleCopyMatchmakerWechat('续费 VIP 会员', 'vip_renew')"
      >
        <Check v-if="copied" class="w-3.5 h-3.5" />
        <Copy v-else class="w-3.5 h-3.5" />
        <span>{{ copied ? '已复制红娘微信' : '联系红娘续费' }}</span>
      </button>
    </div>

    <!-- Case 3: Free Member (unpaired) Compact Promo Strip -->
    <div
      v-else
      class="rounded-2xl bg-gradient-to-r from-[#fdf8ee]/85 via-white to-[#fef2f2]/55 border border-[#e8cc92]/75 shadow-xs px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
    >
      <div class="flex items-center gap-2 min-w-0 text-xs sm:text-sm text-stone-700">
        <Crown class="w-4 h-4 text-[#c8923b] shrink-0" />
        <span class="leading-snug">
          <strong class="text-stone-900">普通嘉宾</strong> · 升级 VIP 尊享广场优先展示与专属红娘一对一加速牵线
        </span>
      </div>

      <button
        type="button"
        class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] sm:min-h-[38px] rounded-xl border text-xs font-semibold transition active:scale-[0.98]"
        :class="
          copied
            ? 'bg-emerald-600 border-emerald-600 text-white'
            : 'bg-white hover:bg-[#fdf8ee] border-[#e8cc92] text-[#9a6b1f] hover:text-[#c41010]'
        "
        @click="handleCopyMatchmakerWechat('了解 VIP 会员权益', 'vip_upgrade')"
      >
        <Check v-if="copied" class="w-3.5 h-3.5" />
        <Copy v-else class="w-3.5 h-3.5" />
        <span>{{ copied ? '已复制红娘微信' : '联系专属红娘了解' }}</span>
      </button>
    </div>
  </section>
</template>
