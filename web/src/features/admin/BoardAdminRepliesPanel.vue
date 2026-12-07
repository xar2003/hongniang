<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  MessageSquare, RefreshCw, Eye, EyeOff, Trash2, Ban, Send,
  MapPin, ShieldCheck, ExternalLink, Sparkles, Crown, Loader2,
} from 'lucide-vue-next';
import { apiGet, apiPost, apiPatch, apiDelete, ApiError, formatDateTime } from '@/api/client';
import type { BoardRepliesResponse, BoardReplyItem, BoardPostStatus } from '@/types';

export interface AdminBanAuthorPayload {
  submissionId: number;
  guestName: string;
  guestCode?: string;
  currentBannedUntil?: string;
  currentBanReason?: string;
}

const props = defineProps<{
  postId: number;
  replyLimit?: number;
}>();

const emit = defineEmits<{
  (e: 'ban-author', payload: AdminBanAuthorPayload): void;
  (e: 'changed', payload: { postId: number; replyCount: number; replyLimit: number }): void;
  (e: 'toast', message: string, tone?: 'success' | 'error'): void;
}>();

const items = ref<BoardReplyItem[]>([]);
const replyCount = ref(0);
const effectiveLimit = ref(props.replyLimit || 50);
const loading = ref(false);
const errorMsg = ref('');
const busyReplyId = ref<number | null>(null);
const confirmDeleteId = ref<number | null>(null);

const officialContent = ref('');
const submittingReply = ref(false);

function isBanActive(bannedUntil?: string): boolean {
  const until = (bannedUntil || '').trim();
  if (!until) return false;
  if (until === 'permanent') return true;
  const ms = new Date(until).getTime();
  return !Number.isNaN(ms) && ms > Date.now();
}

async function loadReplies() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<BoardRepliesResponse>(`/api/admin/board/${props.postId}/replies`);
    items.value = res.items || [];
    replyCount.value = Number(res.replyCount ?? items.value.length);
    effectiveLimit.value = Number(res.replyLimit ?? props.replyLimit ?? 50);
    emit('changed', {
      postId: props.postId,
      replyCount: replyCount.value,
      replyLimit: effectiveLimit.value,
    });
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载回复列表失败';
  } finally {
    loading.value = false;
  }
}

async function toggleReplyHide(reply: BoardReplyItem) {
  if (busyReplyId.value !== null) return;
  const nextStatus: BoardPostStatus = reply.status === 'hidden' ? 'published' : 'hidden';
  busyReplyId.value = reply.id;
  try {
    await apiPatch(`/api/admin/board/replies/${reply.id}`, { status: nextStatus });
    emit('toast', nextStatus === 'hidden' ? '已隐藏该条回复' : '已恢复该条回复展示');
    await loadReplies();
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '更新回复状态失败', 'error');
  } finally {
    busyReplyId.value = null;
  }
}

async function deleteReply(reply: BoardReplyItem) {
  if (busyReplyId.value !== null) return;
  busyReplyId.value = reply.id;
  try {
    await apiDelete(`/api/admin/board/replies/${reply.id}`);
    confirmDeleteId.value = null;
    emit('toast', '已删除该条回复');
    await loadReplies();
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '删除回复失败', 'error');
  } finally {
    busyReplyId.value = null;
  }
}

function openBanForReply(reply: BoardReplyItem) {
  if (!reply.submissionId) return;
  emit('ban-author', {
    submissionId: reply.submissionId,
    guestName: reply.authorFullName || reply.authorLabel,
    guestCode: reply.authorRealGuestCode || reply.authorGuestCode || undefined,
    currentBannedUntil: reply.authorBoardBannedUntil,
    currentBanReason: reply.authorBoardBanReason,
  });
}

