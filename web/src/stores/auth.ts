import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { AuthUser, StorageStatus } from '@/types';
import { apiGet, apiPost, getStoredToken, setStoredToken } from '@/api/client';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null);
  const orgName = ref<string>('非诚勿扰婚恋');
  const initialized = ref(false);
  const adminStorage = ref<StorageStatus | null>(null);
  const pendingMatchRequestCount = ref(0);

  const isLoggedIn = computed(() => Boolean(user.value && getStoredToken()));
  const isAdmin = computed(() => user.value?.role === 'admin');
  const isMatchmaker = computed(() => user.value?.role === 'matchmaker');

  async function fetchMe(force = false) {
    const token = getStoredToken();
    if (!token) {
      user.value = null;
      initialized.value = true;
      return null;
    }
    if (initialized.value && user.value && !force) {
      return user.value;
    }
    try {
      const res = await apiGet<{ user: AuthUser; orgName: string }>('/api/auth/me', undefined, {
        skipAuthRedirect: true,
      });
      user.value = res.user;
      if (res.orgName) orgName.value = res.orgName;
      initialized.value = true;
      return res.user;
    } catch {
      setStoredToken('');
      user.value = null;
      initialized.value = true;
      return null;
    }
  }

  async function login(payload: {
    username: string;
    password: string;
    captchaId: string;
    captchaCode: string;
  }) {
    const res = await apiPost<{ token: string; user: AuthUser }>('/api/auth/login', payload, {
      skipAuthRedirect: true,
    });
    setStoredToken(res.token);
    user.value = res.user;
    initialized.value = true;
    return res.user;
  }

  function logout() {
    setStoredToken('');
    user.value = null;
    adminStorage.value = null;
    pendingMatchRequestCount.value = 0;
    initialized.value = true;
  }

  async function refreshPendingMatchRequests(mode?: 'admin' | 'matchmaker') {
    if (!user.value) return 0;
    const effectiveMode = mode ?? (user.value.role === 'admin' ? 'admin' : 'matchmaker');
    try {
      const endpoint =
        effectiveMode === 'admin'
          ? '/api/admin/match-requests'
          : '/api/matchmaker/match-requests';
      const data = await apiGet<{ pendingCount: number }>(endpoint, { status: 'pending' });
      pendingMatchRequestCount.value = Number(data?.pendingCount ?? 0);
      return pendingMatchRequestCount.value;
    } catch {
      return pendingMatchRequestCount.value;
    }
  }

  async function refreshAdminStorage() {
    if (user.value?.role !== 'admin') return null;
    try {
      const data = await apiGet<StorageStatus>('/api/admin/storage');
      adminStorage.value = data;
      return data;
    } catch {
      return null;
    }
  }

  return {
    user,
    orgName,
    initialized,
    adminStorage,
    pendingMatchRequestCount,
    isLoggedIn,
    isAdmin,
    isMatchmaker,
    fetchMe,
    login,
    logout,
    refreshAdminStorage,
    refreshPendingMatchRequests,
  };
});
