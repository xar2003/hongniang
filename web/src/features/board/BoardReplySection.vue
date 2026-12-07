<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Loader2,
  AlertCircle,
  Send,
  Trash2,
  Crown,
  ShieldCheck,
  X,
  CornerDownRight,
} from 'lucide-vue-next';
import type {
  BoardEligibilityState,
  BoardPostItem,
  BoardRepliesResponse,
  BoardReplyItem,
} from '@/types';
import { clientGet, clientPost, clientRequest } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

interface CreateReplyResponse {
  ok: true;
  reply?: BoardReplyItem;
  item?: BoardReplyItem;
  replyCount?: number;
  replyLimit?: number;
  remainingRepliesToday?: number;
}

const props = defineProps<{
  post: BoardPostItem;
  isLoggedIn: boolean;
  boardEligibility?: BoardEligibilityState | null;
  vipPostReplyCapacity?: number;
}>();

const emit = defineEmits<{
  (e: 'updated-counts', payload: { postId: number; replyCount: number; unreadReplyCount: number }): void;
  (e: 'require-login'): void;
  (e: 'require-eligibility', eligibility?: BoardEligibilityState | null): void;
}>();

const clientAuth = useClientAuthStore();

const loading = ref(true);
const loadError = ref('');
const replies = ref<BoardReplyItem[]>([]);
const replyCount = ref(props.post.replyCount ?? 0);
const replyLimit = ref(
  typeof props.post.replyLimit === 'number'
    ? props.post.replyLimit
    : (clientAuth.bootstrap.freePostReplyCapacity ?? 5)
);
const serverVipCap = ref<number | undefined>(undefined);

const replyContent = ref('');
const replyIsAnonymous = ref(true);
const replyToAlias = ref('');
const submitting = ref(false);
const submitError = ref('');
const deletingMap = reactive<Record<number, boolean>>({});

const effectiveFreeCap = computed(() =>
  Math.max(0, Number(clientAuth.bootstrap.freePostReplyCapacity ?? 5))
);
const effectiveVipCap = computed(() => {
  const raw =
    serverVipCap.value ?? props.vipPostReplyCapacity ?? clientAuth.bootstrap.vipPostReplyCapacity;
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 50;
});
const isRepliesClosed = computed(() => replyLimit.value <= 0);
const isCapacityFull = computed(() => isRepliesClosed.value || replyCount.value >= replyLimit.value);
const canUpgradeForMoreReplies = computed(() => effectiveVipCap.value > replyLimit.value);
const isVipExpandedPost = computed(
  () => replyLimit.value > effectiveFreeCap.value && replyLimit.value > 0
);
const capacityFullMessage = computed(() => {
  if (isRepliesClosed.value) {
    return effectiveVipCap.value > 0
      ? `本帖当前暂未开放回复（上限 0 条），发帖人升级 VIP 可解锁 ${effectiveVipCap.value} 条深度互动`
      : '本帖当前暂未开放回复互动';
  }
  if (canUpgradeForMoreReplies.value) {
    return `本帖回复已达 ${replyLimit.value} 条上限，发帖人升级 VIP 可解锁 ${effectiveVipCap.value} 条深度互动`;
  }
  return `本帖回复已达 ${replyLimit.value} 条上限`;
});
const trimmedLen = computed(() => replyContent.value.trim().length);
const canSubmit = computed(
  () => !submitting.value && !isCapacityFull.value && trimmedLen.value >= 2 && trimmedLen.value <= 200
);

