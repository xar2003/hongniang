<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  PenLine,
  X,
  ShieldAlert,
  AlertCircle,
  Loader2,
  Sparkles,
  AtSign,
} from 'lucide-vue-next';
import {
  BOARD_CATEGORY_LABELS,
  type BoardEligibilityState,
  type BoardPostCategory,
  type BoardPostItem,
} from '@/types';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';

interface CreateBoardPostResponse {
  ok: true;
  post?: BoardPostItem;
  item?: BoardPostItem;
  remainingPostsToday?: number;
  dailyPostLimit?: number;
}

const props = defineProps<{
  open: boolean;
  remainingPostsToday?: number;
  dailyPostLimit?: number;
  boardEligibility?: BoardEligibilityState | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'created', payload: { post?: BoardPostItem; remainingPostsToday?: number; dailyPostLimit?: number }): void;
  (e: 'auth-expired'): void;
  (e: 'eligibility-blocked', eligibility?: BoardEligibilityState | null): void;
}>();

const clientAuth = useClientAuthStore();

const categories: BoardPostCategory[] = ['treehole', 'confession', 'topic', 'qa'];

const category = ref<BoardPostCategory>('treehole');
const isAnonymous = ref(true);
const content = ref('');
const targetGuestCode = ref('');
const submitting = ref(false);
const errorMsg = ref('');
const textareaRef = ref<HTMLTextAreaElement | null>(null);

const trimmedLength = computed(() => content.value.trim().length);
const missingChars = computed(() => Math.max(0, 5 - trimmedLength.value));
const isLengthReady = computed(() => trimmedLength.value >= 5 && trimmedLength.value <= 300);

const isVipMember = computed(() => {
  const status = clientAuth.profile?.memberStatus;
  return status === 'active' || status === 'expiring_soon';
});

const effectiveDailyLimit = computed<number | undefined>(() => {
  if (typeof props.dailyPostLimit === 'number' && Number.isFinite(props.dailyPostLimit)) {
    return Math.max(0, Math.floor(props.dailyPostLimit));
  }
  const fallback = isVipMember.value
    ? clientAuth.bootstrap.vipDailyBoardPostLimit
    : clientAuth.bootstrap.freeDailyBoardPostLimit;
  return typeof fallback === 'number' && Number.isFinite(fallback)
    ? Math.max(0, Math.floor(fallback))
    : undefined;
});

const effectiveRemaining = computed<number | undefined>(() => {
  if (typeof props.remainingPostsToday === 'number' && Number.isFinite(props.remainingPostsToday)) {
    return Math.max(0, Math.floor(props.remainingPostsToday));
  }
  return effectiveDailyLimit.value === 0 ? 0 : undefined;
});

const isDailyLimitZero = computed(() => effectiveDailyLimit.value === 0);
const isDailyQuotaExhausted = computed(
  () => isDailyLimitZero.value || (typeof effectiveRemaining.value === 'number' && effectiveRemaining.value <= 0)
);

watch(trimmedLength, (len) => {
  if (len >= 5 && len <= 300 && errorMsg.value.includes('至少输入 5 个字')) {
    errorMsg.value = '';
  }
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      category.value = 'treehole';
      isAnonymous.value = true;
      content.value = '';
      targetGuestCode.value = '';
      errorMsg.value = '';
    }
  }
);

function handleClose() {
  if (submitting.value) return;
  emit('close');
}

