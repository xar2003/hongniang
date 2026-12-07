<script setup lang="ts">
import { reactive } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Loader2,
  AlertCircle,
  RefreshCw,
  HeartHandshake,
  ShieldCheck,
  Check,
  Copy,
  Info,
  Clock,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
} from 'lucide-vue-next';
import {
  MATCH_REQUEST_STATUS_LABELS,
  MATCH_REQUEST_ACTIVE_STEPS,
  type ClientMatchRequestItem,
  type MatchRequestStatus,
  type MatchRequestLogItem,
} from '@/types';
import { formatDateTime } from '@/api/client';

defineProps<{
  loading: boolean;
  error: string;
  items: ClientMatchRequestItem[];
}>();

const emit = defineEmits<{
  (e: 'retry'): void;
}>();

const STEP_SHORT_LABELS: Record<Exclude<MatchRequestStatus, 'closed'>, string> = {
  pending: '已提交',
  contacted: '已沟通',
  evaluating: '了解中',
  agreed: '有意向',
  meetup: '已约见',
  completed: '牵线成功',
};

const STATUS_BADGE_CLASSES: Record<MatchRequestStatus, string> = {
  pending: 'bg-[#fdf8ee] text-[#9a6b1f] border-[#e8cc92]',
  contacted: 'bg-sky-50 text-sky-700 border-sky-200',
  evaluating: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  agreed: 'bg-[#fef2f2] text-[#c41010] border-[#fecaca]',
  meetup: 'bg-gradient-to-r from-[#fdf8ee] to-[#fef2f2] text-[#c41010] border-[#e8cc92]',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  closed: 'bg-stone-100 text-stone-500 border-stone-200',
};

const failedMediaIds = reactive<Record<string, boolean>>({});
const copiedRequestWechatMap = reactive<Record<number, boolean>>({});
const collapsedTimelineMap = reactive<Record<number, boolean>>({});

function mediaUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?type=thumb`;
}

function markMediaFailed(photoId: string) {
  failedMediaIds[photoId] = true;
}

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyRequestWechat(reqId: number, wechat: string) {
  if (!wechat) return;
  if (await copyText(wechat)) {
    copiedRequestWechatMap[reqId] = true;
    setTimeout(() => {
      copiedRequestWechatMap[reqId] = false;
    }, 2200);
  }
}

function getStepShortLabel(step: MatchRequestStatus): string {
  return step === 'closed' ? '已结束' : STEP_SHORT_LABELS[step];
}

function getActiveStepIndex(status: MatchRequestStatus): number {
  const idx = MATCH_REQUEST_ACTIVE_STEPS.indexOf(status);
  return idx >= 0 ? idx : 0;
}

function isStepDone(reqStatus: MatchRequestStatus, stepIdx: number): boolean {
  const currentIdx = getActiveStepIndex(reqStatus);
  return reqStatus === 'completed' ? stepIdx <= currentIdx : stepIdx < currentIdx;
}

function isStepCurrent(reqStatus: MatchRequestStatus, stepIdx: number): boolean {
  if (reqStatus === 'completed' || reqStatus === 'closed') return false;
  return stepIdx === getActiveStepIndex(reqStatus);
}

function statusBadgeClass(status: MatchRequestStatus): string {
  return STATUS_BADGE_CLASSES[status] || STATUS_BADGE_CLASSES.pending;
}

function timelineDotClass(status: MatchRequestStatus, isLatest: boolean): string {
  if (!isLatest) return 'bg-stone-300 ring-2 ring-white';
  if (status === 'completed') return 'bg-emerald-600 ring-4 ring-emerald-100';
  if (status === 'closed') return 'bg-stone-500 ring-4 ring-stone-200/80';
  return 'bg-[#c41010] ring-4 ring-[#fee2e2]';
}

function toggleTimeline(reqId: number) {
  collapsedTimelineMap[reqId] = !collapsedTimelineMap[reqId];
}

function getOrderedProgressLogs(req: ClientMatchRequestItem): MatchRequestLogItem[] {
  const raw = Array.isArray(req.progressLogs) ? req.progressLogs : [];
  if (raw.length > 0) {
    return [...raw].sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
      return b.id - a.id;
    });
  }

  const fallback: MatchRequestLogItem[] = [];
  if (req.matchmakerReply) {
    fallback.push({
      id: -2,
      matchRequestId: req.id,
      status: req.status,
      note: req.matchmakerReply,
      operatorUserId: null,
      operatorName: req.handlerMatchmakerName || '专属红娘',
      createdAt: req.updatedAt || req.createdAt,
    });
  }
  fallback.push({
    id: -1,
    matchRequestId: req.id,
    status: 'pending',
    note: '牵线申请已提交至专属红娘，正在等待红娘安排联系。',
    operatorUserId: null,
    operatorName: req.handlerMatchmakerName || '系统通知',
    createdAt: req.createdAt,
  });
  return fallback;
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="loading" class="bg-white rounded-2xl border border-stone-200/70 p-10 text-center space-y-3 shadow-xs">
      <Loader2 class="w-7 h-7 animate-spin text-[#c41010] mx-auto" />
      <p class="text-sm text-stone-500">正在加载您的牵线进度...</p>
    </div>

    <div v-else-if="error" class="bg-white rounded-2xl border border-[#fecaca] p-8 text-center space-y-3 shadow-xs">
      <AlertCircle class="w-8 h-8 text-[#c41010] mx-auto" />
      <p class="text-sm text-stone-700">{{ error }}</p>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
        @click="emit('retry')"
      >
        <RefreshCw class="w-4 h-4" /> 重试
      </button>
    </div>

    <div
      v-else-if="items.length === 0"
      class="bg-white rounded-2xl border border-stone-200/70 p-10 text-center space-y-3 shadow-xs"
    >
      <HeartHandshake class="w-11 h-11 text-[#e8cc92] mx-auto" />
      <h3 class="text-base font-bold text-stone-900">暂无牵线申请记录</h3>
      <p class="text-sm text-stone-500 max-w-md mx-auto">
        在交友圈看到心仪的嘉宾，点击「请红娘牵线」即可由您的专属红娘一对一推进，并在此像查物流一样实时追踪每一步进展！
      </p>
      <RouterLink
        to="/"
        class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
      >
        去交友圈挑选心仪嘉宾
      </RouterLink>
    </div>

    <div v-else class="space-y-4">
      <article
        v-for="req in items"
        :key="req.id"
        class="bg-white rounded-2xl border border-stone-200/75 shadow-xs overflow-hidden"
      >
        <!-- Top Card Header: Target Guest + Status + Matchmaker Chip -->
        <div class="p-4 sm:p-5 space-y-3.5">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <!-- Mystery Frosted Champagne-Gold Avatar when Anonymous Locked -->
              <div
                v-if="req.isAnonymousLocked"
                class="w-14 h-14 rounded-full shrink-0 bg-gradient-to-br from-[#fdf8ee] via-[#f9edd4] to-[#fef2f2] border border-[#e8cc92] ring-2 ring-[#f0d7a3]/50 shadow-inner flex items-center justify-center relative"
                aria-label="匿名隐私保护中"
              >
                <Lock class="w-5 h-5 text-[#9a6b1f]" />
                <Sparkles class="w-3.5 h-3.5 text-[#c8923b] absolute top-1.5 right-1.5" />
              </div>
              <!-- Unlocked / Regular Real Photo Avatar -->
              <div
                v-else
                class="w-14 h-14 rounded-2xl overflow-hidden shrink-0 bg-stone-100 border border-stone-200/70"
              >
                <img
                  v-if="req.toCoverPhotoId && !failedMediaIds[req.toCoverPhotoId]"
                  :src="mediaUrl(req.toCoverPhotoId)"
                  :alt="req.toDisplayTitle"
                  class="w-full h-full object-cover object-top"
                  @error="markMediaFailed(req.toCoverPhotoId)"
                />
                <div
                  v-else
                  class="w-full h-full flex items-center justify-center font-bold text-base"
                  :class="req.toGender === 'female' ? 'bg-[#fef2f2] text-[#c41010]' : 'bg-stone-100 text-stone-700'"
                >
                  {{ req.toDisplayTitle.slice(0, 1) }}
                </div>
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <span class="font-bold text-stone-900 text-base">{{ req.toDisplayTitle }}</span>
                  <RouterLink
                    v-if="!req.isAnonymousLocked && req.toGuestCode"
                    :to="`/g/${encodeURIComponent(req.toGuestCode)}`"
                    class="font-mono text-xs px-2 py-0.5 rounded-md bg-[#fef2f2] hover:bg-[#fee2e2] text-[#c41010] border border-[#fecaca]/80 transition"
                  >
                    {{ req.toGuestCode }}
                  </RouterLink>
                  <span
                    v-if="req.isAnonymousLocked"
                    class="px-2 py-0.5 rounded-full border text-[11px] font-semibold"
                    :class="
                      req.direction === 'incoming'
                        ? 'bg-[#fef2f2] text-[#c41010] border-[#fecaca]'
                        : 'bg-[#fdf8ee] text-[#9a6b1f] border-[#e8cc92]'
                    "
                  >
                    {{ req.direction === 'incoming' ? '收到匿名帖牵线邀请' : '我发起的匿名牵线' }}
                  </span>
                  <span
                    v-if="req.direction === 'incoming'"
                    class="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 border border-stone-200/90 text-[11px] font-medium"
                  >
                    来自我的匿名留言
                  </span>
                  <span
                    v-if="req.isMutual"
                    class="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[10px] font-bold shadow-xs"
                  >
                    🔥 双向奔赴
                  </span>
                </div>
                <div class="text-xs text-stone-500 mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span v-if="!req.isAnonymousLocked && req.toAge">{{ req.toAge }}岁</span>
                  <span v-if="!req.isAnonymousLocked && req.toCity">{{ req.toCity }}</span>
                  <span>提交于 {{ formatDateTime(req.createdAt) }}</span>
                </div>
              </div>
            </div>

            <span
              class="shrink-0 px-3 py-1 rounded-full border text-xs font-semibold"
              :class="statusBadgeClass(req.status)"
            >
              {{ MATCH_REQUEST_STATUS_LABELS[req.status] }}
            </span>
          </div>

          <!-- Anonymous Privacy Lock / Unlocked Status Pill -->
          <div
            v-if="req.isAnonymousLocked"
            class="rounded-xl bg-gradient-to-r from-[#fdf8ee] via-[#fff8e8] to-[#fef2f2]/70 border border-[#e8cc92] px-3.5 py-2 text-xs font-semibold text-[#7a5215] leading-relaxed"
          >
            🔒 隐私保护中 · 红娘确认双方进入牵线流程后解锁真实档案
          </div>
          <div
            v-else-if="req.isAnonymousOrigin && req.identityUnlocked"
            class="rounded-xl bg-gradient-to-r from-emerald-50 via-[#fdf8ee]/75 to-emerald-50 border border-emerald-200/90 px-3.5 py-2 text-xs font-semibold text-emerald-800 leading-relaxed"
          >
            🔓 红娘已确认 · 双方公开档案已解锁
          </div>

          <!-- Exclusive Matchmaker Handler Contact Chip -->
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#fbf8f5] border border-stone-200/70 px-3.5 py-2.5 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <ShieldCheck class="w-4 h-4 text-[#c41010] shrink-0" />
              <span class="text-stone-500">经办专属红娘：</span>
              <span class="font-bold text-stone-900">{{ req.handlerMatchmakerName }}</span>
              <span
                v-if="req.handlerMatchmakerWechat"
                class="hidden sm:inline font-mono text-stone-500 bg-white px-2 py-0.5 rounded-md border border-stone-200/80 select-all"
              >
                {{ req.handlerMatchmakerWechat }}
              </span>
            </div>
            <button
              v-if="req.handlerMatchmakerWechat"
              type="button"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold transition active:scale-95"
              :class="
                copiedRequestWechatMap[req.id]
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-[#e8cc92] text-[#9a6b1f] hover:bg-[#fdf8ee] hover:text-[#c41010]'
              "
              @click="handleCopyRequestWechat(req.id, req.handlerMatchmakerWechat)"
            >
              <Check v-if="copiedRequestWechatMap[req.id]" class="w-3.5 h-3.5" />
              <Copy v-else class="w-3.5 h-3.5" />
              <span>{{ copiedRequestWechatMap[req.id] ? '已复制微信号' : '复制红娘微信' }}</span>
            </button>
          </div>

          <!-- Closed Graceful Banner -->
          <div
            v-if="req.status === 'closed'"
            class="rounded-2xl bg-stone-50 border border-stone-200/90 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm text-stone-600"
          >
            <div class="flex items-start gap-2.5">
              <Info class="w-4 h-4 text-stone-400 shrink-0 mt-0.5" />
              <span class="leading-relaxed">
                暂不合适 · 已结束，红娘将继续为您物色更合适人选
              </span>
            </div>
            <RouterLink
              to="/"
              class="shrink-0 text-xs font-semibold text-[#c41010] hover:underline whitespace-nowrap"
            >
              继续发现有缘人 →
            </RouterLink>
          </div>

          <!-- Visual 6-Step Horizontal Courier Progress Stepper -->
          <div
            v-else
            class="rounded-2xl bg-gradient-to-b from-[#fdf8ee]/70 to-[#fbf8f5] border border-[#e8cc92]/60 px-2.5 sm:px-4 py-4 space-y-3"
          >
            <div class="flex items-center justify-between gap-2 px-1 text-[11px] sm:text-xs">
              <span class="font-semibold text-[#9a6b1f]">
                当前阶段：<strong class="text-[#c41010]">{{ MATCH_REQUEST_STATUS_LABELS[req.status] }}</strong>
              </span>
              <span class="text-stone-400 font-mono">
                更新于 {{ formatDateTime(req.updatedAt || req.createdAt) }}
              </span>
            </div>

            <ol class="grid grid-cols-6 items-start">
              <li
                v-for="(step, stepIdx) in MATCH_REQUEST_ACTIVE_STEPS"
                :key="step"
                class="relative flex flex-col items-center text-center"
              >
                <span
                  v-if="stepIdx > 0"
                  aria-hidden="true"
                  class="absolute top-3 sm:top-3.5 left-0 w-1/2 h-[2px] transition-colors"
                  :class="stepIdx <= getActiveStepIndex(req.status) ? 'bg-[#c41010]' : 'bg-stone-200'"
                />
                <span
                  v-if="stepIdx < MATCH_REQUEST_ACTIVE_STEPS.length - 1"
                  aria-hidden="true"
                  class="absolute top-3 sm:top-3.5 right-0 w-1/2 h-[2px] transition-colors"
                  :class="stepIdx < getActiveStepIndex(req.status) ? 'bg-[#c41010]' : 'bg-stone-200'"
                />

                <div class="relative z-10 flex items-center justify-center">
                  <span
                    v-if="isStepCurrent(req.status, stepIdx)"
                    aria-hidden="true"
                    class="absolute inset-0 rounded-full bg-[#c41010]/30 animate-ping"
                  />
                  <span
                    v-if="isStepDone(req.status, stepIdx)"
                    class="relative w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#c41010] text-white flex items-center justify-center shadow-xs"
                  >
                    <Check class="w-3.5 h-3.5 stroke-[2.6]" />
                  </span>
                  <span
                    v-else-if="isStepCurrent(req.status, stepIdx)"
                    class="relative w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-[#c41010] text-white ring-4 ring-[#c41010]/20 flex items-center justify-center shadow-xs"
                  >
                    <span class="w-2 h-2 rounded-full bg-white" />
                  </span>
                  <span
                    v-else
                    class="relative w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-white border border-stone-200 text-stone-400 text-[10px] font-bold flex items-center justify-center"
                  >
                    {{ stepIdx + 1 }}
                  </span>
                </div>

                <span
                  class="mt-2 text-[10px] sm:text-xs leading-tight px-0.5 break-keep"
                  :class="
                    isStepCurrent(req.status, stepIdx)
                      ? 'font-bold text-[#c41010]'
                      : isStepDone(req.status, stepIdx)
                        ? 'font-semibold text-stone-800'
                        : 'font-medium text-stone-400'
                  "
                >
                  {{ getStepShortLabel(step) }}
                </span>
              </li>
            </ol>
          </div>

          <!-- Request Note -->
          <div
            v-if="req.note"
            class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 px-3.5 py-2.5 text-xs sm:text-sm text-stone-700"
          >
            <span class="text-stone-400 font-medium">
              {{ req.direction === 'incoming' ? '对方留言：' : '我的留言：' }}
            </span>
            <span>{{ req.note }}</span>
          </div>
        </div>

        <!-- Timestamped Progress Timeline -->
        <div class="border-t border-stone-100 bg-[#fbf8f5]/55 px-4 sm:px-5 py-3.5">
          <button
            type="button"
            class="w-full flex items-center justify-between gap-2 text-xs font-semibold text-stone-700 hover:text-[#c41010] transition"
            @click="toggleTimeline(req.id)"
          >
            <span class="inline-flex items-center gap-1.5">
              <Clock class="w-3.5 h-3.5 text-[#c8923b]" />
              <span>牵线进度明细（共 {{ getOrderedProgressLogs(req).length }} 条记录）</span>
            </span>
            <span class="inline-flex items-center gap-1 text-stone-400 font-medium">
              <span>{{ collapsedTimelineMap[req.id] ? '展开明细' : '收起' }}</span>
              <ChevronDown v-if="collapsedTimelineMap[req.id]" class="w-4 h-4" />
              <ChevronUp v-else class="w-4 h-4" />
            </span>
          </button>

          <ol v-show="!collapsedTimelineMap[req.id]" class="mt-3.5 space-y-0">
            <li
              v-for="(log, logIdx) in getOrderedProgressLogs(req)"
              :key="`${req.id}-log-${log.id}-${logIdx}`"
              class="relative pl-6 pb-4 last:pb-0"
            >
              <span
                v-if="logIdx < getOrderedProgressLogs(req).length - 1"
                aria-hidden="true"
                class="absolute left-[5px] top-3 bottom-0 w-[2px] bg-stone-200"
              />
              <span
                aria-hidden="true"
                class="absolute left-0 top-1.5 w-3 h-3 rounded-full"
                :class="timelineDotClass(log.status, logIdx === 0)"
              />

              <div
                class="rounded-xl border px-3.5 py-2.5 space-y-1.5"
                :class="
                  logIdx === 0
                    ? 'bg-white border-[#e8cc92]/80 shadow-2xs'
                    : 'bg-white/75 border-stone-200/70'
                "
              >
                <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span
                      class="px-2 py-0.5 rounded-full border text-[11px] font-semibold"
                      :class="statusBadgeClass(log.status)"
                    >
                      {{ MATCH_REQUEST_STATUS_LABELS[log.status] }}
                    </span>
                    <span v-if="log.operatorName" class="text-[11px] font-medium text-stone-500">
                      操作人：{{ log.operatorName }}
                    </span>
                  </div>
                  <time class="text-[11px] font-mono text-stone-400">
                    {{ formatDateTime(log.createdAt) }}
                  </time>
                </div>
                <p
                  class="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap"
                  :class="logIdx === 0 ? 'text-stone-800 font-medium' : 'text-stone-600'"
                >
                  {{ log.note || `进度已更新为「${MATCH_REQUEST_STATUS_LABELS[log.status]}」` }}
                </p>
              </div>
            </li>
          </ol>
        </div>
      </article>
    </div>
  </div>
</template>
