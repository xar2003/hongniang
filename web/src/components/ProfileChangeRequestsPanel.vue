<script setup lang="ts">
import { ref, reactive, onMounted, onBeforeUnmount } from 'vue';
import {
  FileCheck2,
  RefreshCw,
  Loader2,
  Check,
  X,
  Clock,
  UserCheck,
  AlertCircle,
  MessageSquareQuote,
  Image as ImageIcon,
  CheckCircle2,
  XCircle,
  ZoomIn,
} from 'lucide-vue-next';
import type { ProfileChangeRequestItem } from '@/types';
import { apiGet, apiPost, ApiError, formatDateTime, getStoredToken } from '@/api/client';
import { useToast } from '@/composables/useToast';
import { useAuthPhotoCache } from '@/composables/useAuthPhotoCache';
import {
  PROFILE_REVIEW_STATUS_TABS,
  PROFILE_REVIEW_STATUS_LABELS,
  PROFILE_REVIEW_STATUS_BADGE_CLASS,
  extractReadableFields,
  type StatusFilter,
} from '@/features/profileReview/profileDiffHelpers';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
}>();

interface ProfileRequestsResponse {
  items: ProfileChangeRequestItem[];
  total?: number;
  pendingCount?: number;
}

const statusFilter = ref<StatusFilter>('pending');
const items = ref<ProfileChangeRequestItem[]>([]);
const total = ref(0);
const pendingCount = ref(0);
const loading = ref(false);
const errorMsg = ref('');

const reviewNotes = reactive<Record<number, string>>({});
const reviewingIds = reactive<Record<number, boolean>>({});
const itemErrorMap = reactive<Record<number, string>>({});

const lightboxUrl = ref<string | null>(null);
let fetchEpoch = 0;

const { toastMsg, showToast } = useToast(2800);
const { photoUrls, prefetchPhotos } = useAuthPhotoCache({
  getToken: () => getStoredToken() || null,
});

async function fetchRequests() {
  const myEpoch = ++fetchEpoch;
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<ProfileRequestsResponse>(
      `/api/${props.mode}/profile-requests`,
      {
        status: statusFilter.value || undefined,
      }
    );
    if (myEpoch !== fetchEpoch) return;

    const list = Array.isArray(res.items) ? res.items : [];
    items.value = list;
    total.value = res.total ?? list.length;
    if (typeof res.pendingCount === 'number') {
      pendingCount.value = res.pendingCount;
    } else if (statusFilter.value === 'pending') {
      pendingCount.value = list.length;
    }

    const photoIds = list.flatMap((req) =>
      Array.isArray(req.uploadedPhotoIds) ? req.uploadedPhotoIds : []
    );
    if (photoIds.length) {
      void prefetchPhotos(photoIds, 'thumb');
    }
  } catch (err) {
    if (myEpoch !== fetchEpoch) return;
    errorMsg.value =
      err instanceof ApiError ? err.message : '加载资料变更审核队列失败，请稍后重试';
  } finally {
    if (myEpoch === fetchEpoch) {
      loading.value = false;
    }
  }
}

function selectTab(val: StatusFilter) {
  if (statusFilter.value === val) return;
  statusFilter.value = val;
  void fetchRequests();
}

async function handleReview(req: ProfileChangeRequestItem, action: 'approve' | 'reject') {
  if (reviewingIds[req.id]) return;
  reviewingIds[req.id] = true;
  itemErrorMap[req.id] = '';

  const note = (reviewNotes[req.id] || '').trim();
  try {
    await apiPost<{ ok: true; item?: ProfileChangeRequestItem }>(
      `/api/${props.mode}/profile-requests/${req.id}/review`,
      {
        action,
        reviewNote: note || undefined,
      }
    );

    delete reviewNotes[req.id];
    showToast(
      action === 'approve'
        ? `已审核通过「${req.fullName || req.guestCode}」的资料变更并同步档案`
        : `已驳回「${req.fullName || req.guestCode}」的资料变更申请`
    );

    window.dispatchEvent(new CustomEvent('hn-profile-requests-updated'));
    await fetchRequests();
  } catch (err) {
    itemErrorMap[req.id] =
      err instanceof ApiError ? err.message : '提交审核结果失败，请重试';
  } finally {
    reviewingIds[req.id] = false;
  }
}

function openLightbox(url: string) {
  lightboxUrl.value = url;
}

function closeLightbox() {
  lightboxUrl.value = null;
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && lightboxUrl.value) {
    lightboxUrl.value = null;
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  void fetchRequests();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  fetchEpoch += 1;
});
</script>

