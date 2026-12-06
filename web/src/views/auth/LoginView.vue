<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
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
} from 'lucide-vue-next';
import type { CaptchaResponse } from '@/types';
import { apiGet, ApiError } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import IcpFooter from '@/components/IcpFooter.vue';

const router = useRouter();
const route = useRoute();
const authStore = useAuthStore();

const username = ref('');
const password = ref('');
const showPassword = ref(false);
const captchaCode = ref('');
const captchaId = ref('');
const captchaSvg = ref('');
const captchaLoading = ref(false);
const submitting = ref(false);
const errorMsg = ref('');

const captchaImgSrc = computed(() =>
  captchaSvg.value ? `data:image/svg+xml;utf8,${encodeURIComponent(captchaSvg.value)}` : ''
);

async function fetchCaptcha() {
  captchaLoading.value = true;
  try {
    const res = await apiGet<CaptchaResponse>('/api/auth/captcha', undefined, {
      skipAuthRedirect: true,
    });
    captchaId.value = res.captchaId;
    captchaSvg.value = res.svg;
    captchaCode.value = '';
  } catch {
    captchaSvg.value = '';
    errorMsg.value = '验证码加载失败，请点击重试';
  } finally {
    captchaLoading.value = false;
  }
}

async function handleLogin() {
  errorMsg.value = '';
  const u = username.value.trim();
  const p = password.value;
  const code = captchaCode.value.trim();

  if (!u || !p) {
    errorMsg.value = '请输入登录账号和密码';
    return;
  }
  if (!code) {
    errorMsg.value = '请输入图形验证码';
    return;
  }

  submitting.value = true;
  try {
    const user = await authStore.login({
      username: u,
      password: p,
      captchaId: captchaId.value,
      captchaCode: code,
    });

    // Hydrate orgName & fresh user profile in background
    void authStore.fetchMe(true);

    const redirectRaw = route.query.redirect;
    const redirectPath = typeof redirectRaw === 'string' ? redirectRaw : '';
    if (user.role === 'admin') {
      if (redirectPath.startsWith('/admin/') || redirectPath.startsWith('/m/')) {
        await router.replace(redirectPath);
      } else {
        await router.replace('/admin/dashboard');
      }
    } else {
      if (redirectPath.startsWith('/m/')) {
        await router.replace(redirectPath);
      } else {
        await router.replace('/m/dashboard');
      }
    }
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '登录失败，请检查账号密码或网络连接';
    await fetchCaptcha();
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  void fetchCaptcha();
});
</script>

