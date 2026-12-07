<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Pin,
  Crown,
  HeartHandshake,
  Trash2,
  Loader2,
  AtSign,
  ShieldCheck,
  Flag,
  MessageCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next';
import {
  BOARD_CATEGORY_LABELS,
  type BoardEligibilityState,
  type BoardPostCategory,
  type BoardPostItem,
} from '@/types';
import BoardReplySection from './BoardReplySection.vue';

const props = defineProps<{
  post: BoardPostItem;
  liking: boolean;
  deleting: boolean;
  isLoggedIn: boolean;
  initialExpanded?: boolean;
  highlighted?: boolean;
  boardEligibility?: BoardEligibilityState | null;
  vipPostReplyCapacity?: number;
}>();

const emit = defineEmits<{
  (e: 'toggle-like', post: BoardPostItem): void;
  (e: 'open-match', post: BoardPostItem): void;
  (e: 'delete-post', post: BoardPostItem): void;
  (e: 'report-post', post: BoardPostItem): void;
  (e: 'reply-counts-changed', payload: { postId: number; replyCount: number; unreadReplyCount: number }): void;
  (e: 'require-login'): void;
  (e: 'require-eligibility', eligibility?: BoardEligibilityState | null): void;
}>();

const repliesExpanded = ref(Boolean(props.initialExpanded));

watch(
  () => props.initialExpanded,
  (val) => {
    if (val) repliesExpanded.value = true;
  }
);

const CATEGORY_BADGE_CLASSES: Record<BoardPostCategory, string> = {
  treehole: 'bg-[#fef2f2] text-[#c41010] border-[#fecaca]/80',
  confession: 'bg-rose-50 text-rose-700 border-rose-200/80',
  topic: 'bg-[#fdf8ee] text-[#9a6b1f] border-[#e8cc92]',
  qa: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
};

const categoryLabel = computed(
  () => BOARD_CATEGORY_LABELS[props.post.category] || '情感树洞'
);

const categoryBadgeClass = computed(
  () => CATEGORY_BADGE_CLASSES[props.post.category] || CATEGORY_BADGE_CLASSES.treehole
);

const replyCount = computed(() => Math.max(0, Number(props.post.replyCount ?? 0)));
const unreadReplyCount = computed(() => Math.max(0, Number(props.post.unreadReplyCount ?? 0)));

