<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, type Component } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import {
  X,
  KeyRound,
  LogOut,
  ExternalLink,
  Globe,
  MessageSquareHeart,
  ShieldAlert,
} from 'lucide-vue-next';
import type { AuthUser, StorageStatus } from '@/types';
import { apiGet, formatBytes } from '@/api/client';

export interface AdminNavItem {
  to: string;
  label: string;
  icon: Component;
  isStorage: boolean;
  isRequests: boolean;
  isProfileRequests: boolean;
  isReports?: boolean;
}

const props = defineProps<{
  navItems: AdminNavItem[];
  orgName: string;
  user: AuthUser | null;
  storage: StorageStatus | null;
  usagePercentDisplay: string;
  hasStorageWarning: boolean;
  hasPendingRequests: boolean;
  pendingBadgeText: string;
  hasPendingProfileRequests: boolean;
  pendingProfileBadgeText: string;
  mobile?: boolean;
}>();

const emit = defineEmits<{
  close: [];
  openChangePassword: [];
  logout: [];
}>();

const route = useRoute();

const pendingReportCount = ref(0);
const hasPendingReports = computed(() => pendingReportCount.value > 0);
const pendingReportBadgeText = computed(() =>
  pendingReportCount.value > 99 ? '99+' : String(pendingReportCount.value)
);

async function refreshPendingReports() {
  if (!props.user) return;
  try {
    const res = await apiGet<{
      pendingCount?: number;
      total?: number;
      items?: unknown[];
    }>('/api/admin/reports', { status: 'pending' });
    pendingReportCount.value = Number(
      res?.pendingCount ?? res?.total ?? (Array.isArray(res?.items) ? res.items.length : 0)
    );
  } catch {
    // non-fatal
  }
}

function handleReportsUpdated() {
  void refreshPendingReports();
}

const COMMUNITY_NAV_ITEMS: AdminNavItem[] = [
  {
    to: '/admin/board',
    label: '留言墙治理',
    icon: MessageSquareHeart,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
  },
  {
    to: '/admin/reports',
    label: '举报风控',
    icon: ShieldAlert,
    isStorage: false,
    isRequests: false,
    isProfileRequests: false,
    isReports: true,
  },
];

const displayNavItems = computed<AdminNavItem[]>(() => {
  const existing = new Set(props.navItems.map((item) => item.to));
  const missing = COMMUNITY_NAV_ITEMS.filter((item) => !existing.has(item.to));
  if (!missing.length) return props.navItems;

  const celebrationsIdx = props.navItems.findIndex((item) => item.to === '/admin/celebrations');
  if (celebrationsIdx === -1) {
    return [...props.navItems, ...missing];
  }
  return [
    ...props.navItems.slice(0, celebrationsIdx + 1),
    ...missing,
    ...props.navItems.slice(celebrationsIdx + 1),
  ];
});

function isActiveRoute(path: string): boolean {
  return route.path === path || route.path.startsWith(`${path}/`);
}

function onOpenChangePassword() {
  if (props.mobile) {
    emit('close');
  }
  emit('openChangePassword');
}

watch(
  () => route.fullPath,
  (nextPath, prevPath) => {
    if (nextPath !== prevPath && route.path.startsWith('/admin/')) {
      void refreshPendingReports();
    }
  }
);

watch(
  () => props.user?.id,
  (id) => {
    if (id) void refreshPendingReports();
  }
);

onMounted(() => {
  window.addEventListener('hn-reports-updated', handleReportsUpdated);
  void refreshPendingReports();
});

onBeforeUnmount(() => {
  window.removeEventListener('hn-reports-updated', handleReportsUpdated);
});
</script>

