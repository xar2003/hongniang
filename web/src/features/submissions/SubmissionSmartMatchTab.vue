<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue';
import { Sparkles, RefreshCw, Loader2, HeartHandshake } from 'lucide-vue-next';
import type { RecommendationCandidate, SubmissionItem } from '@/types';
import { apiGet, apiPost, ApiError, getStoredToken } from '@/api/client';
import { useAuthStore } from '@/stores/auth';
import { useAuthPhotoCache } from '@/composables/useAuthPhotoCache';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
  submission: SubmissionItem;
  active: boolean;
}>();

const emit = defineEmits<{
  toast: [msg: string, tone?: 'success' | 'error'];
}>();

const authStore = useAuthStore();

const loading = ref(false);
const errorMsg = ref('');
const candidates = ref<RecommendationCandidate[]>([]);
const loadedForId = ref<number | null>(null);
const confirmingId = ref<number | null>(null);
const creatingMatchId = ref<number | null>(null);
let fetchEpoch = 0;

const { photoUrls, loadPhoto, revokeAll } = useAuthPhotoCache({
  getToken: () => getStoredToken() || null,
});

async function loadCandidateAvatars(list: RecommendationCandidate[], epoch: number) {
  const targets = list.filter((c) => Boolean(c.coverPhotoId));
  await Promise.all(
    targets.map(async (cand) => {
      const pid = cand.coverPhotoId;
      if (!pid || photoUrls[pid]) return;
      const blobUrl = await loadPhoto(pid, 'thumb');
      if (epoch !== fetchEpoch) return;
      if (!blobUrl && cand.guestPublicVisible) {
        photoUrls[pid] = `/api/client/media/${encodeURIComponent(pid)}?type=thumb`;
      }
    })
  );
}

async function fetchRecommendations(force = false) {
  const submissionId = props.submission.id;
  if (!force && loadedForId.value === submissionId && !errorMsg.value) return;
  const myEpoch = ++fetchEpoch;
  loading.value = true;
  errorMsg.value = '';
  confirmingId.value = null;

  try {
    const res = await apiGet<{ items: RecommendationCandidate[] }>(
      `/api/${props.mode}/submissions/${submissionId}/recommendations`
    );
    if (myEpoch !== fetchEpoch) return;
    candidates.value = Array.isArray(res.items) ? res.items : [];
    loadedForId.value = submissionId;
    void loadCandidateAvatars(candidates.value, myEpoch);
  } catch (err) {
    if (myEpoch !== fetchEpoch) return;
    errorMsg.value =
      err instanceof ApiError ? err.message : '加载智能找对象推荐失败，请重试';
  } finally {
    if (myEpoch === fetchEpoch) {
      loading.value = false;
    }
  }
}

watch(
  () => props.submission.id,
  () => {
    fetchEpoch += 1;
    revokeAll();
    candidates.value = [];
    loadedForId.value = null;
    errorMsg.value = '';
    confirmingId.value = null;
    if (props.active) {
      void fetchRecommendations(true);
    }
  }
);

watch(
  () => props.active,
  (isActive) => {
    if (isActive) {
      void fetchRecommendations(false);
    }
  },
  { immediate: true }
);

async function handleCreateMatch(cand: RecommendationCandidate) {
  if (creatingMatchId.value !== null) return;
  creatingMatchId.value = cand.id;
  try {
    await apiPost(`/api/${props.mode}/match-requests`, {
      fromSubmissionId: props.submission.id,
      toSubmissionId: cand.id,
      status: 'contacted',
      note: '红娘通过智能找对象推荐发起牵线',
    });
    confirmingId.value = null;
    candidates.value = candidates.value.map((item) =>
      item.id === cand.id
        ? {
            ...item,
            hasPriorMatchDirection: true,
            priorDirectionLabel: '已发起牵线',
          }
        : item
    );
    void authStore.refreshPendingMatchRequests(props.mode);
    emit(
      'toast',
      `已为「${props.submission.fullName}」与「${cand.fullName}」创建牵线进度单！`,
      'success'
    );
  } catch (err) {
    emit(
      'toast',
      err instanceof ApiError ? err.message : '发起牵线失败，请稍后重试',
      'error'
    );
  } finally {
    creatingMatchId.value = null;
  }
}

onBeforeUnmount(() => {
  fetchEpoch += 1;
});
</script>

