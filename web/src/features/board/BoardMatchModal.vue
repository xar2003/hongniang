<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter, RouterLink } from 'vue-router';
import {
  HeartHandshake,
  X,
  Lock,
  ArrowRight,
  Sparkles,
  Crown,
  CheckCircle2,
  Check,
  Copy,
  ShieldCheck,
  AlertCircle,
  Loader2,
} from 'lucide-vue-next';
import type { BoardPostItem } from '@/types';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

interface BoardMatchResponse {
  ok: true;
  matchmakerName?: string;
  contactWechat?: string;
  message?: string;
}

type VipGateReason = 'VIP_REQUIRED' | 'VIP_QUOTA_EXHAUSTED';

const props = defineProps<{
  open: boolean;
  post: BoardPostItem | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submitted', message: string): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const note = ref('');
const submitting = ref(false);
const errorMsg = ref('');
const successData = ref<BoardMatchResponse | null>(null);
const vipGateReason = ref<VipGateReason | null>(null);
const vipGateMessage = ref('');
const copiedWechat = ref(false);

watch(
  () => [props.open, props.post?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      note.value = '';
      errorMsg.value = '';
      successData.value = null;
      vipGateReason.value = null;
      vipGateMessage.value = '';
      copiedWechat.value = false;
    }
  }
);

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

async function handleCopyWechat() {
  const wx = successData.value?.contactWechat || clientAuth.profile?.ownerMatchmakerWechat || '';
  if (!wx) return;
  if (await copyText(wx)) {
    copiedWechat.value = true;
    const purpose =
      vipGateReason.value === 'VIP_REQUIRED'
        ? 'vip_upgrade'
        : vipGateReason.value === 'VIP_QUOTA_EXHAUSTED'
          ? 'vip_renew'
          : 'match_apply';
    reportWechatCopyEvent({
      purpose,
      targetPostId: props.post?.id,
      contextNote:
        vipGateReason.value === 'VIP_REQUIRED'
          ? '树洞私密牵线 VIP 门槛引导'
          : vipGateReason.value === 'VIP_QUOTA_EXHAUSTED'
            ? '树洞私密牵线额度用完续费'
            : '树洞私密牵线后联系红娘',
    });
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2400);
  }
}

