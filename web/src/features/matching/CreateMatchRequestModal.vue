<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  HeartHandshake,
  RefreshCw,
  ArrowRight,
  ArrowLeftRight,
  Loader2,
  AlertCircle,
  Plus,
  X,
  Zap,
  PartyPopper,
} from 'lucide-vue-next';
import {
  MATCH_REQUEST_STATUS_LABELS,
  MATCH_REQUEST_QUICK_REPLIES,
  type MatchRequestStatus,
  type StaffMatchRequestItem,
  type SubmissionItem,
  type PaginatedResponse,
} from '@/types';
import { apiGet, apiPost, ApiError } from '@/api/client';
import {
  ALL_STATUSES,
  STATUS_PILL_ACTIVE_CLASS,
  normalizeMatchRequestItem,
} from './matchRequestConstants';
import GuestPickerColumn from './GuestPickerColumn.vue';

const props = defineProps<{
  open: boolean;
  mode: 'matchmaker' | 'admin';
}>();

const emit = defineEmits<{
  close: [];
  created: [item: StaffMatchRequestItem | null];
}>();

const loadingGuests = ref(false);
const guestsError = ref('');
const selectableGuests = ref<SubmissionItem[]>([]);
const selectableGuestsTotal = ref(0);
const guestASearch = ref('');
const guestBSearch = ref('');
const createSubmitting = ref(false);
const createError = ref('');

const createForm = reactive<{
  fromSubmissionId: number | null;
  toSubmissionId: number | null;
  status: MatchRequestStatus;
  note: string;
  initialReply: string;
  autoCelebration: boolean;
  celebrationMessage: string;
  autoMarkPaired: boolean;
}>({
  fromSubmissionId: null,
  toSubmissionId: null,
  status: 'contacted',
  note: '',
  initialReply: '',
  autoCelebration: true,
  celebrationMessage: '',
  autoMarkPaired: true,
});

const selectedGuestA = computed<SubmissionItem | null>(() =>
  createForm.fromSubmissionId === null
    ? null
    : selectableGuests.value.find((g) => g.id === createForm.fromSubmissionId) ?? null
);

const selectedGuestB = computed<SubmissionItem | null>(() =>
  createForm.toSubmissionId === null
    ? null
    : selectableGuests.value.find((g) => g.id === createForm.toSubmissionId) ?? null
);

function filterGuestsByKeyword(keyword: string): SubmissionItem[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return selectableGuests.value;
  return selectableGuests.value.filter((g) => {
    const code = (g.guestCode || '').toLowerCase();
    const name = (g.fullName || '').toLowerCase();
    const city = (g.city || '').toLowerCase();
    const owner = (g.ownerMatchmakerName || '').toLowerCase();
    return code.includes(q) || name.includes(q) || city.includes(q) || owner.includes(q);
  });
}

const filteredGuestsA = computed(() => filterGuestsByKeyword(guestASearch.value));
const filteredGuestsB = computed(() => filterGuestsByKeyword(guestBSearch.value));
const quickReplies = computed(() => MATCH_REQUEST_QUICK_REPLIES[createForm.status] || []);

const canSubmitCreate = computed(
  () =>
    !createSubmitting.value &&
    createForm.fromSubmissionId !== null &&
    createForm.toSubmissionId !== null &&
    createForm.fromSubmissionId !== createForm.toSubmissionId
);

async function loadSelectableGuests() {
  loadingGuests.value = true;
  guestsError.value = '';
  try {
    const res = await apiGet<PaginatedResponse<SubmissionItem>>(
      `/api/${props.mode}/submissions`,
      { page: 1, pageSize: 100 }
    );
    selectableGuests.value = Array.isArray(res.items) ? res.items : [];
    selectableGuestsTotal.value = res.total ?? selectableGuests.value.length;
  } catch (err) {
    guestsError.value =
      err instanceof ApiError ? err.message : '加载可选嘉宾列表失败，请重试';
  } finally {
    loadingGuests.value = false;
  }
}

