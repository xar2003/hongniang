<script setup lang="ts">
import { ref } from 'vue';
import {
  Check,
  Copy,
  BadgeCheck,
  Clock,
  Camera,
  Pencil,
  PauseCircle,
  EyeOff,
  MessageCircleHeart,
} from 'lucide-vue-next';
import type { ClientSelfProfile } from '@/types';
import type { ClientStats } from '@/stores/clientAuth';
import type { LikesSubTabKey } from './ClientLikesSection.vue';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

export type ClientProfileTabKey = 'soul' | 'likes' | 'requests';

const props = defineProps<{
  profile: ClientSelfProfile;
  stats: ClientStats;
}>();

const emit = defineEmits<{
  (e: 'switch-tab', tab: ClientProfileTabKey, likesSubTab?: LikesSubTabKey): void;
  (e: 'open-change'): void;
  (e: 'open-pause'): void;
}>();

const copiedGuestCode = ref(false);
const copiedMatchmakerWechat = ref(false);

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

async function handleCopyMyCode() {
  if (!props.profile.guestCode) return;
  if (await copyText(props.profile.guestCode)) {
    copiedGuestCode.value = true;
    setTimeout(() => {
      copiedGuestCode.value = false;
    }, 2200);
  }
}

async function handleCopyMatchmakerWechat() {
  if (!props.profile.ownerMatchmakerWechat) return;
  if (await copyText(props.profile.ownerMatchmakerWechat)) {
    copiedMatchmakerWechat.value = true;
    reportWechatCopyEvent({ purpose: 'general_contact', contextNote: '个人主页联系红娘' });
    setTimeout(() => {
      copiedMatchmakerWechat.value = false;
    }, 2200);
  }
}