const relativeTimeText = computed(() => {
  const raw = (props.post.createdAt || '').trim();
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}天前`;
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
});
</script>

<template>
  <article
    :id="`board-post-${post.id}`"
    class="rounded-2xl bg-white/95 border shadow-xs p-4 sm:p-5 transition"
    :class="[
      highlighted
        ? 'border-[#c41010] ring-2 ring-[#c41010]/25 shadow-md'
        : post.isTargetMe
          ? 'border-[#e8cc92] bg-gradient-to-br from-[#fdf8ee]/80 via-white/95 to-[#fff5f6]/80 ring-1 ring-[#f0d7a3]/70'
          : post.isPinned
            ? 'border-[#e8cc92] bg-gradient-to-br from-[#fdf8ee]/80 via-white/95 to-[#fef2f2]/60 ring-1 ring-[#f0d7a3]/50'
            : 'border-stone-200/75 hover:border-[#e8cc92]/80',
    ]"
  >
    <div class="space-y-3">
      <!-- Header Row: Pinned + Category + Author Info | IP Region + Time -->
      <div class="flex items-start justify-between gap-2.5">
        <div class="min-w-0 flex-1 space-y-1.5">
          <!-- Badges Strip -->
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              v-if="post.isPinned"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-[10px] font-bold shadow-xs"
            >
              <Pin class="w-3 h-3" />
              <span>📌 官方话题</span>
            </span>

            <span
              v-if="post.isTargetMe"
              class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#fdf8ee] via-[#fef2f2] to-[#f9edd4] border border-[#e8cc92] text-[#9f0d0d] text-[11px] font-bold shadow-[0_0_12px_rgba(200,146,59,0.28)]"
            >
              <span>💌 专属喊话给你的</span>
            </span>

            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full border text-[11px] font-semibold"
              :class="categoryBadgeClass"
            >
              {{ categoryLabel }}
            </span>
          </div>

          <!-- Author Row -->
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-sm font-bold text-stone-900">
              {{ post.authorLabel }}
            </span>

            <span
              v-if="post.authorGender === 'official'"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#fef2f2] border border-[#fecaca] text-[#c41010] text-[10px] font-bold leading-none"
            >
              <ShieldCheck class="w-3 h-3" />
              <span>官方红娘</span>
            </span>

            <span
              v-else
              class="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none text-white"
              :class="post.authorGender === 'female' ? 'bg-[#ff4d8d]' : 'bg-[#3b82f6]'"
            >
              {{ post.authorGender === 'female' ? '♀' : '♂' }}{{ post.authorAge ? `${post.authorAge}岁` : '' }}
            </span>

            <span
              v-if="post.authorIsVip"
              class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[#fdf8ee] to-[#f0d7a3] border border-[#e8cc92] text-[#7a5215] text-[10px] font-bold leading-none"
            >
              <Crown class="w-2.5 h-2.5 text-[#c8923b]" />
              <span>VIP</span>
            </span>

            <RouterLink
              v-if="!post.isAnonymous && post.authorGuestCode"
              :to="`/g/${encodeURIComponent(post.authorGuestCode)}`"
              class="font-mono text-[11px] text-[#c41010] hover:underline"
            >
              {{ post.authorGuestCode }}
            </RouterLink>
          </div>
        </div>

        <!-- Right: IP Region + Short Time -->
        <div class="shrink-0 text-right space-y-0.5">
          <div class="text-[11px] text-stone-400 font-medium whitespace-nowrap">
            IP·{{ post.ipRegion || '未知' }}
          </div>
          <time v-if="relativeTimeText" class="block text-[11px] text-stone-400/90 whitespace-nowrap">
            {{ relativeTimeText }}
          </time>
        </div>
      </div>

      <!-- Optional Target Guest Confession Tag -->
      <div v-if="post.targetGuestCode" class="flex items-center">
        <RouterLink
          :to="`/g/${encodeURIComponent(post.targetGuestCode)}`"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#fef2f2] hover:bg-[#fee2e2] border border-[#fecaca]/90 text-[#c41010] text-xs font-mono font-semibold transition"
        >
          <AtSign class="w-3.5 h-3.5" />
          <span>喊话嘉宾 {{ post.targetGuestCode }}</span>
        </RouterLink>
      </div>

      <!-- Post Body -->
      <p class="text-sm text-stone-800 leading-relaxed whitespace-pre-wrap break-words">
        {{ post.content }}
      </p>

      <!-- Bottom Action Row -->
      <div class="pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <!-- Resonance / Like Toggle -->
          <button
            type="button"
            :disabled="liking"
            class="inline-flex items-center gap-1 px-2.5 sm:px-3 min-h-[36px] rounded-xl border text-xs font-semibold transition active:scale-95 disabled:opacity-60"
            :class="
              post.likedByMe
                ? 'border-[#fecaca] bg-[#fef2f2] text-[#c41010]'
                : 'border-stone-200/80 bg-[#fbf8f5] hover:bg-[#fef2f2]/60 text-stone-600 hover:text-[#c41010]'
            "
            @click="emit('toggle-like', post)"
          >
            <Loader2 v-if="liking" class="w-3.5 h-3.5 animate-spin" />
            <span v-else aria-hidden="true">🌸</span>
            <span>共鸣</span>
            <span class="tabular-nums">({{ post.likeCount }})</span>
          </button>

          <!-- Default-Collapsed Reply Toggle Button -->
          <button
            type="button"
            :aria-expanded="repliesExpanded"
            class="inline-flex items-center gap-1 px-2.5 sm:px-3 min-h-[36px] rounded-xl border text-xs font-semibold transition active:scale-95"
            :class="
              repliesExpanded
                ? 'border-[#e8cc92] bg-[#fdf8ee] text-[#9a6b1f]'
                : unreadReplyCount > 0
                  ? 'border-[#fecaca] bg-[#fef2f2] text-[#c41010]'
                  : 'border-stone-200/80 bg-[#fbf8f5] hover:bg-stone-100 text-stone-600'
            "
            @click="repliesExpanded = !repliesExpanded"
          >
            <MessageCircle class="w-3.5 h-3.5 shrink-0" />
            <span v-if="replyCount > 0">
              {{ repliesExpanded ? `收起 ${replyCount} 条回复` : `展开 ${replyCount} 条回复` }}
            </span>
            <span v-else>{{ repliesExpanded ? '收起回复' : '回复' }}</span>
            <span
              v-if="unreadReplyCount > 0 && !repliesExpanded"
              class="ml-0.5 px-1.5 py-0.5 rounded-full bg-[#c41010] text-white text-[10px] font-bold leading-none tabular-nums"
            >
              {{ unreadReplyCount }} 条新回复
            </span>
            <ChevronUp v-if="repliesExpanded" class="w-3.5 h-3.5 shrink-0" />
            <ChevronDown v-else-if="replyCount > 0" class="w-3.5 h-3.5 shrink-0" />
          </button>

          <!-- Private Matchmaker Request -->
          <button
            v-if="post.canMatchApply"
            type="button"
            class="inline-flex items-center gap-1 px-2.5 sm:px-3 min-h-[36px] rounded-xl bg-gradient-to-r from-[#fdf8ee] to-[#fef2f2] hover:from-[#f9edd4] hover:to-[#fee2e2]/80 border border-[#e8cc92] text-[#9f0d0d] text-xs font-semibold transition active:scale-95"
            @click="emit('open-match', post)"
          >
            <HeartHandshake class="w-3.5 h-3.5 text-[#c41010] shrink-0" />
            <span>私密牵线</span>
          </button>
        </div>

        <!-- Delete Own Post / Report Other Post -->
        <button
          v-if="post.isMine"
          type="button"
          :disabled="deleting"
          class="inline-flex items-center gap-1 px-2 min-h-[34px] rounded-xl text-xs font-medium text-stone-400 hover:text-[#c41010] hover:bg-[#fef2f2] transition disabled:opacity-50"
          @click="emit('delete-post', post)"
        >
          <Loader2 v-if="deleting" class="w-3.5 h-3.5 animate-spin" />
          <Trash2 v-else class="w-3.5 h-3.5" />
          <span>删除</span>
        </button>

        <button
          v-else-if="isLoggedIn"
          type="button"
          title="举报违规留言"
          class="inline-flex items-center gap-1 px-2 min-h-[34px] rounded-xl text-xs font-medium text-stone-400 hover:text-[#c41010] hover:bg-[#fef2f2] transition"
          @click="emit('report-post', post)"
        >
          <Flag class="w-3.5 h-3.5" />
          <span>举报</span>
        </button>
      </div>
    </div>

    <!-- Expandable Replies Section (Mounted on Demand -> Collapsed by Default) -->
    <BoardReplySection
      v-if="repliesExpanded"
      :post="post"
      :is-logged-in="isLoggedIn"
      :board-eligibility="boardEligibility"
      :vip-post-reply-capacity="vipPostReplyCapacity"
      @updated-counts="emit('reply-counts-changed', $event)"
      @require-login="emit('require-login')"
      @require-eligibility="emit('require-eligibility', $event)"
    />
  </article>
</template>