function resetCreateForm() {
  createForm.fromSubmissionId = null;
  createForm.toSubmissionId = null;
  createForm.status = 'contacted';
  createForm.note = '';
  createForm.initialReply = '';
  createForm.autoCelebration = true;
  createForm.celebrationMessage = '';
  createForm.autoMarkPaired = true;
  guestASearch.value = '';
  guestBSearch.value = '';
  createError.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetCreateForm();
      void loadSelectableGuests();
    }
  }
);

function closeModal() {
  if (createSubmitting.value) return;
  emit('close');
}

function selectGuest(side: 'A' | 'B', guestId: number) {
  if (side === 'A') {
    if (guestId === createForm.toSubmissionId) {
      createError.value = '一方嘉宾与另一方嘉宾不能为同一人';
      return;
    }
    createForm.fromSubmissionId = createForm.fromSubmissionId === guestId ? null : guestId;
  } else {
    if (guestId === createForm.fromSubmissionId) {
      createError.value = '另一方嘉宾与一方嘉宾不能为同一人';
      return;
    }
    createForm.toSubmissionId = createForm.toSubmissionId === guestId ? null : guestId;
  }
  createError.value = '';
}

function swapSelectedGuests() {
  const prevA = createForm.fromSubmissionId;
  createForm.fromSubmissionId = createForm.toSubmissionId;
  createForm.toSubmissionId = prevA;
  createError.value = '';
}

function applyCreateQuickReply(template: string) {
  createForm.initialReply = template;
  createError.value = '';
}

async function handleCreateSubmit() {
  if (createSubmitting.value) return;
  createError.value = '';

  if (createForm.fromSubmissionId === null) {
    createError.value = '请选择「一方嘉宾（发起/主跟进方）」';
    return;
  }
  if (createForm.toSubmissionId === null) {
    createError.value = '请选择「另一方嘉宾（意向对象）」';
    return;
  }
  if (createForm.fromSubmissionId === createForm.toSubmissionId) {
    createError.value = '不能选择同一位嘉宾进行牵线，请重新选择';
    return;
  }

  createSubmitting.value = true;
  try {
    const createPayload: {
      fromSubmissionId: number;
      toSubmissionId: number;
      status: MatchRequestStatus;
      note: string;
      initialReply: string;
      autoCelebration?: boolean;
      celebrationMessage?: string;
      autoMarkPaired?: boolean;
    } = {
      fromSubmissionId: createForm.fromSubmissionId,
      toSubmissionId: createForm.toSubmissionId,
      status: createForm.status,
      note: createForm.note.trim(),
      initialReply: createForm.initialReply.trim(),
    };
    if (createForm.status === 'completed') {
      createPayload.autoCelebration = createForm.autoCelebration;
      createPayload.autoMarkPaired = createForm.autoMarkPaired;
      if (createForm.autoCelebration && createForm.celebrationMessage.trim()) {
        createPayload.celebrationMessage = createForm.celebrationMessage.trim();
      }
    }

    const res = await apiPost<{ ok?: boolean; item?: StaffMatchRequestItem }>(
      `/api/${props.mode}/match-requests`,
      createPayload
    );

    const created = res?.item ? normalizeMatchRequestItem(res.item) : null;
    emit('created', created);
  } catch (err) {
    createError.value =
      err instanceof ApiError ? err.message : '新建牵线进度单失败，请稍后重试';
  } finally {
    createSubmitting.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open && !createSubmitting.value) {
    emit('close');
  }
}

