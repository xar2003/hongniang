<script setup lang="ts">
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import {
  ShieldAlert,
  X,
  CheckCircle2,
  XCircle,
  Copy,
  Check,
  ArrowRight,
  Ban,
} from 'lucide-vue-next';
import type { BoardEligibilityState } from '@/types';
import { formatDateTime } from '@/api/client';
import { reportWechatCopyEvent } from '@/utils/wechatCopyTracker';

const props = defineProps<{
  open: boolean;
  eligibility: BoardEligibilityState | null;
  ownerMatchmakerName?: string;
  ownerMatchmakerWechat?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'copied', message: string): void;
}>();

const router = useRouter();
const copied = ref(false);

const isBanned = computed(
  () => Boolean(props.eligibility?.isBanned || props.eligibility?.reasonCode === 'BOARD_BANNED')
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
  const wx = (props.ownerMatchmakerWechat || '').trim();
  if (!wx) {
    emit(
      'copied',
      `请联系您的专属红娘（${props.ownerMatchmakerName || '专属红娘'}）协助完成实名核验`
    );
    return;
  }
  if (await copyText(wx)) {
    copied.value = true;
    reportWechatCopyEvent({ purpose: 'board_verify', contextNote: '留言墙实名与身份证核验' });
    emit('copied', `已复制专属红娘微信号（${wx}），打开微信添加即可加快审核！`);
    setTimeout(() => {
      copied.value = false;
    }, 2400);
  }
}

function goProfileUpdate() {
  emit('close');
  void router.push('/client/me');
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-[70] bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="emit('close')"
      >
        <div class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden">
          <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
            <span class="w-10 h-1 rounded-full bg-stone-200" />
          </div>

          <!-- Header -->
          <div class="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between gap-2 shrink-0">
            <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
              <Ban v-if="isBanned" class="w-4 h-4 text-[#c41010]" />
              <ShieldAlert v-else class="w-4 h-4 text-[#c8923b]" />
              <span>{{ isBanned ? '当前暂无法发言' : '完成实名核验后即可发言' }}</span>
            </h3>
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
          <div class="flex-1 overflow-y-auto p-5 space-y-4">
            <!-- Case 1: Banned -->
            <template v-if="isBanned">
              <div class="rounded-2xl bg-[#fef2f2] border border-[#fecaca] p-4 space-y-2 text-sm">
                <div class="font-bold text-[#9f0d0d]">您的留言墙发言权限已被限制</div>
                <p class="text-xs sm:text-sm text-[#9f0d0d]/90 leading-relaxed">
                  {{ eligibility?.banReason || eligibility?.message || '因违反社区文明规范，系统已暂时限制您的发帖与回复权限。' }}
                </p>
                <div class="text-xs text-stone-600 pt-1">
                  限制截止时间：
                  <strong class="font-mono text-stone-900">
                    {{ eligibility?.bannedUntil ? formatDateTime(eligibility.bannedUntil) : '永久限制' }}
                  </strong>
                </div>
              </div>
              <p class="text-xs text-stone-500 leading-relaxed">
                如有疑问或需要申诉，请联系您的专属红娘（{{ ownerMatchmakerName || '红娘老师' }}）协助核实处理。
              </p>
            </template>

            <!-- Case 2: Real-Name Verification Gate -->
            <template v-else>
              <div class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-white to-[#fef2f2]/65 border border-[#e8cc92] p-4 space-y-3">
                <p class="text-xs sm:text-sm text-stone-700 leading-relaxed">
                  为守护严肃真诚的相亲交流环境、杜绝营销号与虚假账号，发帖与回复需同时满足以下两项实名认证条件：
                </p>

                <div class="space-y-2">
                  <div class="flex items-center justify-between gap-2 rounded-xl bg-white/95 border border-stone-200/75 px-3.5 py-2.5 text-xs sm:text-sm">
                    <span class="font-semibold text-stone-800">1. 红娘人工核验通过</span>
                    <span
                      v-if="eligibility?.isVerified"
                      class="inline-flex items-center gap-1 text-emerald-700 font-bold"
                    >
                      <CheckCircle2 class="w-4 h-4" />
                      已通过
                    </span>
                    <span v-else class="inline-flex items-center gap-1 text-[#c41010] font-semibold">
                      <XCircle class="w-4 h-4" />
                      待核验
                    </span>
                  </div>

                  <div class="flex items-center justify-between gap-2 rounded-xl bg-white/95 border border-stone-200/75 px-3.5 py-2.5 text-xs sm:text-sm">
                    <span class="font-semibold text-stone-800">2. 已填写合法 18 位身份证</span>
                    <span
                      v-if="eligibility?.hasIdCard"
                      class="inline-flex items-center gap-1 text-emerald-700 font-bold"
                    >
                      <CheckCircle2 class="w-4 h-4" />
                      已登记
                    </span>
                    <span v-else class="inline-flex items-center gap-1 text-[#c41010] font-semibold">
                      <XCircle class="w-4 h-4" />
                      未完善
                    </span>
                  </div>
                </div>
              </div>

              <p class="text-xs text-stone-500 leading-relaxed">
                未完成核验前，您仍可免费浏览全部树洞留言与点「🌸 共鸣」。联系专属红娘核验身份证后即可立即解锁发言权限！
              </p>

              <!-- Matchmaker WeChat Quick Copy -->
              <div
                v-if="ownerMatchmakerWechat"
                class="rounded-2xl bg-[#fbf8f5] border border-stone-200/80 px-3.5 py-3 flex items-center justify-between gap-2.5"
              >
                <div class="min-w-0">
                  <div class="text-[11px] text-stone-400">
                    专属红娘 · {{ ownerMatchmakerName || '红娘老师' }}
                  </div>
                  <div class="font-mono text-sm font-bold text-stone-900 select-all break-all">
                    {{ ownerMatchmakerWechat }}
                  </div>
                </div>
                <button
                  type="button"
                  class="shrink-0 inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl text-white text-xs font-semibold transition active:scale-95"
                  :class="copied ? 'bg-emerald-600' : 'bg-[#c41010] hover:bg-[#9f0d0d]'"
                  @click="handleCopyWechat"
                >
                  <Check v-if="copied" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  <span>{{ copied ? '已复制' : '复制微信' }}</span>
                </button>
              </div>
            </template>
          </div>

          <!-- Footer -->
          <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              class="px-4 min-h-[44px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
              @click="emit('close')"
            >
              知道了
            </button>
            <button
              v-if="!isBanned"
              type="button"
              class="flex-1 min-h-[44px] px-4 rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition"
              @click="goProfileUpdate"
            >
              <span>前往我的主页完善资料</span>
              <ArrowRight class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
