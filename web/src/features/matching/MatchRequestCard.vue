<script setup lang="ts">
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue';
import {
  ArrowRight,
  Flame,
  MessageSquareQuote,
  UserCheck,
  Clock,
  Save,
  Loader2,
  Check,
  AlertCircle,
  Phone,
  Sparkles,
  ChevronDown,
  ChevronUp,
  XCircle,
  Zap,
  Trash2,
  Lock,
  Unlock,
} from 'lucide-vue-next';
import {
  MATCH_REQUEST_STATUS_LABELS,
  MATCH_REQUEST_ACTIVE_STEPS,
  MATCH_REQUEST_QUICK_REPLIES,
  type MatchRequestStatus,
  type StaffMatchRequestItem,
} from '@/types';
import { apiPatch, ApiError, formatDateTime } from '@/api/client';
import {
  ALL_STATUSES,
  STEP_SHORT_LABELS,
  STATUS_BADGE_CLASS,
  STATUS_PILL_ACTIVE_CLASS,
  normalizeMatchRequestItem,
} from './matchRequestConstants';
import MatchRequestProgressTimeline from './MatchRequestProgressTimeline.vue';
import MatchRequestCompletedBox from './MatchRequestCompletedBox.vue';

const props = defineProps<{
  item: StaffMatchRequestItem;
  mode: 'matchmaker' | 'admin';
  expanded: boolean;
}>();

const emit = defineEmits<{
  toggleExpand: [];
  updated: [payload: { item: StaffMatchRequestItem; prevStatus: MatchRequestStatus }];
  requestDelete: [item: StaffMatchRequestItem];
}>();

const AUTO_UNLOCK_STATUSES = new Set<MatchRequestStatus>(['agreed', 'meetup', 'completed']);

function shouldDefaultUnlock(status: MatchRequestStatus): boolean {
  return AUTO_UNLOCK_STATUSES.has(status);
}

const draft = reactive<{
  status: MatchRequestStatus;
  replyInput: string;
  autoCelebration: boolean;
  celebrationMessage: string;
  autoMarkPaired: boolean;
  unlockIdentity: boolean;
}>({
  status: props.item.status,
  replyInput: '',
  autoCelebration: true,
  celebrationMessage: '',
  autoMarkPaired: true,
  unlockIdentity:
    Boolean(props.item.isAnonymousOrigin) &&
    !props.item.identityUnlocked &&
    shouldDefaultUnlock(props.item.status),
});

const saving = ref(false);
const savedNotice = ref(false);
const itemError = ref('');
let savedTimer: ReturnType<typeof setTimeout> | null = null;

const unlockDisabledByStatus = computed(
  () => draft.status === 'pending' || draft.status === 'closed'
);

const canUnlockIdentity = computed(
  () =>
    Boolean(props.item.isAnonymousOrigin) &&
    !props.item.identityUnlocked &&
    !unlockDisabledByStatus.value
);

watch(
  () => [props.item.id, props.item.status, props.item.identityUnlocked] as const,
  ([, nextStatus, nextUnlocked]) => {
    draft.status = nextStatus;
    draft.replyInput = '';
    draft.autoCelebration = true;
    draft.celebrationMessage = '';
    draft.autoMarkPaired = true;
    draft.unlockIdentity =
      Boolean(props.item.isAnonymousOrigin) &&
      !nextUnlocked &&
      shouldDefaultUnlock(nextStatus);
    itemError.value = '';
  }
);

watch(
  () => draft.status,
  (nextStatus) => {
    if (!props.item.isAnonymousOrigin || props.item.identityUnlocked) {
      draft.unlockIdentity = false;
      return;
    }
    draft.unlockIdentity = shouldDefaultUnlock(nextStatus);
  }
);

const canSave = computed(() => {
  return (
    draft.status !== props.item.status ||
    draft.replyInput.trim().length > 0 ||
    (canUnlockIdentity.value && draft.unlockIdentity) ||
    (draft.status === 'completed' &&
      draft.autoCelebration &&
      draft.celebrationMessage.trim().length > 0)
  );
});