<template>
  <div class="space-y-3.5">
    <div class="bg-white rounded-2xl border border-rose-100 p-4 flex items-center justify-between gap-3">
      <div>
        <h4 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Sparkles class="w-4 h-4 text-rose-500" />
          为「{{ submission.fullName }}」智能推荐高契合异性嘉宾
        </h4>
        <p class="text-[11px] text-slate-500 mt-0.5">
          {{
            mode === 'admin'
              ? '全库综合年龄、城市、学历、身高与灵魂画像打分，并自动预警历史意向防重复推荐'
              : '综合年龄、城市、学历、身高与灵魂画像打分，并自动提示历史意向防重复推荐'
          }}
        </p>
      </div>
      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 disabled:opacity-50 transition shrink-0 cursor-pointer"
        @click="fetchRecommendations(true)"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="loading ? 'animate-spin text-rose-500' : ''" />
        刷新
      </button>
    </div>

    <div
      v-if="loading"
      class="bg-white rounded-2xl border border-slate-200/80 py-14 text-center space-y-2 text-slate-400"
    >
      <Loader2 class="w-6 h-6 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在匹配库内高契合度异性嘉宾...</p>
    </div>

    <div
      v-else-if="errorMsg"
      class="bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-2.5"
    >
      <p class="text-xs text-rose-600 font-medium">{{ errorMsg }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
        @click="fetchRecommendations(true)"
      >
        <RefreshCw class="w-3.5 h-3.5" /> 重试
      </button>
    </div>

    <div
      v-else-if="!candidates.length"
      class="bg-white rounded-2xl border border-slate-200/80 py-12 px-4 text-center space-y-2"
    >
      <Sparkles class="w-7 h-7 text-rose-300 mx-auto" />
      <p class="text-sm font-semibold text-slate-700">暂无匹配到合适的异性候选嘉宾</p>
      <p class="text-xs text-slate-400">
        请补充完善该嘉宾的年龄、城市、学历与择偶期望后刷新查看。
      </p>
    </div>

    <div v-else class="space-y-3">
      <article
        v-for="cand in candidates"
        :key="cand.id"
        class="bg-white rounded-2xl border p-4 space-y-3 transition"
        :class="
          cand.hasPriorMatchDirection
            ? 'border-amber-200/90 bg-amber-50/15'
            : 'border-slate-200/80 hover:border-rose-200'
        "
      >
        <div class="flex items-start gap-3">
          <div
            class="w-14 h-14 rounded-xl overflow-hidden border border-slate-200/80 shrink-0 bg-slate-100 flex items-center justify-center"
          >
            <img
              v-if="cand.coverPhotoId && photoUrls[cand.coverPhotoId]"
              :src="photoUrls[cand.coverPhotoId]"
              :alt="cand.fullName"
              class="w-full h-full object-cover"
            />
            <span
              v-else
              class="w-full h-full flex items-center justify-center text-base font-bold"
              :class="cand.gender === 'female' ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-700'"
            >
              {{ (cand.fullName || '嘉').slice(0, 1) }}
            </span>
          </div>

          <div class="min-w-0 flex-1 space-y-1.5">
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold">
                  {{ cand.guestCode }}
                </span>
                <span class="text-sm font-bold text-slate-900">{{ cand.fullName }}</span>
                <span class="text-xs text-slate-500">
                  {{ cand.gender === 'female' ? '女' : '男' }}
                </span>
              </div>
              <span
                class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-rose-600 to-amber-500 text-white text-xs font-bold tabular-nums shrink-0 shadow-2xs"
              >
                契合度 {{ cand.matchScore }}%
              </span>
            </div>

            <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
              <span v-if="cand.age" class="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{{ cand.age }}岁</span>
              <span v-if="cand.heightCm" class="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{{ cand.heightCm }}cm</span>
              <span v-if="cand.city" class="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{{ cand.city }}</span>
              <span v-if="cand.education" class="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{{ cand.education }}</span>
              <span v-if="cand.occupation" class="px-2 py-0.5 rounded-md bg-slate-100 font-medium">{{ cand.occupation }}</span>
            </div>

            <div v-if="cand.matchReasons?.length" class="flex flex-wrap gap-1.5">
              <span
                v-for="(reason, rIdx) in cand.matchReasons"
                :key="rIdx"
                class="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-100 text-[11px] font-medium"
              >
                {{ reason }}
              </span>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div class="flex items-center gap-2 flex-wrap text-[11px]">
                <span class="text-slate-500">
                  归属红娘：<strong class="text-slate-700">{{ cand.ownerMatchmakerName || '-' }}</strong>
                </span>
                <span
                  v-if="cand.hasPriorMatchDirection"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300/80 font-semibold"
                >
                  ⚠️ {{ cand.priorDirectionLabel || '已有历史意向记录' }}
                </span>
              </div>

              <div v-if="confirmingId === cand.id" class="flex items-center gap-1.5">
                <button
                  type="button"
                  :disabled="creatingMatchId === cand.id"
                  class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                  @click="confirmingId = null"
                >
                  取消
                </button>
                <button
                  type="button"
                  :disabled="creatingMatchId === cand.id"
                  class="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  @click="handleCreateMatch(cand)"
                >
                  <Loader2 v-if="creatingMatchId === cand.id" class="w-3 h-3 animate-spin" />
                  <span>{{ cand.hasPriorMatchDirection ? '仍要发起牵线' : '确认发起' }}</span>
                </button>
              </div>
              <button
                v-else
                type="button"
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-2xs transition cursor-pointer"
                @click="confirmingId = cand.id"
              >
                <HeartHandshake class="w-3.5 h-3.5" />
                发起牵线
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
