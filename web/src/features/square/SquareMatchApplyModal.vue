<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRouter, RouterLink } from 'vue-router';
import {
  Send,
  X,
  Lock,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Check,
  Copy,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Crown,
} from 'lucide-vue-next';
import type { PublicGuestCard, ClientMatchRequestItem } from '@/types';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

interface CreateMatchRequestResponse {
  ok: true;
  request: ClientMatchRequestItem;
  matchmakerName: string;
  contactWechat: string;
}

type VipGateReason = 'VIP_REQUIRED' | 'VIP_QUOTA_EXHAUSTED';

const props = defineProps<{
  open: boolean;
  target: PublicGuestCard | null;
  resolvedJoinUrl: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submitted'): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const matchNote = ref('');
const matchSubmitting = ref(false);
const matchError = ref('');
const matchSuccess = ref<CreateMatchRequestResponse | null>(null);
const vipGateReason = ref<VipGateReason | null>(null);
const vipGateMessage = ref('');
const copiedWechat = ref(false);
const copiedGuestCode = ref(false);

const isActiveVip = computed(() => {
  const status = clientAuth.profile?.memberStatus;
  return status === 'active' || status === 'expiring_soon';
});

const showProactiveVipNotice = computed(() => {
  if (!clientAuth.isLoggedIn || isActiveVip.value) return false;
  return Boolean(clientAuth.bootstrap.vipRequireForMatchRequest);
});

const freeMatchQuota = computed(() =>
  Math.max(0, Number(clientAuth.bootstrap.freeMatchRequestQuota ?? 0))
);

const vipQuotaExhaustedLocally = computed(() => {
  if (!isActiveVip.value) return false;
  const total = Math.max(0, Number(clientAuth.profile?.memberQuotaTotal ?? 0));
  const used = Math.max(0, Number(clientAuth.profile?.memberQuotaUsed ?? 0));
  return total > 0 && used >= total;
});

watch(
  () => [props.open, props.target?.guestCode] as const,
  ([isOpen]) => {
    if (isOpen) {
      matchNote.value = '';
      matchError.value = '';
      matchSuccess.value = null;
      vipGateReason.value = null;
      vipGateMessage.value = '';
      copiedWechat.value = false;
      copiedGuestCode.value = false;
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

async function handleCopyMatchmakerWechat() {
  const wx = matchSuccess.value?.contactWechat || clientAuth.profile?.ownerMatchmakerWechat || '';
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
      targetGuestCode: props.target?.guestCode,
      contextNote:
        vipGateReason.value === 'VIP_REQUIRED'
          ? '人工牵线 VIP 门槛引导'
          : vipGateReason.value === 'VIP_QUOTA_EXHAUSTED'
            ? '人工牵线额度用完续费'
            : '提交牵线意向后联系红娘',
    });
    setTimeout(() => {
      copiedWechat.value = false;
    }, 2400);
  }
}

async function handleCopyTargetGuestCode() {
  const code = props.target?.guestCode || '';
  if (!code) return;
  if (await copyText(code)) {
    copiedGuestCode.value = true;
    setTimeout(() => {
      copiedGuestCode.value = false;
    }, 2400);
  }
}

function goToMembershipCenter() {
  emit('close');
  void router.push('/client/me');
}

async function submitMatchRequest() {
  if (!props.target || matchSubmitting.value) return;
  matchError.value = '';
  vipGateReason.value = null;
  vipGateMessage.value = '';
  matchSubmitting.value = true;
  try {
    const res = await clientPost<CreateMatchRequestResponse>('/api/client/match-requests', {
      toGuestCode: props.target.guestCode,
      note: matchNote.value.trim() || undefined,
    });
    matchSuccess.value = res;
    void clientAuth.fetchMe(true);
    emit('submitted');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      matchError.value = '登录状态已过期，请重新登录后再发起牵线申请';
    } else if (
      err instanceof ApiError &&
      err.status === 403 &&
      (err.code === 'VIP_REQUIRED' || err.code === 'VIP_QUOTA_EXHAUSTED')
    ) {
      vipGateReason.value = err.code;
      vipGateMessage.value = err.message;
      void clientAuth.fetchMe(true);
    } else {
      matchError.value =
        err instanceof ApiError ? err.message : '提交牵线意向失败，请稍后重试';
    }
  } finally {
    matchSubmitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && target"
      class="fixed inset-0 z-[60] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="emit('close')"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        <!-- Mobile Sheet Handle -->
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-stone-200" />
        </div>

        <!-- Header -->
        <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between shrink-0">
          <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
            <Crown v-if="vipGateReason" class="w-4 h-4 text-[#c8923b]" />
            <Send v-else class="w-4 h-4 text-[#c41010]" />
            <span>{{ vipGateReason ? 'VIP 会员专属牵线权益' : '请专属红娘帮我牵线' }}</span>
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

        <!-- Case 1: Guest Not Logged In -->
        <div v-if="!clientAuth.isLoggedIn" class="flex-1 overflow-y-auto p-6 pb-safe space-y-5 text-center">
          <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] flex items-center justify-center mx-auto border border-[#fecaca]/70">
            <Lock class="w-7 h-7" />
          </div>
          <div class="space-y-1.5">
            <p class="text-base font-bold text-stone-900">
              想认识「{{ target.displayTitle }}」({{ target.guestCode }})？
            </p>
            <p class="text-sm text-stone-500 leading-relaxed">
              为保障每位实名嘉宾的隐私与真实性，牵线申请需由您的专属红娘一对一核验并代为对接。
            </p>
          </div>
          <div class="space-y-2.5 pt-1 pb-2">
            <button
              type="button"
              class="w-full min-h-[48px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold flex items-center justify-center gap-1.5 shadow-xs transition"
              @click="
                emit('close');
                router.push('/client/login');
              "
            >
              <span>我已登记，去登录</span>
              <ArrowRight class="w-4 h-4" />
            </button>
            <RouterLink
              :to="resolvedJoinUrl"
              class="w-full min-h-[48px] rounded-xl border border-[#e8cc92] bg-[#fdf8ee] hover:bg-[#f9edd4] text-[#9a6b1f] text-sm font-semibold flex items-center justify-center gap-1.5 transition"
              @click="emit('close')"
            >
              <Sparkles class="w-4 h-4 text-[#c8923b]" />
              <span>还没登记，先扫码填表加入</span>
            </RouterLink>
          </div>
        </div>

        <!-- Case 2: VIP Gate Paywall (403 VIP_REQUIRED or VIP_QUOTA_EXHAUSTED) -->
        <template v-else-if="vipGateReason">
          <div class="flex-1 overflow-y-auto p-5 space-y-4">
            <div class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-[#fffdf8] to-[#fef2f2] border border-[#e8cc92] p-5 text-center space-y-3">
              <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#c8923b] via-[#b87b22] to-[#c41010] text-[#fdf8ee] flex items-center justify-center mx-auto shadow-sm ring-4 ring-[#f0d7a3]/45">
                <Crown class="w-7 h-7" />
              </div>

              <div class="space-y-1.5">
                <h4 class="text-base sm:text-lg font-bold text-[#7a5215]">
                  {{
                    vipGateReason === 'VIP_REQUIRED'
                      ? '开通 VIP 解锁一对一人工牵线'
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
                <p
                  v-if="vipGateMessage"
                  class="text-[11px] text-[#9a6b1f]/90 pt-0.5"
                >
                  {{ vipGateMessage }}
                </p>
              </div>
            </div>

            <!-- Target & Exclusive Matchmaker Contact Card -->
            <div class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 p-4 space-y-3 text-sm">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs text-stone-500">心仪嘉宾</span>
                <div class="flex items-center gap-1.5 min-w-0">
                  <span class="font-bold text-stone-900 truncate">{{ target.displayTitle }}</span>
                  <span class="font-mono text-xs px-2 py-0.5 rounded-md bg-white border border-[#fecaca] text-[#c41010] shrink-0">
                    {{ target.guestCode }}
                  </span>
                </div>
              </div>

              <div
                v-if="clientAuth.profile?.ownerMatchmakerWechat"
                class="pt-2.5 border-t border-stone-200/80 flex items-center justify-between gap-2.5"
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
                  @click="handleCopyMatchmakerWechat"
                >
                  <Check v-if="copiedWechat" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  <span>{{ copiedWechat ? '已复制微信' : '复制红娘微信' }}</span>
                </button>
              </div>
            </div>
          </div>

          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
              @click="emit('close')"
            >
              暂不申请
            </button>
            <button
              type="button"
              class="flex-1 min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-[#c41010] to-[#c8923b] hover:opacity-95 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.99]"
              @click="goToMembershipCenter"
            >
              <Crown class="w-4 h-4 shrink-0" />
              <span class="truncate">查看我的会员权益 / 联系专属红娘</span>
            </button>
          </div>
        </template>

        <!-- Case 3: Submitted Successfully -->
        <template v-else-if="matchSuccess">
          <div class="flex-1 overflow-y-auto p-6 space-y-5">
            <div class="text-center space-y-2">
              <div class="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 class="w-8 h-8" />
              </div>
              <h4 class="text-lg font-bold text-stone-900">牵线意向已送达专属红娘</h4>
              <p class="text-xs sm:text-sm text-stone-500">
                红娘老师已收到提醒，将尽快为您了解双方意向并一对一牵线。
              </p>
            </div>

            <div class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 p-4 space-y-3 text-sm">
              <div class="flex items-center justify-between gap-2">
                <span class="text-stone-500">目标嘉宾编号</span>
                <div class="flex items-center gap-2">
                  <span class="font-mono font-bold text-stone-900">{{ target.guestCode }}</span>
                  <button
                    type="button"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition"
                    :class="
                      copiedGuestCode
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    "
                    @click="handleCopyTargetGuestCode"
                  >
                    <Check v-if="copiedGuestCode" class="w-3.5 h-3.5" />
                    <Copy v-else class="w-3.5 h-3.5" />
                    {{ copiedGuestCode ? '已复制' : '复制编号' }}
                  </button>
                </div>
              </div>

              <div class="flex items-center justify-between gap-2">
                <span class="text-stone-500">您的专属红娘</span>
                <span class="font-bold text-[#c41010]">
                  {{ matchSuccess.matchmakerName || clientAuth.profile?.ownerMatchmakerName }}
                </span>
              </div>

              <div
                v-if="matchSuccess.contactWechat || clientAuth.profile?.ownerMatchmakerWechat"
                class="pt-2 border-t border-stone-200/80 flex items-center justify-between gap-2"
              >
                <div class="min-w-0">
                  <div class="text-[11px] text-stone-400">专属红娘微信号</div>
                  <div class="font-bold text-stone-900 select-all break-all">
                    {{ matchSuccess.contactWechat || clientAuth.profile?.ownerMatchmakerWechat }}
                  </div>
                </div>
                <button
                  type="button"
                  class="shrink-0 inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl text-white text-xs font-semibold transition"
                  :class="copiedWechat ? 'bg-emerald-600' : 'bg-[#c41010] hover:bg-[#9f0d0d]'"
                  @click="handleCopyMatchmakerWechat"
                >
                  <Check v-if="copiedWechat" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copiedWechat ? '已复制微信号' : '复制微信号' }}
                </button>
              </div>
            </div>
          </div>

          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe grid grid-cols-2 gap-2.5 shrink-0">
            <button
              type="button"
              class="min-h-[46px] rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 text-sm font-semibold transition"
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
              继续逛交友圈
            </button>
          </div>
        </template>

        <!-- Case 4: Logged In Form -->
        <template v-else>
          <form
            id="square-match-apply-form"
            class="flex-1 overflow-y-auto p-5 space-y-4"
            @submit.prevent="submitMatchRequest"
          >
            <!-- Proactive VIP Policy Hint (non-blocking, server remains authoritative) -->
            <div
              v-if="showProactiveVipNotice"
              class="rounded-2xl bg-gradient-to-r from-[#fdf8ee] to-[#fef2f2]/85 border border-[#e8cc92] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#7a5215] leading-relaxed"
            >
              <Crown class="w-4 h-4 text-[#c8923b] shrink-0 mt-0.5" />
              <span>
                <template v-if="freeMatchQuota > 0">
                  普通嘉宾可免费体验 <strong>{{ freeMatchQuota }}</strong> 次人工牵线；升级 VIP 享专属红娘高频一对一牵线与线下约见安排。
                </template>
                <template v-else>
                  人工牵线与线下安排见面为 <strong>VIP 会员专属服务</strong>，开通 VIP 后即可由专属红娘一对一推进。
                </template>
              </span>
            </div>

            <div
              v-else-if="vipQuotaExhaustedLocally"
              class="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900 leading-relaxed"
            >
              <AlertCircle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>您当前 VIP 套餐的人工牵线次数已用完，如需继续牵线可联系专属红娘续费或追加次数。</span>
            </div>

            <div class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 p-3.5 flex items-center justify-between gap-3">
              <div class="min-w-0">
                <div class="text-xs text-stone-500">申请牵线对象</div>
                <div class="font-bold text-stone-900 mt-0.5 flex items-center gap-2 flex-wrap">
                  <span>{{ target.displayTitle }}</span>
                  <span class="font-mono text-xs px-2 py-0.5 rounded-md bg-white border border-[#fecaca] text-[#c41010]">
                    {{ target.guestCode }}
                  </span>
                </div>
              </div>
              <span
                v-if="target.isMutual"
                class="shrink-0 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#c41010] to-[#c8923b] text-white text-xs font-bold"
              >
                🔥 互相心动
              </span>
            </div>

            <div class="text-xs text-stone-500 bg-stone-50 rounded-xl px-3.5 py-2.5 flex items-center gap-2">
              <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                将由您的专属红娘 <strong class="text-stone-800">{{ clientAuth.profile?.ownerMatchmakerName }}</strong> 一对一跟进并为您保护隐私。
              </span>
            </div>

            <div>
              <label class="block text-sm font-medium text-stone-700 mb-1.5">
                给红娘老师的留言 <span class="text-xs font-normal text-stone-400">（选填）</span>
              </label>
              <textarea
                v-model="matchNote"
                rows="4"
                maxlength="300"
                placeholder="最多 300 字，例如：觉得三观和城市很合拍，麻烦红娘老师帮忙了解下"
                class="w-full rounded-xl border border-stone-200 px-3.5 py-3 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
              />
              <div class="text-right text-[11px] text-stone-400 mt-0.5">
                {{ matchNote.length }} / 300
              </div>
            </div>

            <div
              v-if="matchError"
              class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
              <span>{{ matchError }}</span>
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
              form="square-match-apply-form"
              :disabled="matchSubmitting"
              class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition"
            >
              <Loader2 v-if="matchSubmitting" class="w-4 h-4 animate-spin" />
              <span>{{ matchSubmitting ? '正在发送给红娘...' : '提交牵线意向' }}</span>
            </button>
          </div>
        </template>
      </div>
    </div>
  </Teleport>
</template>
