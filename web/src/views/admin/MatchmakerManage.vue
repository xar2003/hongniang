<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import {
  UserPlus,
  Search,
  Copy,
  Check,
  Pencil,
  KeyRound,
  Power,
  X,
  AlertCircle,
  CheckCircle2,
  Shield,
  ExternalLink,
  RefreshCw,
} from 'lucide-vue-next';
import { apiGet, apiPost, apiPatch, ApiError, formatDateTime } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import type { AuthUser, MatchmakerAdminItem } from '@/types';

const authStore = useAuthStore();

const loading = ref(false);
const errorMsg = ref('');
const items = ref<MatchmakerAdminItem[]>([]);

const keyword = ref('');
const statusFilter = ref<'all' | 'active' | 'inactive'>('all');
const copiedKey = ref('');

// Toast feedback
const toastMsg = ref('');
const toastType = ref<'success' | 'error'>('success');
let toastTimer: number | undefined;

function showToast(msg: string, type: 'success' | 'error' = 'success') {
  toastMsg.value = msg;
  toastType.value = type;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMsg.value = '';
  }, 3200);
}

async function copyText(text: string, key: string, successTip = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    showToast(successTip, 'success');
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1800);
  } catch {
    showToast('复制失败，请手动选中复制', 'error');
  }
}

function getFormUrl(item: { qrCode: string; formUrl?: string }): string {
  if (item.formUrl && /^https?:\/\//i.test(item.formUrl)) {
    return item.formUrl;
  }
  return `${window.location.origin}/f/${item.qrCode}`;
}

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

function isSelfOrAdmin(item: MatchmakerAdminItem): boolean {
  return item.id === authStore.user?.id || item.role === 'admin';
}

// ==================== Create Matchmaker Modal ====================
const createModalOpen = ref(false);
const createSubmitting = ref(false);
const createError = ref('');
const createForm = ref({
  username: '',
  displayName: '',
  phone: '',
  password: '',
});
const createdResult = ref<{
  username: string;
  displayName: string;
  initialPassword: string;
  formUrl: string;
} | null>(null);

function openCreateModal() {
  createForm.value = { username: '', displayName: '', phone: '', password: '' };
  createError.value = '';
  createdResult.value = null;
  createModalOpen.value = true;
}

function closeCreateModal() {
  createModalOpen.value = false;
  createdResult.value = null;
}

async function submitCreate() {
  createError.value = '';
  const username = createForm.value.username.trim();
  const displayName = createForm.value.displayName.trim();
  const phone = createForm.value.phone.trim();
  const password = createForm.value.password.trim();

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    createError.value = '登录账号须为 3~32 位字母、数字、下划线、点或连字符';
    return;
  }
  if (!displayName) {
    createError.value = '请填写红娘展示姓名/昵称';
    return;
  }
  if (password && password.length < 6) {
    createError.value = '自定义初始密码至少 6 位，或留空自动生成';
    return;
  }

  createSubmitting.value = true;
  try {
    const res = await apiPost<{ user: AuthUser & { formUrl?: string }; initialPassword: string }>(
      '/api/admin/matchmakers',
      {
        username,
        displayName,
        phone: phone || undefined,
        password: password || undefined,
      }
    );
    createdResult.value = {
      username: res.user.username,
      displayName: res.user.displayName,
      initialPassword: res.initialPassword,
      formUrl: getFormUrl(res.user),
    };
    showToast(`已成功创建红娘账号「${res.user.displayName}」`);
    await loadMatchmakers();
  } catch (err) {
    createError.value = err instanceof ApiError ? err.message : '创建红娘账号失败';
  } finally {
    createSubmitting.value = false;
  }
}

function buildNewAccountShareText(): string {
  if (!createdResult.value) return '';
  const loginUrl = `${window.location.origin}/login`;
  return [
    `【${authStore.orgName || '良缘婚恋工作室'}】红娘工作台账号已开通`,
    `红娘姓名：${createdResult.value.displayName}`,
    `登录地址：${loginUrl}`,
    `登录账号：${createdResult.value.username}`,
    `初始密码：${createdResult.value.initialPassword}`,
    `专属填表链接：${createdResult.value.formUrl}`,
    `提示：请首次登录后及时修改密码，并可在后台下载专属推广海报。`,
  ].join('\n');
}

// ==================== Edit Matchmaker Modal ====================
const editModalOpen = ref(false);
const editTarget = ref<MatchmakerAdminItem | null>(null);
const editForm = ref({ displayName: '', phone: '' });
const editSubmitting = ref(false);
const editError = ref('');

