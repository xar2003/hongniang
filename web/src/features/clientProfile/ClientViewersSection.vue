<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Eye,
  Lock,
  Crown,
  Copy,
  Check,
  Send,
  Loader2,
  AlertCircle,
  RefreshCw,
  User,
  Sparkles,
} from 'lucide-vue-next';
import type {
  PublicGuestCard,
  ProfileViewsResponse,
  ProfileViewerItem,
  BlurredViewerPreview,
} from '@/types';
import { clientGet } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

const props = defineProps<{
  ownerMatchmakerName: string;
  ownerMatchmakerWechat: string;
}>();

const emit = defineEmits<{
  (e: 'open-match', card: PublicGuestCard): void;
  (e: 'copied', message: string): void;
  (e: 'loaded-count', totalViewers: number): void;
}>();

const loading = ref(true);
const errorMsg = ref('');
const viewers = ref<ProfileViewerItem[]>([]);
const totalViewers = ref(0);
const locked = ref(false);
const blurredPreviews = ref<BlurredViewerPreview[]>([]);

const copiedWechat = ref(false);
const failedMediaIds = reactive<Record<string, boolean>>({});

function mediaUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=thumb&variant=thumb`;
}

function getCardCoverId(card: PublicGuestCard): string | null {
  const first = card.showcasePhotos?.[0];
  if (!first || failedMediaIds[first.id]) return null;
  return first.id;
}

function markMediaFailed(photoId: string) {
  failedMediaIds[photoId] = true;
}

function formatRelativeTime(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}天前`;
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function buildHintLine(preview: BlurredViewerPreview): string {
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
      `请联系您的专属红娘（${props.ownerMatchmakerName || '专属红娘'}）开通 VIP 立即查看谁看过我`
    );
    return;
  }
  if (await copyText(wx)) {
    copiedWechat.value = true;
    reportWechatCopyEvent({ purpose: 'unlock_liked_me', contextNote: '解锁谁看过我' });
    emit('copied', `已复制专属红娘微信号（${wx}），添加微信开通 VIP 即可查看全部来访嘉宾！`);
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2600);
  }
}

async function loadViews() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await clientGet<ProfileViewsResponse>('/api/client/views');
    viewers.value = Array.isArray(res.viewers) ? res.viewers : [];
    totalViewers.value =
      typeof res.totalViewers === 'number' ? res.totalViewers : viewers.value.length;
    locked.value = Boolean(res.locked);
    blurredPreviews.value = Array.isArray(res.blurredPreviews) ? res.blurredPreviews : [];
    emit('loaded-count', totalViewers.value);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载访客记录失败，请重试';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadViews();
});
</script>

