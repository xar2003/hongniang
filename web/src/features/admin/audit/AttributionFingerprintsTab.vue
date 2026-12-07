<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Fingerprint, Search, RefreshCw, Trash2, Unlock, CheckCircle2, AlertCircle,
  AlertTriangle, ExternalLink, X, Loader2, ChevronLeft, ChevronRight,
  ShieldCheck, Sparkles,
} from 'lucide-vue-next';
import { apiGet, apiPatch, apiDelete, apiPost, ApiError, formatDateTime } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useToast } from '@/composables/useToast';
import type {
  AttributionFingerprintItem,
  AttributionFingerprintsResponse,
  MatchmakerAdminItem,
} from '@/types';

defineProps<{ matchmakers: MatchmakerAdminItem[] }>();

const authStore = useAuthStore();
const { toastMsg, toastTone, showToast } = useToast(3500);

type StatusFilter = '' | 'active' | 'expired' | 'orphan';
type ConfirmState =
  | { mode: 'unlock'; item: AttributionFingerprintItem }
  | { mode: 'delete'; item: AttributionFingerprintItem }
  | { mode: 'cleanup-expired' };

const statusFilter = ref<StatusFilter>('');
const ownerMatchmakerId = ref('');
const keyword = ref('');
const page = ref(1);
const pageSize = 20;

const items = ref<AttributionFingerprintItem[]>([]);
const total = ref(0);
const activeCount = ref(0);
const expiredCount = ref(0);
const orphanCount = ref(0);
const matchedByExactHash = ref(false);
const loading = ref(false);
const errorMsg = ref('');

const confirmModal = ref<ConfirmState | null>(null);
const actionReason = ref('');
const submitting = ref(false);

const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize)));
const statusPills = computed<Array<{ key: StatusFilter; label: string; count?: number }>>(() => [
  { key: '', label: '全部' },
  { key: 'active', label: '保护锁定中', count: activeCount.value },
  { key: 'expired', label: '已过期', count: expiredCount.value },
  { key: 'orphan', label: '档案已注销·孤立指纹', count: orphanCount.value },
]);

const modalCopy = computed(() => {
  const s = confirmModal.value;
  if (!s) return { title: '', desc: '' };
  if (s.mode === 'unlock') {
    return {
      title: '确认提前解除保护期锁定？',
      desc: `将把 ${s.item.phoneMasked}（归属：${s.item.ownerMatchmakerName}）的保护期立即置为到期，客户再次扫码登记可重新绑定归属。`,
    };
  }
  if (s.mode === 'delete') {
    return {
      title: '确认彻底删除该防撞单指纹？',
      desc: `彻底删除 ${s.item.phoneMasked}（归属：${s.item.ownerMatchmakerName}）的归属指纹后，该客户即可作为全新线索在任意红娘二维码下登记，本次操作将记入审计日志。`,
    };
  }
  return {
    title: `确认一键清理 ${expiredCount.value} 条已过期指纹？`,
    desc: `将永久清理全部 ${expiredCount.value} 条已超过保护期的历史归属指纹（不影响仍在保护锁定中的指纹与在库客户档案）。`,
  };
});

