<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  UserPlus,
  Search,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-vue-next';
import { apiGet, ApiError } from '@/api/client';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth';
import MatchmakerListSection from '@/features/admin/matchmakers/MatchmakerListSection.vue';
import CreateMatchmakerModal from '@/features/admin/matchmakers/CreateMatchmakerModal.vue';
import ResetMatchmakerPasswordModal from '@/features/admin/matchmakers/ResetMatchmakerPasswordModal.vue';
import MatchmakerActionModals from '@/features/admin/matchmakers/MatchmakerActionModals.vue';
import type { MatchmakerAdminItem } from '@/types';

const authStore = useAuthStore();
const { toastMsg, toastTone, showToast } = useToast(3200);

const loading = ref(false);
const errorMsg = ref('');
const items = ref<MatchmakerAdminItem[]>([]);

const keyword = ref('');
const statusFilter = ref<'all' | 'active' | 'inactive'>('all');

// Modal open/target states
const createModalOpen = ref(false);
const editModalOpen = ref(false);
const editTarget = ref<MatchmakerAdminItem | null>(null);
const toggleModalOpen = ref(false);
const toggleTarget = ref<MatchmakerAdminItem | null>(null);
const resetModalOpen = ref(false);
const resetTarget = ref<MatchmakerAdminItem | null>(null);

async function loadMatchmakers() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<{ items: MatchmakerAdminItem[] }>('/api/admin/matchmakers');
    items.value = res.items || [];
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载红娘列表失败';
  } finally {
    loading.value = false;
  }
}

const filteredItems = computed(() => {
  const q = keyword.value.trim().toLowerCase();
  return items.value.filter((item) => {
    if (statusFilter.value === 'active' && !item.isActive) return false;
    if (statusFilter.value === 'inactive' && item.isActive) return false;
    if (!q) return true;
    return (
      item.displayName.toLowerCase().includes(q) ||
      item.username.toLowerCase().includes(q) ||
      (item.region || '').toLowerCase().includes(q) ||
      (item.note || '').toLowerCase().includes(q) ||
      item.phone.toLowerCase().includes(q) ||
      item.qrCode.toLowerCase().includes(q)
    );
  });
});

const counts = computed(() => {
  const total = items.value.length;
  const active = items.value.filter((i) => i.isActive).length;
  return { total, active, inactive: total - active };
});

function openEditModal(item: MatchmakerAdminItem) {
  editTarget.value = item;
  editModalOpen.value = true;
}

function openToggleModal(item: MatchmakerAdminItem) {
  if (item.id === authStore.user?.id || item.role === 'admin') return;
  toggleTarget.value = item;
  toggleModalOpen.value = true;
}

function openResetModal(item: MatchmakerAdminItem) {
  resetTarget.value = item;
  resetModalOpen.value = true;
}

onMounted(() => {
  void loadMatchmakers();
});
</script>

<template>
  <div class="space-y-5">
    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed top-5 right-5 z-60 max-w-sm rounded-xl px-4 py-3 shadow-lg border text-sm font-medium flex items-center gap-2 transition"
        :class="
          toastTone === 'error'
            ? 'bg-rose-600 text-white border-rose-700'
            : 'bg-slate-900 text-white border-slate-800'
        "
      >
        <AlertCircle v-if="toastTone === 'error'" class="w-4 h-4 text-rose-100 shrink-0" />
        <CheckCircle2 v-else class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Page Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">红娘团队管理</h1>
        <p class="text-sm text-slate-500 mt-1">
          开通红娘专属活码账号、一键重置忘记密码、离职安全停用且完整保留历史提成记录
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition"
          @click="loadMatchmakers"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
          刷新
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-xs transition"
          @click="createModalOpen = true"
        >
          <UserPlus class="w-4 h-4" />
          新建红娘账号
        </button>
      </div>
    </div>

    <!-- Search & Status Filter Bar -->
    <div
      class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="inline-flex rounded-xl bg-slate-100 p-1 self-start">
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
          :class="statusFilter === 'all' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'"
          @click="statusFilter = 'all'"
        >
          全部 ({{ counts.total }})
        </button>
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
          :class="
            statusFilter === 'active' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600'
          "
          @click="statusFilter = 'active'"
        >
          启用中 ({{ counts.active }})
        </button>
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg text-xs font-medium transition"
          :class="
            statusFilter === 'inactive' ? 'bg-white text-slate-700 shadow-2xs' : 'text-slate-600'
          "
          @click="statusFilter = 'inactive'"
        >
          已停用 ({{ counts.inactive }})
        </button>
      </div>

      <div class="relative w-full sm:w-80">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          v-model="keyword"
          type="text"
          placeholder="搜索姓名 / 账号 / 负责地区 / 备注 / 手机 / 短码"
          class="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
        />
      </div>
    </div>

    <!-- Error Message -->
    <div
      v-if="errorMsg"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between"
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="text-xs font-semibold underline" @click="loadMatchmakers">
        重试
      </button>
    </div>

    <!-- Desktop Table + Mobile Cards -->
    <MatchmakerListSection
      :items="filteredItems"
      :loading="loading"
      :has-any-items="items.length > 0"
      :current-user-id="authStore.user?.id"
      @edit="openEditModal"
      @reset-password="openResetModal"
      @toggle-active="openToggleModal"
      @toast="(msg, tone) => showToast(msg, tone)"
    />

    <!-- Modals -->
    <CreateMatchmakerModal
      :open="createModalOpen"
      :org-name="authStore.orgName"
      @close="createModalOpen = false"
      @created="loadMatchmakers"
      @toast="(msg, tone) => showToast(msg, tone)"
    />

    <MatchmakerActionModals
      :edit-open="editModalOpen"
      :edit-target="editTarget"
      :toggle-open="toggleModalOpen"
      :toggle-target="toggleTarget"
      @close-edit="editModalOpen = false"
      @close-toggle="toggleModalOpen = false"
      @updated="loadMatchmakers"
      @toast="(msg, tone) => showToast(msg, tone)"
    />

    <ResetMatchmakerPasswordModal
      :open="resetModalOpen"
      :target="resetTarget"
      :org-name="authStore.orgName"
      @close="resetModalOpen = false"
      @reset="loadMatchmakers"
      @toast="(msg, tone) => showToast(msg, tone)"
    />
  </div>
</template>