onMounted(() => window.addEventListener('keydown', handleKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5"
      @click.self="closeModal"
    >
      <div
        class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200/80 w-full sm:max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div
          class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-rose-50/70 to-white"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <HeartHandshake class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <h3 class="text-base font-bold text-slate-900">新建牵线进度单</h3>
              <p class="text-xs text-slate-500 truncate">
                红娘主动发起线下/微信牵线记录，进度实时同步到嘉宾「我的交友主页」
              </p>
            </div>
          </div>
          <button
            type="button"
            :disabled="createSubmitting"
            class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="关闭弹窗"
            @click="closeModal"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <div class="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          <!-- Selected Pair Summary Banner -->
          <div
            class="rounded-xl bg-rose-50/55 border border-rose-200/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="font-semibold text-slate-500">已选配对：</span>
              <span
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold"
                :class="
                  selectedGuestA
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-dashed border-slate-300 text-slate-400'
                "
              >
                <template v-if="selectedGuestA">
                  <span class="font-mono text-[11px] opacity-85">{{ selectedGuestA.guestCode }}</span>
                  <span>{{ selectedGuestA.fullName }}</span>
                </template>
                <template v-else>待选一方嘉宾</template>
              </span>

              <ArrowRight class="w-3.5 h-3.5 text-rose-500 shrink-0" />

              <span
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold"
                :class="
                  selectedGuestB
                    ? 'bg-rose-600 border-rose-600 text-white'
                    : 'bg-white border-dashed border-rose-300 text-rose-400'
                "
              >
                <template v-if="selectedGuestB">
                  <span class="font-mono text-[11px] opacity-90">{{ selectedGuestB.guestCode }}</span>
                  <span>{{ selectedGuestB.fullName }}</span>
                </template>
                <template v-else>待选另一方嘉宾</template>
              </span>
            </div>

            <button
              v-if="selectedGuestA || selectedGuestB"
              type="button"
              class="inline-flex items-center gap-1 self-start sm:self-auto px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-xs font-medium text-rose-700 hover:bg-rose-50 transition cursor-pointer shrink-0"
              @click="swapSelectedGuests"
            >
              <ArrowLeftRight class="w-3.5 h-3.5" />
              互换双方
            </button>
          </div>

          <div
            v-if="loadingGuests"
            class="py-10 text-center text-slate-400 space-y-2 rounded-xl border border-slate-100 bg-slate-50/50"
          >
            <Loader2 class="w-6 h-6 animate-spin mx-auto text-rose-500" />
            <p class="text-xs">正在加载可选嘉宾档案...</p>
          </div>

          <div
            v-else-if="guestsError"
            class="rounded-xl bg-rose-50 border border-rose-200 p-4 text-center space-y-2"
          >
            <p class="text-xs text-rose-600 font-medium">{{ guestsError }}</p>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition cursor-pointer"
              @click="loadSelectableGuests"
            >
              <RefreshCw class="w-3.5 h-3.5" />
              重新加载嘉宾
            </button>
          </div>

          <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <GuestPickerColumn
              v-model:search="guestASearch"
              side="A"
              :mode="mode"
              :guests="filteredGuestsA"
              :selected-id="createForm.fromSubmissionId"
              :other-selected-id="createForm.toSubmissionId"
              @select="selectGuest('A', $event)"
            />
            <GuestPickerColumn
              v-model:search="guestBSearch"
              side="B"
              :mode="mode"
              :guests="filteredGuestsB"
              :selected-id="createForm.toSubmissionId"
              :other-selected-id="createForm.fromSubmissionId"
              @select="selectGuest('B', $event)"
            />
          </div>

          <p
            v-if="selectableGuestsTotal > selectableGuests.length"
            class="text-[11px] text-slate-400 -mt-2"
          >
            当前已载入最新 {{ selectableGuests.length }} 位嘉宾（总库 {{ selectableGuestsTotal }} 位）。
          </p>

          <!-- Initial Stage Selector -->
          <div class="space-y-2">
            <label class="block text-xs font-bold text-slate-800">初始牵线阶段</label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="st in ALL_STATUSES"
                :key="st"
                type="button"
                class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer min-h-[34px]"
                :class="
                  createForm.status === st
                    ? STATUS_PILL_ACTIVE_CLASS[st]
                    : 'bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
                "
                @click="createForm.status = st"
              >
                {{ MATCH_REQUEST_STATUS_LABELS[st] }}
              </button>
            </div>
          </div>

          <!-- Background Note -->
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-bold text-slate-800">牵线背景说明（选填）</label>
              <span class="text-[11px] text-slate-400 tabular-nums">{{ createForm.note.length }} / 400</span>
            </div>
            <textarea
              v-model="createForm.note"
              rows="2"
              maxlength="400"
              placeholder="例如：红娘人工精选推荐，两位均在同城且三观、学历、婚恋节奏匹配度较高..."
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
            />
          </div>

          <!-- Initial Reply with Quick-Reply Chips -->
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-bold text-slate-800">首条进度说明（同步展示给客户）</label>
              <span class="text-[11px] text-slate-400 tabular-nums">{{ createForm.initialReply.length }} / 400</span>
            </div>

            <div v-if="quickReplies.length" class="space-y-1.5">
              <div class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <Zap class="w-3.5 h-3.5 text-amber-500" />
                <span>快捷进度话术（点击填入）：</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="(tpl, idx) in quickReplies"
                  :key="idx"
                  type="button"
                  class="text-left px-3 py-1.5 rounded-xl text-xs border transition leading-snug cursor-pointer"
                  :class="
                    createForm.initialReply.trim() === tpl
                      ? 'bg-rose-50 border-rose-300 text-rose-800 font-medium'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300 hover:bg-rose-50/40'
                  "
                  @click="applyCreateQuickReply(tpl)"
                >
                  {{ tpl }}
                </button>
              </div>
            </div>

            <textarea
              v-model="createForm.initialReply"
              rows="2"
              maxlength="400"
              placeholder="例如：已与您完成初步沟通，红娘正在整理脱敏档案准备联系对方..."
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
            />
          </div>

          <!-- Auto Celebration & Auto Mark Paired -->
          <div
            v-if="createForm.status === 'completed'"
            class="rounded-xl bg-gradient-to-r from-amber-50 via-yellow-50/70 to-rose-50/60 border border-amber-200/85 p-3.5 space-y-2.5"
          >
            <label class="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                v-model="createForm.autoCelebration"
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-400 cursor-pointer"
              />
              <span class="min-w-0">
                <span class="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <PartyPopper class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  同步生成脱敏「牵手喜报」展示到交友圈
                </span>
                <span class="block text-[11px] text-amber-700/90 mt-0.5">
                  自动生成脱敏牵手喜报并推送到交友圈喜报栏，严禁包含真实手机号与全名。
                </span>
              </span>
            </label>

            <div v-if="createForm.autoCelebration" class="space-y-1 pl-6">
              <div class="flex items-center justify-between gap-2">
                <label class="text-[11px] font-semibold text-amber-900">自定义脱敏喜报文案（选填）</label>
                <span class="text-[10px] text-amber-700/80 tabular-nums">
                  {{ createForm.celebrationMessage.length }} / 160
                </span>
              </div>
              <input
                v-model="createForm.celebrationMessage"
                type="text"
                maxlength="160"
                placeholder="自定义脱敏喜报文案（留空则自动生成，严禁填真实手机号/全名）"
                class="w-full rounded-xl border border-amber-200 bg-white/95 px-3 py-2 text-xs text-slate-800 placeholder:text-amber-700/50 focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
              />
            </div>

            <label class="flex items-start gap-2.5 pt-2 border-t border-amber-200/70 cursor-pointer select-none">
              <input
                v-model="createForm.autoMarkPaired"
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-pink-300 text-pink-600 focus:ring-pink-400 cursor-pointer"
              />
              <span class="min-w-0">
                <span class="block text-xs font-bold text-pink-800">
                  自动将双方嘉宾标记为「💕 已脱单」并立即撤出交友圈大厅
                </span>
                <span class="block text-[11px] text-amber-800/80 mt-0.5">
                  保护已牵手嘉宾隐私，自动取消大厅公开展示与精选置顶
                </span>
              </span>
            </label>
          </div>

          <div
            v-if="createError"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2 font-medium"
          >
            <AlertCircle class="w-4 h-4 shrink-0 text-rose-600" />
            <span>{{ createError }}</span>
          </div>
        </div>

        <div
          class="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0 pb-safe"
        >
          <button
            type="button"
            :disabled="createSubmitting"
            class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-600 transition cursor-pointer min-h-[44px]"
            @click="closeModal"
          >
            取消
          </button>
          <button
            type="button"
            :disabled="!canSubmitCreate"
            class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-2xs transition cursor-pointer min-h-[44px]"
            @click="handleCreateSubmit"
          >
            <Loader2 v-if="createSubmitting" class="w-4 h-4 animate-spin" />
            <Plus v-else class="w-4 h-4" />
            {{ createSubmitting ? '创建中...' : '确认新建牵线进度单' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