async function submitOfficialReply() {
  const content = officialContent.value.trim();
  if (content.length < 2) {
    emit('toast', '官方回复内容至少需要 2 个字', 'error');
    return;
  }
  if (submittingReply.value) return;
  submittingReply.value = true;
  try {
    await apiPost(`/api/admin/board/${props.postId}/official-reply`, { content });
    officialContent.value = '';
    emit('toast', '官方回复已发布');
    await loadReplies();
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '发布官方回复失败', 'error');
  } finally {
    submittingReply.value = false;
  }
}

defineExpose({ refresh: loadReplies });

onMounted(() => {
  void loadReplies();
});
</script>

<template>
  <div class="mt-3 rounded-xl bg-[#FBF8F5] border border-slate-200/80 p-3.5 space-y-3">
    <!-- Panel Header -->
    <div class="flex items-center justify-between gap-2 text-xs">
      <div class="flex items-center gap-1.5 font-semibold text-slate-700">
        <MessageSquare class="w-3.5 h-3.5 text-[#C41010]" />
        <span>楼层回复审核</span>
        <span class="font-mono text-slate-500 font-normal">({{ replyCount }} / {{ effectiveLimit }})</span>
      </div>
      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition cursor-pointer"
        @click="loadReplies"
      >
        <RefreshCw class="w-3 h-3" :class="{ 'animate-spin': loading }" />
        刷新回复
      </button>
    </div>

    <div
      v-if="errorMsg"
      class="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 flex items-center justify-between gap-2"
    >
      <span>{{ errorMsg }}</span>
      <button type="button" class="underline font-semibold" @click="loadReplies">重试</button>
    </div>

    <!-- Reply List -->
    <div v-if="loading && !items.length" class="py-5 text-center text-xs text-slate-400">
      正在加载回复列表...
    </div>
    <div v-else-if="!items.length" class="py-4 text-center text-xs text-slate-400">
      暂无回复，可在下方直接以官方红娘身份进行答疑或互动
    </div>

    <div v-else class="space-y-2.5">
      <div
        v-for="reply in items"
        :key="reply.id"
        class="rounded-xl border px-3 py-2.5 space-y-2 text-xs transition"
        :class="
          reply.status === 'hidden'
            ? 'bg-slate-100/80 border-slate-200 opacity-80'
            : reply.isOfficial
              ? 'bg-[#FDF8EE]/70 border-[#F0D7A3]'
              : 'bg-white border-slate-200/80'
        "
      >
        <!-- Reply Header -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="font-semibold text-slate-900">{{ reply.authorLabel }}</span>
            <span
              v-if="reply.isOfficial"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#C41010] text-white text-[10px] font-semibold"
            >
              <Sparkles class="w-2.5 h-2.5" /> 官方
            </span>
            <span
              v-if="reply.isPostAuthor"
              class="inline-flex items-center px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20 text-[10px] font-semibold"
            >
              楼主
            </span>
            <span
              v-if="!reply.isOfficial && reply.isAnonymous"
              class="px-1.5 py-0.5 rounded-full bg-violet-50 text-violet-700 ring-1 ring-inset ring-violet-600/20 text-[10px]"
            >
              匿名
            </span>
            <span
              v-if="reply.authorIsVip"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[10px] font-semibold"
            >
              <Crown class="w-2.5 h-2.5" /> VIP
            </span>
            <span
              v-if="reply.status === 'hidden'"
              class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-medium"
            >
              已隐藏
            </span>
          </div>

          <div class="flex items-center gap-2.5 text-[11px] text-slate-500 tabular-nums shrink-0">
            <span class="inline-flex items-center gap-0.5">
              <MapPin class="w-3 h-3 text-slate-400" /> IP·{{ reply.ipRegion || '未知' }}
            </span>
            <span>{{ formatDateTime(reply.createdAt) }}</span>
          </div>
        </div>

        <!-- Real Identity Strip (non-official) -->
        <div
          v-if="!reply.isOfficial"
          class="rounded-lg bg-amber-50/70 border border-amber-200/70 px-2.5 py-1.5 flex items-center justify-between gap-2 flex-wrap text-[11px]"
        >
          <div class="flex items-center gap-1.5 text-amber-950 flex-wrap">
            <ShieldCheck class="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              实名溯源：<strong>{{ reply.authorFullName || '未关联实名' }}</strong>
              <code class="font-mono text-amber-800 ml-1">({{ reply.authorRealGuestCode || '-' }})</code>
            </span>
            <span
              v-if="isBanActive(reply.authorBoardBannedUntil)"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 ring-1 ring-inset ring-rose-600/25 text-[10px] font-semibold"
            >
              <Ban class="w-2.5 h-2.5" /> 已禁言
            </span>
          </div>
          <RouterLink
            v-if="reply.submissionId"
            :to="{ path: '/admin/submissions', query: { submissionId: String(reply.submissionId) } }"
            class="inline-flex items-center gap-0.5 font-semibold text-[#C41010] hover:underline shrink-0"
          >
            档案 <ExternalLink class="w-3 h-3" />
          </RouterLink>
        </div>

        <!-- Reply Content -->
        <p class="text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
          <span v-if="reply.replyToAlias" class="text-rose-700 font-medium mr-1">回复 @{{ reply.replyToAlias }}：</span>
          {{ reply.content }}
        </p>

        <!-- Actions -->
        <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <span class="text-[10px] font-mono text-slate-400">回复 #{{ reply.id }}</span>
          <div class="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              :disabled="busyReplyId === reply.id"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer"
              :class="
                reply.status === 'hidden'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'
              "
              @click="toggleReplyHide(reply)"
            >
              <Eye v-if="reply.status === 'hidden'" class="w-3 h-3" />
              <EyeOff v-else class="w-3 h-3" />
              {{ reply.status === 'hidden' ? '恢复' : '隐藏' }}
            </button>

            <button
              v-if="!reply.isOfficial && reply.submissionId"
              type="button"
              :disabled="busyReplyId === reply.id"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer"
              :class="
                isBanActive(reply.authorBoardBannedUntil)
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
              "
              @click="openBanForReply(reply)"
            >
              <Ban class="w-3 h-3" />
              {{ isBanActive(reply.authorBoardBannedUntil) ? '管理禁言' : '禁言作者' }}
            </button>

            <template v-if="confirmDeleteId === reply.id">
              <button
                type="button"
                :disabled="busyReplyId === reply.id"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold transition cursor-pointer"
                @click="deleteReply(reply)"
              >
                确认删除
              </button>
              <button
                type="button"
                class="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-500 text-[11px] cursor-pointer"
                @click="confirmDeleteId = null"
              >
                取消
              </button>
            </template>
            <button
              v-else
              type="button"
              :disabled="busyReplyId === reply.id"
              class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-600 hover:text-white text-rose-700 text-[11px] font-semibold transition disabled:opacity-50 cursor-pointer"
              @click="confirmDeleteId = reply.id"
            >
              <Trash2 class="w-3 h-3" /> 删除
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Inline Official Reply Composer -->
    <form class="pt-2 border-t border-slate-200/80 space-y-2" @submit.prevent="submitOfficialReply">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-[#9A6310] inline-flex items-center gap-1">
          <Sparkles class="w-3.5 h-3.5 text-[#C8923B]" /> 以官方身份回复本帖
        </span>
        <span class="text-[11px] text-slate-400 tabular-nums">{{ officialContent.length }} / 500</span>
      </div>
      <div class="flex flex-col sm:flex-row gap-2">
        <textarea
          v-model="officialContent"
          rows="2"
          maxlength="500"
          placeholder="输入官方红娘答疑或引导内容，将带有「官方」标识直接展示在楼层中..."
          class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
        />
        <button
          type="submit"
          :disabled="submittingReply || officialContent.trim().length < 2"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition shrink-0 self-end sm:self-stretch cursor-pointer"
        >
          <Loader2 v-if="submittingReply" class="w-3.5 h-3.5 animate-spin" />
          <Send v-else class="w-3.5 h-3.5" />
          {{ submittingReply ? '发送中...' : '发送官方回复' }}
        </button>
      </div>
    </form>
  </div>
</template>
