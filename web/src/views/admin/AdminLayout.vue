<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  HardDrive,
  Menu,
  X,
  AlertTriangle,
  ShieldAlert,
  KeyRound,
  LogOut,
  ExternalLink,
  ArrowRight,
} from 'lucide-vue-next';
import { useAuthStore } from '@/stores/auth';
import { formatBytes } from '@/api/client';
import ChangePasswordModal from '@/components/ChangePasswordModal.vue';

const CRITICAL_MODAL_SESSION_KEY = 'hn_admin_storage_critical_seen';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const mobileMenuOpen = ref(false);
const changePwdOpen = ref(false);
const showCriticalModal = ref(false);

const storage = computed(() => authStore.adminStorage);
const mustChangePassword = computed(() => Boolean(authStore.user?.mustChangePassword));

const usagePercentDisplay = computed(() => {
  if (!storage.value) return '0';
  return Number.isInteger(storage.value.usagePercent)
    ? String(storage.value.usagePercent)
    : storage.value.usagePercent.toFixed(1);
});

const hasStorageWarning = computed(
  () => Boolean(storage.value && storage.value.level !== 'ok')
);

const navItems = [
  {
    to: '/admin/dashboard',
    label: '总览与业绩',
    icon: LayoutDashboard,
    isStorage: false,
  },
  {
    to: '/admin/matchmakers',
    label: '红娘团队管理',
    icon: Users,
    isStorage: false,
  },
  {
    to: '/admin/submissions',
    label: '全量客户与提成',
    icon: ClipboardList,
    isStorage: false,
  },
  {
    to: '/admin/audit',
    label: '安全审计中心',
    icon: ShieldAlert,
    isStorage: false,
  },
  {
    to: '/admin/storage',
    label: '存储清理与设置',
    icon: HardDrive,
    isStorage: true,
  },
];

const currentPageTitle = computed(() => {
  const matched = navItems.find((item) => route.path.startsWith(item.to));
  return matched?.label || '管理后台';
});

function isActiveRoute(path: string): boolean {
  return route.path === path || route.path.startsWith(`${path}/`);
}

function checkCriticalModal() {
  const level = storage.value?.level;
  if (level === 'critical' || level === 'blocked') {
    const seen = sessionStorage.getItem(CRITICAL_MODAL_SESSION_KEY);
    if (!seen) {
      showCriticalModal.value = true;
      sessionStorage.setItem(CRITICAL_MODAL_SESSION_KEY, '1');
    }
  }
}

function dismissCriticalModal() {
  showCriticalModal.value = false;
}

function goToStorageFromModal() {
  showCriticalModal.value = false;
  void router.push('/admin/storage');
}

function handleLogout() {
  authStore.logout();
  void router.replace('/login');
}

watch(
  () => route.fullPath,
  () => {
    mobileMenuOpen.value = false;
  }
);

watch(
  () => storage.value?.level,
  () => {
    checkCriticalModal();
  }
);

onMounted(async () => {
  await authStore.refreshAdminStorage();
  checkCriticalModal();
});
</script>