<template>
  <div class="min-h-screen bg-[#faf8f7] flex items-center justify-center p-4 sm:p-6">
    <div class="w-full max-w-4xl bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
      <!-- Left Warm Brand Showcase (Desktop) -->
      <div class="hidden lg:flex lg:col-span-5 bg-gradient-to-br from-rose-600 via-rose-500 to-pink-600 text-white p-9 flex-col justify-between relative overflow-hidden">
        <div class="absolute -top-12 -right-12 w-48 h-48 rounded-full bg-white/10" />
        <div class="absolute -bottom-16 -left-10 w-56 h-56 rounded-full bg-white/10" />

        <div class="relative space-y-6">
          <div class="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="非诚勿扰婚恋"
              class="w-16 h-16 rounded-2xl shadow-md ring-2 ring-white/30 object-cover bg-[#c41010] shrink-0"
            />
            <div class="inline-flex items-center gap-1.5 bg-white/15 backdrop-blur-xs px-3 py-1.5 rounded-full text-xs font-medium">
              <Heart class="w-3.5 h-3.5 fill-current" />
              内部业务工作台
            </div>
          </div>
          <div class="space-y-3">
            <h1 class="text-3xl font-bold leading-tight tracking-tight">
              非诚勿扰婚恋<br />红娘业务管理系统
            </h1>
            <p class="text-sm text-rose-100 leading-relaxed">
              专属活码表单收集、保护期防撞单归属锁定、客户脱敏安全管理，让每一份牵线业绩都清晰可溯。
            </p>
          </div>
        </div>

        <div class="relative space-y-3 pt-8 border-t border-white/20 text-xs text-rose-50">
          <div class="flex items-center gap-2.5">
            <Sparkles class="w-4 h-4 shrink-0" />
            <span>红娘个人专属二维码海报，随时改题无需换码</span>
          </div>
          <div class="flex items-center gap-2.5">
            <ShieldCheck class="w-4 h-4 shrink-0" />
            <span>保护期自动查重防撞单，提成归属全程留痕</span>
          </div>
        </div>
      </div>

      <!-- Right Login Form -->
      <div class="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center">
        <!-- Mobile Brand Header -->
        <div class="lg:hidden flex items-center gap-3 mb-6">
          <img
            src="/logo.png"
            alt="非诚勿扰婚恋"
            class="w-12 h-12 rounded-2xl shadow-xs ring-1 ring-rose-100 object-cover shrink-0"
          />
          <div>
            <h1 class="text-lg font-bold text-slate-900">非诚勿扰婚恋</h1>
            <p class="text-xs text-slate-500">总管理员 / 专属红娘统一登录</p>
          </div>
        </div>

        <div class="hidden lg:block mb-7">
          <h2 class="text-2xl font-bold text-slate-900">员工账号登录</h2>
          <p class="text-sm text-slate-500 mt-1">支持总管理员与红娘账号自动识别进入对应工作台</p>
        </div>

        <form class="space-y-4" @submit.prevent="handleLogin">
          <!-- Username -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">登录账号</label>
            <div class="relative">
              <User class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="username"
                type="text"
                required
                autocomplete="username"
                placeholder="请输入管理员或红娘账号"
                class="w-full rounded-xl border border-slate-200 pl-10 pr-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100 transition"
              />
            </div>
          </div>

          <!-- Password -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">登录密码</label>
            <div class="relative">
              <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                required
                autocomplete="current-password"
                placeholder="请输入登录密码"
                class="w-full rounded-xl border border-slate-200 pl-10 pr-11 py-3 text-base sm:text-sm bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100 transition"
              />
              <button
                type="button"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" class="w-4 h-4" />
                <Eye v-else class="w-4 h-4" />
              </button>
            </div>
          </div>

          <!-- Captcha -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">图形验证码</label>
            <div class="flex items-center gap-2.5">
              <input
                v-model="captchaCode"
                type="text"
                maxlength="8"
                required
                autocomplete="off"
                placeholder="输入右侧验证码"
                class="flex-1 min-w-0 rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100 transition"
              />
              <button
                type="button"
                title="点击刷新验证码"
                class="shrink-0 h-[46px] w-[128px] rounded-xl border border-slate-200 bg-slate-50 hover:border-slate-300 overflow-hidden flex items-center justify-center transition"
                @click="fetchCaptcha"
              >
                <Loader2 v-if="captchaLoading" class="w-5 h-5 animate-spin text-slate-400" />
                <img
                  v-else-if="captchaImgSrc"
                  :src="captchaImgSrc"
                  alt="图形验证码，点击刷新"
                  class="w-full h-full object-contain"
                />
                <span v-else class="text-xs text-slate-400 inline-flex items-center gap-1">
                  <RefreshCw class="w-3.5 h-3.5" /> 刷新
                </span>
              </button>
            </div>
          </div>

          <!-- Error Alert -->
          <div
            v-if="errorMsg"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700 flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>

          <!-- Submit Button -->
          <button
            type="submit"
            :disabled="submitting"
            class="w-full py-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] disabled:opacity-60 text-white text-base sm:text-sm font-semibold shadow-xs transition flex items-center justify-center gap-2 min-h-[48px]"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <span>{{ submitting ? '正在验证登录...' : '立即登录' }}</span>
          </button>
        </form>

        <div class="mt-6 pt-5 border-t border-slate-100">
          <p class="text-xs text-slate-500 leading-relaxed bg-[#faf8f7] rounded-xl px-3.5 py-3 border border-slate-100">
            本系统不开放公开注册且无短信验证；红娘账号由总管理员统一开通，忘记密码请联系总管理员后台一键重置。
          </p>
          <IcpFooter compact class="mt-3" />
        </div>
      </div>
    </div>
  </div>
</template>
