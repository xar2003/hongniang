<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  Crown,
  Copy,
  Check,
  BadgeCheck,
  Clock,
  Sparkles,
  Compass,
  MessageSquareHeart,
  Pencil,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  MessageCircleHeart,
  MapPin,
} from 'lucide-vue-next';
import {
  MEMBER_TIER_LABELS,
  MARRIAGE_VALUES_QUESTIONS,
  type ClientSelfProfile,
  type ProfileChangeRequestItem,
} from '@/types';
import type { ClientStats } from '@/stores/clientAuth';
import type { LikesSubTabKey } from './ClientLikesSection.vue';
import ClientMembershipCard from './ClientMembershipCard.vue';
import ClientChangeHistoryCard from './ClientChangeHistoryCard.vue';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

export type HubToolKey = 'soul' | 'values' | 'posts' | 'profile';

const RECENT_TOOLS_KEY = 'hn_client_recent_tools_v1';
const DEFAULT_TOOL_ORDER: HubToolKey[] = ['soul', 'values', 'posts', 'profile'];

const props = defineProps<{
  profile: ClientSelfProfile;
  stats: ClientStats;
  viewersCount: number;
  profileRequests: ProfileChangeRequestItem[];
  profileRequestsLoading: boolean;
  historyPhotoUrls: Record<string, string>;
}>();

const emit = defineEmits<{
  (e: 'open-subview', target: 'likes' | 'requests', likesSubTab?: LikesSubTabKey): void;
  (e: 'open-tool', tool: HubToolKey): void;
  (e: 'copied', message: string): void;
}>();

function readToolOrder(): HubToolKey[] {
  if (typeof window === 'undefined') return [...DEFAULT_TOOL_ORDER];
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [...DEFAULT_TOOL_ORDER];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_TOOL_ORDER];
    const valid = parsed.filter((k): k is HubToolKey =>
      DEFAULT_TOOL_ORDER.includes(k as HubToolKey)
    );
    const merged = [...valid];
    for (const k of DEFAULT_TOOL_ORDER) {
      if (!merged.includes(k)) merged.push(k);
    }
    return merged;
  } catch {
    return [...DEFAULT_TOOL_ORDER];
  }
}

const toolOrder = ref<HubToolKey[]>(readToolOrder());
const membershipExpanded = ref(false);
const copiedCode = ref(false);
const copiedWechat = ref(false);

const isVipActive = computed(
  () => props.profile.memberStatus === 'active' || props.profile.memberStatus === 'expiring_soon'
);

const vipTierLabel = computed(
  () => MEMBER_TIER_LABELS[props.profile.memberTier ?? 'free'] || 'VIP 会员'
);

const vipQuotaSummary = computed(() => {
  if (!isVipActive.value) {
    return '普通嘉宾 · 升级 VIP 尊享人工牵线与谁看过我解锁';
  }
  const qTotal = Math.max(0, Number(props.profile.memberQuotaTotal ?? 0));
  const qUsed = Math.max(0, Number(props.profile.memberQuotaUsed ?? 0));
  const mTotal = Math.max(0, Number(props.profile.memberMeetupTotal ?? 0));
  const mUsed = Math.max(0, Number(props.profile.memberMeetupUsed ?? 0));
  const qText = qTotal > 0 ? `牵线 ${qUsed}/${qTotal}` : '不限次牵线';
  const mText = mTotal > 0 ? `约见 ${mUsed}/${mTotal}` : '不限次约见';
  return `${vipTierLabel.value} · ${qText} · ${mText}`;
});

const soulCompletionPercent = computed(() => {
  const p = props.profile;
  const s = p.soulProfile;
  let filled = 0;
  if (p.guestNickname?.trim()) filled += 1;
  if (s?.mbti?.trim()) filled += 1;
  if (s?.lovePace?.trim()) filled += 1;
  if (Array.isArray(s?.lifestyle) && s.lifestyle.length > 0) filled += 1;
  if (Array.isArray(s?.hobbies) && s.hobbies.length > 0) filled += 1;
  if (s?.bio?.trim()) filled += 1;
  return Math.round((filled / 6) * 100);
});