<template>
  <div class="space-y-5">
    <!-- Filter & Toolbar -->
    <section
      class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="flex flex-wrap items-center gap-2">
        <button
          v-for="tab in PROFILE_REVIEW_STATUS_TABS"
          :key="tab.value || 'all'"
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition min-h-[36px] cursor-pointer"
          :class="
            statusFilter === tab.value
              ? 'bg-rose-600 border-rose-600 text-white shadow-2xs'
              : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
          "
          @click="selectTab(tab.value)"
        >
          <span>{{ tab.label }}</span>
          <span
            v-if="tab.value === 'pending' && pendingCount > 0"
            class="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold tabular-nums"
            :class="
              statusFilter === 'pending'
                ? 'bg-white text-rose-600'
                : 'bg-red-600 text-white'
            "
          >
            {{ pendingCount > 99 ? '99+' : pendingCount }}
          </span>
        </button>
      </div>

      <div class="flex items-center gap-3 shrink-0">
        <span class="text-xs text-slate-500">
          当前共 <strong class="text-slate-900 tabular-nums">{{ total }}</strong> 条
        </span>
        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 disabled:opacity-50 transition min-h-[36px] cursor-pointer"
          @click="fetchRequests"
        >
          <RefreshCw class="w-3.5 h-3.5" :class="loading ? 'animate-spin text-rose-500' : ''" />
          刷新
        </button>
      </div>
    </section>

    <!-- Loading -->
    <div
      v-if="loading && !items.length"
      class="bg-white rounded-2xl border border-slate-200/80 py-16 text-center space-y-2 text-slate-400"
    >
      <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载嘉宾资料变更申请...</p>
    </div>

    <!-- Error -->
    <div
      v-else-if="errorMsg"
      class="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3"
    >
      <p class="text-sm text-rose-600 font-medium">{{ errorMsg }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition cursor-pointer"
        @click="fetchRequests"
      >
        <RefreshCw class="w-3.5 h-3.5" /> 重试
      </button>
    </div>

    <!-- Empty State -->
    <div
      v-else-if="!items.length"
      class="bg-white rounded-2xl border border-slate-200/80 py-16 px-4 text-center space-y-3"
    >
      <div class="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-500 flex items-center justify-center mx-auto">
        <FileCheck2 class="w-6 h-6" />
      </div>
      <div class="space-y-1">
        <p class="text-sm font-semibold text-slate-800">
          {{ statusFilter === 'pending' ? '太棒了，当前没有待审核的资料变更！' : '暂无符合条件的资料变更记录' }}
        </p>
        <p class="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          当嘉宾在「我的交友主页」自助修改个人资料或补充生活照后，变更申请会进入此处等待红娘/总管理员审核把关。
        </p>
      </div>
    </div>

    <!-- Requests List -->
    <div v-else class="space-y-4">
      <article
        v-for="req in items"
        :key="req.id"
        class="bg-white rounded-2xl border shadow-2xs overflow-hidden"
        :class="
          req.status === 'pending'
            ? 'border-amber-200/90 ring-1 ring-amber-100'
            : 'border-slate-200/80'
        "
      >
        <!-- Card Header -->
        <div
          class="px-4 sm:px-5 py-3.5 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2"
        >
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-xs font-mono text-slate-400">#{{ req.id }}</span>
            <span
              class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1 ring-inset"
              :class="PROFILE_REVIEW_STATUS_BADGE_CLASS[req.status]"
            >
              {{ PROFILE_REVIEW_STATUS_LABELS[req.status] || req.status }}
            </span>
            <span class="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-semibold">
              {{ req.guestCode }}
            </span>
            <span v-if="req.fullName" class="text-sm font-bold text-slate-900">
              {{ req.fullName }}
            </span>
            <span
              v-if="req.ownerMatchmakerName"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 text-[11px] font-medium"
            >
              <UserCheck class="w-3 h-3 text-rose-500" />
              归属：{{ req.ownerMatchmakerName }}
            </span>
          </div>

          <span class="inline-flex items-center gap-1 text-xs text-slate-400 tabular-nums">
            <Clock class="w-3.5 h-3.5" />
            提交于 {{ formatDateTime(req.createdAt) }}
          </span>
        </div>

        <div class="p-4 sm:p-5 space-y-4">
          <!-- Client Note -->
          <div
            v-if="req.clientNote?.trim()"
            class="rounded-xl bg-amber-50/65 border border-amber-200/75 px-3.5 py-2.5 flex items-start gap-2 text-xs"
          >
            <MessageSquareQuote class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div class="min-w-0">
              <span class="font-semibold text-amber-900">嘉宾补充说明：</span>
              <span class="text-slate-700 whitespace-pre-wrap leading-relaxed">{{ req.clientNote }}</span>
            </div>
          </div>

          <!-- Side-by-Side Readable Changed Fields -->
          <div class="space-y-2">
            <h4 class="text-xs font-bold text-slate-700">申请变更的资料字段</h4>
            <div
              v-if="extractReadableFields(req.payload).length > 0"
              class="grid grid-cols-1 md:grid-cols-2 gap-2.5"
            >
              <div
                v-for="field in extractReadableFields(req.payload)"
                :key="field.key"
                class="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 flex items-start gap-3 text-xs"
                :class="
                  field.key === 'partnerExpectation' || field.key === 'soulProfile'
                    ? 'md:col-span-2'
                    : ''
                "
              >
                <span class="font-semibold text-slate-500 w-20 shrink-0 pt-0.5">
                  {{ field.label }}
                </span>
                <div class="min-w-0 flex-1">
                  <div v-if="field.chips && field.chips.length" class="flex flex-wrap gap-1.5">
                    <span
                      v-for="chip in field.chips"
                      :key="chip"
                      class="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/70 text-[11px] font-medium"
                    >
                      # {{ chip }}
                    </span>
                  </div>
                  <p
                    v-else
                    class="text-slate-900 font-medium whitespace-pre-wrap break-words leading-relaxed"
                  >
                    {{ field.value }}
                  </p>
                </div>
              </div>
            </div>
            <p v-else class="text-xs text-slate-400">
              （本次未修改文字字段，仅上传/更新了照片）
            </p>
          </div>

          <!-- Uploaded Photos Preview -->
          <div v-if="req.uploadedPhotoIds && req.uploadedPhotoIds.length > 0" class="space-y-2">
            <div class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <ImageIcon class="w-3.5 h-3.5 text-rose-500" />
              <span>嘉宾新上传照片（{{ req.uploadedPhotoIds.length }} 张，审核通过后将同步为公开展示照）</span>
            </div>
            <div class="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              <div
                v-for="(pid, pIdx) in req.uploadedPhotoIds"
                :key="pid"
                class="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100 group"
              >
                <button
                  v-if="photoUrls[pid]"
                  type="button"
                  class="w-full h-full block relative cursor-zoom-in"
                  @click="openLightbox(photoUrls[pid])"
                >
                  <img
                    :src="photoUrls[pid]"
                    :alt="`待审照片 ${pIdx + 1}`"
                    class="w-full h-full object-cover transition group-hover:scale-105"
                  />
                  <span
                    class="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/25 transition flex items-center justify-center"
                  >
                    <ZoomIn class="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition" />
                  </span>
                </button>
                <div v-else class="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1">
                  <ImageIcon class="w-5 h-5" />
                  <span class="text-[10px]">预览图</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Pending Review Action Controls -->
          <div
            v-if="req.status === 'pending'"
            class="rounded-xl bg-slate-50/90 border border-slate-200/80 p-3.5 space-y-3"
          >
            <div class="space-y-1">
              <label class="block text-xs font-semibold text-slate-700">审核备注（选填，驳回时建议填写修改指引）</label>
              <input
                v-model="reviewNotes[req.id]"
                type="text"
                maxlength="300"
                placeholder="例如：资料真实规范已同步 / 照片背景含隐私信息，请更换后重传..."
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p
                v-if="itemErrorMap[req.id]"
                class="text-xs text-rose-600 font-medium inline-flex items-center gap-1"
              >
                <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                {{ itemErrorMap[req.id] }}
              </p>
              <span v-else class="text-[11px] text-slate-400">
                审核通过后，以上变更将立即写入客户档案并更新交友圈脱敏卡片
              </span>

              <div class="flex items-center gap-2 self-end sm:self-auto shrink-0">
                <button
                  type="button"
                  :disabled="Boolean(reviewingIds[req.id])"
                  class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold transition disabled:opacity-50 cursor-pointer"
                  @click="handleReview(req, 'reject')"
                >
                  <Loader2 v-if="reviewingIds[req.id]" class="w-3.5 h-3.5 animate-spin" />
                  <XCircle v-else class="w-3.5 h-3.5" />
                  <span>驳回申请</span>
                </button>
                <button
                  type="button"
                  :disabled="Boolean(reviewingIds[req.id])"
                  class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-2xs transition disabled:opacity-50 cursor-pointer"
                  @click="handleReview(req, 'approve')"
                >
                  <Loader2 v-if="reviewingIds[req.id]" class="w-3.5 h-3.5 animate-spin" />
                  <CheckCircle2 v-else class="w-3.5 h-3.5" />
                  <span>通过并同步资料</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Already Reviewed Summary -->
          <div
            v-else
            class="rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
            :class="
              req.status === 'approved'
                ? 'bg-emerald-50/60 border-emerald-200/70 text-emerald-900'
                : 'bg-slate-50 border-slate-200 text-slate-600'
            "
          >
            <div class="space-y-0.5">
              <span class="font-semibold">
                审核人：{{ req.reviewedByName || '红娘团队' }}
              </span>
              <span v-if="req.reviewNote" class="ml-2 text-slate-700">
                · 备注：{{ req.reviewNote }}
              </span>
            </div>
            <span class="text-[11px] opacity-75 tabular-nums">
              审核于 {{ formatDateTime(req.reviewedAt) }}
            </span>
          </div>
        </div>
      </article>
    </div>

    <!-- Image Zoom Lightbox -->
    <Teleport to="body">
      <div
        v-if="lightboxUrl"
        class="fixed inset-0 z-[75] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
        @click="closeLightbox"
      >
        <button
          type="button"
          class="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
          aria-label="关闭大图"
          @click="closeLightbox"
        >
          <X class="w-5 h-5" />
        </button>
        <img
          :src="lightboxUrl"
          alt="照片放大预览"
          class="max-w-full max-h-[88vh] rounded-2xl shadow-2xl object-contain"
          @click.stop
        />
      </div>
    </Teleport>

    <!-- Floating Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[70] bg-slate-900/92 text-white text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
      >
        <Check class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>
  </div>
</template>