async function handleSubmit() {
  if (submitting.value || isDailyQuotaExhausted.value) return;
  const trimmed = content.value.trim();
  if (trimmed.length < 5) {
    errorMsg.value = `留言内容请至少输入 5 个字（当前 ${trimmed.length} 字，还差 ${5 - trimmed.length} 字），真诚表达更容易引起共鸣哦`;
    textareaRef.value?.focus();
    return;
  }
  if (trimmed.length > 300) {
    errorMsg.value = '留言内容不能超过 300 字';
    textareaRef.value?.focus();
    return;
  }

  errorMsg.value = '';
  submitting.value = true;
  try {
    const cleanedTarget =
      category.value === 'confession' ? targetGuestCode.value.trim().toUpperCase() : '';
    const res = await clientPost<CreateBoardPostResponse>('/api/client/board', {
      category: category.value,
      isAnonymous: isAnonymous.value,
      content: trimmed,
      targetGuestCode: cleanedTarget || undefined,
    });
    emit('created', {
      post: res.post ?? res.item,
      remainingPostsToday: res.remainingPostsToday,
      dailyPostLimit: res.dailyPostLimit,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      emit('auth-expired');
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
      emit('eligibility-blocked', nextElig);
      return;
    }
    errorMsg.value =
      err instanceof ApiError ? err.message : '发布失败，请检查内容后重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[60] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="handleClose"
      >
        <div class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
          <!-- Mobile Drag Handle -->
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-[#fdf8ee]/70" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-300/80" />
          </div>

          <!-- Header -->
          <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2 shrink-0 bg-gradient-to-r from-[#fdf8ee]/70 to-white">
            <div>
              <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
                <PenLine class="w-4 h-4 text-[#c41010]" />
                <span>发一条缘分树洞留言</span>
              </h3>
              <p
                v-if="typeof effectiveRemaining === 'number' || typeof effectiveDailyLimit === 'number'"
                class="text-[11px] text-stone-500 mt-0.5"
              >
                <template v-if="isDailyLimitZero">
                  当前暂未开放每日发帖额度（<strong class="text-[#c41010] tabular-nums">0 / 0</strong> 次）
                </template>
                <template v-else-if="typeof effectiveRemaining === 'number' && typeof effectiveDailyLimit === 'number'">
                  今日剩余可发
                  <strong class="text-[#c41010] tabular-nums">{{ effectiveRemaining }} / {{ effectiveDailyLimit }}</strong>
                  次
                </template>
                <template v-else-if="typeof effectiveRemaining === 'number'">
                  今日剩余可发 <strong class="text-[#c41010] tabular-nums">{{ effectiveRemaining }}</strong> 次
                </template>
                <template v-else>
                  每日可发上限 <strong class="text-[#c41010] tabular-nums">{{ effectiveDailyLimit }}</strong> 次
                </template>
              </p>
            </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[40px] min-h-[40px] flex items-center justify-center"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Form Body -->
        <form
          id="board-composer-form"
          class="flex-1 overflow-y-auto p-5 space-y-4"
          @submit.prevent="handleSubmit"
          novalidate
        >
          <!-- Category Pills -->
          <div class="space-y-1.5">
            <label class="block text-xs font-semibold text-stone-700">选择话题板块</label>
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                v-for="cat in categories"
                :key="cat"
                type="button"
                class="min-h-[40px] px-3 rounded-xl border text-xs font-semibold transition"
                :class="
                  category === cat
                    ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010] shadow-xs'
                    : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                "
                @click="category = cat"
              >
                {{ BOARD_CATEGORY_LABELS[cat] }}
              </button>
            </div>
          </div>

          <!-- Anonymous Toggle -->
          <label class="flex items-center justify-between gap-3 rounded-2xl bg-[#fbf8f5] border border-stone-200/80 px-4 py-3 cursor-pointer select-none">
            <div class="min-w-0">
              <div class="text-xs sm:text-sm font-semibold text-stone-900 flex items-center gap-1.5">
                <Sparkles class="w-4 h-4 text-[#c8923b] shrink-0" />
                <span>匿名发布（自动隐藏真实身份，生成星河化名）</span>
              </div>
              <p class="text-[11px] text-stone-500 mt-0.5">
                {{
                  isAnonymous
                    ? '开启后对外仅展示随机星河化名，他人仍可通过红娘私密牵线'
                    : '关闭后将展示您的交友圈公开称呼与嘉宾编号'
                }}
              </p>
            </div>
            <input
              v-model="isAnonymous"
              type="checkbox"
              class="w-5 h-5 rounded border-stone-300 accent-[#c41010] shrink-0"
            />
          </label>

          <!-- Optional @Target Guest Code for Confession -->
          <div v-if="category === 'confession'" class="space-y-1.5">
            <label class="block text-xs font-semibold text-stone-700">
              @心仪嘉宾编号 <span class="font-normal text-stone-400">（选填，例如 FC-8K2M9P）</span>
            </label>
            <div class="relative">
              <AtSign class="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                v-model="targetGuestCode"
                type="text"
                maxlength="24"
                placeholder="输入对方嘉宾编号（选填）"
                class="w-full min-h-[44px] rounded-xl border border-stone-200 pl-10 pr-3.5 py-2 text-sm font-mono bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              />
            </div>
          </div>

          <!-- Content Textarea -->
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <label class="block text-xs font-semibold text-stone-700">
                写下你的想法 <span class="text-[#c41010]">*</span>
              </label>
              <span
                class="text-[11px] font-mono tabular-nums"
                :class="
                  trimmedLength > 300 || (trimmedLength > 0 && trimmedLength < 5)
                    ? 'text-[#c41010] font-semibold'
                    : trimmedLength >= 5
                      ? 'text-emerald-600 font-medium'
                      : 'text-stone-400'
                "
              >
                <template v-if="trimmedLength === 0">至少 5 字 · 0 / 300</template>
                <template v-else-if="trimmedLength < 5">
                  还差 {{ missingChars }} 字（至少 5 字）· {{ trimmedLength }} / 300
                </template>
                <template v-else>{{ trimmedLength }} / 300</template>
              </span>
            </div>
            <textarea
              ref="textareaRef"
              v-model="content"
              rows="5"
              maxlength="300"
              placeholder="聊聊你的择偶观、心动的瞬间，或向红娘老师提问（5~300 字）..."
              class="w-full rounded-2xl border border-stone-200 px-3.5 py-3 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none leading-relaxed"
            />
          </div>

          <!-- Daily Quota Exhausted Notice -->
          <div
            v-if="isDailyQuotaExhausted"
            class="rounded-2xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#9f0d0d] leading-relaxed"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {{
                isDailyLimitZero
                  ? '当前暂未开放每日发帖额度（0 / 0 次），请联系专属红娘了解或升级 VIP 解锁更多互动。'
                  : `今日发帖额度已用完（0 / ${effectiveDailyLimit ?? 0} 次），明日 00:00 将自动重置。`
              }}
            </span>
          </div>

          <!-- Compliance Notice -->
          <div class="rounded-2xl bg-[#fdf8ee] border border-[#e8cc92]/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#7a5215] leading-relaxed">
            <ShieldAlert class="w-4 h-4 text-[#c8923b] shrink-0 mt-0.5" />
            <span>
              禁止留手机号、微信号、QQ号或链接，系统自动风控拦截；发布将展示 IP 属地，请文明真诚交流。
            </span>
          </div>

          <!-- Error Alert -->
          <div
            v-if="errorMsg"
            class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>
        </form>

        <!-- Sticky Footer -->
        <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            :disabled="submitting"
            class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
            @click="handleClose"
          >
            取消
          </button>
          <button
            type="button"
            :disabled="submitting || isDailyQuotaExhausted"
            class="flex-1 min-h-[46px] rounded-xl text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition disabled:opacity-50"
            :class="
              isLengthReady && !isDailyQuotaExhausted
                ? 'bg-[#c41010] hover:bg-[#9f0d0d]'
                : 'bg-[#c41010]/75 hover:bg-[#c41010]'
            "
            @click="handleSubmit"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <span>
              {{
                submitting
                  ? '正在发布...'
                  : isDailyLimitZero
                    ? '暂未开放每日发帖'
                    : isDailyQuotaExhausted
                      ? '今日发帖已达上限'
                      : isAnonymous
                        ? '匿名发布留言'
                        : '发布留言'
              }}
            </span>
          </button>
        </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