const ringCircumference = 2 * Math.PI * 15;
const ringDashOffset = computed(
  () => ringCircumference * (1 - soulCompletionPercent.value / 100)
);

const valuesAnsweredCount = computed(() => {
  const map = props.profile.soulProfile?.valuesAnswers || {};
  let count = 0;
  for (const q of MARRIAGE_VALUES_QUESTIONS) {
    if (map[q.key]?.trim()) count += 1;
  }
  return count;
});

const unreadBoardReplyCount = computed(() =>
  Math.max(0, Number(props.stats.unreadBoardReplyCount ?? props.profile.unreadBoardReplyCount ?? 0))
);

const myBoardPostCount = computed(() =>
  Math.max(0, Number(props.stats.myBoardPostCount ?? props.profile.myBoardPostCount ?? 0))
);

const pendingChangeCount = computed(
  () => props.profileRequests.filter((r) => r.status === 'pending').length
);

const visibleTools = computed<HubToolKey[]>(() =>
  toolOrder.value.filter((k) => !(k === 'profile' && props.profile.isPaired))
);

function handleToolClick(tool: HubToolKey) {
  const next = [tool, ...toolOrder.value.filter((k) => k !== tool)];
  toolOrder.value = next;
  try {
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  emit('open-tool', tool);
}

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

async function copyGuestCode() {
  if (!props.profile.guestCode) return;
  if (await copyText(props.profile.guestCode)) {
    copiedCode.value = true;
    emit('copied', `已复制我的唯一编号：${props.profile.guestCode}`);
    setTimeout(() => {
      copiedCode.value = false;
    }, 2000);
  }
}

async function copyMatchmakerWechat() {
  const wx = (props.profile.ownerMatchmakerWechat || '').trim();
  if (!wx) return;
  if (await copyText(wx)) {
    copiedWechat.value = true;
    reportWechatCopyEvent({ purpose: 'general_contact', contextNote: '个人主页联系红娘' });
    emit('copied', `已复制专属红娘微信号（${wx}），打开微信即可联系`);
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2200);
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- 1. Compact Editorial Profile Card -->
    <section class="bg-white rounded-3xl border border-stone-200/80 shadow-xs overflow-hidden">
      <div class="relative bg-gradient-to-br from-[#9f0d0d] via-[#c41010] to-[#b51212] text-white p-4 sm:p-5 overflow-hidden">
        <div class="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-[#f0d7a3]/12 pointer-events-none" />

        <div class="relative flex items-center gap-3.5">
          <!-- Initials Avatar -->
          <div
            class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center text-xl sm:text-2xl font-bold text-[#fdf8ee] shrink-0 shadow-xs"
            :class="isVipActive ? 'ring-2 ring-[#f0d7a3]' : 'ring-1 ring-white/25'"
          >
            {{ profile.displayTitle.slice(0, 1) || (profile.gender === 'female' ? '♀' : '♂') }}
          </div>

          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-center gap-2 flex-wrap">
              <h1 class="text-lg sm:text-xl font-bold tracking-tight truncate">
                {{ profile.displayTitle }}
              </h1>
              <span
                v-if="profile.isPaired"
                class="px-2 py-0.5 rounded-full bg-[#fdf8ee] text-[#9f0d0d] border border-[#f0d7a3] text-[11px] font-bold"
              >
                💕 已脱单
              </span>
              <span
                v-else-if="isVipActive"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#fdf8ee] to-[#f0d7a3] text-[#7a5215] text-[11px] font-bold shadow-xs"
              >
                <Crown class="w-3 h-3 text-[#c8923b]" />
                <span>{{ vipTierLabel }}</span>
              </span>
            </div>

            <!-- Code + Verified Gold Badges + Visibility + IP Region -->
            <div class="flex items-center gap-1.5 flex-wrap text-[11px]">
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/15 hover:bg-white/25 font-mono font-semibold text-white transition"
                @click="copyGuestCode"
              >
                <span>{{ profile.guestCode }}</span>
                <Check v-if="copiedCode" class="w-3 h-3 text-[#f0d7a3]" />
                <Copy v-else class="w-3 h-3 text-white/80" />
              </button>

              <span
                v-if="profile.verifiedBadges && profile.verifiedBadges.length > 0"
                class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#fdf8ee]/95 text-[#7a5215] font-bold"
              >
                🏅 {{ profile.verifiedBadges.length }}项已核
              </span>

              <span
                v-if="!profile.isPaired && profile.guestPublicVisible"
                class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-emerald-600/90 text-white font-semibold"
              >
                <BadgeCheck class="w-3 h-3" />
                已上墙
              </span>
              <span
                v-else-if="!profile.isPaired"
                class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#f0d7a3] text-[#6b460f] font-semibold"
              >
                <Clock class="w-3 h-3" />
                核验/隐身中
              </span>

              <span
                v-if="profile.ipRegion || profile.city"
                class="inline-flex items-center gap-0.5 text-white/80 font-medium"
              >
                <MapPin class="w-3 h-3" />
                IP·{{ profile.ipRegion || profile.city }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Paired Celebratory Strip (if paired) -->
      <div
        v-if="profile.isPaired"
        class="px-4 py-3 bg-gradient-to-r from-[#fdf8ee] to-[#fef2f2] border-t border-[#e8cc92]/80 text-xs sm:text-sm text-[#7a5215] leading-relaxed"
      >
        🎊 恭喜脱单！您的档案已由红娘标记为「已脱单」并自动下架保护。
        <span v-if="profile.pairedPartnerLabel" class="font-bold text-[#9f0d0d]">
          牵手对象：{{ profile.pairedPartnerLabel }}
        </span>
      </div>

      <!-- Single-Line Expandable VIP / Quota Summary Bar -->
      <button
        type="button"
        :aria-expanded="membershipExpanded"
        class="w-full px-4 py-3 bg-[#fdf8ee]/80 hover:bg-[#fdf8ee] border-t border-[#f0d7a3]/60 flex items-center justify-between gap-2 text-left transition"
        @click="membershipExpanded = !membershipExpanded"
      >
        <span class="inline-flex items-center gap-2 min-w-0 text-xs sm:text-sm font-semibold text-[#7a5215]">
          <Crown class="w-4 h-4 text-[#c8923b] shrink-0" />
          <span class="truncate">{{ vipQuotaSummary }}</span>
        </span>
        <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9a6b1f] shrink-0">
          <span>{{ membershipExpanded ? '收起权益' : '权益详情' }}</span>
          <ChevronUp v-if="membershipExpanded" class="w-3.5 h-3.5" />
          <ChevronDown v-else class="w-3.5 h-3.5" />
        </span>
      </button>

      <!-- Expanded Full Membership Card (On Demand) -->
      <div v-if="membershipExpanded" class="p-3.5 bg-[#fbf8f5] border-t border-stone-100">
        <ClientMembershipCard :profile="profile" @copied="emit('copied', $event)" />
      </div>

      <!-- Slim Exclusive Matchmaker Strip -->
      <div class="px-4 py-2.5 bg-white border-t border-stone-100 flex items-center justify-between gap-2 text-xs">
        <div class="flex items-center gap-2 min-w-0 text-stone-600">
          <MessageCircleHeart class="w-4 h-4 text-[#c41010] shrink-0" />
          <span class="truncate">
            专属红娘：<strong class="text-stone-900">{{ profile.ownerMatchmakerName }}</strong>
            <span v-if="profile.ownerMatchmakerWechat" class="ml-1.5 font-mono text-stone-500">
              ({{ profile.ownerMatchmakerWechat }})
            </span>
          </span>
        </div>
        <button
          v-if="profile.ownerMatchmakerWechat"
          type="button"
          class="shrink-0 inline-flex items-center gap-1 px-2.5 min-h-[30px] rounded-lg border text-[11px] font-semibold transition"
          :class="
            copiedWechat
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-[#fef2f2] border-[#fecaca] text-[#c41010] hover:bg-[#fee2e2]'
          "
          @click="copyMatchmakerWechat"
        >
          <Check v-if="copiedWechat" class="w-3 h-3" />
          <Copy v-else class="w-3 h-3" />
          <span>{{ copiedWechat ? '已复制' : '复制微信' }}</span>
        </button>
      </div>
    </section>

    <!-- 2. 4-Cell Quick Stats Strip -->
    <section aria-label="互动数据速览" class="grid grid-cols-4 gap-2 sm:gap-3">
      <button
        type="button"
        class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] px-2 py-3 text-center shadow-xs transition"
        @click="emit('open-subview', 'likes', 'likedMe')"
      >
        <div class="text-lg sm:text-xl font-bold text-stone-900 tabular-nums leading-tight">
          {{ stats.receivedLikeCount }}
        </div>
        <div class="text-[11px] sm:text-xs text-stone-500 font-medium mt-1">喜欢我</div>
      </button>

      <button
        type="button"
        class="hover-lift bg-gradient-to-b from-white to-[#fef2f2]/60 rounded-2xl border border-[#fecaca]/80 hover:border-[#c41010]/40 px-2 py-3 text-center shadow-xs transition"
        @click="emit('open-subview', 'likes', 'mutuals')"
      >
        <div class="text-lg sm:text-xl font-bold text-[#c41010] tabular-nums leading-tight">
          {{ stats.mutualCount }}
        </div>
        <div class="text-[11px] sm:text-xs text-[#9f0d0d] font-semibold mt-1">相互心动</div>
      </button>

      <button
        type="button"
        class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] px-2 py-3 text-center shadow-xs transition"
        @click="emit('open-subview', 'likes', 'viewers')"
      >
        <div class="text-lg sm:text-xl font-bold text-stone-900 tabular-nums leading-tight">
          {{ viewersCount }}
        </div>
        <div class="text-[11px] sm:text-xs text-stone-500 font-medium mt-1">看过我的</div>
      </button>

      <button
        type="button"
        class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] px-2 py-3 text-center shadow-xs transition"
        @click="emit('open-subview', 'requests')"
      >
        <div class="text-lg sm:text-xl font-bold text-[#9a6b1f] tabular-nums leading-tight">
          {{ stats.requestCount }}
        </div>
        <div class="text-[11px] sm:text-xs text-stone-500 font-medium mt-1">红娘牵线</div>
      </button>
    </section>

    <!-- 3. 「最近使用 / 常用设置」Bento Grid (Auto-Sorted by Recent Usage) -->
    <section class="space-y-2.5">
      <div class="flex items-center justify-between px-1">
        <h2 class="text-xs sm:text-sm font-bold text-stone-700">最近使用 / 常用设置</h2>
        <span class="text-[11px] text-stone-400">按使用习惯自动置顶</span>
      </div>

      <div class="grid grid-cols-2 gap-2.5 sm:gap-3.5">
        <template v-for="tool in visibleTools" :key="tool">
          <!-- Tool: Edit Soul Profile (with Circular Progress Meter) -->
          <button
            v-if="tool === 'soul'"
            type="button"
            class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] p-3.5 sm:p-4 text-left shadow-xs flex flex-col justify-between gap-3 min-h-[116px]"
            @click="handleToolClick('soul')"
          >
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="w-9 h-9 rounded-xl bg-[#fdf8ee] border border-[#e8cc92] text-[#c8923b] flex items-center justify-center shrink-0">
                <Sparkles class="w-4 h-4" />
              </div>
              <!-- Mini SVG Circular Progress Meter -->
              <div class="relative w-9 h-9 flex items-center justify-center shrink-0" :title="`完成度 ${soulCompletionPercent}%`">
                <svg class="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="15" fill="none" stroke="#f5f5f4" stroke-width="3" />
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    stroke="#c41010"
                    stroke-width="3"
                    stroke-linecap="round"
                    :stroke-dasharray="ringCircumference"
                    :stroke-dashoffset="ringDashOffset"
                  />
                </svg>
                <span class="absolute text-[9px] font-bold text-stone-700 tabular-nums">
                  {{ soulCompletionPercent }}%
                </span>
              </div>
            </div>
            <div>
              <div class="text-sm font-bold text-stone-900">编辑灵魂档案</div>
              <div class="text-[11px] text-stone-500 mt-0.5">昵称 / MBTI / 兴趣独白</div>
            </div>
          </button>

          <!-- Tool: Core 6 Marriage Values -->
          <button
            v-else-if="tool === 'values'"
            type="button"
            class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] p-3.5 sm:p-4 text-left shadow-xs flex flex-col justify-between gap-3 min-h-[116px]"
            @click="handleToolClick('values')"
          >
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="w-9 h-9 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#c41010] flex items-center justify-center shrink-0">
                <Compass class="w-4 h-4" />
              </div>
              <span
                class="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums border"
                :class="
                  valuesAnsweredCount === 6
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-[#fdf8ee] border-[#e8cc92] text-[#9a6b1f]'
                "
              >
                已答 {{ valuesAnsweredCount }} / 6 题
              </span>
            </div>
            <div>
              <div class="text-sm font-bold text-stone-900">婚恋三观核心 6 题</div>
              <div class="text-[11px] text-stone-500 mt-0.5">实时对碰三观同频度</div>
            </div>
          </button>

          <!-- Tool: My Board Posts -->
          <button
            v-else-if="tool === 'posts'"
            type="button"
            class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] p-3.5 sm:p-4 text-left shadow-xs flex flex-col justify-between gap-3 min-h-[116px]"
            @click="handleToolClick('posts')"
          >
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="w-9 h-9 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#c41010] flex items-center justify-center shrink-0">
                <MessageSquareHeart class="w-4 h-4" />
              </div>
              <span
                v-if="unreadBoardReplyCount > 0"
                class="px-2 py-0.5 rounded-full bg-[#c41010] text-white text-[10px] font-bold tabular-nums shadow-xs"
              >
                {{ unreadBoardReplyCount }} 条新回复
              </span>
              <span
                v-else
                class="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[10px] font-semibold tabular-nums"
              >
                已发 {{ myBoardPostCount }} 条
              </span>
            </div>
            <div>
              <div class="text-sm font-bold text-stone-900">我的全部留言</div>
              <div class="text-[11px] text-stone-500 mt-0.5">
                已发 {{ myBoardPostCount }} 条 · 管理回复与删帖
              </div>
            </div>
          </button>

          <!-- Tool: Modify Basic Profile & Photos -->
          <button
            v-else
            type="button"
            class="hover-lift bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] p-3.5 sm:p-4 text-left shadow-xs flex flex-col justify-between gap-3 min-h-[116px]"
            @click="handleToolClick('profile')"
          >
            <div class="flex items-start justify-between gap-2 w-full">
              <div class="w-9 h-9 rounded-xl bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] flex items-center justify-center shrink-0">
                <Pencil class="w-4 h-4" />
              </div>
              <span
                v-if="pendingChangeCount > 0"
                class="px-2 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[10px] font-bold tabular-nums"
              >
                {{ pendingChangeCount }} 条待审核
              </span>
              <ChevronRight v-else class="w-4 h-4 text-stone-300" />
            </div>
            <div>
              <div class="text-sm font-bold text-stone-900">修改基本资料与照片</div>
              <div class="text-[11px] text-stone-500 mt-0.5">更新条件或补传展示照</div>
            </div>
          </button>
        </template>
      </div>
    </section>

    <!-- Tucked Collapsible Profile Change Audit History (Only Renders When Records Exist) -->
    <ClientChangeHistoryCard
      :items="profileRequests"
      :loading="profileRequestsLoading"
      :photo-urls="historyPhotoUrls"
    />
  </div>
</template>