async function loadFingerprints(resetPage = false) {
  if (!authStore.isAdmin) return;
  if (resetPage) page.value = 1;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<AttributionFingerprintsResponse>('/api/admin/fingerprints', {
      status: statusFilter.value || undefined,
      ownerMatchmakerId: ownerMatchmakerId.value || undefined,
      q: keyword.value.trim() || undefined,
      page: page.value,
      pageSize,
    });
    items.value = res.items || [];
    total.value = Number(res.total ?? items.value.length);
    activeCount.value = Number(res.activeCount ?? 0);
    expiredCount.value = Number(res.expiredCount ?? 0);
    orphanCount.value = Number(res.orphanCount ?? 0);
    matchedByExactHash.value = Boolean(res.matchedByExactHash);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载防撞单指纹列表失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function selectStatus(next: StatusFilter) {
  if (statusFilter.value === next) return;
  statusFilter.value = next;
  void loadFingerprints(true);
}

function clearKeyword() {
  if (!keyword.value) return;
  keyword.value = '';
  void loadFingerprints(true);
}

function goToPage(nextPage: number) {
  if (nextPage < 1 || nextPage > totalPages.value || nextPage === page.value) return;
  page.value = nextPage;
  void loadFingerprints(false);
}

function openModal(state: ConfirmState) {
  actionReason.value = '';
  confirmModal.value = state;
}

async function executeConfirmAction() {
  if (!confirmModal.value || submitting.value) return;
  const state = confirmModal.value;
  const reason = actionReason.value.trim();
  submitting.value = true;
  try {
    if (state.mode === 'unlock') {
      await apiPatch(`/api/admin/fingerprints/${state.item.id}`, {
        unlockNow: true,
        reason: reason || undefined,
      });
      showToast('已提前解除该指纹保护锁，客户现可重新登记绑定');
    } else if (state.mode === 'delete') {
      await apiDelete(`/api/admin/fingerprints/${state.item.id}`, {
        query: reason ? { reason } : undefined,
        body: reason ? JSON.stringify({ reason }) : undefined,
      });
      showToast('已彻底删除该防撞单指纹，该客户可重新归属任意红娘');
    } else {
      const res = await apiPost<{ deletedCount?: number; message?: string }>(
        '/api/admin/fingerprints/cleanup-expired',
        reason ? { reason } : {}
      );
      const count = typeof res?.deletedCount === 'number' ? res.deletedCount : expiredCount.value;
      showToast(res?.message || `已清理 ${count} 条已过期指纹`);
    }
    confirmModal.value = null;
    await loadFingerprints(false);
  } catch (err) {
    showToast(err instanceof ApiError ? err.message : '执行指纹管理操作失败，请重试', 'error');
  } finally {
    submitting.value = false;
  }
}

onMounted(() => {
  void loadFingerprints(true);
});
</script>

<template>
  <div v-if="authStore.isAdmin" class="space-y-4">
    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed top-5 right-5 z-60 max-w-sm rounded-xl px-4 py-3 shadow-lg border text-sm font-medium flex items-center gap-2"
        :class="toastTone === 'error' ? 'bg-rose-600 text-white border-rose-700' : 'bg-slate-900 text-white border-slate-800'"
      >
        <AlertCircle v-if="toastTone === 'error'" class="w-4 h-4 text-rose-100 shrink-0" />
        <CheckCircle2 v-else class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>

    <!-- Toolbar: Status Pills, Cleanup & Smart Reverse-Lookup -->
    <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 space-y-3.5">
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div class="flex items-center gap-1.5 flex-wrap">
          <button
            v-for="pill in statusPills"
            :key="pill.key || 'all'"
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer"
            :class="statusFilter === pill.key ? (pill.key === 'orphan' ? 'bg-amber-600 text-white shadow-2xs' : 'bg-[#C41010] text-white shadow-2xs') : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'"
            @click="selectStatus(pill.key)"
          >
            <span>{{ pill.label }}</span>
            <span
              v-if="pill.count !== undefined"
              class="px-1.5 rounded-full text-[10px] font-bold tabular-nums"
              :class="statusFilter === pill.key ? 'bg-white/20 text-white' : 'bg-white text-slate-700'"
            >
              {{ pill.count }}
            </span>
          </button>
        </div>

        <div class="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            :disabled="expiredCount === 0 || loading"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-45 disabled:cursor-not-allowed text-amber-900 text-xs font-semibold transition cursor-pointer"
            @click="expiredCount > 0 && openModal({ mode: 'cleanup-expired' })"
          >
            <Sparkles class="w-3.5 h-3.5 text-amber-700" /> 清理已过期指纹 ({{ expiredCount }})
          </button>
          <button
            type="button"
            :disabled="loading"
            class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium transition cursor-pointer"
            @click="loadFingerprints(false)"
          >
            <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" /> 刷新
          </button>
        </div>
      </div>

      <form class="flex flex-col md:flex-row items-stretch md:items-center gap-2.5" @submit.prevent="loadFingerprints(true)">
        <div class="relative flex-1">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            v-model="keyword"
            type="text"
            placeholder="输入完整手机号 / 身份证号精准反查，或搜姓名、脱敏号、红娘名..."
            class="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
          />
          <button
            v-if="keyword"
            type="button"
            class="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer"
            @click="clearKeyword"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <select
          v-model="ownerMatchmakerId"
          class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-[#C41010] md:w-52"
          @change="loadFingerprints(true)"
        >
          <option value="">全部归属红娘</option>
          <option v-for="m in matchmakers" :key="m.id" :value="String(m.id)">
            {{ m.displayName }} (@{{ m.username }})
          </option>
        </select>
        <button
          type="submit"
          :disabled="loading"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition shrink-0 cursor-pointer"
        >
          <Search class="w-3.5 h-3.5" /> 反查指纹
        </button>
      </form>

      <div
        v-if="matchedByExactHash"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold"
      >
        <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
        <span>✓ 已通过加密哈希精准命中该手机号/身份证的防撞单指纹</span>
      </div>
    </div>

    <div
      v-if="errorMsg"
      class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-center justify-between gap-3"
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="text-xs font-semibold underline shrink-0" @click="loadFingerprints(false)">重试</button>
    </div>

    <!-- Fingerprint List -->
    <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
      <div class="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
        <div class="flex items-center gap-1.5">
          <Fingerprint class="w-4 h-4 text-[#C41010]" />
          <span>共 <strong class="text-slate-900 tabular-nums">{{ total }}</strong> 条防撞单归属指纹</span>
        </div>
        <span class="hidden sm:inline">提前解封或彻底删除后，该客户即可在任意红娘二维码下重新登记</span>
      </div>

      <div v-if="loading && !items.length" class="py-14 text-center text-sm text-slate-400">正在加载防撞单归属指纹...</div>
      <div v-else-if="!items.length" class="py-14 text-center space-y-1.5">
        <p class="text-sm font-medium text-slate-600">当前筛选条件下暂无归属指纹记录</p>
        <p class="text-xs text-slate-400">可尝试输入完整手机号或身份证号进行加密哈希精准反查</p>
      </div>

      <div v-else class="divide-y divide-slate-100">
        <div class="hidden lg:grid lg:grid-cols-12 gap-3 px-5 py-2.5 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
          <div class="col-span-3">客户指纹线索</div>
          <div class="col-span-2">归属红娘</div>
          <div class="col-span-3">锁定与档案关联状态</div>
          <div class="col-span-2">首次登记 / 锁定截止</div>
          <div class="col-span-2 text-right">管理操作</div>
        </div>

        <div
          v-for="item in items"
          :key="item.id"
          class="px-4 sm:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3 items-start lg:items-center text-xs transition hover:bg-slate-50/50"
          :class="item.isOrphan ? 'bg-amber-50/25' : ''"
        >
          <div class="lg:col-span-3 space-y-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-bold text-sm text-slate-900 font-mono">{{ item.phoneMasked || '脱敏号缺失' }}</span>
              <span v-if="item.guestNameHint" class="text-slate-700 font-semibold">{{ item.guestNameHint }}</span>
            </div>
            <div class="flex items-center gap-1.5 flex-wrap">
              <code class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]" title="SHA/HMAC 哈希前缀">
                SHA/HMAC {{ item.phoneHashPrefix }}
              </code>
              <span v-if="item.hasIdCardHash" class="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-600/20 text-[10px] font-semibold">
                含身份证指纹
              </span>
            </div>
          </div>

          <div class="lg:col-span-2 space-y-0.5">
            <div class="font-semibold text-slate-800">{{ item.ownerMatchmakerName || '未分配红娘' }}</div>
            <div class="text-[11px] font-mono text-slate-500">
              #{{ item.ownerMatchmakerId }}<span v-if="item.ownerMatchmakerQrCode"> · {{ item.ownerMatchmakerQrCode }}</span>
            </div>
          </div>

          <div class="lg:col-span-3 space-y-1.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span
                class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold ring-1 ring-inset"
                :class="item.isExpired ? 'bg-slate-100 text-slate-600 ring-slate-400/30' : 'bg-rose-50 text-rose-700 ring-rose-600/20'"
              >
                {{ item.isExpired ? '⏰ 已过期' : '🔒 保护锁定中' }}
              </span>
              <span v-if="item.isOrphan" class="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-600/30 text-[11px] font-semibold">
                ⚠️ 原档案已注销（孤立指纹）
              </span>
            </div>
            <div v-if="!item.isOrphan && (item.linkedGuestCode || item.linkedGuestName)" class="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-600">
              <span>关联档案：</span>
              <code v-if="item.linkedGuestCode" class="font-mono font-semibold text-slate-800">{{ item.linkedGuestCode }}</code>
              <span v-if="item.linkedGuestName">({{ item.linkedGuestName }})</span>
              <RouterLink
                v-if="item.linkedSubmissionId"
                :to="{ path: '/admin/submissions', query: { submissionId: String(item.linkedSubmissionId) } }"
                class="inline-flex items-center gap-0.5 text-[#C41010] font-semibold hover:underline"
              >
                查看 <ExternalLink class="w-3 h-3" />
              </RouterLink>
            </div>
          </div>

          <div class="lg:col-span-2 space-y-0.5 text-[11px] text-slate-500 tabular-nums">
            <div>首登：{{ formatDateTime(item.firstSubmissionAt) }}</div>
            <div :class="item.isExpired ? 'text-slate-400' : 'text-rose-700 font-medium'">截止：{{ formatDateTime(item.lockedUntil) }}</div>
          </div>

          <div class="lg:col-span-2 flex items-center lg:justify-end gap-1.5 flex-wrap">
            <button
              v-if="!item.isExpired"
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-semibold transition cursor-pointer"
              @click="openModal({ mode: 'unlock', item })"
            >
              <Unlock class="w-3 h-3" /> 提前解封
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-600 hover:text-white hover:border-rose-600 text-rose-700 text-[11px] font-semibold transition cursor-pointer"
              @click="openModal({ mode: 'delete', item })"
            >
              <Trash2 class="w-3 h-3" /> 彻底删除指纹
            </button>
          </div>
        </div>
      </div>

      <!-- Pagination -->
      <div v-if="total > pageSize" class="px-5 py-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
        <div>第 <strong class="text-slate-900">{{ page }}</strong> / {{ totalPages }} 页 · 共 <strong class="text-slate-900">{{ total }}</strong> 条</div>
        <div class="flex items-center gap-1.5">
          <button type="button" :disabled="page <= 1 || loading" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer" @click="goToPage(page - 1)">
            <ChevronLeft class="w-3.5 h-3.5" /> 上一页
          </button>
          <button type="button" :disabled="page >= totalPages || loading" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition cursor-pointer" @click="goToPage(page + 1)">
            下一页 <ChevronRight class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>

    <!-- Confirm Modal -->
    <Teleport to="body">
      <div
        v-if="confirmModal"
        class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="!submitting && (confirmModal = null)"
      >
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <AlertTriangle class="w-4.5 h-4.5 text-[#C41010]" />
              <h3 class="font-semibold text-slate-900">{{ modalCopy.title }}</h3>
            </div>
            <button v-if="!submitting" type="button" class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer" @click="confirmModal = null">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="p-5 space-y-4">
            <p class="text-sm text-slate-600 leading-relaxed">{{ modalCopy.desc }}</p>
            <div>
              <label class="block text-xs font-medium text-slate-600 mb-1">操作原因（选填，将写入安全审计日志）</label>
              <input
                v-model="actionReason"
                type="text"
                maxlength="200"
                placeholder="例如：原红娘离职释放 / 客户注销后重新报名 / 定期清理过期指纹"
                class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
              />
            </div>
            <div class="flex justify-end gap-2">
              <button type="button" :disabled="submitting" class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer" @click="confirmModal = null">取消</button>
              <button
                type="button"
                :disabled="submitting"
                class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-sm font-semibold transition disabled:opacity-50 cursor-pointer"
                :class="confirmModal.mode === 'unlock' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#C41010] hover:bg-[#9F0D0D]'"
                @click="executeConfirmAction"
              >
                <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
                {{ submitting ? '执行中...' : '确认执行' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