<template>
  <div class="min-h-screen bg-[#f6f5f4] text-slate-800 flex">
    <!-- Desktop Sidebar -->
    <aside
      class="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-200 border-r border-slate-800 z-30"
    >
      <!-- Brand Header -->
      <div class="h-16 px-5 flex items-center gap-3 border-b border-slate-800/80">
        <img
          src="/logo.png"
          :alt="authStore.orgName"
          class="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
        />
        <div class="min-w-0">
          <div class="text-sm font-semibold text-white truncate">
            {{ authStore.orgName || '非诚勿扰婚恋' }}
          </div>
          <div class="text-[11px] text-slate-400 tracking-wide">总管理员控制台</div>
        </div>
      </div>

      <!-- Navigation -->
      <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors"
          :class="
            isActiveRoute(item.to)
              ? 'bg-rose-600 text-white shadow-sm shadow-rose-950/30'
              : 'text-slate-300 hover:bg-slate-800/90 hover:text-white'
          "
        >
          <span class="flex items-center gap-3 min-w-0">
            <component
              :is="item.icon"
              class="w-4 h-4 shrink-0"
              :class="isActiveRoute(item.to) ? 'text-white' : 'text-slate-400 group-hover:text-slate-200'"
            />
            <span class="truncate">{{ item.label }}</span>
          </span>

          <span
            v-if="item.isStorage && hasStorageWarning && storage"
            class="inline-flex items-center gap-1.5 shrink-0"
          >
            <span
              class="px-1.5 py-0.5 rounded-md text-[10px] font-semibold leading-none"
              :class="
                storage.level === 'warn'
                  ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30'
                  : 'bg-red-500/25 text-red-200 ring-1 ring-red-400/40'
              "
            >
              {{ usagePercentDisplay }}%
            </span>
            <span
              class="w-2 h-2 rounded-full animate-pulse"
              :class="storage.level === 'warn' ? 'bg-amber-400' : 'bg-red-500'"
            />
          </span>
        </RouterLink>

        <div class="pt-4 mt-4 border-t border-slate-800/80">
          <RouterLink
            to="/m/dashboard"
            class="flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition-colors"
          >
            <span class="flex items-center gap-2.5">
              <ExternalLink class="w-3.5 h-3.5" />
              预览我的红娘工作台
            </span>
          </RouterLink>
        </div>
      </nav>

      <!-- Mini Disk Indicator -->
      <div v-if="storage" class="mx-3 mb-3 p-3 rounded-xl bg-slate-800/70 border border-slate-700/60">
        <div class="flex items-center justify-between text-xs mb-1.5">
          <span class="text-slate-400">磁盘空间</span>
          <span
            class="font-semibold tabular-nums"
            :class="{
              'text-emerald-400': storage.level === 'ok',
              'text-amber-400': storage.level === 'warn',
              'text-red-400': storage.level === 'critical' || storage.level === 'blocked',
            }"
          >
            {{ usagePercentDisplay }}%
          </span>
        </div>
        <div class="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
          <div
            class="h-full rounded-full transition-all duration-500"
            :class="{
              'bg-emerald-500': storage.level === 'ok',
              'bg-amber-400': storage.level === 'warn',
              'bg-red-500': storage.level === 'critical',
              'bg-rose-600': storage.level === 'blocked',
            }"
            :style="{ width: `${Math.min(100, Math.max(2, storage.usagePercent))}%` }"
          />
        </div>
        <div class="mt-1.5 text-[11px] text-slate-400 flex justify-between tabular-nums">
          <span>已用 {{ formatBytes(storage.usedBytes) }}</span>
          <span>共 {{ formatBytes(storage.quotaBytes) }}</span>
        </div>
      </div>

      <!-- User Footer -->
      <div class="p-3 border-t border-slate-800/80 space-y-2">
        <div class="flex items-center gap-2.5 px-2 py-1">
          <div
            class="w-8 h-8 rounded-full bg-rose-600/20 text-rose-300 ring-1 ring-rose-500/30 flex items-center justify-center text-xs font-semibold shrink-0"
          >
            {{ (authStore.user?.displayName || '管').slice(0, 1) }}
          </div>
          <div class="min-w-0 flex-1">
            <div class="text-sm font-medium text-white truncate">
              {{ authStore.user?.displayName || '总管理员' }}
            </div>
            <div class="text-[11px] text-slate-400 truncate">@{{ authStore.user?.username }}</div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 transition"
            @click="changePwdOpen = true"
          >
            <KeyRound class="w-3.5 h-3.5" />
            修改密码
          </button>
          <button
            type="button"
            class="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-rose-200 bg-slate-800/80 hover:bg-rose-950/60 transition"
            @click="handleLogout"
          >
            <LogOut class="w-3.5 h-3.5" />
            退出登录
          </button>
        </div>
      </div>
    </aside>

    <!-- Mobile Drawer Overlay -->
    <Teleport to="body">
      <div
        v-if="mobileMenuOpen"
        class="fixed inset-0 z-50 lg:hidden flex"
        @click.self="mobileMenuOpen = false"
      >
        <div class="fixed inset-0 bg-slate-950/60 backdrop-blur-xs" @click="mobileMenuOpen = false" />
        <aside
          class="relative w-72 max-w-[82vw] bg-slate-900 text-slate-200 flex flex-col h-full shadow-2xl z-10"
        >
          <div class="h-16 px-4 flex items-center justify-between border-b border-slate-800">
            <div class="flex items-center gap-2.5 min-w-0">
              <img
                src="/logo.png"
                :alt="authStore.orgName"
                class="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
              />
              <div class="min-w-0">
                <div class="text-sm font-semibold text-white truncate">
                  {{ authStore.orgName || '非诚勿扰婚恋' }}
                </div>
                <div class="text-[11px] text-slate-400">总管理员控制台</div>
              </div>
            </div>
            <button
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              @click="mobileMenuOpen = false"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
            <RouterLink
              v-for="item in navItems"
              :key="item.to"
              :to="item.to"
              class="flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors"
              :class="
                isActiveRoute(item.to)
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              "
            >
              <span class="flex items-center gap-3">
                <component :is="item.icon" class="w-4 h-4" />
                {{ item.label }}
              </span>
              <span
                v-if="item.isStorage && hasStorageWarning && storage"
                class="inline-flex items-center gap-1"
              >
                <span
                  class="px-1.5 py-0.5 rounded text-[10px] font-semibold"
                  :class="
                    storage.level === 'warn'
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-red-500/25 text-red-200'
                  "
                >
                  {{ usagePercentDisplay }}%
                </span>
                <span
                  class="w-2 h-2 rounded-full animate-pulse"
                  :class="storage.level === 'warn' ? 'bg-amber-400' : 'bg-red-500'"
                />
              </span>
            </RouterLink>

            <div class="pt-4 mt-4 border-t border-slate-800">
              <RouterLink
                to="/m/dashboard"
                class="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <ExternalLink class="w-3.5 h-3.5" />
                预览我的红娘工作台
              </RouterLink>
            </div>
          </nav>

          <div class="p-3 border-t border-slate-800 space-y-2 safe-bottom">
            <div class="px-2 py-1 text-xs text-slate-400">
              当前登录：<span class="text-white font-medium">{{ authStore.user?.displayName }}</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                type="button"
                class="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-slate-800"
                @click="
                  mobileMenuOpen = false;
                  changePwdOpen = true;
                "
              >
                <KeyRound class="w-3.5 h-3.5" />
                修改密码
              </button>
              <button
                type="button"
                class="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-200 bg-rose-950/60"
                @click="handleLogout"
              >
                <LogOut class="w-3.5 h-3.5" />
                退出登录
              </button>
            </div>
          </div>
        </aside>
      </div>
    </Teleport>

    <!-- Main Workspace -->
    <div class="flex-1 lg:pl-64 min-w-0 flex flex-col min-h-screen">
      <!-- Mobile Header -->
      <header
        class="lg:hidden sticky top-0 z-20 h-14 bg-white/95 backdrop-blur border-b border-slate-200/80 px-4 flex items-center justify-between"
      >
        <div class="flex items-center gap-3 min-w-0">
          <button
            type="button"
            class="p-2 -ml-2 rounded-xl text-slate-600 hover:bg-slate-100"
            aria-label="打开导航菜单"
            @click="mobileMenuOpen = true"
          >
            <Menu class="w-5 h-5" />
          </button>
          <img
            src="/logo.png"
            :alt="authStore.orgName"
            class="w-7 h-7 rounded-lg object-cover ring-1 ring-slate-200 shrink-0"
          />
          <span class="font-semibold text-slate-900 text-sm truncate">{{ currentPageTitle }}</span>
        </div>

        <RouterLink
          v-if="hasStorageWarning && storage"
          to="/admin/storage"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0"
          :class="
            storage.level === 'warn'
              ? 'bg-amber-100 text-amber-800'
              : 'bg-red-100 text-red-700 animate-pulse'
          "
        >
          <AlertTriangle class="w-3.5 h-3.5" />
          磁盘 {{ usagePercentDisplay }}%
        </RouterLink>
      </header>

      <!-- Global 40G Disk Space Alert Banner -->
      <div v-if="storage && storage.level === 'warn'" class="bg-amber-50 border-b border-amber-200/90 px-4 sm:px-6 py-2.5">
        <div class="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-start sm:items-center gap-2.5 text-amber-900 text-sm">
            <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>磁盘空间提醒：</strong>服务器磁盘空间已使用
              <strong class="tabular-nums">{{ usagePercentDisplay }}%</strong>（剩余
              {{ formatBytes(storage.freeBytes) }}），建议近期打包导出并清理历史数据。
            </span>
          </div>
          <RouterLink
            to="/admin/storage"
            class="inline-flex items-center gap-1 self-start sm:self-auto shrink-0 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium transition"
          >
            前往导出与清理
            <ArrowRight class="w-3.5 h-3.5" />
          </RouterLink>
        </div>
      </div>

      <div v-else-if="storage && storage.level === 'critical'" class="bg-red-600 text-white px-4 sm:px-6 py-3 shadow-sm">
        <div class="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-start sm:items-center gap-2.5 text-sm">
            <ShieldAlert class="w-5 h-5 text-red-100 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>磁盘空间严重预警：</strong>当前已使用
              <strong class="tabular-nums">{{ usagePercentDisplay }}%</strong>（仅剩
              {{ formatBytes(storage.freeBytes) }}），请尽快打包导出并清理旧照片或历史记录，避免触发上传熔断！
            </span>
          </div>
          <RouterLink
            to="/admin/storage"
            class="inline-flex items-center gap-1 self-start sm:self-auto shrink-0 px-3.5 py-1.5 rounded-lg bg-white text-red-700 hover:bg-red-50 text-xs font-semibold transition"
          >
            立即导出并清理
            <ArrowRight class="w-3.5 h-3.5" />
          </RouterLink>
        </div>
      </div>

      <div v-else-if="storage && storage.level === 'blocked'" class="bg-rose-900 text-white px-4 sm:px-6 py-3.5 shadow-md">
        <div class="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-start sm:items-center gap-2.5 text-sm">
            <ShieldAlert class="w-5 h-5 text-rose-200 shrink-0 mt-0.5 sm:mt-0 animate-pulse" />
            <span>
              <strong>紧急熔断（已用 {{ usagePercentDisplay }}%）：</strong>
              磁盘空间严重不足，系统已自动暂停新照片上传以保护数据库！请立即导出并清理旧数据。
            </span>
          </div>
          <RouterLink
            to="/admin/storage"
            class="inline-flex items-center gap-1 self-start sm:self-auto shrink-0 px-4 py-1.5 rounded-lg bg-white text-rose-800 hover:bg-rose-50 text-xs font-bold transition shadow-xs"
          >
            立即处理存储空间
            <ArrowRight class="w-3.5 h-3.5" />
          </RouterLink>
        </div>
      </div>

      <!-- Page Content -->
      <main class="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
        <RouterView />
      </main>
    </div>

    <!-- Change Password Modal -->
    <ChangePasswordModal
      :open="changePwdOpen || mustChangePassword"
      :forced="mustChangePassword"
      @close="changePwdOpen = false"
    />

    <!-- Once-per-session Critical / Blocked Disk Alert Modal -->
    <Teleport to="body">
      <div
        v-if="showCriticalModal && storage"
        class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="dismissCriticalModal"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-red-100 overflow-hidden">
          <div
            class="px-5 py-4 flex items-center gap-3"
            :class="storage.level === 'blocked' ? 'bg-rose-800 text-white' : 'bg-red-600 text-white'"
          >
            <div class="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <ShieldAlert class="w-6 h-6" />
            </div>
            <div>
              <h3 class="font-bold text-base">
                {{ storage.level === 'blocked' ? '服务器磁盘已熔断告警' : '服务器磁盘空间严重不足' }}
              </h3>
              <p class="text-xs text-red-100 mt-0.5">
                当前使用率 {{ usagePercentDisplay }}% · 剩余 {{ formatBytes(storage.freeBytes) }}
              </p>
            </div>
          </div>

          <div class="p-5 space-y-4">
            <p class="text-sm text-slate-700 leading-relaxed">
              <template v-if="storage.level === 'blocked'">
                服务器磁盘空间已达到熔断阈值（{{ storage.blockPercent }}%），系统已<strong>自动暂停客户上传新照片</strong>以保护数据库不损坏。请立即打包导出历史资料并清理旧数据！
              </template>
              <template v-else>
                服务器磁盘空间已超过严重预警线（{{ storage.criticalPercent }}%），预计很快将触发上传熔断。建议立即前往「存储清理与设置」打包下载 ZIP 备份，并清理早期照片释放空间。
              </template>
            </p>

            <div class="rounded-xl bg-emerald-50 border border-emerald-200/80 px-3.5 py-2.5 text-xs text-emerald-800">
              安全提示：清理旧照片或历史记录时，系统会自动保留所有<strong>保护期防撞单归属指纹</strong>，完全不影响红娘提成归属判定。
            </div>

            <div class="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
                @click="dismissCriticalModal"
              >
                稍后处理
              </button>
              <button
                type="button"
                class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition flex items-center gap-1.5"
                @click="goToStorageFromModal"
              >
                立即导出与清理
                <ArrowRight class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
