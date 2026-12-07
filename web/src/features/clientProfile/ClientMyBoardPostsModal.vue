<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  MessageSquareHeart,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
  ArrowRight,
} from 'lucide-vue-next';
import type {
  BoardEligibilityState,
  BoardListResponse,
  BoardPostItem,
} from '@/types';
import { clientGet, clientPost, clientRequest } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import BoardPostCard from '@/features/board/BoardPostCard.vue';

interface BoardLikeResponse {
  ok: true;
  liked: boolean;
  likeCount: number;
}

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'toast', message: string): void;
  (e: 'require-eligibility', eligibility?: BoardEligibilityState | null): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const loading = ref(false);
const loadError = ref('');
const posts = ref<BoardPostItem[]>([]);
const boardEligibility = ref<BoardEligibilityState | null>(null);
const likingMap = reactive<Record<number, boolean>>({});
const deletingMap = reactive<Record<number, boolean>>({});

async function loadMyPosts() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await clientGet<BoardListResponse>('/api/client/board', {
      onlyMine: '1',
      pageSize: 30,
    });
    posts.value = Array.isArray(res.items) ? res.items : [];
    if (typeof res.unreadBoardReplyCount === 'number') {
      clientAuth.setUnreadBoardReplyCount(res.unreadBoardReplyCount);
    }
    if (res.boardEligibility) {
      boardEligibility.value = res.boardEligibility;
    }
  } catch (err) {
    loadError.value = err instanceof ApiError ? err.message : '加载我的留言失败，请重试';
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      void loadMyPosts();
    }
  }
);

function handleReplyCountsChanged(payload: {
  postId: number;
  replyCount: number;
  unreadReplyCount: number;
}) {
  const target = posts.value.find((p) => p.id === payload.postId);
  if (target) {
    target.replyCount = payload.replyCount;
    target.unreadReplyCount = payload.unreadReplyCount;
  }
}

async function handleToggleLike(post: BoardPostItem) {
  if (likingMap[post.id]) return;
  likingMap[post.id] = true;
  try {
    const res = await clientPost<BoardLikeResponse>(`/api/client/board/${post.id}/like`);
    const target = posts.value.find((p) => p.id === post.id);
    if (target) {
      target.likedByMe = res.liked;
      target.likeCount = res.likeCount;
    }
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '操作失败');
  } finally {
    likingMap[post.id] = false;
  }
}

async function handleDeletePost(post: BoardPostItem) {
  if (deletingMap[post.id]) return;
  deletingMap[post.id] = true;
  try {
    await clientRequest<{ ok: true }>(`/api/client/board/${post.id}`, { method: 'DELETE' });
    posts.value = posts.value.filter((p) => p.id !== post.id);
    void clientAuth.fetchMe(true);
    emit('toast', '已删除该条留言');
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '删除失败，请稍后重试');
  } finally {
    deletingMap[post.id] = false;
  }
}

function goBoard() {
  emit('close');
  void router.push('/board');
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[65] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="emit('close')"
      >
        <div class="spring-sheet-panel bg-[#fbf8f5] rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-white" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-200" />
          </div>

          <!-- Header -->
          <div class="px-5 py-3.5 bg-white border-b border-stone-100 flex items-center justify-between gap-2 shrink-0">
            <div>
              <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
                <MessageSquareHeart class="w-4 h-4 text-[#c41010]" />
                <span>我的全部留言</span>
                <span class="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-xs font-semibold tabular-nums">
                  {{ posts.length }}
                </span>
              </h3>
              <p class="text-xs text-stone-500 mt-0.5">
                汇总你在各板块发出的匿名/实名留言，可直接展开查看回复或删除
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭弹窗"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[38px] min-h-[38px] flex items-center justify-center"
              @click="emit('close')"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <!-- Body -->
          <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
            <div v-if="loading" class="py-12 text-center space-y-2.5">
              <Loader2 class="w-7 h-7 animate-spin text-[#c41010] mx-auto" />
              <p class="text-xs text-stone-500">正在加载你的留言记录...</p>
            </div>

            <div
              v-else-if="loadError"
              class="bg-white rounded-2xl border border-[#fecaca] p-8 text-center space-y-3"
            >
              <AlertCircle class="w-7 h-7 text-[#c41010] mx-auto" />
              <p class="text-sm text-stone-700">{{ loadError }}</p>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-[#c41010] text-white text-xs font-semibold"
                @click="loadMyPosts"
              >
                <RefreshCw class="w-3.5 h-3.5" /> 重试
              </button>
            </div>

            <div
              v-else-if="posts.length === 0"
              class="bg-white rounded-2xl border border-stone-200/75 p-10 text-center space-y-3"
            >
              <MessageSquareHeart class="w-10 h-10 text-[#fecaca] mx-auto" />
              <p class="text-sm font-semibold text-stone-800">你还没有在缘分树洞发过留言</p>
              <p class="text-xs text-stone-500">去匿名留言墙聊聊择偶观或分享心情吧！</p>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 px-5 min-h-[44px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
                @click="goBoard"
              >
                <span>去匿名留言墙逛逛</span>
                <ArrowRight class="w-4 h-4" />
              </button>
            </div>

            <template v-else>
              <BoardPostCard
                v-for="post in posts"
                :key="post.id"
                :post="post"
                :liking="Boolean(likingMap[post.id])"
                :deleting="Boolean(deletingMap[post.id])"
                :is-logged-in="true"
                :initial-expanded="(post.unreadReplyCount ?? 0) > 0"
                :board-eligibility="boardEligibility"
                @toggle-like="handleToggleLike"
                @delete-post="handleDeletePost"
                @reply-counts-changed="handleReplyCountsChanged"
                @require-eligibility="emit('require-eligibility', $event)"
              />
            </template>
          </div>

          <!-- Footer -->
          <div class="px-5 py-3 bg-white border-t border-stone-100 pb-safe flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              class="px-4 min-h-[42px] rounded-xl border border-stone-200 text-stone-600 text-xs sm:text-sm font-semibold hover:bg-stone-50 transition"
              @click="emit('close')"
            >
              关闭
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-xl bg-[#fef2f2] hover:bg-[#fee2e2] border border-[#fecaca] text-[#c41010] text-xs sm:text-sm font-semibold transition"
              @click="goBoard"
            >
              <span>前往匿名留言墙</span>
              <ArrowRight class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