function formatShortTime(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}天前`;
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function fetchReplies() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await clientGet<BoardRepliesResponse>(`/api/client/board/${props.post.id}/replies`);
    replies.value = Array.isArray(res.items) ? res.items : [];
    replyCount.value = typeof res.replyCount === 'number' ? res.replyCount : replies.value.length;
    replyLimit.value = typeof res.replyLimit === 'number' ? res.replyLimit : replyLimit.value;
    if (typeof res.vipPostReplyCapacity === 'number') {
      serverVipCap.value = res.vipPostReplyCapacity;
    }

    if (typeof res.unreadBoardReplyCount === 'number') {
      clientAuth.setUnreadBoardReplyCount(res.unreadBoardReplyCount);
    }
    emit('updated-counts', {
      postId: props.post.id,
      replyCount: replyCount.value,
      unreadReplyCount: 0,
    });
  } catch (err) {
    loadError.value = err instanceof ApiError ? err.message : '加载回复列表失败，请重试';
  } finally {
    loading.value = false;
  }
}

function startReplyTo(reply: BoardReplyItem) {
  if (!props.isLoggedIn) {
    emit('require-login');
    return;
  }
  replyToAlias.value = reply.authorLabel;
}

async function handleSubmitReply() {
  if (!props.isLoggedIn) {
    emit('require-login');
    return;
  }
  if (props.boardEligibility && !props.boardEligibility.canPost) {
    emit('require-eligibility', props.boardEligibility);
    return;
  }
  if (submitting.value || isCapacityFull.value) return;

  const trimmed = replyContent.value.trim();
  if (trimmed.length < 2) {
    submitError.value = '回复内容请至少输入 2 个字';
    return;
  }
  if (trimmed.length > 200) {
    submitError.value = '回复内容不能超过 200 字';
    return;
  }

  submitError.value = '';
  submitting.value = true;
  try {
    const res = await clientPost<CreateReplyResponse>(`/api/client/board/${props.post.id}/replies`, {
      content: trimmed,
      isAnonymous: replyIsAnonymous.value,
      replyToAlias: replyToAlias.value.trim() || undefined,
    });
    const created = res.reply ?? res.item;
    if (created) {
      replies.value = [...replies.value, created];
    }
    replyCount.value = typeof res.replyCount === 'number' ? res.replyCount : replies.value.length;
    if (typeof res.replyLimit === 'number') {
      replyLimit.value = res.replyLimit;
    }
    replyContent.value = '';
    replyToAlias.value = '';
    emit('updated-counts', {
      postId: props.post.id,
      replyCount: replyCount.value,
      unreadReplyCount: 0,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      emit('require-login');
      return;
    }
    if (
      err instanceof ApiError &&
      err.status === 403 &&
      (err.code === 'BOARD_VERIFY_REQUIRED' || err.code === 'BOARD_BANNED')
    ) {
      const nextElig: BoardEligibilityState = {
        canPost: false,
        reasonCode: err.code,
        message: err.message,
        isVerified: props.boardEligibility?.isVerified ?? false,
        hasIdCard: props.boardEligibility?.hasIdCard ?? false,
        isBanned: err.code === 'BOARD_BANNED',
        bannedUntil: props.boardEligibility?.bannedUntil,
        banReason: err.code === 'BOARD_BANNED' ? err.message : props.boardEligibility?.banReason,
      };
      emit('require-eligibility', nextElig);
      return;
    }
    if (err instanceof ApiError && err.code === 'BOARD_REPLY_LIMIT_REACHED') {
      replyCount.value = replyLimit.value;
      submitError.value = err.message || '本帖回复数已达上限';
      return;
    }
    submitError.value = err instanceof ApiError ? err.message : '发送回复失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}

async function handleDeleteReply(reply: BoardReplyItem) {
  if (deletingMap[reply.id]) return;
  deletingMap[reply.id] = true;
  try {
    await clientRequest<{ ok: true }>(`/api/client/board/replies/${reply.id}`, {
      method: 'DELETE',
    });
    replies.value = replies.value.filter((r) => r.id !== reply.id);
    replyCount.value = Math.max(0, replyCount.value - 1);
    emit('updated-counts', {
      postId: props.post.id,
      replyCount: replyCount.value,
      unreadReplyCount: 0,
    });
  } catch (err) {
    submitError.value = err instanceof ApiError ? err.message : '删除回复失败';
  } finally {
    deletingMap[reply.id] = false;
  }
}

onMounted(() => {
  void fetchReplies();
});
</script>

<template>
  <div class="mt-3 pt-3 border-t border-stone-100 space-y-3">
    <!-- Capacity Header -->
    <div class="flex items-center justify-between gap-2 text-[11px] text-stone-400">
      <span class="font-medium">
        <template v-if="isRepliesClosed">本帖暂未开放回复（上限 0 条）</template>
        <template v-else>
          本帖已回复 <strong class="text-stone-700 tabular-nums">{{ replyCount }}</strong> / {{ replyLimit }} 条
        </template>
      </span>
      <span v-if="isVipExpandedPost" class="inline-flex items-center gap-1 text-[#9a6b1f] font-semibold">
        <Crown class="w-3 h-3 text-[#c8923b]" />
        VIP 深度互动帖
      </span>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="py-4 text-center text-xs text-stone-400 flex items-center justify-center gap-1.5">
      <Loader2 class="w-3.5 h-3.5 animate-spin text-[#c41010]" />
      <span>正在加载回复...</span>
    </div>

    <!-- Load Error -->
    <div
      v-else-if="loadError"
      class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3 py-2 text-xs text-[#9f0d0d] flex items-center justify-between gap-2"
    >
      <span>{{ loadError }}</span>
      <button type="button" class="font-semibold underline shrink-0" @click="fetchReplies">重试</button>
    </div>

    <!-- Flat Replies List -->
    <div v-else-if="replies.length > 0" class="space-y-2">
      <div
        v-for="reply in replies"
        :key="reply.id"
        class="rounded-xl bg-[#fbf8f5] border border-stone-200/65 px-3 py-2.5 space-y-1.5"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 flex-wrap min-w-0">
            <span class="text-xs font-bold text-stone-800 truncate">
              {{ reply.authorLabel }}
            </span>
            <span
              v-if="reply.isPostAuthor"
              class="px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[10px] font-bold leading-none"
            >
              楼主
            </span>
            <span
              v-if="reply.isOfficial"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[10px] font-bold leading-none"
            >
              <ShieldCheck class="w-2.5 h-2.5 text-[#c8923b]" />
              官方红娘
            </span>
            <span
              v-else-if="reply.authorIsVip"
              class="px-1.5 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-[10px] font-bold leading-none"
            >
              VIP
            </span>
          </div>

          <div class="shrink-0 flex items-center gap-2 text-[10px] text-stone-400">
            <span>IP·{{ reply.ipRegion || '未知' }}</span>
            <time v-if="formatShortTime(reply.createdAt)">{{ formatShortTime(reply.createdAt) }}</time>
          </div>
        </div>

        <p class="text-xs sm:text-[13px] text-stone-700 leading-relaxed whitespace-pre-wrap break-words">
          <span
            v-if="reply.replyToAlias"
            class="text-[#9a6b1f] font-semibold mr-1"
          >
            回复 @{{ reply.replyToAlias }}：
          </span>
          <span>{{ reply.content }}</span>
        </p>

        <div class="flex items-center justify-end gap-2 pt-0.5">
          <button
            v-if="!isCapacityFull"
            type="button"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-stone-400 hover:text-[#c41010] hover:bg-white transition"
            @click="startReplyTo(reply)"
          >
            <CornerDownRight class="w-3 h-3" />
            <span>回复</span>
          </button>
          <button
            v-if="reply.isMine"
            type="button"
            :disabled="Boolean(deletingMap[reply.id])"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium text-stone-400 hover:text-[#c41010] hover:bg-white transition disabled:opacity-50"
            @click="handleDeleteReply(reply)"
          >
            <Loader2 v-if="deletingMap[reply.id]" class="w-3 h-3 animate-spin" />
            <Trash2 v-else class="w-3 h-3" />
            <span>删除</span>
          </button>
        </div>
      </div>
    </div>

    <div v-else class="text-center py-2 text-xs text-stone-400">
      还没有人回复，来说一句暖心共鸣吧~
    </div>

    <!-- Reply Limit Reached Notice -->
    <div
      v-if="isCapacityFull"
      class="rounded-xl bg-[#fdf8ee] border border-[#e8cc92] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#7a5215]"
    >
      <span class="inline-flex items-center gap-1.5">
        <Crown class="w-3.5 h-3.5 text-[#c8923b] shrink-0" />
        <span>{{ capacityFullMessage }}</span>
      </span>
      <RouterLink
        v-if="canUpgradeForMoreReplies"
        to="/client/me"
        class="text-[#c41010] font-bold hover:underline shrink-0"
      >
        了解 VIP →
      </RouterLink>
    </div>

    <!-- Inline Reply Composer -->
    <form v-else class="space-y-2" @submit.prevent="handleSubmitReply">
      <div
        v-if="replyToAlias"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[11px] font-semibold text-[#9a6b1f]"
      >
        <span>回复 @{{ replyToAlias }}</span>
        <button
          type="button"
          aria-label="取消指定回复对象"
          class="hover:text-[#c41010]"
          @click="replyToAlias = ''"
        >
          <X class="w-3 h-3" />
        </button>
      </div>

      <div class="flex items-end gap-2">
        <div class="flex-1 min-w-0">
          <textarea
            v-model="replyContent"
            rows="2"
            maxlength="200"
            :placeholder="isLoggedIn ? '写下你的友善回复（2~200 字，禁止留联系方式）...' : '登录后即可参与互动回复...'"
            class="w-full rounded-xl border border-stone-200 px-3 py-2 text-xs sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
            @focus="!isLoggedIn && emit('require-login')"
          />
          <div class="flex items-center justify-between gap-2 mt-1 px-0.5">
            <label class="inline-flex items-center gap-1.5 text-[11px] text-stone-500 cursor-pointer select-none">
              <input
                v-model="replyIsAnonymous"
                type="checkbox"
                class="w-3.5 h-3.5 rounded border-stone-300 accent-[#c41010]"
              />
              <span>匿名回复</span>
            </label>
            <span
              class="text-[10px] font-mono tabular-nums"
              :class="trimmedLen > 200 ? 'text-[#c41010] font-semibold' : 'text-stone-400'"
            >
              {{ trimmedLen }} / 200
            </span>
          </div>
        </div>

        <button
          type="submit"
          :disabled="!canSubmit"
          class="shrink-0 mb-5 px-3.5 min-h-[40px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1 shadow-xs transition active:scale-95"
        >
          <Loader2 v-if="submitting" class="w-3.5 h-3.5 animate-spin" />
          <Send v-else class="w-3.5 h-3.5" />
          <span>发送</span>
        </button>
      </div>

      <div
        v-if="submitError"
        class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3 py-2 text-xs text-[#9f0d0d] flex items-center gap-1.5"
      >
        <AlertCircle class="w-3.5 h-3.5 shrink-0" />
        <span>{{ submitError }}</span>
      </div>
    </form>
  </div>
</template>
