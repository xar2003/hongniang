<script setup lang="ts">
import { ref, reactive } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Crown,
  Lock,
  Heart,
  Send,
  Copy,
  Check,
  Sparkles,
  User,
} from 'lucide-vue-next';
import type { PublicGuestCard, BlurredLikedMePreview } from '@/types';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

const props = defineProps<{
  likedMe: PublicGuestCard[];
  likedMeCount: number;
  likedMeLocked: boolean;
  blurredPreviews: BlurredLikedMePreview[];
  ownerMatchmakerName: string;
  ownerMatchmakerWechat: string;
}>();

const emit = defineEmits<{
  (e: 'open-match', card: PublicGuestCard): void;
  (e: 'copied', message: string): void;
}>();

const copiedWechat = ref(false);
const failedMediaIds = reactive<Record<string, boolean>>({});

function mediaUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=thumb`;
}

function getCardCoverId(card: PublicGuestCard): string | null {
  const first = card.showcasePhotos?.[0];
  if (!first || failedMediaIds[first.id]) return null;
  return first.id;
}

function markMediaFailed(photoId: string) {
  failedMediaIds[photoId] = true;
}

function formatHintDate(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildHintLine(preview: BlurredLikedMePreview): string {
  const parts: string[] = [];
  if (preview.hintCity?.trim()) parts.push(preview.hintCity.trim());
  if (preview.hintAgeGroup?.trim()) parts.push(preview.hintAgeGroup.trim());
  return parts.length > 0 ? parts.join(' · ') : '实名核验单身嘉宾';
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

async function handleCopyForVip() {
  const wx = (props.ownerMatchmakerWechat || '').trim();
  if (!wx) {
    emit(
      'copied',
      `请联系您的专属红娘（${props.ownerMatchmakerName || '专属红娘'}）了解开通 VIP 会员权益`
    );
    return;
  }
  if (await copyText(wx)) {
    copiedWechat.value = true;
    reportWechatCopyEvent({ purpose: 'unlock_liked_me', contextNote: '解锁谁喜欢我' });
    emit('copied', `已复制专属红娘微信号（${wx}），打开微信添加即可开通 VIP 立即解锁查看！`);
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2600);
  }
}
</script>

<template>
  <section class="space-y-4">
    <!-- Case 1: Empty State (0 people liked me, whether locked or unlocked) -->
    <div
      v-if="likedMeCount === 0 && likedMe.length === 0"
      class="bg-white rounded-2xl border border-stone-200/70 p-8 sm:p-10 text-center space-y-3 shadow-xs"
    >
      <div class="w-12 h-12 rounded-2xl bg-[#fef2f2] text-[#c41010] border border-[#fecaca]/70 flex items-center justify-center mx-auto">
        <Heart class="w-6 h-6" />
      </div>
      <div class="space-y-1">
        <h3 class="text-base font-bold text-stone-900">还没有收到新的心动</h3>
        <p class="text-xs sm:text-sm text-stone-500 max-w-md mx-auto leading-relaxed">
          完善您的灵魂档案、补充清晰自然的生活照，或去交友圈主动向心仪嘉宾表达心动，更容易收获双向奔赴哦！
        </p>
      </div>
      <RouterLink
        to="/"
        class="inline-flex items-center justify-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
      >
        去交友圈逛逛
      </RouterLink>
    </div>

    <!-- Case 2: Locked VIP Conversion Paywall (likedMeCount > 0 & likedMeLocked) -->
    <div
      v-else-if="likedMeLocked"
      class="rounded-3xl bg-gradient-to-br from-[#fdf8ee] via-white to-[#fef2f2]/90 border border-[#e8cc92] shadow-xs overflow-hidden"
    >
      <div class="h-1.5 w-full bg-gradient-to-r from-[#c41010] via-[#c8923b] to-[#f0d7a3]" />

      <div class="p-4 sm:p-6 space-y-5">
        <!-- Headline -->
        <div class="text-center space-y-1.5">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fef2f2] border border-[#fecaca] text-[#c41010] text-xs font-bold">
            <Sparkles class="w-3.5 h-3.5 text-[#c8923b]" />
            VIP 专属特权 · 揭晓心动来源
          </span>
          <h3 class="text-lg sm:text-xl font-bold text-stone-900">
            💓 有 <span class="text-[#c41010] text-2xl tabular-nums">{{ likedMeCount }}</span> 位异性悄悄对你心动
          </h3>
          <p class="text-xs sm:text-sm text-stone-500 max-w-lg mx-auto leading-relaxed">
            为保护单方心动嘉宾隐私，仅 VIP 会员可直接查看 TA 们的完整资料与高清展示照，把握主动缘分。
          </p>
        </div>

        <!-- Blurred Teaser Grid + Conversion CTA Overlay -->
        <div class="relative">
          <!-- Blurred Teaser Cards strictly from real backend anonymous hints -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 select-none">
            <template v-if="blurredPreviews.length > 0">
              <div
                v-for="(preview, idx) in blurredPreviews"
                :key="`blur-${idx}`"
                class="rounded-2xl bg-white/85 backdrop-blur-sm border border-[#e8cc92]/70 p-3.5 flex items-center gap-3.5 shadow-xs"
              >
                <!-- Frosted Silhouette Avatar -->
                <div
                  class="relative w-14 h-14 rounded-2xl shrink-0 overflow-hidden flex items-center justify-center border"
                  :class="
                    preview.hintGender === 'female'
                      ? 'bg-gradient-to-br from-[#fef2f2] via-[#fdf8ee] to-[#fecaca]/60 border-[#e8cc92]'
                      : 'bg-gradient-to-br from-stone-100 via-[#fbf8f5] to-sky-100/70 border-stone-200'
                  "
                >
                  <User
                    class="w-7 h-7 blur-[2px] opacity-45"
                    :class="preview.hintGender === 'female' ? 'text-[#c41010]' : 'text-stone-600'"
                  />
                  <div class="absolute inset-0 bg-white/30 backdrop-blur-[3px] flex items-center justify-center">
                    <span class="w-7 h-7 rounded-full bg-white/95 shadow-xs border border-[#e8cc92] flex items-center justify-center text-[#c8923b]">
                      <Lock class="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>

                <!-- Anonymous Hints Only -->
                <div class="min-w-0 flex-1 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <span class="inline-flex items-center gap-1.5 text-xs font-bold text-stone-800">
                      <span
                        class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                        :class="
                          preview.hintGender === 'female'
                            ? 'bg-[#fef2f2] text-[#c41010]'
                            : 'bg-sky-50 text-sky-700'
                        "
                      >
                        {{ preview.hintGender === 'female' ? '♀ 神秘女士' : '♂ 神秘男士' }}
                      </span>
                    </span>
                    <span
                      v-if="formatHintDate(preview.likedAt)"
                      class="text-[11px] text-stone-400 font-mono shrink-0"
                    >
                      {{ formatHintDate(preview.likedAt) }} 心动
                    </span>
                  </div>
                  <div class="text-xs sm:text-sm font-semibold text-[#7a5215] truncate">
                    {{ buildHintLine(preview) }}
                  </div>
                  <div class="flex items-center gap-1.5 pointer-events-none" aria-hidden="true">
                    <span class="h-2.5 w-16 rounded-full bg-stone-200/80 blur-[2px]" />
                    <span class="h-2.5 w-12 rounded-full bg-[#f0d7a3]/60 blur-[2px]" />
                  </div>
                </div>
              </div>
            </template>

            <!-- Safe Anonymous Placeholder Silhouettes when count > 0 and previews array is empty -->
            <template v-else>
              <div
                v-for="idx in Math.min(likedMeCount, 4)"
                :key="`placeholder-${idx}`"
                class="rounded-2xl bg-white/85 backdrop-blur-sm border border-[#e8cc92]/70 p-3.5 flex items-center gap-3.5 shadow-xs"
              >
                <div class="relative w-14 h-14 rounded-2xl shrink-0 bg-gradient-to-br from-[#fef2f2] to-[#fdf8ee] border border-[#e8cc92] flex items-center justify-center">
                  <Lock class="w-5 h-5 text-[#c8923b]" />
                </div>
                <div class="min-w-0 flex-1 space-y-1.5">
                  <div class="text-xs font-bold text-stone-800">神秘心动嘉宾 #{{ idx }}</div>
                  <div class="text-xs text-[#9a6b1f]">实名核验单身嘉宾 · 开通 VIP 立即查看</div>
                  <div class="flex items-center gap-1.5 pointer-events-none" aria-hidden="true">
                    <span class="h-2.5 w-20 rounded-full bg-stone-200/80 blur-[2px]" />
                    <span class="h-2.5 w-10 rounded-full bg-[#f0d7a3]/60 blur-[2px]" />
                  </div>
                </div>
              </div>
            </template>
          </div>

          <!-- High-Converting Crimson & Champagne-Gold VIP Unlock Card -->
          <div class="mt-4 rounded-2xl bg-gradient-to-br from-[#9f0d0d] via-[#c41010] to-[#a81010] text-white p-5 sm:p-6 shadow-md ring-1 ring-[#f0d7a3]/60 relative overflow-hidden">
            <div class="absolute -top-10 -right-10 w-36 h-36 rounded-full bg-[#f0d7a3]/15 pointer-events-none" />
            <div class="relative space-y-4">
              <div class="flex items-start gap-3">
                <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#f0d7a3] to-[#c8923b] text-[#7a5215] flex items-center justify-center shrink-0 shadow-xs">
                  <Crown class="w-6 h-6" />
                </div>
                <div class="min-w-0 space-y-1">
                  <h4 class="text-sm sm:text-base font-bold leading-snug text-white">
                    👑 升级 VIP 立即解锁查看谁心动了我 · 专属红娘优先牵线
                  </h4>
                  <p class="text-xs text-[#fdf8ee]/90 leading-relaxed">
                    开通 VIP 即可立即查看全部 {{ likedMeCount }} 位对你心动的嘉宾资料，同时解锁专属人工牵线与线下约见安排权益。
                  </p>
                </div>
              </div>

              <div class="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <button
                  type="button"
                  class="flex-1 min-h-[48px] px-5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.99]"
                  :class="
                    copiedWechat
                      ? 'bg-emerald-500 text-white'
                      : 'bg-gradient-to-r from-[#fdf8ee] via-[#f9edd4] to-[#f0d7a3] hover:brightness-105 text-[#9f0d0d]'
                  "
                  @click="handleCopyForVip"
                >
                  <Check v-if="copiedWechat" class="w-4 h-4 shrink-0" />
                  <Copy v-else class="w-4 h-4 shrink-0" />
                  <span>
                    {{
                      copiedWechat
                        ? '已复制红娘微信，去微信添加开通'
                        : '复制红娘微信开通 VIP'
                    }}
                  </span>
                </button>
                <div
                  v-if="ownerMatchmakerWechat"
                  class="text-center sm:text-left px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-[11px] text-[#fdf8ee] shrink-0"
                >
                  <div class="text-[#f0d7a3]">专属红娘 · {{ ownerMatchmakerName || '红娘老师' }}</div>
                  <div class="font-mono font-semibold select-all">{{ ownerMatchmakerWechat }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Case 3: Unlocked Full Liked-Me Guest Cards (VIP or gate off) -->
    <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <article
        v-for="card in likedMe"
        :key="`liked-me-${card.guestCode}`"
        class="bg-white rounded-2xl border border-[#e8cc92]/80 shadow-xs p-4 flex flex-col gap-3"
      >
        <div class="flex items-start gap-3.5">
          <div class="w-16 h-16 rounded-2xl overflow-hidden shrink-0 bg-[#fef2f2] border border-[#e8cc92]/70">
            <img
              v-if="getCardCoverId(card)"
              :src="mediaUrl(getCardCoverId(card)!)"
              :alt="card.displayTitle"
              class="w-full h-full object-cover object-top"
              @error="markMediaFailed(getCardCoverId(card)!)"
            />
            <div
              v-else
              class="w-full h-full flex items-center justify-center font-bold text-base"
              :class="card.gender === 'female' ? 'bg-[#fef2f2] text-[#c41010]' : 'bg-stone-100 text-stone-700'"
            >
              {{ card.displayTitle.slice(0, 1) }}
            </div>
          </div>

          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-bold text-stone-900">{{ card.displayTitle }}</span>
              <span
                v-if="card.isMutual"
                class="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[10px] font-bold"
              >
                🔥 双向奔赴
              </span>
              <span
                v-else
                class="px-2 py-0.5 rounded-full bg-[#fef2f2] border border-[#fecaca] text-[#c41010] text-[10px] font-semibold"
              >
                💓 对你心动
              </span>
            </div>
            <div class="font-mono text-xs text-stone-500">{{ card.guestCode }}</div>
            <div class="text-xs text-stone-600 flex flex-wrap gap-x-2">
              <span v-if="card.age">{{ card.age }}岁</span>
              <span v-if="card.heightCm">{{ card.heightCm }}cm</span>
              <span v-if="card.education">{{ card.education }}</span>
              <span v-if="card.city">{{ card.city }}</span>
            </div>
          </div>
        </div>

        <p
          v-if="card.partnerExpectation"
          class="text-xs text-stone-600 bg-[#fbf8f5] rounded-xl px-3 py-2 border border-stone-200/70 line-clamp-2"
        >
          期望：{{ card.partnerExpectation }}
        </p>

        <button
          type="button"
          class="mt-auto w-full min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.99]"
          @click="emit('open-match', card)"
        >
          <Send class="w-4 h-4" />
          <span>请红娘为我牵线</span>
        </button>
      </article>
    </div>
  </section>
</template>