const quickReplies = computed(() => MATCH_REQUEST_QUICK_REPLIES[draft.status] || []);

const activeStepIndex = computed(() => MATCH_REQUEST_ACTIVE_STEPS.indexOf(props.item.status));

const lastActiveStageBeforeClosed = computed<MatchRequestStatus | null>(() => {
  const logs = Array.isArray(props.item.progressLogs) ? props.item.progressLogs : [];
  const sorted = [...logs].sort((a, b) => {
    const diff = String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    return diff !== 0 ? diff : b.id - a.id;
  });
  for (const log of sorted) {
    if (log.status !== 'closed') return log.status;
  }
  return null;
});

function selectDraftStage(status: MatchRequestStatus) {
  draft.status = status;
  itemError.value = '';
}

function applyQuickReply(template: string) {
  draft.replyInput = template;
  itemError.value = '';
}

async function handleSave() {
  if (saving.value) return;
  const replyText = draft.replyInput.trim();
  const celebrationText = draft.celebrationMessage.trim();

  if (!canSave.value) {
    itemError.value = '请先切换进度阶段或填写本次进度说明';
    return;
  }

  saving.value = true;
  itemError.value = '';
  savedNotice.value = false;

  try {
    const payload: {
      status: MatchRequestStatus;
      matchmakerReply?: string;
      autoCelebration?: boolean;
      celebrationMessage?: string;
      autoMarkPaired?: boolean;
      unlockIdentity?: boolean;
    } = {
      status: draft.status,
    };
    if (replyText) payload.matchmakerReply = replyText;
    if (canUnlockIdentity.value && draft.unlockIdentity) {
      payload.unlockIdentity = true;
    }
    if (draft.status === 'completed') {
      payload.autoCelebration = draft.autoCelebration;
      payload.autoMarkPaired = draft.autoMarkPaired;
      if (draft.autoCelebration && celebrationText) {
        payload.celebrationMessage = celebrationText;
      }
    }

    const res = await apiPatch<{ ok: true; item?: StaffMatchRequestItem }>(
      `/api/${props.mode}/match-requests/${props.item.id}`,
      payload
    );

    const prevStatus = props.item.status;
    const updatedItem: StaffMatchRequestItem = res.item
      ? normalizeMatchRequestItem({ ...props.item, ...res.item })
      : normalizeMatchRequestItem({
          ...props.item,
          status: draft.status,
          matchmakerReply: replyText || props.item.matchmakerReply,
          identityUnlocked: payload.unlockIdentity ? true : props.item.identityUnlocked,
          updatedAt: new Date().toISOString(),
        });

    draft.status = updatedItem.status;
    draft.replyInput = '';
    draft.autoCelebration = true;
    draft.celebrationMessage = '';
    draft.autoMarkPaired = true;
    draft.unlockIdentity = false;

    savedNotice.value = true;
    emit('updated', { item: updatedItem, prevStatus });

    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = setTimeout(() => {
      savedNotice.value = false;
    }, 2600);
  } catch (err) {
    itemError.value =
      err instanceof ApiError ? err.message : '更新牵线进度失败，请重试';
  } finally {
    saving.value = false;
  }
}

function handleEditorKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !saving.value && canSave.value) {
    e.preventDefault();
    void handleSave();
  }
}

onBeforeUnmount(() => {
  if (savedTimer) clearTimeout(savedTimer);
});
</script>

