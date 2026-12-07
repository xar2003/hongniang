import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { ClientBootstrapResponse, ClientSelfProfile } from '@/types';
import {
  clientGet,
  clientPost,
  getClientToken,
  setClientToken,
  getSavedRefQrCode,
  saveRefQrCode,
  clearSavedRefQrCode,
} from '@/api/clientApi';

export interface ClientStats {
  likedCount: number;
  receivedLikeCount: number;
  mutualCount: number;
  requestCount: number;
  unreadBoardReplyCount?: number;
  unreadConfessionCount?: number;
  myBoardPostCount?: number;
}

export const useClientAuthStore = defineStore('clientAuth', () => {
  const profile = ref<ClientSelfProfile | null>(null);
  const stats = ref<ClientStats>({
    likedCount: 0,
    receivedLikeCount: 0,
    mutualCount: 0,
    requestCount: 0,
    unreadBoardReplyCount: 0,
    unreadConfessionCount: 0,
    myBoardPostCount: 0,
  });
  const bootstrap = ref<ClientBootstrapResponse>({
    orgName: '非诚勿扰婚恋',
    defaultQrCode: '',
    publicGuestCount: 0,
    verifiedGuestCount: 0,
  });
  const initialized = ref(false);
  const savedRefQrCode = ref(getSavedRefQrCode());

  const isLoggedIn = computed(() => Boolean(profile.value && getClientToken()));

  const joinFormUrl = computed(() => {
    const refCode = savedRefQrCode.value || bootstrap.value.defaultQrCode;
    return refCode ? `/f/${refCode}` : '/client/login';
  });

  function setSavedRef(code: string) {
    const cleaned = (code || '').trim();
    if (cleaned) {
      saveRefQrCode(cleaned);
      savedRefQrCode.value = cleaned;
    }
  }

  function clearSavedRef() {
    clearSavedRefQrCode();
    savedRefQrCode.value = '';
  }

  async function loadBootstrap() {
    try {
      const data = await clientGet<ClientBootstrapResponse>('/api/client/bootstrap');
      bootstrap.value = data;
      return data;
    } catch {
      return bootstrap.value;
    }
  }

  async function fetchMe(force = false) {
    const token = getClientToken();
    if (!token) {
      profile.value = null;
      initialized.value = true;
      return null;
    }
    if (initialized.value && profile.value && !force) {
      return profile.value;
    }
    try {
      const res = await clientGet<{ profile: ClientSelfProfile; stats: ClientStats }>('/api/client/me');
      profile.value = res.profile;
      stats.value = res.stats;
      initialized.value = true;
      return res.profile;
    } catch {
      setClientToken('');
      profile.value = null;
      initialized.value = true;
      return null;
    }
  }

  async function login(payload: {
    account: string;
    password: string;
    captchaId: string;
    captchaCode: string;
  }) {
    const res = await clientPost<{ token: string; profile: ClientSelfProfile }>(
      '/api/client/auth/login',
      payload
    );
    setClientToken(res.token);
    profile.value = res.profile;
    initialized.value = true;
    await fetchMe(true);
    return res.profile;
  }

  function applySessionToken(token: string) {
    setClientToken(token);
    initialized.value = false;
  }

  function setUnreadBoardReplyCount(count: number) {
    const safe = Math.max(0, Math.floor(count));
    stats.value = { ...stats.value, unreadBoardReplyCount: safe };
    if (profile.value) {
      profile.value = { ...profile.value, unreadBoardReplyCount: safe };
    }
  }

  function setUnreadConfessionCount(count: number) {
    const safe = Math.max(0, Math.floor(count));
    stats.value = { ...stats.value, unreadConfessionCount: safe };
    if (profile.value) {
      profile.value = { ...profile.value, unreadConfessionCount: safe };
    }
  }

  function logout() {
    setClientToken('');
    profile.value = null;
    stats.value = {
      likedCount: 0,
      receivedLikeCount: 0,
      mutualCount: 0,
      requestCount: 0,
      unreadBoardReplyCount: 0,
      unreadConfessionCount: 0,
      myBoardPostCount: 0,
    };
    initialized.value = true;
  }

  return {
    profile,
    stats,
    bootstrap,
    initialized,
    isLoggedIn,
    joinFormUrl,
    loadBootstrap,
    fetchMe,
    login,
    applySessionToken,
    setUnreadBoardReplyCount,
    setUnreadConfessionCount,
    setSavedRef,
    clearSavedRef,
    logout,
  };
});
