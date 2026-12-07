<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  Users,
  FileEdit,
  QrCode,
  KeyRound,
  LogOut,
  Shield,
  HeartHandshake,
  Globe,
  ExternalLink,
  FileCheck,
  MoreHorizontal,
  MessageSquareHeart,
} from 'lucide-vue-next';
import { useAuthStore } from '@/stores/auth';
import { apiGet } from '@/api/client';
import ChangePasswordModal from '@/components/ChangePasswordModal.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const manualPasswordModalOpen = ref(false);
const mobileMenuOpen = ref(false);

const isForcedPasswordChange = computed(() => Boolean(authStore.user?.mustChangePassword));
const passwordModalOpen = computed(
  () => isForcedPasswordChange.value || manualPasswordModalOpen.value
);

const sidebarNavItems = [
  { label: '我的客户', shortLabel: '客户', path: '/m/dashboard', icon: Users },
  { label: '牵线意向', shortLabel: '牵线', path: '/m/requests', icon: HeartHandshake },
  { label: '资料变更审核', shortLabel: '审核', path: '/m/profile-requests', icon: FileCheck },
  { label: '留言墙巡查', shortLabel: '留言', path: '/m/board', icon: MessageSquareHeart },
  { label: '表单配置', shortLabel: '表单', path: '/m/form', icon: FileEdit },
  { label: '我的二维码', shortLabel: '海报', path: '/m/qrcode', icon: QrCode },
] as const;

// Focused 4-tab bottom bar for mobile screens (< md); 表单配置 lives in the compact top bar
const mobileBottomTabs = [
  { label: '客户', path: '/m/dashboard', icon: Users },
  { label: '牵线', path: '/m/requests', icon: HeartHandshake },
  { label: '审核', path: '/m/profile-requests', icon: FileCheck },
  { label: '海报', path: '/m/qrcode', icon: QrCode },
] as const;

const currentPageTitle = computed(() => {
  const matched = sidebarNavItems.find((item) => route.path.startsWith(item.path));
  return matched ? matched.label : '红娘工作台';
});

const hasPendingRequests = computed(() => authStore.pendingMatchRequestCount > 0);
const pendingBadgeText = computed(() =>
  authStore.pendingMatchRequestCount > 99 ? '99+' : String(authStore.pendingMatchRequestCount)
);

const pendingProfileRequestCount = ref(0);
const hasPendingProfileRequests = computed(() => pendingProfileRequestCount.value > 0);
const pendingProfileBadgeText = computed(() =>
  pendingProfileRequestCount.value > 99 ? '99+' : String(pendingProfileRequestCount.value)
);

async function refreshPendingProfileRequests() {
  if (!authStore.user) return;
  try {
    const res = await apiGet<{ pendingCount?: number; items?: unknown[] }>(
      '/api/matchmaker/profile-requests',
      { status: 'pending' }
    );
    pendingProfileRequestCount.value = Number(
      res?.pendingCount ?? (Array.isArray(res?.items) ? res.items.length : 0)
    );
  } catch {
    // non-fatal
  }
}

function handleProfileRequestsUpdated() {
  void refreshPendingProfileRequests();
}

watch(
  () => authStore.user?.mustChangePassword,
  (mustChange) => {
    if (mustChange) {
      manualPasswordModalOpen.value = true;
    }
  },
  { immediate: true }
);

watch(
  () => route.path,
  (newPath, oldPath) => {
    mobileMenuOpen.value = false;
    if (newPath.startsWith('/m/') && newPath !== oldPath) {
      void authStore.refreshPendingMatchRequests('matchmaker');
      void refreshPendingProfileRequests();
    }
  }
);

onMounted(() => {
  window.addEventListener('hn-profile-requests-updated', handleProfileRequestsUpdated);
  void authStore.refreshPendingMatchRequests('matchmaker');
  void refreshPendingProfileRequests();
});