<template>
  <article
    class="bg-white rounded-2xl border shadow-2xs overflow-hidden transition"
    :class="
      item.isMutual
        ? 'border-rose-300 ring-1 ring-amber-300/60'
        : 'border-slate-200/80'
    "
  >
    <!-- Mutual Top Accent Bar -->
    <div
      v-if="item.isMutual && expanded"
      class="bg-gradient-to-r from-amber-500 via-rose-500 to-pink-500 px-4 py-1.5 text-white text-xs font-semibold flex items-center justify-between gap-2"
    >
      <span class="inline-flex items-center gap-1.5">
        <Flame class="w-3.5 h-3.5 fill-amber-200 text-amber-100" />
        🔥 双向奔赴 · 双方已在交友圈互相心动，极高牵线成功率！
      </span>
      <span class="text-[11px] text-white/90 hidden sm:inline">建议优先联系安排</span>
    </div>
    <div
      v-else-if="item.isMutual"
      class="h-1 bg-gradient-to-r from-amber-400 via-rose-500 to-pink-500"
    />

    <!-- Compact Scannable Header Row -->
    <div
      class="px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 cursor-pointer select-none transition"
      :class="
        expanded
          ? 'bg-slate-50/70 border-b border-slate-100'
          : 'hover:bg-rose-50/25'
      "
      @click="emit('toggleExpand')"
    >
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <span class="text-xs font-mono text-slate-400 shrink-0">#{{ item.id }}</span>
        <span
          class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ring-1 ring-inset shrink-0"
          :class="STATUS_BADGE_CLASS[item.status]"
        >
          {{ MATCH_REQUEST_STATUS_LABELS[item.status] || item.status }}
        </span>

        <div class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900 flex-wrap min-w-0">
          <span class="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-semibold">
            {{ item.fromGuestCode }}
          </span>
          <span class="truncate">{{ item.fromFullName }}</span>
          <ArrowRight class="w-3.5 h-3.5 text-rose-500 shrink-0" />
          <span class="px-1.5 py-0.5 rounded bg-rose-600 text-white font-mono text-[11px] font-semibold">
            {{ item.toGuestCode }}
          </span>
          <span class="truncate">{{ item.toFullName }}</span>
        </div>

        <span
          v-if="item.isMutual"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-50 to-rose-50 text-rose-700 ring-1 ring-inset ring-rose-300 text-[11px] font-bold shrink-0"
        >
          🔥 双向奔赴
        </span>
        <span
          v-if="item.isAnonymousOrigin"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[11px] font-semibold shrink-0"
        >
          🎭 匿名帖 #{{ item.sourceBoardPostId ?? '-' }}（原化名：{{ item.sourceAnonymousAlias || '匿名' }}）
        </span>
        <span
          v-if="item.isAnonymousOrigin"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset shrink-0"
          :class="
            item.identityUnlocked
              ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/25'
              : 'bg-amber-50 text-amber-800 ring-amber-600/25'
          "
        >
          {{ item.identityUnlocked ? '🔓 双方公开档案已解锁' : '🔒 双方身份未解锁（客户端仅见化名）' }}
        </span>
      </div>

      <div class="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
            <UserCheck class="w-3 h-3 text-rose-500" />
            {{ item.handlerMatchmakerName || '-' }}
          </span>
          <span class="inline-flex items-center gap-1 text-[11px] text-slate-400 tabular-nums">
            <Clock class="w-3 h-3" />
            {{ formatDateTime(item.updatedAt || item.createdAt) }}
          </span>
        </div>

        <div class="flex items-center gap-1.5" @click.stop>
          <button
            type="button"
            class="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:border-rose-300 hover:text-rose-700 text-xs font-semibold text-slate-600 transition cursor-pointer min-h-[36px]"
            @click="emit('toggleExpand')"
          >
            <span>{{ expanded ? '收起' : '展开处理' }}</span>
            <ChevronUp v-if="expanded" class="w-3.5 h-3.5" />
            <ChevronDown v-else class="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            class="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-200/80 bg-white hover:bg-red-50 text-red-600 text-xs font-semibold transition cursor-pointer min-h-[36px] min-w-[36px]"
            title="删除该意向单（仅保留意向方向供查重）"
            @click="emit('requestDelete', item)"
          >
            <Trash2 class="w-3.5 h-3.5" />
            <span class="hidden sm:inline">删除</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Expanded Card Body -->
    <div v-if="expanded" class="p-4 sm:p-5 space-y-4">
      <!-- Visual Progress Mini-Stepper -->
      <div
        v-if="item.status !== 'closed'"
        class="rounded-xl bg-slate-50/75 border border-slate-100 px-3 py-3 sm:px-4"
      >
        <div class="grid grid-cols-6 gap-1">
          <div
            v-for="(step, idx) in MATCH_REQUEST_ACTIVE_STEPS"
            :key="step"
            class="relative flex flex-col items-center text-center min-w-0"
          >
            <div
              v-if="idx > 0"
              class="absolute top-2.5 right-1/2 w-full h-0.5 -z-0"
              :class="
                idx <= activeStepIndex
                  ? item.status === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-rose-500'
                  : 'bg-slate-200'
              "
            />
            <div
              class="relative z-10 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold transition"
              :class="
                idx < activeStepIndex
                  ? item.status === 'completed'
                    ? 'bg-emerald-500 text-white'
                    : 'bg-rose-500 text-white'
                  : idx === activeStepIndex
                    ? item.status === 'completed'
                      ? 'bg-emerald-600 text-white ring-4 ring-emerald-100'
                      : 'bg-rose-600 text-white ring-4 ring-rose-100'
                    : 'bg-white border-2 border-slate-200 text-slate-400'
              "
            >
              <Check
                v-if="idx < activeStepIndex || (idx === activeStepIndex && item.status === 'completed')"
                class="w-3 h-3 stroke-[2.75]"
              />
              <span v-else>{{ idx + 1 }}</span>
            </div>
            <span
              class="mt-1.5 text-[10px] sm:text-[11px] leading-tight truncate max-w-full px-0.5"
              :class="
                idx === activeStepIndex
                  ? item.status === 'completed'
                    ? 'font-bold text-emerald-700'
                    : 'font-bold text-rose-700'
                  : idx < activeStepIndex
                    ? 'font-medium text-slate-700'
                    : 'text-slate-400'
              "
            >
              {{ STEP_SHORT_LABELS[step] }}
            </span>
          </div>
        </div>
      </div>

      <!-- Closed Banner -->
      <div
        v-else
        class="rounded-xl bg-slate-100/85 border border-slate-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
      >
        <span class="inline-flex items-center gap-1.5 font-semibold text-slate-700">
          <XCircle class="w-4 h-4 text-slate-500 shrink-0" />
          牵线流程已结束（暂不合适/暂缓安排）
        </span>
        <span v-if="lastActiveStageBeforeClosed" class="text-[11px] text-slate-500">
          结束前阶段：{{ MATCH_REQUEST_STATUS_LABELS[lastActiveStageBeforeClosed] }}
        </span>
      </div>

      <!-- Pair Visual Row -->
      <div class="grid grid-cols-1 md:grid-cols-11 gap-3 items-stretch">
        <div class="md:col-span-5 rounded-xl bg-slate-50/90 border border-slate-200/80 p-3.5 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-slate-400">发起意向方</span>
            <span class="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-semibold">
              {{ item.fromGuestCode }}
            </span>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-sm font-bold text-slate-900">{{ item.fromFullName }}</span>
            <span
              class="px-1.5 py-0.5 rounded text-[11px] font-medium"
              :class="item.fromGender === 'female' ? 'bg-rose-50 text-rose-700' : 'bg-sky-50 text-sky-700'"
            >
              {{ item.fromGender === 'female' ? '女' : '男' }}
              <template v-if="item.fromAge"> · {{ item.fromAge }}岁</template>
            </span>
          </div>
          <div class="inline-flex items-center gap-1 text-xs font-mono text-slate-600">
            <Phone class="w-3 h-3 text-slate-400" />
            {{ item.fromPhoneMasked }}
          </div>
        </div>

        <div class="md:col-span-1 flex items-center justify-center">
          <div
            class="inline-flex md:flex-col items-center justify-center gap-1 px-3 py-1.5 md:px-1.5 md:py-2 rounded-full border text-[11px] font-bold"
            :class="
              item.isMutual
                ? 'bg-rose-50 border-rose-200 text-rose-600'
                : 'bg-slate-50 border-slate-200 text-slate-500'
            "
          >
            <Sparkles v-if="item.isMutual" class="w-3.5 h-3.5 text-amber-500" />
            <span class="whitespace-nowrap">想牵线</span>
            <ArrowRight class="w-3.5 h-3.5" />
          </div>
        </div>

        <div class="md:col-span-5 rounded-xl bg-rose-50/45 border border-rose-200/70 p-3.5 space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] font-semibold text-rose-500">心仪意向对象</span>
            <span class="px-2 py-0.5 rounded-md bg-rose-600 text-white font-mono text-[11px] font-semibold">
              {{ item.toGuestCode }}
            </span>
          </div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-sm font-bold text-slate-900">{{ item.toFullName }}</span>
            <span
              class="px-1.5 py-0.5 rounded text-[11px] font-medium"
              :class="item.toGender === 'female' ? 'bg-rose-100/80 text-rose-700' : 'bg-sky-100/80 text-sky-700'"
            >
              {{ item.toGender === 'female' ? '女' : '男' }}
              <template v-if="item.toAge"> · {{ item.toAge }}岁</template>
            </span>
          </div>
          <div class="text-xs text-slate-600">
            归属：<strong class="font-semibold text-slate-800">{{ item.toOwnerMatchmakerName || '-' }}</strong>
          </div>
        </div>
      </div>

      <!-- Client Note -->
      <div class="rounded-xl bg-amber-50/60 border border-amber-200/70 px-3.5 py-2.5 flex items-start gap-2 text-xs">
        <MessageSquareQuote class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div class="min-w-0">
          <span class="font-semibold text-amber-900">客户附言 / 牵线背景：</span>
          <span class="text-slate-700 whitespace-pre-wrap leading-relaxed">
            {{ item.note?.trim() || '（未填写附言，希望红娘协助联系对方牵线）' }}
          </span>
        </div>
      </div>

      <!-- Progress Editor -->
      <div class="rounded-xl bg-slate-50/85 border border-slate-200/80 p-3.5 sm:p-4 space-y-3.5">
        <div class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs font-semibold text-slate-700">一键切换牵线阶段</span>
            <span
              v-if="draft.status !== item.status"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600"
            >
              将从「{{ STEP_SHORT_LABELS[item.status] }}」推进至「{{ MATCH_REQUEST_STATUS_LABELS[draft.status] }}」
            </span>
            <span v-else class="text-[11px] text-slate-400">
              点击下方阶段标签可快速切换，客户主页将同步展示最新阶段
            </span>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-3 md:flex md:flex-wrap gap-1.5">
            <button
              v-for="st in ALL_STATUSES"
              :key="st"
              type="button"
              class="inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer min-h-[40px]"
              :class="
                draft.status === st
                  ? STATUS_PILL_ACTIVE_CLASS[st]
                  : 'bg-white border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
              "
              @click="selectDraftStage(st)"
            >
              <span
                v-if="item.status === st && draft.status !== st"
                class="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0"
                title="当前已保存阶段"
              />
              <span class="truncate">{{ MATCH_REQUEST_STATUS_LABELS[st] }}</span>
            </button>
          </div>
        </div>

        <div v-if="quickReplies.length" class="space-y-1.5">
          <div class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <Zap class="w-3.5 h-3.5 text-amber-500" />
            <span>快捷进度话术（点击填入，可继续编辑）：</span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="(tpl, tplIdx) in quickReplies"
              :key="tplIdx"
              type="button"
              class="text-left px-3 py-1.5 rounded-xl text-xs border transition leading-snug cursor-pointer"
              :class="
                draft.replyInput.trim() === tpl
                  ? 'bg-rose-50 border-rose-300 text-rose-800 font-medium'
                  : 'bg-white border-slate-200/90 text-slate-600 hover:border-rose-300 hover:bg-rose-50/40 hover:text-slate-900'
              "
              @click="applyQuickReply(tpl)"
            >
              {{ tpl }}
            </button>
          </div>
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-semibold text-slate-700">进度说明 / 给客户看的反馈</label>
            <span class="text-[11px] text-slate-400 tabular-nums">{{ draft.replyInput.length }} / 400</span>
          </div>
          <textarea
            v-model="draft.replyInput"
            rows="2"
            maxlength="400"
            placeholder="输入本次最新沟通反馈或进度说明，或点选上方快捷话术一键填入...（Ctrl+Enter 快捷保存）"
            class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
            @keydown="handleEditorKeydown"
          />
        </div>

        <!-- Anonymous Origin Identity Unlock Checkbox -->
        <div
          v-if="item.isAnonymousOrigin && !item.identityUnlocked"
          class="rounded-xl border px-3.5 py-3 space-y-1.5 transition"
          :class="
            unlockDisabledByStatus
              ? 'bg-slate-100/75 border-slate-200 text-slate-500'
              : draft.unlockIdentity
                ? 'bg-emerald-50/75 border-emerald-300/80 text-emerald-950'
                : 'bg-[#FDF8EE]/80 border-[#E7C67E] text-[#7A5114]'
          "
        >
          <label
            class="flex items-start gap-2.5 select-none"
            :class="unlockDisabledByStatus ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'"
          >
            <input
              v-model="draft.unlockIdentity"
              type="checkbox"
              :disabled="unlockDisabledByStatus"
              class="mt-0.5 h-4 w-4 rounded border-amber-400 text-emerald-600 focus:ring-emerald-400 disabled:cursor-not-allowed"
            />
            <span class="min-w-0">
              <span class="inline-flex items-center gap-1 text-xs font-bold">
                <Unlock v-if="!unlockDisabledByStatus && draft.unlockIdentity" class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <Lock v-else class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                🔓 确认双方同意进入牵线流程，向双方解锁真实公开档案
              </span>
              <span class="block text-[11px] opacity-85 mt-0.5 leading-relaxed">
                推进至「红娘已沟通」以上且确认双方同意后方可解锁，推荐在「双方有意向」阶段勾选解锁
              </span>
            </span>
          </label>
        </div>

        <!-- Auto Celebration & Auto Mark Paired when Completed -->
        <MatchRequestCompletedBox
          v-if="draft.status === 'completed'"
          :item="item"
          v-model:auto-celebration="draft.autoCelebration"
          v-model:celebration-message="draft.celebrationMessage"
          v-model:auto-mark-paired="draft.autoMarkPaired"
        />

        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
          <div class="text-xs">
            <span v-if="itemError" class="inline-flex items-center gap-1 text-rose-600 font-medium">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
              {{ itemError }}
            </span>
            <span v-else-if="savedNotice" class="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <Check class="w-3.5 h-3.5 shrink-0" />
              已追加进度记录并同步给客户
            </span>
            <span v-else class="text-slate-400">
              创建于 {{ formatDateTime(item.createdAt) }} · 最近更新 {{ formatDateTime(item.updatedAt) }}
            </span>
          </div>

          <button
            type="button"
            :disabled="saving || !canSave"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            :class="canSave ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs' : 'bg-slate-200 text-slate-500'"
            @click="handleSave"
          >
            <Loader2 v-if="saving" class="w-3.5 h-3.5 animate-spin" />
            <Save v-else class="w-3.5 h-3.5" />
            {{ saving ? '保存中...' : '追加进度并保存' }}
          </button>
        </div>
      </div>

      <!-- Timestamped Progress Timeline -->
      <MatchRequestProgressTimeline :item="item" />
    </div>
  </article>
</template>