function openEditModal(item: MatchmakerAdminItem) {
  editTarget.value = item;
  editForm.value = {
    displayName: item.displayName,
    phone: item.phone || '',
  };
  editError.value = '';
  editModalOpen.value = true;
}

async function submitEdit() {
  if (!editTarget.value) return;
  editError.value = '';
  const displayName = editForm.value.displayName.trim();
  if (!displayName) {
    editError.value = '展示姓名不能为空';
    return;
  }
  editSubmitting.value = true;
  try {
    await apiPatch(`/api/admin/matchmakers/${editTarget.value.id}`, {
      displayName,
      phone: editForm.value.phone.trim(),
    });
    showToast(`已更新「${displayName}」的资料`);
    editModalOpen.value = false;
    await loadMatchmakers();
  } catch (err) {
    editError.value = err instanceof ApiError ? err.message : '更新红娘资料失败';
  } finally {
    editSubmitting.value = false;
  }
}

// ==================== Toggle Active Modal ====================
const toggleModalOpen = ref(false);
const toggleTarget = ref<MatchmakerAdminItem | null>(null);
const toggleSubmitting = ref(false);
const toggleError = ref('');

function openToggleModal(item: MatchmakerAdminItem) {
  if (isSelfOrAdmin(item)) return;
  toggleTarget.value = item;
  toggleError.value = '';
  toggleModalOpen.value = true;
}

async function confirmToggleActive() {
  if (!toggleTarget.value) return;
  toggleSubmitting.value = true;
  toggleError.value = '';
  const nextActive = !toggleTarget.value.isActive;
  try {
    await apiPatch(`/api/admin/matchmakers/${toggleTarget.value.id}`, {
      isActive: nextActive,
    });
    showToast(
      nextActive
        ? `已重新启用「${toggleTarget.value.displayName}」`
        : `已停用「${toggleTarget.value.displayName}」，历史数据已完整保留`
    );
    toggleModalOpen.value = false;
    await loadMatchmakers();
  } catch (err) {
    toggleError.value = err instanceof ApiError ? err.message : '操作失败，请重试';
  } finally {
    toggleSubmitting.value = false;
  }
}

// ==================== Reset Password Modal ====================
const resetModalOpen = ref(false);
const resetTarget = ref<MatchmakerAdminItem | null>(null);
const resetCustomPassword = ref('');
const resetSubmitting = ref(false);
const resetError = ref('');
const resetTempPassword = ref('');

function openResetModal(item: MatchmakerAdminItem) {
  resetTarget.value = item;
  resetCustomPassword.value = '';
  resetError.value = '';
  resetTempPassword.value = '';
  resetModalOpen.value = true;
}

function closeResetModal() {
  resetModalOpen.value = false;
  resetTempPassword.value = '';
}

async function confirmResetPassword() {
  if (!resetTarget.value) return;
  resetError.value = '';
  const custom = resetCustomPassword.value.trim();
  if (custom && custom.length < 6) {
    resetError.value = '自定义临时密码长度不能少于 6 位';
    return;
  }
  resetSubmitting.value = true;
  try {
    const res = await apiPost<{ ok: true; tempPassword: string }>(
      `/api/admin/matchmakers/${resetTarget.value.id}/reset-password`,
      custom ? { newPassword: custom } : {}
    );
    resetTempPassword.value = res.tempPassword;
    showToast(`已为「${resetTarget.value.displayName}」重置登录密码`);
    await loadMatchmakers();
  } catch (err) {
    resetError.value = err instanceof ApiError ? err.message : '重置密码失败';
  } finally {
    resetSubmitting.value = false;
  }
}