async function submitMatch() {
  if (!props.post || submitting.value) return;
  errorMsg.value = '';
  vipGateReason.value = null;
  vipGateMessage.value = '';
  submitting.value = true;
  try {
    const res = await clientPost<BoardMatchResponse>(
      `/api/client/board/${props.post.id}/match-request`,
      { note: note.value.trim() || undefined }
    );
    successData.value = res;
    void clientAuth.fetchMe(true);
    emit('submitted', res.message || '私密牵线意向已送达您的专属红娘！');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      errorMsg.value = '登录状态已过期，请重新登录后再发起私密牵线';
    } else if (
      err instanceof ApiError &&
      err.status === 403 &&
      (err.code === 'VIP_REQUIRED' || err.code === 'VIP_QUOTA_EXHAUSTED')
    ) {
      vipGateReason.value = err.code;
      vipGateMessage.value = err.message;
      void clientAuth.fetchMe(true);
    } else {
      errorMsg.value = err instanceof ApiError ? err.message : '提交私密牵线失败，请稍后重试';
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && post"
      class="fixed inset-0 z-[60] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="emit('close')"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        <!-- Mobile Drag Handle -->
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-stone-200" />
        </div>

        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between shrink-0">
          <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
            <Crown v-if="vipGateReason" class="w-4 h-4 text-[#c8923b]" />
            <HeartHandshake v-else class="w-4 h-4 text-[#c41010]" />
            <span>{{ vipGateReason ? 'VIP 会员专属牵线权益' : '请红娘私密牵线' }}</span>
          </h3>
          <button
            type="button"
            aria-label="关闭弹窗"
            class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 min-w-[40px] min-h-[40px] flex items-center justify-center"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Case 1: Not Logged In -->
        <div v-if="!clientAuth.isLoggedIn" class="flex-1 overflow-y-auto p-6 pb-safe space-y-5 text-center">
          <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] border border-[#fecaca]/70 flex items-center justify-center mx-auto">
            <Lock class="w-7 h-7" />
          </div>
          <div class="space-y-1.5">
            <p class="text-base font-bold text-stone-900">
              对「{{ post.authorLabel }}」的留言有共鸣？
            </p>
            <p class="text-sm text-stone-500 leading-relaxed">
              登录后即可由您的专属红娘在严格保护双方匿名的前提下代为核验对接，绝不私自泄露身份。
            </p>
          </div>
          <div class="space-y-2.5 pt-1 pb-2">
            <button
              type="button"
              class="w-full min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
              @click="
                emit('close');
                router.push({ path: '/client/login', query: { redirect: '/board' } });
              "
            >
              <span>去登录发起私密牵线</span>
              <ArrowRight class="w-4 h-4" />
            </button>
            <RouterLink
              :to="clientAuth.joinFormUrl"
              class="w-full min-h-[46px] rounded-xl border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition"
              @click="emit('close')"
            >
              <Sparkles class="w-4 h-4 text-[#c8923b]" />
              <span>还没登记，免费加入交友圈</span>
            </RouterLink>
          </div>
        </div>

        <!-- Case 2: VIP Gate (403 VIP_REQUIRED / VIP_QUOTA_EXHAUSTED) -->
        <template v-else-if="vipGateReason">
          <div class="flex-1 overflow-y-auto p-5 space-y-4">
            <div class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-[#fffdf8] to-[#fef2f2] border border-[#e8cc92] p-5 text-center space-y-3">
              <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#c8923b] via-[#b87b22] to-[#c41010] text-[#fdf8ee] flex items-center justify-center mx-auto shadow-sm ring-4 ring-[#f0d7a3]/45">
                <Crown class="w-7 h-7" />
              </div>
              <div class="space-y-1.5">
                <h4 class="text-base font-bold text-[#7a5215]">
                  {{
                    vipGateReason === 'VIP_REQUIRED'
                      ? '开通 VIP 解锁红娘私密牵线'
                      : '您的人工牵线额度已用完'
                  }}
                </h4>
                <p class="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {{
                    vipGateReason === 'VIP_REQUIRED'
                      ? '人工牵线与线下安排见面为 VIP 会员专属服务，开通 VIP 即可享受专属红娘一对一深度了解、双向匹配与线下约见安排'
                      : '您当前套餐的人工牵线额度已用完，联系专属红娘续费或追加次数即可继续发起牵线'
                  }}
                </p>
                <p v-if="vipGateMessage" class="text-[11px] text-[#9a6b1f]/90">
                  {{ vipGateMessage }}
                </p>
              </div>
            </div>

            <div
              v-if="clientAuth.profile?.ownerMatchmakerWechat"
              class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 p-4 flex items-center justify-between gap-2.5"
            >
              <div class="min-w-0">
                <div class="text-[11px] text-stone-400">
                  专属红娘 · {{ clientAuth.profile.ownerMatchmakerName || '红娘顾问' }}
                </div>
                <div class="font-mono font-bold text-stone-900 select-all break-all">
                  {{ clientAuth.profile.ownerMatchmakerWechat }}
                </div>
              </div>
              <button
                type="button"
                class="shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl text-white text-xs font-semibold transition active:scale-95"
                :class="copiedWechat ? 'bg-emerald-600' : 'bg-[#c41010] hover:bg-[#9f0d0d]'"
                @click="handleCopyWechat"
              >
                <Check v-if="copiedWechat" class="w-3.5 h-3.5" />
                <Copy v-else class="w-3.5 h-3.5" />
                <span>{{ copiedWechat ? '已复制微信' : '复制红娘微信' }}</span>
              </button>
            </div>
          </div>

          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="button"
              class="flex-1 min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
              @click="
                emit('close');
                router.push('/client/me');
              "
            >
              <Crown class="w-4 h-4 shrink-0" />
              <span class="truncate">查看我的会员权益</span>
            </button>
          </div>
        </template>

        <!-- Case 3: Success -->
        <template v-else-if="successData">
          <div class="flex-1 overflow-y-auto p-6 space-y-4 text-center">
            <div class="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 class="w-8 h-8" />
            </div>
            <div class="space-y-1.5">
              <h4 class="text-lg font-bold text-stone-900">私密牵线意向已送达红娘</h4>
              <p class="text-xs sm:text-sm text-stone-500 leading-relaxed">
                红娘将为您私密评估双方条件并在征得对方同意后安排对接，全程严格保护隐私。
              </p>
            </div>

            <div
              v-if="successData.contactWechat || clientAuth.profile?.ownerMatchmakerWechat"
              class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 p-4 flex items-center justify-between gap-2.5 text-left"
            >
              <div class="min-w-0">
                <div class="text-[11px] text-stone-400">
                  专属红娘 · {{ successData.matchmakerName || clientAuth.profile?.ownerMatchmakerName }}
                </div>
                <div class="font-mono font-bold text-stone-900 select-all break-all">
                  {{ successData.contactWechat || clientAuth.profile?.ownerMatchmakerWechat }}
                </div>
              </div>
              <button
                type="button"
                class="shrink-0 inline-flex items-center gap-1 px-3.5 min-h-[40px] rounded-xl text-white text-xs font-semibold transition"
                :class="copiedWechat ? 'bg-emerald-600' : 'bg-[#c41010] hover:bg-[#9f0d0d]'"
                @click="handleCopyWechat"
              >
                <Check v-if="copiedWechat" class="w-3.5 h-3.5" />
                <Copy v-else class="w-3.5 h-3.5" />
                <span>{{ copiedWechat ? '已复制' : '复制微信' }}</span>
              </button>
            </div>
          </div>

          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              class="min-h-[46px] rounded-xl border border-stone-200 text-stone-700 text-sm font-semibold hover:bg-stone-50 transition"
              @click="
                emit('close');
                router.push({ path: '/client/me', query: { tab: 'requests' } });
              "
            >
              查看牵线进度
            </button>
            <button
              type="button"
              class="min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold transition"
              @click="emit('close')"
            >
              继续逛树洞
            </button>
          </div>
        </template>

        <!-- Case 4: Note Form -->
        <template v-else>
          <form
            id="board-match-form"
            class="flex-1 overflow-y-auto p-5 space-y-4"
            @submit.prevent="submitMatch"
          >
            <div class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 p-3.5 space-y-1.5">
              <div class="text-xs text-stone-500">
                心动留言作者：<strong class="text-stone-900">{{ post.authorLabel }}</strong>
              </div>
              <p class="text-xs text-stone-600 line-clamp-2 leading-relaxed">
                「{{ post.content }}」
              </p>
            </div>

            <div class="text-xs text-stone-500 bg-stone-50 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
              <span>系统仅将此匿名帖与您的意愿送达专属红娘，不会向对方透露您的私密信息。</span>
            </div>

            <div class="text-xs text-[#7a5215] bg-[#fdf8ee] border border-[#e8cc92]/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
              🔒 隐私保护：红娘确认双方同意进入正式牵线前，对方仍保持匿名化名，绝不提前泄露真实档案。
            </div>

            <div>
              <label class="block text-sm font-medium text-stone-700 mb-1.5">
                给红娘老师的留言 <span class="text-xs font-normal text-stone-400">（选填）</span>
              </label>
              <textarea
                v-model="note"
                rows="3"
                maxlength="200"
                placeholder="例如：很认同 TA 说的择偶观，麻烦红娘老师帮我私密了解一下"
                class="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
              />
            </div>

            <div
              v-if="errorMsg"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ errorMsg }}</span>
            </div>
          </form>

          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="submit"
              form="board-match-form"
              :disabled="submitting"
              class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <span>{{ submitting ? '正在发送给红娘...' : '提交私密牵线意向' }}</span>
            </button>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>
