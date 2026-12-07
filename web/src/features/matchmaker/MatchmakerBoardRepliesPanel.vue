<script setup lang="ts">
import { ref, onMounted } from 'vue';
import {
  MessageSquare, RefreshCw, Eye, EyeOff, Send, MapPin, Sparkles,
  UserCheck, Shield, Crown, Loader2,
} from 'lucide-vue-next';
import { apiGet, apiPost, ApiError, formatDateTime } from '@/api/client';
import type { BoardRepliesResponse, BoardReplyItem } from '@/types';

const props = defineProps<{
  postId: number;
  replyLimit?: number;
  isQaPost?: boolean;
}>();

const emit = defineEmits<{
  (e: 'request-toggle-reply', payload: { reply: BoardReplyItem; postId: number }): void;
  (e: 'changed', payload: { postId: number; replyCount: number; replyLimit: number }): void;
  (e: 'toast', message: string, tone?: 'success' | 'error'): void;
}>();

const items = ref<BoardReplyItem[]>([]);
const replyCount = ref(0);
const effectiveLimit = ref(props.replyLimit || 50);
const loading = ref(false);
const errorMsg = ref('');

const officialContent = ref('');
const submittingReply = ref(false);

async function loadReplies() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await apiGet<BoardRepliesResponse>(`/api/matchmaker/board/${props.postId}/replies`);
    items.value = res.items || [];
    replyCount.value = Number(res.replyCount ?? items.value.length);
    effectiveLimit.value = Number(res.replyLimit ?? props.replyLimit ?? 50);
    emit('changed', {
      postId: props.postId,
      replyCount: replyCount.value,
      replyLimit: effectiveLimit.value,
    });
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载楼层回复失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

async function submitOfficialReply() {
  const content = officialContent.value.trim();
  if (content.length < 2) {
    emit('toast', '官方红娘答疑回复至少需要 2 个字', 'error');
    return;
  }
  if (submittingReply.value) return;
  submittingReply.value = true;
  try {
    await apiPost(`/api/matchmaker/board/${props.postId}/official-reply`, { content });
    officialContent.value = '';
    emit('toast', '官方红娘答疑回复已发布');
    await loadReplies();
  } catch (err) {
    emit('toast', err instanceof ApiError ? err.message : '发送官方回复失败，请重试', 'error');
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
        <span>楼层回复巡查</span>
        <span class="font-mono text-slate-500 font-normal">({{ replyCount }} / {{ effectiveLimit }})</span>
      </div>
      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition cursor-pointer"
        @click="loadReplies"
      >
        <RefreshCw class="w-3 h-3" :class="{ 'animate-spin': loading }" />
        刷新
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
      正在加载楼层回复...
    </div>
    <div v-else-if="!items.length" class="py-4 text-center text-xs text-slate-400">
      暂无楼层回复，可在下方直接发布官方红娘答疑回复
    </div>

    <div v-else class="space-y-2.5">
      <div
        v-for="reply in items"
        :key="reply.id"
        class="rounded-xl border px-3 py-2.5 space-y-2 text-xs transition"
        :class="
          reply.status === 'hidden'
            ? 'bg-slate-100/85 border-slate-200 opacity-80'
            : reply.isOfficial || reply.authorGender === 'official'
              ? 'bg-[#FDF8EE]/75 border-[#F0D7A3]'
              : 'bg-white border-slate-200/80'
        "
      >
        <!-- Anti-Poaching Identity Header -->
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <!-- Official -->
            <template v-if="reply.isOfficial || reply.authorGender === 'official'">
              <span class="font-semibold text-slate-900">{{ reply.authorLabel }}</span>
              <span class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[10px] font-semibold">
                <Sparkles class="w-2.5 h-2.5 text-[#C8923B]" /> 官方发言
              </span>
            </template>

            <!-- My Guest (real name & real code shown) -->
            <template v-else-if="reply.isMyGuest === true">
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-500/30 text-[10px] font-semibold">
                <UserCheck class="w-2.5 h-2.5 text-emerald-600" /> 我的嘉宾
              </span>
              <span class="font-semibold text-slate-900">
                {{ reply.authorFullName || reply.authorLabel }}
              </span>
              <code
                v-if="reply.authorRealGuestCode"
                class="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#FDF8EE] text-[#8A5A10] border border-[#F0D7A3]"
              >
                {{ reply.authorRealGuestCode }}
              </code>
            </template>

            <!-- Other Matchmaker's Guest (strictly masked, NEVER show real name/code) -->
            <template v-else>
              <span class="font-semibold text-slate-800">
                {{ reply.authorMaskedLabel || reply.authorLabel }}
              </span>
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 ring-1 ring-inset ring-stone-300/60 text-[10px] font-medium">
                <Shield class="w-2.5 h-2.5 text-stone-400" />
                归属：{{ reply.ownerMatchmakerName || '其他红娘' }}
              </span>
            </template>

            <span
              v-if="reply.isPostAuthor"
              class="px-1.5 py-0.5 rounded-full bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20 text-[10px] font-semibold"
            >
              楼主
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

          <div class="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums shrink-0">
            <span class="inline-flex items-center gap-0.5">
              <MapPin class="w-3 h-3 text-slate-400" /> IP·{{ reply.ipRegion || '未知' }}
            </span>
            <span>{{ formatDateTime(reply.createdAt) }}</span>
          </div>
        </div>

        <!-- Reply Content -->
        <p class="text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
          <span v-if="reply.replyToAlias" class="text-rose-700 font-medium mr-1">回复 @{{ reply.replyToAlias }}：</span>
          {{ reply.content }}
        </p>

        <!-- Actions -->
        <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
          <span class="text-[10px] font-mono text-slate-400">回复 #{{ reply.id }}</span>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer"
            :class="
              reply.status === 'hidden'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700'
            "
            @click="emit('request-toggle-reply', { reply, postId })"
          >
            <Eye v-if="reply.status === 'hidden'" class="w-3 h-3" />
            <EyeOff v-else class="w-3 h-3" />
            {{ reply.status === 'hidden' ? '恢复展示' : '隐藏违规回复' }}
          </button>
        </div>
      </div>
    </div>

    <!-- Official Matchmaker Q&A Reply Form -->
    <form
      class="pt-2.5 border-t border-slate-200/80 space-y-2"
      @submit.prevent="submitOfficialReply"
    >
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-[#9A6310] inline-flex items-center gap-1">
          <Sparkles class="w-3.5 h-3.5 text-[#C8923B]" />
          {{ isQaPost ? '官方红娘答疑回复（推荐优先解答）' : '发布官方红娘答疑回复' }}
        </span>
        <span class="text-[11px] text-slate-400 tabular-nums">{{ officialContent.length }} / 500</span>
      </div>
      <div class="flex flex-col sm:flex-row gap-2">
        <textarea
          v-model="officialContent"
          rows="2"
          maxlength="500"
          placeholder="以官方红娘身份暖心解答或引导互动（提交后自动带「官方发言」标识）..."
          class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
        />
        <button
          type="submit"
          :disabled="submittingReply || officialContent.trim().length < 2"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white text-xs font-semibold shadow-2xs transition shrink-0 self-end sm:self-stretch cursor-pointer"
        >
          <Loader2 v-if="submittingReply" class="w-3.5 h-3.5 animate-spin" />
          <Send v-else class="w-3.5 h-3.5" />
          {{ submittingReply ? '发送中...' : '发送官方答疑' }}
        </button>
      </div>
    </form>
  </div>
</template>
