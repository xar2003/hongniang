<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  HardDrive,
  Menu,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  HeartHandshake,
  PartyPopper,
  FileCheck2,
} from 'lucide-vue-next';
import { useAuthStore } from '@/stores/auth';
import { apiGet, formatBytes } from '@/api/client';
import ChangePasswordModal from '@/components/ChangePasswordModal.vue';
import AdminSidebarNav, { type AdminNavItem } from './AdminSidebarNav.vue';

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
      '/api/admin/profile-requests',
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

const navItems: AdminNavItem[] = [
  {
    to: '/admin/dashboard',
    label: '总览与业绩',
    icon: LayoutDashboard,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
  },
  {
    to: '/admin/matchmakers',
    label: '红娘团队管理',
    icon: Users,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
  },
  {
    to: '/admin/submissions',
    label: '全量客户与提成',
    icon: ClipboardList,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
  },
  {
    to: '/admin/requests',
    label: '牵线意向单',
    icon: HeartHandshake,
    isStorage: false,
    isRequests: true,
    isProfileRequests: false,
  },
  {
    to: '/admin/profile-requests',
    label: '资料变更审核',
    icon: FileCheck2,
    isStorage: false,
    isRequests: false,
    isProfileRequests: true,
  },
  {
    to: '/admin/celebrations',
    label: '牵手喜报',
    icon: PartyPopper,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
  },
  {
    to: '/admin/audit',
    label: '安全审计中心',
    icon: ShieldAlert,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
  },
  {
    to: '/admin/storage',
    label: '存储清理与设置',
    icon: HardDrive,
    isStorage: true,
    isRequests: false,
    isProfileRequests: false,
  },
];

const currentPageTitle = computed(() => {
  const matched = navItems.find((item) => route.path.startsWith(item.to));
  return matched?.label || '管理后台';
});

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
  (nextPath, prevPath) => {
    mobileMenuOpen.value = false;
    if (nextPath !== prevPath && route.path.startsWith('/admin/')) {
      void authStore.refreshPendingMatchRequests('admin');
      void refreshPendingProfileRequests();
    }
  }
);

watch(
  () => storage.value?.level,
  () => {
    checkCriticalModal();
  }
);

onMounted(async () => {
  window.addEventListener('hn-profile-requests-updated', handleProfileRequestsUpdated);
  await Promise.all([
    authStore.refreshAdminStorage(),
    authStore.refreshPendingMatchRequests('admin'),
    refreshPendingProfileRequests(),
  ]);
  checkCriticalModal();
});

onBeforeUnmount(() => {
  window.removeEventListener('hn-profile-requests-updated', handleProfileRequestsUpdated);
});
</script>

<template>
  <div class="min-h-screen bg-[#f6f5f4] text-slate-800 flex">
    <!-- Desktop Sidebar -->
    <AdminSidebarNav
      :nav-items="navItems"
      :org-name="authStore.orgName"
      :user="authStore.user"
      :storage="storage"
      :usage-percent-display="usagePercentDisplay"
      :has-storage-warning="hasStorageWarning"
      :has-pending-requests="hasPendingRequests"
      :pending-badge-text="pendingBadgeText"
      :has-pending-profile-requests="hasPendingProfileRequests"
      :pending-profile-badge-text="pendingProfileBadgeText"
      @open-change-password="changePwdOpen = true"
      @logout="handleLogout"
    />

    <!-- Mobile Drawer Overlay -->
    <Teleport to="body">
      <div
        v-if="mobileMenuOpen"
        class="fixed inset-0 z-50 lg:hidden flex"
        @click.self="mobileMenuOpen = false"
      >
        <div
          class="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          @click="mobileMenuOpen = false"
        />
        <AdminSidebarNav
          mobile
          :nav-items="navItems"
          :org-name="authStore.orgName"
          :user="authStore.user"
          :storage="storage"
          :usage-percent-display="usagePercentDisplay"
          :has-storage-warning="hasStorageWarning"
          :has-pending-requests="hasPendingRequests"
          :pending-badge-text="pendingBadgeText"
          :has-pending-profile-requests="hasPendingProfileRequests"
          :pending-profile-badge-text="pendingProfileBadgeText"
          @close="mobileMenuOpen = false"
          @open-change-password="changePwdOpen = true"
          @logout="handleLogout"
        />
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
            class="relative p-2 -ml-2 rounded-xl text-slate-600 hover:bg-slate-100"
            aria-label="打开导航菜单"
            @click="mobileMenuOpen = true"
          >
            <Menu class="w-5 h-5" />
            <span
              v-if="hasPendingRequests || hasPendingProfileRequests"
              class="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-600 ring-2 ring-white"
            />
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