<template>
  <aside
    :class="
      mobile
        ? 'relative w-72 max-w-[82vw] bg-slate-900 text-slate-200 flex flex-col h-full shadow-2xl z-10'
        : 'hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-200 border-r border-slate-800 z-30'
    "
  >
    <!-- Brand Header -->
    <div
      class="h-16 flex items-center border-b border-slate-800/80"
      :class="mobile ? 'px-4 justify-between' : 'px-5 gap-3'"
    >
      <div class="flex items-center min-w-0" :class="mobile ? 'gap-2.5' : 'gap-3'">
        <img
          src="/logo.png"
          :alt="orgName"
          class="w-9 h-9 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
        />
        <div class="min-w-0">
          <div class="text-sm font-semibold text-white truncate">
            {{ orgName || '非诚勿扰婚恋' }}
          </div>
          <div class="text-[11px] text-slate-400 tracking-wide">总管理员控制台</div>
        </div>
      </div>
      <button
        v-if="mobile"
        type="button"
        class="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        @click="emit('close')"
      >
        <X class="w-5 h-5" />
      </button>
    </div>

    <!-- Navigation -->
    <nav class="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
      <RouterLink
        v-for="item in displayNavItems"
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
          v-if="item.isRequests && hasPendingRequests"
          class="inline-flex items-center gap-1.5 shrink-0"
        >
          <span
            class="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold leading-none tabular-nums shadow-2xs"
            :class="
              isActiveRoute(item.to)
                ? 'bg-white text-rose-700'
                : 'bg-red-600 text-white ring-1 ring-red-400/50'
            "
          >
            {{ pendingBadgeText }}
          </span>
          <span
            v-if="!isActiveRoute(item.to)"
            class="w-2 h-2 rounded-full bg-red-500 animate-pulse"
          />
        </span>

        <span
          v-else-if="item.isProfileRequests && hasPendingProfileRequests"
          class="inline-flex items-center gap-1.5 shrink-0"
        >
          <span
            class="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold leading-none tabular-nums shadow-2xs"
            :class="
              isActiveRoute(item.to)
                ? 'bg-white text-rose-700'
                : 'bg-red-600 text-white ring-1 ring-red-400/50'
            "
          >
            {{ pendingProfileBadgeText }}
          </span>
          <span
            v-if="!isActiveRoute(item.to)"
            class="w-2 h-2 rounded-full bg-red-500 animate-pulse"
          />
        </span>

        <span
          v-else-if="item.isReports && hasPendingReports"
          class="inline-flex items-center gap-1.5 shrink-0"
        >
          <span
            class="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold leading-none tabular-nums shadow-2xs"
            :class="
              isActiveRoute(item.to)
                ? 'bg-white text-rose-700'
                : 'bg-red-600 text-white ring-1 ring-red-400/50'
            "
          >
            {{ pendingReportBadgeText }}
          </span>
          <span
            v-if="!isActiveRoute(item.to)"
            class="w-2 h-2 rounded-full bg-red-500 animate-pulse"
          />
        </span>

        <span
          v-else-if="item.isStorage && hasStorageWarning && storage"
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

      <div class="pt-4 mt-4 border-t border-slate-800/80 space-y-1">
        <RouterLink
          to="/"
          class="flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium text-rose-300 hover:text-white hover:bg-rose-950/60 transition-colors"
        >
          <span class="flex items-center gap-2.5">
            <Globe class="w-3.5 h-3.5" />
            预览交友圈首页
          </span>
          <ExternalLink v-if="!mobile" class="w-3 h-3 opacity-70" />
        </RouterLink>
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

    <!-- Mini Disk Indicator (Desktop) -->
    <div
      v-if="!mobile && storage"
      class="mx-3 mb-3 p-3 rounded-xl bg-slate-800/70 border border-slate-700/60"
    >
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
    <div class="p-3 border-t border-slate-800/80 space-y-2" :class="mobile ? 'safe-bottom' : ''">
      <div v-if="mobile" class="px-2 py-1 text-xs text-slate-400">
        当前登录：<span class="text-white font-medium">{{ user?.displayName }}</span>
      </div>
      <div v-else class="flex items-center gap-2.5 px-2 py-1">
        <div
          class="w-8 h-8 rounded-full bg-rose-600/20 text-rose-300 ring-1 ring-rose-500/30 flex items-center justify-center text-xs font-semibold shrink-0"
        >
          {{ (user?.displayName || '管').slice(0, 1) }}
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-sm font-medium text-white truncate">
            {{ user?.displayName || '总管理员' }}
          </div>
          <div class="text-[11px] text-slate-400 truncate">@{{ user?.username }}</div>
        </div>
      </div>

      <div class="grid grid-cols-2" :class="mobile ? 'gap-2' : 'gap-1.5'">
        <button
          type="button"
          class="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition"
          :class="
            mobile
              ? 'px-3 text-slate-200 bg-slate-800'
              : 'px-2.5 text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800'
          "
          @click="onOpenChangePassword"
        >
          <KeyRound class="w-3.5 h-3.5" />
          修改密码
        </button>
        <button
          type="button"
          class="flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition"
          :class="
            mobile
              ? 'px-3 text-rose-200 bg-rose-950/60'
              : 'px-2.5 text-slate-300 hover:text-rose-200 bg-slate-800/80 hover:bg-rose-950/60'
          "
          @click="emit('logout')"
        >
          <LogOut class="w-3.5 h-3.5" />
          退出登录
        </button>
      </div>
    </div>
  </aside>
</template>
