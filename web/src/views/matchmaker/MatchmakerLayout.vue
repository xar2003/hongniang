<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Users,
  FileEdit,
  QrCode,
  KeyRound,
  LogOut,
  Shield,
  Heart,
} from 'lucide-vue-next';
import { useAuthStore } from '@/stores/auth';
import ChangePasswordModal from '@/components/ChangePasswordModal.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const manualPasswordModalOpen = ref(false);

const isForcedPasswordChange = computed(() => Boolean(authStore.user?.mustChangePassword));
const passwordModalOpen = computed(
  () => isForcedPasswordChange.value || manualPasswordModalOpen.value
);

const navItems = [
  { label: '我的客户', path: '/m/dashboard', icon: Users },
  { label: '表单配置', path: '/m/form', icon: FileEdit },
  { label: '我的二维码', path: '/m/qrcode', icon: QrCode },
] as const;

const currentPageTitle = computed(() => {
  const matched = navItems.find((item) => route.path.startsWith(item.path));
  return matched ? matched.label : '红娘工作台';
});

watch(
  () => authStore.user?.mustChangePassword,
  (mustChange) => {
    if (mustChange) {
      manualPasswordModalOpen.value = true;
    }
  },
  { immediate: true }
);

function handleClosePasswordModal() {
  if (!isForcedPasswordChange.value) {
    manualPasswordModalOpen.value = false;
  }
}

function handleLogout() {
  authStore.logout();
  void router.replace('/login');
}

function goAdminConsole() {
  void router.push('/admin/dashboard');
}
</script>

<template>
  <div class="min-h-screen bg-[#faf8f7] text-slate-800 flex">
    <!-- Desktop Left Sidebar -->
    <aside class="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-100 shadow-2xs z-30">
      <!-- Brand -->
      <div class="px-5 py-5 border-b border-slate-100">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Heart class="w-5 h-5 fill-current" />
          </div>
          <div class="min-w-0">
            <p class="font-bold text-slate-900 text-sm truncate">{{ authStore.orgName }}</p>
            <p class="text-xs text-rose-600 font-medium">红娘个人工作台</p>
          </div>
        </div>
      </div>

      <!-- Profile Card -->
      <div class="px-4 pt-4">
        <div class="rounded-2xl bg-[#faf8f7] border border-rose-100/70 p-3.5">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-full bg-rose-100 text-rose-700 font-bold text-sm flex items-center justify-center shrink-0">
              {{ (authStore.user?.displayName || '红').slice(0, 1) }}
            </div>
            <div class="min-w-0">
              <p class="text-sm font-semibold text-slate-900 truncate">
                {{ authStore.user?.displayName || '专属红娘' }}
              </p>
              <p class="text-xs text-slate-500 truncate">
                @{{ authStore.user?.username || '-' }}
              </p>
            </div>
          </div>
          <button
            v-if="authStore.isAdmin"
            type="button"
            class="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition"
            @click="goAdminConsole"
          >
            <Shield class="w-3.5 h-3.5" /> 切换至总管理员后台
          </button>
        </div>
      </div>

      <!-- Navigation Links -->
      <nav class="flex-1 px-3 py-4 space-y-1">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition"
          :class="
            route.path.startsWith(item.path)
              ? 'bg-rose-50 text-rose-700 font-semibold'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          "
        >
          <component :is="item.icon" class="w-4 h-4 shrink-0" />
          <span>{{ item.label }}</span>
        </router-link>
      </nav>

      <!-- Bottom Actions -->
      <div class="p-3 border-t border-slate-100 space-y-1">
        <button
          type="button"
          class="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition"
          @click="manualPasswordModalOpen = true"
        >
          <KeyRound class="w-4 h-4 shrink-0" />
          <span>修改密码</span>
        </button>
        <button
          type="button"
          class="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition"
          @click="handleLogout"
        >
          <LogOut class="w-4 h-4 shrink-0" />
          <span>退出登录</span>
        </button>
      </div>
    </aside>

    <!-- Main Column -->
    <div class="flex-1 flex flex-col min-w-0 lg:pl-64">
      <!-- Top Bar (Desktop + Mobile) -->
      <header class="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-100 px-4 sm:px-6 h-15 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="lg:hidden w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
            <Heart class="w-4 h-4 fill-current" />
          </div>
          <div class="min-w-0">
            <h1 class="text-base font-bold text-slate-900 truncate">{{ currentPageTitle }}</h1>
            <p class="lg:hidden text-[11px] text-slate-500 truncate">
              {{ authStore.user?.displayName }} · {{ authStore.orgName }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button
            v-if="authStore.isAdmin"
            type="button"
            class="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium"
            @click="goAdminConsole"
          >
            <Shield class="w-3.5 h-3.5" /> 管理后台
          </button>

          <span class="hidden lg:inline-flex items-center gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-full">
            当前红娘：<strong class="text-slate-800">{{ authStore.user?.displayName }}</strong>
          </span>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition"
            title="修改密码"
            @click="manualPasswordModalOpen = true"
          >
            <KeyRound class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">修改密码</span>
          </button>

          <button
            type="button"
            class="lg:hidden inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
            title="退出登录"
            @click="handleLogout"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </header>

      <!-- View Content -->
      <main class="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-6xl w-full mx-auto">
        <router-view />
      </main>
    </div>

    <!-- Mobile Fixed Bottom Navigation -->
    <nav class="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/80 safe-bottom">
      <div class="grid grid-cols-3 h-15">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          class="flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition"
          :class="
            route.path.startsWith(item.path)
              ? 'text-rose-600'
              : 'text-slate-500 hover:text-slate-800'
          "
        >
          <component :is="item.icon" class="w-5 h-5" />
          <span>{{ item.label }}</span>
        </router-link>
      </div>
    </nav>

    <!-- Change Password Modal (Auto-forced when mustChangePassword === true) -->
    <ChangePasswordModal
      :open="passwordModalOpen"
      :forced="isForcedPasswordChange"
      @close="handleClosePasswordModal"
    />
  </div>
</template>
