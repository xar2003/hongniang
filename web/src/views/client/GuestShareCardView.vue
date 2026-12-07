<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { useRoute, RouterLink } from 'vue-router';
import {
  Sparkles,
  ShieldCheck,
  Copy,
  Check,
  Heart,
  HeartHandshake,
  ArrowRight,
  Compass,
  AlertCircle,
} from 'lucide-vue-next';
import IcpFooter from '@/components/IcpFooter.vue';
import SharePhotoGallery from '@/features/square/SharePhotoGallery.vue';
import ShareGuestDetails from '@/features/square/ShareGuestDetails.vue';
import type { PublicGuestShareCardResponse, PublicGuestCard } from '@/types';
import { clientGet, saveRefQrCode } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

const route = useRoute();
const clientAuth = useClientAuthStore();

const loading = ref(true);
const loadError = ref('');
const isNotFound = ref(false);
const cardData = ref<PublicGuestShareCardResponse | null>(null);
const copiedWechat = ref(false);

const orgName = computed(
  () => cardData.value?.orgName || clientAuth.bootstrap.orgName || '非诚勿扰婚恋'
);
const guest = computed<PublicGuestCard | null>(() => cardData.value?.guest ?? null);
const matchmaker = computed(() => cardData.value?.matchmaker ?? null);

const registerTarget = computed(() => {
  const g = guest.value;
  const qr = matchmaker.value?.qrCode?.trim() || '';
  if (qr && g?.guestCode) {
    return { path: `/f/${encodeURIComponent(qr)}`, query: { fromGuest: g.guestCode } };
  }
  if (qr) return `/f/${encodeURIComponent(qr)}`;
  return clientAuth.joinFormUrl;
});