onBeforeUnmount(() => {
  window.removeEventListener('hn-profile-requests-updated', handleProfileRequestsUpdated);
});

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
    <!-- Tablet & Desktop Left Sidebar (md+) -->
    <aside class="hidden md:flex md:flex-col md:w-56 lg:w-64 md:fixed md:inset-y-0 bg-white border-r border-slate-100 shadow-2xs z-30">
      <!-- Brand -->
      <div class="px-4 lg:px-5 py-5 border-b border-slate-100">
        <div class="flex items-center gap-3">
          <img
            src="/logo.png"
            :alt="authStore.orgName"
            class="w-10 h-10 rounded-xl shadow-xs ring-1 ring-rose-100 object-cover shrink-0"
          />
          <div class="min-w-0">
            <p class="font-bold text-slate-900 text-sm truncate">{{ authStore.orgName }}</p>
            <p class="text-xs text-rose-600 font-medium">红娘个人工作台</p>
          </div>
        </div>
      </div>

      <!-- Profile Card -->
      <div class="px-3.5 lg:px-4 pt-4">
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
            class="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition cursor-pointer"
            @click="goAdminConsole"
          >
            <Shield class="w-3.5 h-3.5" /> 切换至总管理员后台
          </button>
        </div>
      </div>

      <!-- Navigation Links -->
      <nav class="flex-1 px-3 py-4 space-y-1">
        <router-link
          v-for="item in sidebarNavItems"
          :key="item.path"
          :to="item.path"
          class="flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl text-sm font-medium transition"
          :class="
            route.path.startsWith(item.path)
              ? 'bg-rose-50 text-rose-700 font-semibold'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          "
        >
          <span class="flex items-center gap-3 min-w-0">
            <component :is="item.icon" class="w-4 h-4 shrink-0" />
            <span class="truncate">{{ item.label }}</span>
          </span>
          <span
            v-if="item.path === '/m/requests' && hasPendingRequests"
            class="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold leading-none tabular-nums shadow-2xs ring-2 ring-red-100 shrink-0"
          >
            {{ pendingBadgeText }}
          </span>
          <span
            v-else-if="item.path === '/m/profile-requests' && hasPendingProfileRequests"
            class="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[11px] font-bold leading-none tabular-nums shadow-2xs ring-2 ring-red-100 shrink-0"
          >
            {{ pendingProfileBadgeText }}
          </span>
        </router-link>

        <div class="pt-3 mt-3 border-t border-slate-100">
          <router-link
            to="/"
            class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs font-medium text-rose-600 bg-rose-50/60 hover:bg-rose-50 transition"
          >
            <span class="flex items-center gap-2.5">
              <Globe class="w-4 h-4 shrink-0" />
              <span>预览交友圈首页</span>
            </span>
            <ExternalLink class="w-3.5 h-3.5 opacity-75 shrink-0" />
          </router-link>
        </div>
      </nav>

      <!-- Bottom Actions -->
      <div class="p-3 border-t border-slate-100 space-y-1">
        <button
          type="button"
          class="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer"
          @click="manualPasswordModalOpen = true"
        >
          <KeyRound class="w-4 h-4 shrink-0" />
          <span>修改密码</span>
        </button>
        <button
          type="button"
          class="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
          @click="handleLogout"
        >
          <LogOut class="w-4 h-4 shrink-0" />
          <span>退出登录</span>
        </button>
      </div>
    </aside>

    <!-- Main Column -->
    <div class="flex-1 flex flex-col min-w-0 md:pl-56 lg:pl-64">
      <!-- Top Header (Compact on Mobile) -->
      <header class="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-100 px-3 py-2.5 md:px-6 md:h-15 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 min-w-0">
          <img
            src="/logo.png"
            :alt="authStore.orgName"
            class="md:hidden w-8 h-8 rounded-lg shadow-2xs ring-1 ring-rose-100 object-cover shrink-0"
          />
          <div class="min-w-0">
            <h1 class="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
              {{ currentPageTitle }}
            </h1>
            <p class="md:hidden text-[10px] text-slate-500 truncate leading-tight mt-0.5">
              {{ authStore.user?.displayName || '专属红娘' }}
            </p>
          </div>
        </div>

        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <!-- Mobile Decluttered Single More Menu Button (< md) -->
          <div class="relative md:hidden">
            <button
              type="button"
              :aria-expanded="mobileMenuOpen"
              aria-label="更多功能菜单"
              class="inline-flex items-center justify-center p-2 rounded-xl border text-slate-600 transition min-w-[38px] min-h-[38px] cursor-pointer"
              :class="
                mobileMenuOpen
                  ? 'border-rose-300 bg-rose-50 text-rose-700'
                  : 'border-slate-200 bg-white active:bg-slate-50'
              "
              @click="mobileMenuOpen = !mobileMenuOpen"
            >
              <MoreHorizontal class="w-4.5 h-4.5" />
            </button>

            <!-- Backdrop to close popover cleanly on outside tap -->
            <div
              v-if="mobileMenuOpen"
              class="fixed inset-0 z-30"
              @click="mobileMenuOpen = false"
            />

            <!-- Clean Dropdown Popover -->
            <div
              v-if="mobileMenuOpen"
              class="absolute right-0 mt-2 w-48 rounded-2xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-40 text-xs font-medium text-slate-700"
            >
              <router-link
                to="/m/board"
                class="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 active:bg-rose-50 transition"
                :class="route.path.startsWith('/m/board') ? 'text-rose-700 font-semibold bg-rose-50/50' : ''"
                @click="mobileMenuOpen = false"
              >
                <MessageSquareHeart class="w-4 h-4 text-rose-500 shrink-0" />
                <span>留言墙巡查</span>
              </router-link>

              <router-link
                to="/m/form"
                class="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 active:bg-rose-50 transition"
                :class="route.path.startsWith('/m/form') ? 'text-rose-700 font-semibold bg-rose-50/50' : ''"
                @click="mobileMenuOpen = false"
              >
                <FileEdit class="w-4 h-4 text-rose-500 shrink-0" />
                <span>编辑我的表单</span>
              </router-link>

              <router-link
                to="/"
                class="flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 active:bg-rose-50 transition"
                @click="mobileMenuOpen = false"
              >
                <Globe class="w-4 h-4 text-rose-500 shrink-0" />
                <span>预览交友圈首页</span>
              </router-link>

              <button
                v-if="authStore.isAdmin"
                type="button"
                class="w-full flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 active:bg-slate-100 text-left transition cursor-pointer"
                @click="mobileMenuOpen = false; goAdminConsole()"
              >
                <Shield class="w-4 h-4 text-slate-700 shrink-0" />
                <span>切换总管理员后台</span>
              </button>

              <div class="my-1 border-t border-slate-100" />

              <button
                type="button"
                class="w-full flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-slate-50 active:bg-slate-100 text-left transition cursor-pointer"
                @click="mobileMenuOpen = false; manualPasswordModalOpen = true"
              >
                <KeyRound class="w-4 h-4 text-slate-500 shrink-0" />
                <span>修改登录密码</span>
              </button>

              <button
                type="button"
                class="w-full flex items-center gap-2.5 px-3.5 py-2.5 hover:bg-rose-50 active:bg-rose-50 text-rose-600 text-left transition cursor-pointer"
                @click="mobileMenuOpen = false; handleLogout()"
              >
                <LogOut class="w-4 h-4 shrink-0" />
                <span>退出登录</span>
              </button>
            </div>
          </div>

          <!-- Desktop Header Controls (md+) -->
          <span class="hidden md:inline-flex items-center gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-100 px-3 py-1.5 rounded-full">
            当前红娘：<strong class="text-slate-800">{{ authStore.user?.displayName }}</strong>
          </span>

          <button
            type="button"
            class="hidden md:inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition cursor-pointer"
            title="修改密码"
            @click="manualPasswordModalOpen = true"
          >
            <KeyRound class="w-3.5 h-3.5" />
            <span>修改密码</span>
          </button>
        </div>
      </header>

      <!-- View Content (pb-24 keeps bottom clear of fixed mobile tab bar) -->
      <main class="flex-1 p-3 sm:p-5 md:p-6 pb-24 md:pb-8 max-w-6xl w-full mx-auto">
        <router-view />
      </main>
    </div>

    <!-- Mobile Fixed Bottom 4-Tab Navigation Bar (< md) -->
    <nav
      aria-label="移动端主导航"
      class="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200/85 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] pb-safe safe-bottom"
    >
      <div class="grid grid-cols-4 h-[58px]">
        <router-link
          v-for="tab in mobileBottomTabs"
          :key="tab.path"
          :to="tab.path"
          class="relative flex flex-col items-center justify-center gap-1 min-h-[44px] text-[11px] font-semibold transition select-none"
          :class="
            route.path.startsWith(tab.path)
              ? 'text-rose-600'
              : 'text-slate-500 active:text-slate-800'
          "
        >
          <span
            v-if="route.path.startsWith(tab.path)"
            class="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-rose-600"
          />
          <span class="relative inline-flex items-center justify-center">
            <component :is="tab.icon" class="w-5 h-5" />
            <span
              v-if="tab.path === '/m/requests' && hasPendingRequests"
              class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums shadow-2xs"
            >
              {{ pendingBadgeText }}
            </span>
            <span
              v-else-if="tab.path === '/m/profile-requests' && hasPendingProfileRequests"
              class="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none flex items-center justify-center ring-2 ring-white tabular-nums shadow-2xs"
            >
              {{ pendingProfileBadgeText }}
            </span>
          </span>
          <span class="leading-none">{{ tab.label }}</span>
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