<template>
  <section class="space-y-4">
    <!-- Loading -->
    <div v-if="loading" class="bg-white rounded-2xl border border-stone-200/70 p-10 text-center space-y-3 shadow-xs">
      <Loader2 class="w-7 h-7 animate-spin text-[#c41010] mx-auto" />
      <p class="text-sm text-stone-500">正在加载主页访客记录...</p>
    </div>

    <!-- Error -->
    <div v-else-if="errorMsg" class="bg-white rounded-2xl border border-[#fecaca] p-8 text-center space-y-3 shadow-xs">
      <AlertCircle class="w-8 h-8 text-[#c41010] mx-auto" />
      <p class="text-sm text-stone-700">{{ errorMsg }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
        @click="loadViews"
      >
        <RefreshCw class="w-4 h-4" /> 重试
      </button>
    </div>

    <!-- Case 1: Empty State (0 viewers) -->
    <div
      v-else-if="totalViewers === 0 && viewers.length === 0"
      class="bg-white rounded-2xl border border-stone-200/70 p-8 sm:p-10 text-center space-y-3 shadow-xs"
    >
      <div class="w-12 h-12 rounded-2xl bg-[#fdf8ee] text-[#c8923b] border border-[#e8cc92] flex items-center justify-center mx-auto">
        <Eye class="w-6 h-6" />
      </div>
      <div class="space-y-1">
        <h3 class="text-base font-bold text-stone-900">近期暂无新的主页访客</h3>
        <p class="text-xs sm:text-sm text-stone-500 max-w-md mx-auto leading-relaxed">
          去交友圈活跃一下或完善三观问答，让更多优质异性发现你！
        </p>
      </div>
      <div class="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        <RouterLink
          to="/"
          class="inline-flex items-center justify-center px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
        >
          去交友圈活跃一下
        </RouterLink>
        <RouterLink
          to="/client/me?tab=soul&open=values"
          class="inline-flex items-center justify-center px-4 min-h-[44px] rounded-xl border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-sm font-semibold transition"
        >
          完善三观问答
        </RouterLink>
      </div>
    </div>

    <!-- Case 2: Locked VIP Unlock Wall -->
    <div
      v-else-if="locked"
      class="rounded-3xl bg-gradient-to-br from-[#fdf8ee] via-white to-[#fef2f2]/90 border border-[#e8cc92] shadow-xs overflow-hidden"
    >
      <div class="h-1.5 w-full bg-gradient-to-r from-[#c8923b] via-[#c41010] to-[#f0d7a3]" />

      <div class="p-4 sm:p-6 space-y-5">
        <div class="text-center space-y-1.5">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-xs font-bold">
            <Sparkles class="w-3.5 h-3.5 text-[#c8923b]" />
            VIP 专属访客洞察
          </span>
          <h3 class="text-lg sm:text-xl font-bold text-stone-900">
            👁️ 最近有 <span class="text-[#c41010] text-2xl tabular-nums">{{ totalViewers }}</span> 位异性悄悄看过你的主页
          </h3>
          <p class="text-xs sm:text-sm text-stone-500 max-w-lg mx-auto leading-relaxed">
            TA 们对你的条件产生了好奇并驻足查看，开通 VIP 即可立即查看详细来访名单并主动把握缘分。
          </p>
        </div>

        <!-- Blurred Anonymous Previews -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 select-none">
          <template v-if="blurredPreviews.length > 0">
            <div
              v-for="(preview, idx) in blurredPreviews"
              :key="`vblur-${idx}`"
              class="rounded-2xl bg-white/85 backdrop-blur-sm border border-[#e8cc92]/70 p-3.5 flex items-center gap-3.5 shadow-xs"
            >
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

              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span
                    class="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    :class="
                      preview.hintGender === 'female'
                        ? 'bg-[#fef2f2] text-[#c41010]'
                        : 'bg-sky-50 text-sky-700'
                    "
                  >
                    {{ preview.hintGender === 'female' ? '♀ 神秘女访客' : '♂ 神秘男访客' }}
                  </span>
                  <span
                    v-if="formatRelativeTime(preview.viewedAt)"
                    class="text-[11px] text-stone-400 shrink-0"
                  >
                    {{ formatRelativeTime(preview.viewedAt) }}看过
                  </span>
                </div>
                <div class="text-xs sm:text-sm font-semibold text-[#7a5215] truncate">
                  {{ buildHintLine(preview) }}
                </div>
                <div class="flex items-center gap-1.5 pointer-events-none" aria-hidden="true">
                  <span class="h-2.5 w-16 rounded-full bg-stone-200/80 blur-[2px]" />
                  <span class="h-2.5 w-10 rounded-full bg-[#f0d7a3]/60 blur-[2px]" />
                </div>
              </div>
            </div>
          </template>

          <template v-else>
            <div
              v-for="idx in Math.min(totalViewers, 4)"
              :key="`vph-${idx}`"
              class="rounded-2xl bg-white/85 border border-[#e8cc92]/70 p-3.5 flex items-center gap-3.5 shadow-xs"
            >
              <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#fdf8ee] to-[#fef2f2] border border-[#e8cc92] flex items-center justify-center shrink-0">
                <Lock class="w-5 h-5 text-[#c8923b]" />
              </div>
              <div class="min-w-0 flex-1 space-y-1">
                <div class="text-xs font-bold text-stone-800">神秘来访嘉宾 #{{ idx }}</div>
                <div class="text-xs text-[#9a6b1f]">实名核验单身嘉宾 · 开通 VIP 立即查看</div>
              </div>
            </div>
          </template>
        </div>

        <!-- Crimson/Gold VIP Conversion CTA -->
        <div class="rounded-2xl bg-gradient-to-br from-[#9f0d0d] via-[#c41010] to-[#a81010] text-white p-5 shadow-md ring-1 ring-[#f0d7a3]/60 space-y-4">
          <div class="flex items-start gap-3">
            <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#f0d7a3] to-[#c8923b] text-[#7a5215] flex items-center justify-center shrink-0">
              <Crown class="w-6 h-6" />
            </div>
            <div class="min-w-0 space-y-1">
              <h4 class="text-sm sm:text-base font-bold text-white leading-snug">
                👑 开通 VIP 立即查看谁看过我
              </h4>
              <p class="text-xs text-[#fdf8ee]/90 leading-relaxed">
                同步解锁「谁看过我」「谁心动了我」与专属红娘一对一人工牵线服务。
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
              <span>{{ copiedWechat ? '已复制红娘微信，去添加开通' : '复制红娘微信开通 VIP' }}</span>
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

    <!-- Case 3: Unlocked Visitors List -->
    <div v-else class="space-y-2.5">
      <article
        v-for="v in viewers"
        :key="`viewer-${v.guest.guestCode}`"
        class="bg-white rounded-2xl border border-stone-200/75 hover:border-[#e8cc92] shadow-xs p-3.5 sm:p-4 flex items-center gap-3.5 transition"
      >
        <!-- Avatar -->
        <div
          class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center border"
          :class="
            v.guest.isVip
              ? 'border-[#c8923b] ring-1 ring-[#f0d7a3]'
              : 'border-stone-200/75 bg-stone-100'
          "
        >
          <img
            v-if="getCardCoverId(v.guest)"
            :src="mediaUrl(getCardCoverId(v.guest)!)"
            :alt="v.guest.displayTitle"
            class="w-full h-full object-cover object-top"
            @error="markMediaFailed(getCardCoverId(v.guest)!)"
          />
          <div
            v-else
            class="w-full h-full flex items-center justify-center font-bold text-base"
            :class="v.guest.gender === 'female' ? 'bg-[#fef2f2] text-[#c41010]' : 'bg-stone-100 text-stone-700'"
          >
            {{ v.guest.displayTitle.slice(0, 1) }}
          </div>
        </div>

        <!-- Info -->
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="font-bold text-sm sm:text-base text-stone-900 truncate">
                {{ v.guest.displayTitle }}
              </span>
              <span
                v-if="v.guest.isVip"
                class="shrink-0 px-1.5 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-[10px] font-bold"
              >
                VIP
              </span>
            </div>
            <span class="shrink-0 text-[11px] text-stone-400 font-medium whitespace-nowrap">
              IP·{{ v.guest.ipRegion || v.guest.city || '未知' }}
            </span>
          </div>

          <div class="text-xs text-stone-600 flex flex-wrap gap-x-2 gap-y-0.5">
            <span v-if="v.guest.age">{{ v.guest.age }}岁</span>
            <span v-if="v.guest.heightCm">{{ v.guest.heightCm }}cm</span>
            <span v-if="v.guest.education">{{ v.guest.education }}</span>
            <span v-if="v.guest.city">{{ v.guest.city }}</span>
          </div>

          <div class="text-[11px] text-[#9a6b1f] font-medium">
            看过 {{ v.viewCount }} 次 · {{ formatRelativeTime(v.viewedAt) || '近期' }}
          </div>
        </div>

        <!-- 1-click Match CTA -->
        <button
          type="button"
          class="shrink-0 inline-flex items-center justify-center gap-1 px-3 sm:px-3.5 min-h-[40px] rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] border border-[#fecaca] text-[#c41010] text-xs font-semibold transition active:scale-95 whitespace-nowrap"
          @click="emit('open-match', v.guest)"
        >
          <Send class="w-3.5 h-3.5" />
          <span>请红娘牵线</span>
        </button>
      </article>
    </div>
  </section>
</template>