const fallbackRegisterUrl = computed(() => {
  const rawRef = route.query.ref;
  const refCode = Array.isArray(rawRef) ? rawRef[0] || '' : typeof rawRef === 'string' ? rawRef : '';
  if (refCode.trim()) return `/f/${encodeURIComponent(refCode.trim())}`;
  return clientAuth.joinFormUrl;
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

async function handleCopyWechat() {
  const wx = matchmaker.value?.contactWechat || '';
  if (!wx) return;
  if (await copyText(wx)) {
    copiedWechat.value = true;
    reportWechatCopyEvent({
      purpose: 'share_card_inquiry',
      targetGuestCode: guest.value?.guestCode,
      matchmakerQrCode: matchmaker.value?.qrCode,
    });
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2200);
  }
}

function getRouteGuestCode(): string {
  const raw = route.params.guestCode;
  const str = Array.isArray(raw) ? raw[0] || '' : typeof raw === 'string' ? raw : '';
  return str.trim().toUpperCase();
}

function getRouteRefCode(): string {
  const raw = route.query.ref;
  const str = Array.isArray(raw) ? raw[0] || '' : typeof raw === 'string' ? raw : '';
  return str.trim();
}

async function loadCard() {
  const guestCode = getRouteGuestCode();
  const refCode = getRouteRefCode();

  loading.value = true;
  loadError.value = '';
  isNotFound.value = false;
  cardData.value = null;

  if (refCode) saveRefQrCode(refCode);

  if (!guestCode) {
    isNotFound.value = true;
    loading.value = false;
    return;
  }

  try {
    const res = await clientGet<PublicGuestShareCardResponse>(
      `/api/client/card/${encodeURIComponent(guestCode)}`,
      refCode ? { ref: refCode } : undefined
    );
    cardData.value = res;
    if (res.matchmaker?.qrCode) saveRefQrCode(res.matchmaker.qrCode);
    document.title = `${res.guest.displayTitle} (${res.guest.guestCode}) - ${res.orgName || '精选嘉宾名片'}`;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
      isNotFound.value = true;
    } else {
      loadError.value =
        err instanceof ApiError ? err.message : '加载嘉宾名片失败，请检查网络连接后重试';
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => [route.params.guestCode, route.query.ref] as const,
  () => {
    void loadCard();
  }
);

onMounted(async () => {
  await Promise.all([clientAuth.loadBootstrap(), loadCard()]);
});
</script>

<template>
  <div class="min-h-screen bg-[#fbf8f5] text-stone-800 flex flex-col">
    <!-- Top Sleek Header -->
    <header class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200/80 shadow-[0_1px_10px_rgba(196,16,16,0.04)]">
      <div class="max-w-xl md:max-w-3xl mx-auto px-3.5 sm:px-5 h-15 flex items-center justify-between gap-2.5">
        <RouterLink to="/" class="flex items-center gap-2.5 min-w-0 group">
          <img
            src="/logo.png"
            :alt="orgName"
            class="w-9 h-9 rounded-xl object-cover shadow-xs ring-1 ring-[#e8cc92]/90 bg-[#c41010] shrink-0"
          />
          <div class="min-w-0">
            <div class="font-bold text-stone-900 text-sm sm:text-base leading-tight truncate group-hover:text-[#c41010] transition">
              {{ orgName }}
            </div>
            <div class="text-[11px] text-[#9a6b1f] font-medium truncate">
              精选嘉宾名片
            </div>
          </div>
        </RouterLink>

        <RouterLink
          to="/"
          class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-full border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-xs font-semibold transition active:scale-[0.98]"
        >
          <Compass class="w-3.5 h-3.5 text-[#c41010]" />
          <span>进入交友圈广场</span>
        </RouterLink>
      </div>
    </header>

    <!-- Loading Skeleton -->
    <main v-if="loading" class="flex-1 max-w-xl md:max-w-3xl w-full mx-auto px-0 sm:px-5 py-0 sm:py-6 space-y-4">
      <div class="bg-white sm:rounded-3xl border-b sm:border border-stone-200/70 overflow-hidden shadow-xs animate-pulse md:grid md:grid-cols-12">
        <div class="aspect-[4/5] bg-stone-200/70 md:col-span-5" />
        <div class="p-5 space-y-3 md:col-span-7">
          <div class="h-6 w-2/5 bg-stone-200/80 rounded-lg" />
          <div class="grid grid-cols-3 gap-2">
            <div class="h-14 bg-stone-100 rounded-xl" />
            <div class="h-14 bg-stone-100 rounded-xl" />
            <div class="h-14 bg-stone-100 rounded-xl" />
          </div>
          <div class="h-24 bg-[#fdf8ee] rounded-2xl" />
        </div>
      </div>
    </main>

    <!-- Graceful 404 / Off-Market / Paired State -->
    <main v-else-if="isNotFound" class="flex-1 max-w-xl w-full mx-auto px-4 py-12 flex items-center">
      <div class="w-full bg-white rounded-3xl border border-[#e8cc92]/80 shadow-xs p-7 sm:p-9 text-center space-y-5">
        <div class="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#fdf8ee] to-[#fef2f2] border border-[#e8cc92] text-[#c41010] flex items-center justify-center mx-auto shadow-xs">
          <Heart class="w-8 h-8" />
        </div>
        <div class="space-y-2">
          <h1 class="text-lg sm:text-xl font-bold text-stone-900">
            该嘉宾暂未公开展示或已甜蜜脱单
          </h1>
          <p class="text-xs sm:text-sm text-stone-500 leading-relaxed">
            TA 可能已觅得良缘并由红娘下架隐私保护，或链接参数已失效。交友圈内还有众多红娘实名核验的优质单身嘉宾等您遇见！
          </p>
        </div>
        <div class="flex flex-col sm:flex-row gap-2.5 pt-1">
          <RouterLink
            to="/"
            class="flex-1 min-h-[46px] px-5 rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
          >
            <Compass class="w-4 h-4" />
            <span>逛逛交友圈广场</span>
          </RouterLink>
          <RouterLink
            :to="fallbackRegisterUrl"
            class="flex-1 min-h-[46px] px-5 rounded-xl border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
          >
            <Sparkles class="w-4 h-4 text-[#c8923b]" />
            <span>登记资料找红娘牵线</span>
          </RouterLink>
        </div>
      </div>
    </main>

    <!-- Network Error State -->
    <main v-else-if="loadError || !guest || !matchmaker" class="flex-1 max-w-lg w-full mx-auto px-4 py-12 flex items-center">
      <div class="w-full bg-white rounded-3xl border border-[#fecaca] shadow-xs p-8 text-center space-y-4">
        <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] flex items-center justify-center mx-auto">
          <AlertCircle class="w-7 h-7" />
        </div>
        <h1 class="text-base font-bold text-stone-900">{{ loadError || '暂时无法打开嘉宾名片' }}</h1>
        <div class="flex items-center justify-center gap-2.5">
          <button
            type="button"
            class="px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
            @click="loadCard"
          >
            重新加载
          </button>
          <RouterLink
            to="/"
            class="px-5 min-h-[44px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-sm font-semibold inline-flex items-center"
          >
            返回广场
          </RouterLink>
        </div>
      </div>
    </main>

    <!-- Main Single-Guest Magazine Landing Card -->
    <main v-else class="flex-1 max-w-xl md:max-w-3xl w-full mx-auto sm:px-5 sm:py-6 space-y-4">
      <section class="bg-white sm:rounded-3xl border-b sm:border border-stone-200/75 shadow-xs overflow-hidden md:grid md:grid-cols-12 md:items-start">
        <div class="md:col-span-5 md:border-r md:border-stone-100">
          <SharePhotoGallery :guest="guest" />
        </div>
        <div class="md:col-span-7">
          <ShareGuestDetails :guest="guest" />
        </div>
      </section>

      <!-- Attributing Matchmaker Trust Card -->
      <section class="mx-3.5 sm:mx-0 bg-white rounded-2xl border border-[#e8cc92]/80 shadow-xs p-4 sm:p-5 space-y-3">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#c41010] to-[#9f0d0d] text-[#fdf8ee] flex items-center justify-center shrink-0 shadow-xs ring-2 ring-[#f0d7a3]/70">
              <HeartHandshake class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <div class="text-[11px] font-semibold text-[#9a6b1f]">实名核验 · 一对一牵线推荐</div>
              <div class="text-sm sm:text-base font-bold text-stone-900 truncate mt-0.5">
                专属牵线顾问：{{ matchmaker.displayName }}
              </div>
            </div>
          </div>

          <button
            v-if="matchmaker.contactWechat"
            type="button"
            class="shrink-0 inline-flex items-center gap-1 px-3.5 min-h-[42px] rounded-xl border text-xs font-semibold transition active:scale-95"
            :class="
              copiedWechat
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-[#fdf8ee] border-[#e8cc92] text-[#9a6b1f] hover:bg-[#f9edd4] hover:text-[#c41010]'
            "
            @click="handleCopyWechat"
          >
            <Check v-if="copiedWechat" class="w-3.5 h-3.5" />
            <Copy v-else class="w-3.5 h-3.5" />
            <span>{{ copiedWechat ? '已复制微信' : '复制微信' }}</span>
          </button>
        </div>

        <div
          v-if="matchmaker.contactWechat"
          class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
        >
          <span class="text-stone-500">红娘微信号</span>
          <span class="font-mono font-semibold text-stone-800 select-all">{{ matchmaker.contactWechat }}</span>
        </div>

        <p class="text-[11px] text-stone-500 leading-relaxed flex items-start gap-1.5">
          <ShieldCheck class="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
          <span>为保障双方隐私安全，本名片已做脱敏处理。登记资料后由 {{ matchmaker.displayName }} 核验并优先为您安排对接。</span>
        </p>
      </section>
    </main>

    <!-- Bottom ICP Footer -->
    <footer
      class="mt-auto px-4 pt-5 text-center"
      :class="guest && matchmaker ? 'pb-28 sm:pb-28' : 'pb-10'"
    >
      <IcpFooter :org-name="orgName" compact />
    </footer>

    <!-- Sticky Bottom Conversion Bar -->
    <div
      v-if="guest && matchmaker"
      class="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-stone-200/80 shadow-[0_-4px_24px_rgba(28,25,23,0.08)] pb-safe"
    >
      <div class="max-w-xl md:max-w-3xl mx-auto px-3.5 sm:px-5 py-2.5 flex items-center gap-2.5">
        <RouterLink
          to="/"
          class="shrink-0 inline-flex items-center justify-center gap-1 px-3.5 min-h-[46px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
        >
          <Compass class="w-4 h-4 text-[#c8923b]" />
          <span>逛交友圈</span>
        </RouterLink>

        <RouterLink
          :to="registerTarget"
          class="flex-1 min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#c41010] to-[#9f0d0d] hover:opacity-95 text-white text-xs sm:text-sm font-bold shadow-sm inline-flex items-center justify-center gap-1.5 transition active:scale-[0.99]"
        >
          <HeartHandshake class="w-4 h-4 text-[#f0d7a3] shrink-0" />
          <span class="truncate">我也想认识 TA · 登记资料让红娘牵线</span>
          <ArrowRight class="w-4 h-4 shrink-0 hidden sm:inline" />
        </RouterLink>
      </div>
    </div>
  </div>
</template>
