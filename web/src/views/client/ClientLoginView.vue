<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute, RouterLink } from 'vue-router';
import {
  Heart,
  Lock,
  User,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  KeyRound,
  X,
  Copy,
  Check,
  MessageCircleHeart,
} from 'lucide-vue-next';
import IcpFooter from '@/components/IcpFooter.vue';
import type { CaptchaResponse, ForgotPasswordGuideResponse } from '@/types';
import { clientGet, clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

const router = useRouter();
const route = useRoute();
const clientAuth = useClientAuthStore();

const account = ref('');
const password = ref('');
const showPassword = ref(false);
const captchaCode = ref('');
const captchaId = ref('');
const captchaSvg = ref('');
const captchaLoading = ref(false);
const submitting = ref(false);
const errorMsg = ref('');

// V3.0 Forgot Password Guide Modal
const forgotOpen = ref(false);
const forgotAccount = ref('');
const forgotLoading = ref(false);
const forgotError = ref('');
const forgotResult = ref<ForgotPasswordGuideResponse | null>(null);
const copiedWechat = ref(false);

function openForgotModal() {
  forgotAccount.value = account.value.trim();
  forgotError.value = '';
  forgotResult.value = null;
  copiedWechat.value = false;
  forgotOpen.value = true;
}

function closeForgotModal() {
  if (forgotLoading.value) return;
  forgotOpen.value = false;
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

async function handleCopyGuideWechat() {
  const wx = forgotResult.value?.contactWechat || '';
  if (!wx) return;
  if (await copyText(wx)) {
    copiedWechat.value = true;
    reportWechatCopyEvent({
      purpose: 'forgot_password',
      contextNote: forgotResult.value?.matchmakerName || '找回登录密码',
    });
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2200);
  }
}

async function submitForgotGuide() {
  forgotError.value = '';
  forgotResult.value = null;
  const acct = forgotAccount.value.trim();
  if (!acct) {
    forgotError.value = '请输入您登记时的手机号或嘉宾编号（如 FC-XXXXXX）';
    return;
  }

  forgotLoading.value = true;
  try {
    const res = await clientPost<ForgotPasswordGuideResponse>(
      '/api/client/forgot-password-guide',
      { account: acct }
    );
    forgotResult.value = res;
  } catch (err) {
    forgotError.value =
      err instanceof ApiError ? err.message : '查询专属红娘信息失败，请稍后重试';
  } finally {
    forgotLoading.value = false;
  }
}

const orgName = computed(() => clientAuth.bootstrap.orgName || '非诚勿扰婚恋');

const captchaImgSrc = computed(() =>
  captchaSvg.value ? `data:image/svg+xml;utf8,${encodeURIComponent(captchaSvg.value)}` : ''
);

async function fetchCaptcha() {
  captchaLoading.value = true;
  try {
    const res = await clientGet<CaptchaResponse>('/api/client/captcha');
    captchaId.value = res.captchaId;
    captchaSvg.value = res.svg;
    captchaCode.value = '';
  } catch {
    captchaSvg.value = '';
    errorMsg.value = '图形验证码加载失败，请点击重试';
  } finally {
    captchaLoading.value = false;
  }
}

function getSafeRedirect(): string {
  const raw = route.query.redirect;
  const target = Array.isArray(raw) ? raw[0] || '' : typeof raw === 'string' ? raw : '';
  if (target === '/' || target.startsWith('/client/')) {
    return target;
  }
  return '/';
}

async function handleLogin() {
  errorMsg.value = '';
  const acct = account.value.trim();
  const pwd = password.value;
  const code = captchaCode.value.trim();

  if (!acct) {
    errorMsg.value = '请输入您的手机号或唯一嘉宾编号（如 FC-8K2M9P）';
    return;
  }
  if (!pwd) {
    errorMsg.value = '请输入交友圈登录密码';
    return;
  }
  if (!code) {
    errorMsg.value = '请输入图形验证码';
    return;
  }

  submitting.value = true;
  try {
    await clientAuth.login({
      account: acct,
      password: pwd,
      captchaId: captchaId.value,
      captchaCode: code,
    });
    await router.replace(getSafeRedirect());
  } catch (err) {
    errorMsg.value =
      err instanceof ApiError ? err.message : '登录失败，请核对手机号/嘉宾编号与密码后重试';
    await fetchCaptcha();
  } finally {
    submitting.value = false;
  }
}

onMounted(async () => {
  await Promise.all([clientAuth.loadBootstrap(), clientAuth.fetchMe()]);
  document.title = `嘉宾登录 - ${orgName.value}`;

  if (clientAuth.isLoggedIn) {
    await router.replace(getSafeRedirect());
    return;
  }

  await fetchCaptcha();
});
</script>

<template>
  <div class="min-h-screen bg-[#fbf8f5] flex flex-col justify-center p-4 sm:p-6 pb-safe text-stone-800">
    <div class="w-full max-w-4xl mx-auto">
      <!-- Top Back Link (Pure C-End, Zero Staff Links) -->
      <div class="mb-4 flex items-center justify-between">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-[#c41010] min-h-[40px] px-2 -ml-2 rounded-xl hover:bg-[#fef2f2] transition"
        >
          <ArrowLeft class="w-4 h-4" />
          <span>返回交友圈</span>
        </RouterLink>
      </div>

      <!-- Main Auth Card -->
      <div class="bg-white rounded-3xl shadow-xs border border-stone-200/80 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        <!-- Left Warm Editorial Showcase (Desktop) -->
        <div class="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-[#9f0d0d] via-[#c41010] to-[#b51212] text-white p-9 flex-col justify-between relative overflow-hidden">
          <div class="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-[#f0d7a3]/15 pointer-events-none" />
          <div class="absolute -bottom-16 -left-10 w-56 h-56 rounded-full bg-white/[0.08] pointer-events-none" />

          <div class="relative space-y-6">
            <div class="flex items-center gap-3.5">
              <img
                src="/logo.png"
                :alt="orgName"
                class="w-16 h-16 rounded-2xl shadow-md ring-2 ring-[#f0d7a3]/70 object-cover bg-[#c41010] shrink-0"
              />
              <div class="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-xs border border-[#f0d7a3]/30 px-3 py-1.5 rounded-full text-xs font-semibold text-[#fdf8ee]">
                <Heart class="w-3.5 h-3.5 fill-current text-[#f0d7a3]" />
                实名核验交友圈
              </div>
            </div>

            <div class="space-y-3">
              <h1 class="text-3xl font-bold leading-tight tracking-tight">
                {{ orgName }}<br />嘉宾专属登录
              </h1>
              <p class="text-sm text-white/85 leading-relaxed">
                登录后即可解锁智能缘分契合度、心动互选双向提醒，并一键请您的专属红娘一对一牵线。
              </p>
            </div>
          </div>

          <div class="relative space-y-3 pt-8 border-t border-[#f0d7a3]/25 text-xs text-[#fdf8ee]/90">
            <div class="flex items-center gap-2.5">
              <Sparkles class="w-4 h-4 text-[#f0d7a3] shrink-0" />
              <span>根据灵魂档案智能计算契合度，精准遇见同频的 TA</span>
            </div>
            <div class="flex items-center gap-2.5">
              <ShieldCheck class="w-4 h-4 text-[#f0d7a3] shrink-0" />
              <span>手机号与原图严格隔离加密，只展示红娘审核后的脱敏名片</span>
            </div>
          </div>
        </div>

        <!-- Right Login Form -->
        <div class="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
          <!-- Mobile Brand Header -->
          <div class="lg:hidden flex items-center gap-3 mb-6">
            <img
              src="/logo.png"
              :alt="orgName"
              class="w-12 h-12 rounded-2xl shadow-xs ring-1 ring-[#e8cc92] object-cover bg-[#c41010] shrink-0"
            />
            <div>
              <h1 class="text-lg font-bold text-stone-900">{{ orgName }} · 嘉宾登录</h1>
              <p class="text-xs text-[#9a6b1f] font-medium">实名核验 · 缘分交友圈</p>
            </div>
          </div>

          <div class="hidden lg:block mb-7">
            <h2 class="text-2xl font-bold text-stone-900">欢迎回到交友圈</h2>
            <p class="text-sm text-stone-500 mt-1">使用登记时的手机号或您的唯一嘉宾编号登录</p>
          </div>

          <form class="space-y-4" @submit.prevent="handleLogin" novalidate>
            <!-- Account -->
            <div>
              <label class="block text-sm font-medium text-stone-700 mb-1.5">
                手机号 或 唯一嘉宾编号（如 FC-8K2M9P）
              </label>
              <div class="relative">
                <User class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  v-model="account"
                  type="text"
                  required
                  autocomplete="username"
                  placeholder="请输入 11 位手机号或 FC-XXXXXX"
                  class="w-full min-h-[48px] rounded-xl border border-stone-200 pl-10 pr-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
                />
              </div>
            </div>

            <!-- Password -->
            <div>
              <label class="block text-sm font-medium text-stone-700 mb-1.5">交友圈登录密码</label>
              <div class="relative">
                <Lock class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  autocomplete="current-password"
                  placeholder="请输入您设置的登录密码"
                  class="w-full min-h-[48px] rounded-xl border border-stone-200 pl-10 pr-12 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
                />
                <button
                  type="button"
                  class="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition min-w-[36px] min-h-[36px] flex items-center justify-center"
                  :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff v-if="showPassword" class="w-4 h-4" />
                  <Eye v-else class="w-4 h-4" />
                </button>
              </div>
              <div class="mt-1.5 flex justify-end">
                <button
                  type="button"
                  class="text-xs font-semibold text-[#c41010] hover:text-[#9f0d0d] hover:underline underline-offset-2 transition py-0.5"
                  @click="openForgotModal"
                >
                  忘记密码？找回专属红娘协助重置
                </button>
              </div>
            </div>

            <!-- Captcha -->
            <div>
              <label class="block text-sm font-medium text-stone-700 mb-1.5">图形验证码</label>
              <div class="flex items-center gap-2.5">
                <input
                  v-model="captchaCode"
                  type="text"
                  maxlength="8"
                  required
                  autocomplete="off"
                  placeholder="输入右侧字符（不区分大小写）"
                  class="flex-1 min-w-0 min-h-[48px] rounded-xl border border-stone-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
                />
                <button
                  type="button"
                  title="点击刷新图形验证码"
                  class="shrink-0 h-[48px] w-[128px] rounded-xl border border-stone-200 bg-[#fbf8f5] hover:border-stone-300 overflow-hidden flex items-center justify-center transition"
                  @click="fetchCaptcha"
                >
                  <Loader2 v-if="captchaLoading" class="w-5 h-5 animate-spin text-stone-400" />
                  <img
                    v-else-if="captchaImgSrc"
                    :src="captchaImgSrc"
                    alt="图形验证码，点击刷新"
                    class="w-full h-full object-contain"
                  />
                  <span v-else class="text-xs text-stone-400 inline-flex items-center gap-1">
                    <RefreshCw class="w-3.5 h-3.5" /> 刷新
                  </span>
                </button>
              </div>
            </div>

            <!-- Error Alert -->
            <div
              v-if="errorMsg"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ errorMsg }}</span>
            </div>

            <!-- Submit -->
            <button
              type="submit"
              :disabled="submitting"
              class="w-full min-h-[48px] py-3 rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] active:scale-[0.99] disabled:opacity-60 text-white text-base sm:text-sm font-semibold shadow-xs transition flex items-center justify-center gap-2"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <span>{{ submitting ? '正在验证登录...' : '立即进入交友圈' }}</span>
            </button>
          </form>

          <!-- Sleek New-Guest Registration Invitation -->
          <div class="mt-6 pt-5 border-t border-stone-100 space-y-4">
            <div class="rounded-2xl bg-[#fdf8ee]/75 border border-[#e8cc92]/75 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="text-xs sm:text-sm font-medium text-stone-700 text-center sm:text-left">
                还没有缘分档案？
              </div>
              <RouterLink
                :to="clientAuth.joinFormUrl"
                class="min-h-[44px] px-5 rounded-xl bg-gradient-to-r from-[#fdf8ee] to-[#f9edd4] hover:from-[#f9edd4] hover:to-[#f0d7a3]/80 border border-[#e8cc92] text-[#9a6b1f] hover:text-[#c41010] text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98] shrink-0"
              >
                <Sparkles class="w-4 h-4 text-[#c8923b]" />
                <span>免费登记加入</span>
                <ArrowRight class="w-4 h-4" />
              </RouterLink>
            </div>

            <IcpFooter :org-name="orgName" compact class="pt-1" />
          </div>
        </div>
      </div>
    </div>

    <!-- V3.0 Forgot Password Guide Modal -->
    <Teleport to="body">
      <div
        v-if="forgotOpen"
        class="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="closeForgotModal"
      >
        <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-[#fdf8ee]/70" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-300/80" />
          </div>
          <div class="px-5 py-4 border-b border-stone-100 flex items-center justify-between shrink-0 bg-gradient-to-r from-[#fdf8ee]/70 to-white">
            <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
              <KeyRound class="w-4 h-4 text-[#c41010]" />
              忘记密码？联系专属红娘重置
            </h3>
            <button
              type="button"
              aria-label="关闭弹窗"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[40px] min-h-[40px] flex items-center justify-center"
              @click="closeForgotModal"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-5 pb-safe space-y-4">
            <form class="space-y-3" @submit.prevent="submitForgotGuide" novalidate>
              <div>
                <label class="block text-sm font-medium text-stone-700 mb-1.5">
                  请输入您登记时的手机号或嘉宾编号（如 FC-XXXXXX）
                </label>
                <div class="relative">
                  <User class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    v-model="forgotAccount"
                    type="text"
                    placeholder="11 位手机号或 FC-XXXXXX"
                    class="w-full min-h-[46px] rounded-xl border border-stone-200 pl-10 pr-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                  />
                </div>
              </div>

              <div
                v-if="forgotError"
                class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-start gap-2"
              >
                <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
                <span>{{ forgotError }}</span>
              </div>

              <button
                type="submit"
                :disabled="forgotLoading"
                class="w-full min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition"
              >
                <Loader2 v-if="forgotLoading" class="w-4 h-4 animate-spin" />
                <span>{{ forgotLoading ? '正在查找您的专属红娘...' : '查询我的专属红娘' }}</span>
              </button>
            </form>

            <!-- Result: Found Matchmaker -->
            <div
              v-if="forgotResult && forgotResult.found"
              class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-white to-[#fef2f2]/80 border border-[#e8cc92] p-4 space-y-3"
            >
              <div class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#c41010] flex items-center justify-center shrink-0">
                  <MessageCircleHeart class="w-5 h-5" />
                </div>
                <div class="min-w-0">
                  <div class="text-xs text-[#9a6b1f] font-semibold">已为您找到专属红娘</div>
                  <div class="text-base font-bold text-stone-900 truncate">
                    您的专属红娘：{{ forgotResult.matchmakerName }}
                  </div>
                </div>
              </div>

              <div
                v-if="forgotResult.contactWechat"
                class="rounded-xl bg-white border border-stone-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              >
                <div class="min-w-0">
                  <div class="text-[11px] text-stone-400">专属红娘微信号</div>
                  <div class="font-mono font-bold text-stone-900 select-all break-all">
                    {{ forgotResult.contactWechat }}
                  </div>
                </div>
                <button
                  type="button"
                  class="shrink-0 inline-flex items-center gap-1 px-3.5 min-h-[38px] rounded-xl text-white text-xs font-semibold transition active:scale-95"
                  :class="copiedWechat ? 'bg-emerald-600' : 'bg-[#c41010] hover:bg-[#9f0d0d]'"
                  @click="handleCopyGuideWechat"
                >
                  <Check v-if="copiedWechat" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  <span>{{ copiedWechat ? '已复制微信号' : '一键复制微信号' }}</span>
                </button>
              </div>

              <p class="text-xs text-stone-600 leading-relaxed">
                添加或联系专属红娘，10 秒即可为您重置登录密码。
              </p>
            </div>

            <!-- Result: Not Found -->
            <div
              v-else-if="forgotResult && !forgotResult.found"
              class="rounded-2xl bg-[#fbf8f5] border border-stone-200 p-4 text-xs sm:text-sm text-stone-600 leading-relaxed flex items-start gap-2.5"
            >
              <AlertCircle class="w-4 h-4 text-[#c8923b] shrink-0 mt-0.5" />
              <span>{{ forgotResult.message || '暂未找到对应的登记档案，请核对手机号或嘉宾编号，或联系红娘协助。' }}</span>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