function formatPairedDate(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
</script>

<template>
  <section class="bg-white rounded-3xl border border-stone-200/80 shadow-xs overflow-hidden">
    <div class="relative bg-gradient-to-br from-[#9f0d0d] via-[#c41010] to-[#b51212] text-white p-5 sm:p-6 overflow-hidden">
      <div class="absolute -top-10 -right-10 w-44 h-44 rounded-full bg-[#f0d7a3]/10 pointer-events-none" />
      <div class="absolute -bottom-14 left-1/4 w-48 h-48 rounded-full bg-white/[0.06] pointer-events-none" />

      <div class="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="space-y-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs text-[#f0d7a3]">我的唯一编号</span>
            <span class="font-mono text-base sm:text-lg font-bold tracking-wider bg-white/15 backdrop-blur-xs px-3 py-0.5 rounded-lg ring-1 ring-white/20">
              {{ profile.guestCode }}
            </span>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition min-h-[32px]"
              @click="handleCopyMyCode"
            >
              <Check v-if="copiedGuestCode" class="w-3.5 h-3.5" />
              <Copy v-else class="w-3.5 h-3.5" />
              {{ copiedGuestCode ? '已复制' : '复制编号' }}
            </button>
          </div>

          <div class="flex items-center gap-2 flex-wrap">
            <h1 class="text-xl sm:text-2xl font-bold">{{ profile.displayTitle }}</h1>
            <span
              v-if="profile.isPaired"
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#fdf8ee] to-[#f9edd4] text-[#9f0d0d] border border-[#f0d7a3] text-xs font-bold shadow-xs"
            >
              💕 已脱单
            </span>
            <template v-else>
              <span
                v-if="profile.isFeatured"
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#fdf8ee] text-[#9a6b1f] border border-[#e8cc92] text-xs font-bold shadow-xs"
              >
                ★ 红娘精选
              </span>
              <span
                v-if="profile.guestPublicVisible"
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600/95 text-white text-xs font-semibold shadow-xs"
              >
                <BadgeCheck class="w-3.5 h-3.5" />
                已上墙公开展示
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#f0d7a3] text-[#6b460f] text-xs font-semibold shadow-xs"
              >
                <Clock class="w-3.5 h-3.5" />
                专属红娘核验中
              </span>
            </template>
          </div>

          <div class="text-xs sm:text-sm text-white/85 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span v-if="profile.age">{{ profile.age }}岁</span>
            <span v-if="profile.city">{{ profile.city }}</span>
            <span v-if="profile.education">{{ profile.education }}</span>
            <span v-if="profile.occupation">{{ profile.occupation }}</span>
            <span class="inline-flex items-center gap-1">
              <Camera class="w-3.5 h-3.5" />
              展示照：{{ profile.showcasePhotoCount }} 张
            </span>
          </div>

          <!-- Self-Service Actions: Update Profile / Upload Photos + Self-Pause -->
          <div v-if="!profile.isPaired" class="pt-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-[#fdf8ee] hover:bg-white text-[#9f0d0d] border border-[#f0d7a3] text-xs font-bold shadow-xs transition active:scale-[0.98]"
              @click="emit('open-change')"
            >
              <Pencil class="w-3.5 h-3.5" />
              <span>✏️ 申请更新资料 / 传新照</span>
            </button>

            <button
              v-if="profile.guestPublicVisible"
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold backdrop-blur-xs transition active:scale-[0.98]"
              @click="emit('open-pause')"
            >
              <PauseCircle class="w-3.5 h-3.5" />
              <span>⏸️ 暂时隐身（撤出大厅）</span>
            </button>
          </div>
        </div>

        <!-- Stats Mini Grid -->
        <div class="grid grid-cols-4 sm:grid-cols-2 gap-2 shrink-0">
          <button
            type="button"
            class="rounded-xl bg-white/15 hover:bg-white/20 backdrop-blur-xs px-2 sm:px-3 py-2 text-center transition min-h-[54px]"
            @click="emit('switch-tab', 'likes', 'myLikes')"
          >
            <div class="text-lg font-bold leading-tight tabular-nums">{{ stats.likedCount }}</div>
            <div class="text-[11px] text-white/80">我心动的</div>
          </button>
          <button
            type="button"
            class="rounded-xl bg-white/15 hover:bg-white/20 backdrop-blur-xs px-2 sm:px-3 py-2 text-center transition min-h-[54px]"
            @click="emit('switch-tab', 'likes', 'likedMe')"
          >
            <div class="text-lg font-bold leading-tight tabular-nums">{{ stats.receivedLikeCount }}</div>
            <div class="text-[11px] text-white/80">收到心动</div>
          </button>
          <button
            type="button"
            class="rounded-xl bg-white/20 hover:bg-white/25 backdrop-blur-xs px-2 sm:px-3 py-2 text-center ring-1 ring-[#f0d7a3]/60 transition min-h-[54px]"
            @click="emit('switch-tab', 'likes', 'mutuals')"
          >
            <div class="text-lg font-bold leading-tight tabular-nums">{{ stats.mutualCount }}</div>
            <div class="text-[11px] text-[#f0d7a3] font-semibold">互相心动</div>
          </button>
          <button
            type="button"
            class="rounded-xl bg-white/15 hover:bg-white/20 backdrop-blur-xs px-2 sm:px-3 py-2 text-center transition min-h-[54px]"
            @click="emit('switch-tab', 'requests')"
          >
            <div class="text-lg font-bold leading-tight tabular-nums">{{ stats.requestCount }}</div>
            <div class="text-[11px] text-white/80">牵线进度</div>
          </button>
        </div>
      </div>
    </div>

    <!-- Paired / Off-Market Celebratory Card -->
    <div
      v-if="profile.isPaired"
      class="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#fdf8ee] via-[#fffaf2] to-[#fef2f2] border-t border-[#e8cc92]/80 flex items-start gap-3"
    >
      <div
        aria-hidden="true"
        class="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#c41010] to-[#c8923b] text-white flex items-center justify-center shrink-0 shadow-xs text-lg"
      >
        🎊
      </div>
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-bold text-[#9f0d0d]">恭喜脱单 · 档案已下架保护</span>
          <span
            v-if="formatPairedDate(profile.pairedAt)"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-white/90 border border-[#e8cc92] text-[#9a6b1f] font-mono text-[11px] font-semibold"
          >
            脱单日期：{{ formatPairedDate(profile.pairedAt) }}
          </span>
          <span
            v-if="profile.pairedPartnerLabel?.trim()"
            class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[11px] font-semibold"
          >
            牵手对象：{{ profile.pairedPartnerLabel.trim() }}
          </span>
        </div>
        <p class="text-xs sm:text-sm text-stone-700 leading-relaxed">
          🎊 恭喜脱单！您的档案已由红娘标记为「已脱单」并自动从交友圈大厅下架保护，不再对外展示。祝您幸福美满！
        </p>
      </div>
    </div>

    <!-- Helper Hint when Paused / Not Yet Public -->
    <div
      v-else-if="!profile.guestPublicVisible"
      class="px-4 sm:px-6 py-3 bg-[#fdf8ee]/85 border-t border-[#e8cc92]/70 flex items-start gap-2.5 text-xs sm:text-sm text-[#7a5215]"
    >
      <EyeOff class="w-4 h-4 text-[#c8923b] shrink-0 mt-0.5" />
      <span class="leading-relaxed">
        当前处于隐身/核验未公开状态，如需重新上墙展示请联系专属红娘
      </span>
    </div>

    <!-- Exclusive Matchmaker Contact Card -->
    <div class="p-4 sm:p-5 bg-[#fdf8ee]/55 border-t border-[#f0d7a3]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <div class="w-11 h-11 rounded-2xl bg-[#fef2f2] border border-[#fecaca]/80 text-[#c41010] flex items-center justify-center shrink-0">
          <MessageCircleHeart class="w-5 h-5" />
        </div>
        <div class="min-w-0">
          <div class="text-xs text-stone-500">我的专属红娘（实名核验 / 上墙展示照 / 一对一牵线）</div>
          <div class="text-sm sm:text-base font-bold text-stone-900 mt-0.5 flex items-center gap-2 flex-wrap">
            <span>{{ profile.ownerMatchmakerName }}</span>
            <span
              v-if="profile.ownerMatchmakerWechat"
              class="text-xs font-mono font-medium text-stone-600 bg-white px-2.5 py-0.5 rounded-lg border border-stone-200 select-all"
            >
              微信：{{ profile.ownerMatchmakerWechat }}
            </span>
          </div>
        </div>
      </div>

      <button
        v-if="profile.ownerMatchmakerWechat"
        type="button"
        class="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
        :class="
          copiedMatchmakerWechat
            ? 'bg-emerald-600 text-white'
            : 'bg-[#c41010] hover:bg-[#9f0d0d] text-white'
        "
        @click="handleCopyMatchmakerWechat"
      >
        <Check v-if="copiedMatchmakerWechat" class="w-4 h-4" />
        <Copy v-else class="w-4 h-4" />
        {{ copiedMatchmakerWechat ? '已复制红娘微信' : '一键复制红娘微信' }}
      </button>
    </div>
  </section>
</template>