function buildResetShareText(): string {
  if (!resetTarget.value || !resetTempPassword.value) return '';
  return [
    `【${authStore.orgName || '良缘婚恋工作室'}】密码已重置`,
    `登录地址：${window.location.origin}/login`,
    `登录账号：${resetTarget.value.username}`,
    `临时密码：${resetTempPassword.value}`,
    `请使用上述临时密码登录，登录后系统将提示设置新密码。`,
  ].join('\n');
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
          toastType === 'success'
            ? 'bg-slate-900 text-white border-slate-800'
            : 'bg-rose-600 text-white border-rose-700'
        "
      >
        <CheckCircle2 v-if="toastType === 'success'" class="w-4 h-4 text-emerald-400 shrink-0" />
        <AlertCircle v-else class="w-4 h-4 text-rose-100 shrink-0" />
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
          @click="openCreateModal"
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

      <div class="relative w-full sm:w-72">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          v-model="keyword"
          type="text"
          placeholder="搜索姓名 / 账号 / 手机号 / 短码"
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

    <!-- Table Card -->
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="overflow-x-auto">
        <table class="w-full min-w-[960px] text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
              <th class="py-3.5 pl-5 pr-3">红娘信息</th>
              <th class="py-3.5 px-3">账号状态</th>
              <th class="py-3.5 px-3">专属短码与填表链接</th>
              <th class="py-3.5 px-3 text-right">累计客户</th>
              <th class="py-3.5 px-3 text-right">本月新增</th>
              <th class="py-3.5 px-3 text-right">已成交</th>
              <th class="py-3.5 px-3 text-right">已结提成</th>
              <th class="py-3.5 px-3">创建时间</th>
              <th class="py-3.5 pl-3 pr-5 text-right">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-sm">
            <tr v-if="loading && !items.length">
              <td colspan="9" class="py-12 text-center text-slate-400">正在加载红娘团队列表...</td>
            </tr>
            <tr v-else-if="!filteredItems.length">
              <td colspan="9" class="py-12 text-center text-slate-400">没有符合条件的红娘账号</td>
            </tr>
            <tr
              v-for="item in filteredItems"
              :key="item.id"
              class="hover:bg-rose-50/25 transition-colors"
            >
              <td class="py-3.5 pl-5 pr-3">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-semibold text-slate-900">{{ item.displayName }}</span>
                  <span
                    v-if="item.role === 'admin'"
                    class="inline-flex items-center gap-0.5 rounded-md bg-slate-900 text-white px-1.5 py-0.5 text-[10px] font-medium"
                  >
                    <Shield class="w-2.5 h-2.5" />
                    总管理员
                  </span>
                  <span
                    v-if="item.mustChangePassword"
                    class="inline-flex items-center rounded-md bg-amber-50 text-amber-700 ring-1 ring-amber-600/20 px-1.5 py-0.5 text-[10px] font-medium"
                  >
                    待改密
                  </span>
                </div>
                <div class="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                  <span>@{{ item.username }}</span>
                  <span v-if="item.phone" class="text-slate-400">· {{ item.phone }}</span>
                </div>
              </td>

              <td class="py-3.5 px-3">
                <span
                  class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
                  :class="
                    item.isActive
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                      : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                  "
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full"
                    :class="item.isActive ? 'bg-emerald-500' : 'bg-slate-400'"
                  />
                  {{ item.isActive ? '启用' : '已停用' }}
                </span>
              </td>

              <td class="py-3.5 px-3">
                <div class="flex items-center gap-1.5">
                  <code
                    class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono"
                  >
                    {{ item.qrCode }}
                  </code>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-xs text-slate-600 transition"
                    @click="copyText(getFormUrl(item), `url-${item.id}`, '已复制专属填表链接')"
                  >
                    <Check v-if="copiedKey === `url-${item.id}`" class="w-3.5 h-3.5 text-emerald-600" />
                    <Copy v-else class="w-3.5 h-3.5" />
                    复制链接
                  </button>
                  <a
                    :href="getFormUrl(item)"
                    target="_blank"
                    rel="noopener noreferrer"
                    title="新窗口预览填表页"
                    class="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                  >
                    <ExternalLink class="w-3.5 h-3.5" />
                  </a>
                </div>
              </td>

              <td class="py-3.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                {{ item.totalCount }}
              </td>
              <td class="py-3.5 px-3 text-right text-slate-700 tabular-nums">
                {{ item.thisMonthCount }}
              </td>
              <td class="py-3.5 px-3 text-right font-semibold text-amber-700 tabular-nums">
                {{ item.dealCount }}
              </td>
              <td class="py-3.5 px-3 text-right font-semibold text-rose-600 tabular-nums">
                {{ item.settledCount }}
              </td>

              <td class="py-3.5 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {{ formatDateTime(item.createdAt) }}
              </td>

              <td class="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                <div class="inline-flex items-center gap-1">
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
                    @click="openEditModal(item)"
                  >
                    <Pencil class="w-3.5 h-3.5" />
                    编辑
                  </button>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-700 hover:bg-amber-50 transition"
                    @click="openResetModal(item)"
                  >
                    <KeyRound class="w-3.5 h-3.5" />
                    重置密码
                  </button>
                  <button
                    type="button"
                    :disabled="isSelfOrAdmin(item)"
                    :title="isSelfOrAdmin(item) ? '总管理员账号不可停用' : ''"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                    :class="
                      item.isActive
                        ? 'text-rose-600 hover:bg-rose-50'
                        : 'text-emerald-700 hover:bg-emerald-50'
                    "
                    @click="openToggleModal(item)"
                  >
                    <Power class="w-3.5 h-3.5" />
                    {{ item.isActive ? '停用' : '启用' }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- ==================== Create Matchmaker Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="createModalOpen"
        class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="closeCreateModal"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <UserPlus class="w-4 h-4" />
              </div>
              <h3 class="font-semibold text-slate-900">
                {{ createdResult ? '红娘账号开通成功' : '新建红娘账号' }}
              </h3>
            </div>
            <button
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              @click="closeCreateModal"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Success One-Time Credential Card -->
          <div v-if="createdResult" class="p-5 space-y-4">
            <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 class="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <div class="font-semibold">账号与专属活码已生成！</div>
                <div class="text-xs text-emerald-700 mt-0.5">
                  初始密码仅在此展示一次，请立即复制发送给红娘妥善保存。
                </div>
              </div>
            </div>

            <div class="rounded-2xl bg-slate-900 text-slate-100 p-4 space-y-3 font-mono text-sm">
              <div class="flex items-center justify-between gap-2">
                <span class="text-slate-400 text-xs font-sans">红娘姓名</span>
                <span class="font-sans font-semibold text-white">{{ createdResult.displayName }}</span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-slate-400 text-xs font-sans">登录账号</span>
                <span class="text-white select-all">{{ createdResult.username }}</span>
              </div>
              <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                <span class="text-slate-400 text-xs font-sans">初始密码</span>
                <span class="px-2.5 py-1 rounded-lg bg-rose-600/25 text-rose-200 font-bold tracking-wider select-all">
                  {{ createdResult.initialPassword }}
                </span>
              </div>
              <div class="pt-2 border-t border-slate-800">
                <div class="text-slate-400 text-xs font-sans mb-1">专属填表链接</div>
                <div class="text-xs text-sky-300 break-all select-all">{{ createdResult.formUrl }}</div>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition"
                @click="
                  copyText(
                    buildNewAccountShareText(),
                    'created-cred',
                    '已复制完整账号密码与链接，可直接粘贴发给红娘！'
                  )
                "
              >
                <Check v-if="copiedKey === 'created-cred'" class="w-4 h-4" />
                <Copy v-else class="w-4 h-4" />
                复制账号密码发给红娘
              </button>
              <button
                type="button"
                class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
                @click="closeCreateModal"
              >
                完成关闭
              </button>
            </div>
          </div>

          <!-- Create Form -->
          <form v-else class="p-5 space-y-4" @submit.prevent="submitCreate">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                登录账号 <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="createForm.username"
                type="text"
                required
                minlength="3"
                maxlength="32"
                placeholder="如 zhanglaoshi 或 hn01（3~32位英文/数字）"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                红娘展示姓名 / 昵称 <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="createForm.displayName"
                type="text"
                required
                maxlength="30"
                placeholder="如 张老师（会展示在客户扫码表单与海报上）"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">联系电话（选填）</label>
              <input
                v-model="createForm.phone"
                type="text"
                maxlength="20"
                placeholder="仅用于内部管理联系备注"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                初始密码（选填，留空自动生成强密码）
              </label>
              <input
                v-model="createForm.password"
                type="text"
                autocomplete="off"
                placeholder="留空由系统自动生成 10 位随机强密码"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <p v-if="createError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
              {{ createError }}
            </p>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                @click="closeCreateModal"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="createSubmitting"
                class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
              >
                {{ createSubmitting ? '创建中...' : '确认创建并生成凭证' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- ==================== Edit Matchmaker Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="editModalOpen && editTarget"
        class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="editModalOpen = false"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900">编辑红娘资料（@{{ editTarget.username }}）</h3>
            <button
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              @click="editModalOpen = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <form class="p-5 space-y-4" @submit.prevent="submitEdit">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                红娘展示姓名 <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="editForm.displayName"
                type="text"
                required
                maxlength="30"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">联系电话</label>
              <input
                v-model="editForm.phone"
                type="text"
                maxlength="20"
                placeholder="内部联系备注"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <p v-if="editError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
              {{ editError }}
            </p>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                @click="editModalOpen = false"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="editSubmitting"
                class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
              >
                {{ editSubmitting ? '保存中...' : '保存修改' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>

    <!-- ==================== Toggle Active Confirmation Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="toggleModalOpen && toggleTarget"
        class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="toggleModalOpen = false"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 class="font-semibold text-slate-900">
              {{ toggleTarget.isActive ? '确认停用红娘账号？' : '确认重新启用红娘账号？' }}
            </h3>
            <button
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              @click="toggleModalOpen = false"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <div class="p-5 space-y-4">
            <p class="text-sm text-slate-700 leading-relaxed">
              目标红娘：<strong>{{ toggleTarget.displayName }}</strong>（@{{ toggleTarget.username }}）
            </p>

            <div
              v-if="toggleTarget.isActive"
              class="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3 text-xs text-amber-900 space-y-1.5 leading-relaxed"
            >
              <p><strong>停用说明：</strong></p>
              <p>1. 停用后该红娘将无法再登录系统工作台。</p>
              <p>2. 其名下<strong>所有历史客户资料、照片与提成记录均完整保留</strong>，不会被删除。</p>
              <p>3. 客户再扫描该红娘旧二维码时，将自动按系统设置中的「停用红娘旧码策略」执行（转入管理员公海或提示已停用）。</p>
            </div>
            <div
              v-else
              class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-800 leading-relaxed"
            >
              启用后，该红娘将恢复登录工作台权限，原专属短码（{{ toggleTarget.qrCode }}）和历史客户归属也将恢复正常使用。
            </div>

            <p v-if="toggleError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
              {{ toggleError }}
            </p>

            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                @click="toggleModalOpen = false"
              >
                取消
              </button>
              <button
                type="button"
                :disabled="toggleSubmitting"
                class="px-5 py-2 rounded-xl text-white text-sm font-semibold transition disabled:opacity-50"
                :class="
                  toggleTarget.isActive
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                "
                @click="confirmToggleActive"
              >
                {{
                  toggleSubmitting
                    ? '处理中...'
                    : toggleTarget.isActive
                      ? '确认停用'
                      : '确认启用'
                }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- ==================== Reset Password Modal ==================== -->
    <Teleport to="body">
      <div
        v-if="resetModalOpen && resetTarget"
        class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="closeResetModal"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <div class="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <KeyRound class="w-4 h-4" />
              </div>
              <h3 class="font-semibold text-slate-900">一键重置登录密码</h3>
            </div>
            <button
              type="button"
              class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              @click="closeResetModal"
            >
              <X class="w-4 h-4" />
            </button>
          </div>

          <!-- Success State -->
          <div v-if="resetTempPassword" class="p-5 space-y-4">
            <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800">
              密码已重置！请复制下方临时密码发送给 <strong>{{ resetTarget.displayName }}</strong>，其下次登录后系统会自动提示修改新密码。
            </div>

            <div class="rounded-2xl bg-slate-900 text-white p-4 space-y-2.5">
              <div class="flex items-center justify-between text-xs text-slate-400">
                <span>登录账号</span>
                <span class="font-mono text-sm text-white select-all">{{ resetTarget.username }}</span>
              </div>
              <div class="flex items-center justify-between pt-2 border-t border-slate-800">
                <span class="text-xs text-slate-400">新临时密码</span>
                <code class="px-3 py-1 rounded-lg bg-amber-500/20 text-amber-200 text-base font-bold tracking-wider select-all">
                  {{ resetTempPassword }}
                </code>
              </div>
            </div>

            <div class="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                class="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition"
                @click="copyText(buildResetShareText(), 'reset-pwd', '已复制临时密码与登录信息')"
              >
                <Check v-if="copiedKey === 'reset-pwd'" class="w-4 h-4" />
                <Copy v-else class="w-4 h-4" />
                复制新密码发给红娘
              </button>
              <button
                type="button"
                class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                @click="closeResetModal"
              >
                关闭
              </button>
            </div>
          </div>

          <!-- Confirm Form -->
          <form v-else class="p-5 space-y-4" @submit.prevent="confirmResetPassword">
            <p class="text-sm text-slate-700 leading-relaxed">
              即将重置 <strong>{{ resetTarget.displayName }}</strong>（@{{ resetTarget.username }}）的登录密码。原密码将立即失效，无需短信验证码即可帮助红娘快速找回账号。
            </p>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">
                自定义临时密码（选填，留空自动生成）
              </label>
              <input
                v-model="resetCustomPassword"
                type="text"
                autocomplete="off"
                placeholder="留空自动生成随机强密码"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <p v-if="resetError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
              {{ resetError }}
            </p>

            <div class="flex justify-end gap-2 pt-1">
              <button
                type="button"
                class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                @click="closeResetModal"
              >
                取消
              </button>
              <button
                type="submit"
                :disabled="resetSubmitting"
                class="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-semibold transition"
              >
                {{ resetSubmitting ? '重置中...' : '确认重置密码' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>
