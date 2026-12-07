<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  X,
  Heart,
  Users,
  UserCheck,
  Calendar,
  Sparkles,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Link2,
  Unlink,
  Info,
} from 'lucide-vue-next';
import type {
  SubmissionItem,
  MarkPairedPayload,
  MarkPairedResponse,
  UnpairResponse,
} from '@/types';
import { apiPost, apiDelete, ApiError } from '@/api/client';

export interface MarkPairedSavedEvent {
  submission: SubmissionItem;
  partnerSubmission?: SubmissionItem | null;
  message: string;
}

const props = defineProps<{
  open: boolean;
  mode: 'matchmaker' | 'admin';
  submission: SubmissionItem | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', payload: MarkPairedSavedEvent): void;
}>();

function getTodayDateStr(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const partnerMode = ref<'internal' | 'external'>('internal');
const partnerGuestCode = ref('');
const partnerLabel = ref('');
const celebratedDate = ref(getTodayDateStr());
const publishToBanner = ref(true);
const message = ref('');

const submitting = ref(false);
const errorMsg = ref('');

const isAlreadyPaired = computed(() => Boolean(props.submission?.isPaired));

const pairedDateDisplay = computed(() => {
  const raw = props.submission?.pairedAt?.trim();
  if (!raw) return '已归档';
  return raw.slice(0, 10);
});

const hasInternalPartner = computed(() =>
  Boolean(props.submission?.pairedPartnerCode?.trim())
);

function resetForm() {
  partnerMode.value = 'internal';
  partnerGuestCode.value = '';
  partnerLabel.value = '';
  celebratedDate.value = getTodayDateStr();
  publishToBanner.value = true;
  message.value = '';
  errorMsg.value = '';
}

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      resetForm();
    }
  },
  { immediate: true }
);

function handlePartnerCodeInput(e: Event) {
  const input = e.target as HTMLInputElement;
  partnerGuestCode.value = input.value.toUpperCase();
  errorMsg.value = '';
}

function handleClose() {
  if (submitting.value) return;
  emit('close');
}

async function handlePairSubmit() {
  if (!props.submission || submitting.value) return;
  errorMsg.value = '';

  const cleanCode = partnerGuestCode.value.trim().toUpperCase();
  if (partnerMode.value === 'internal') {
    if (!cleanCode) {
      errorMsg.value = '请输入站内对方嘉宾编号（如 FC-XXXXXX），或切换为「站外 / 线下有缘人」';
      return;
    }
    if (
      props.submission.guestCode &&
      cleanCode === props.submission.guestCode.trim().toUpperCase()
    ) {
      errorMsg.value = '对方嘉宾编号不能与当前嘉宾相同，请核对后重新输入';
      return;
    }
  }

  const trimmedMsg = message.value.trim();
  if (trimmedMsg.length > 160) {
    errorMsg.value = '自定义喜报展示文案不能超过 160 字';
    return;
  }

  const payload: MarkPairedPayload = {
    partnerMode: partnerMode.value,
    celebratedDate: celebratedDate.value.trim() || getTodayDateStr(),
    publishToBanner: publishToBanner.value,
  };

  if (partnerMode.value === 'internal') {
    payload.partnerGuestCode = cleanCode;
  } else if (partnerLabel.value.trim()) {
    payload.partnerLabel = partnerLabel.value.trim();
  }

  if (trimmedMsg) {
    payload.message = trimmedMsg;
  }

  submitting.value = true;
  try {
    const res = await apiPost<MarkPairedResponse>(
      `/api/${props.mode}/submissions/${props.submission.id}/pair`,
      payload
    );

    const updatedSub = res.submission;
    const partnerSub = res.partnerSubmission ?? null;
    const successText = partnerSub
      ? `已联动标记「${updatedSub.fullName}」与「${partnerSub.fullName}」为「💕 已脱单」并撤出大厅`
      : `已将「${updatedSub.fullName}」标记为「💕 已脱单」并自动撤出交友圈大厅`;

    emit('saved', {
      submission: updatedSub,
      partnerSubmission: partnerSub,
      message: successText,
    });
    emit('close');
  } catch (err) {
    errorMsg.value =
      err instanceof ApiError ? err.message : '标记已脱单失败，请核对信息后重试';
  } finally {
    submitting.value = false;
  }
}

async function handleUnpairSubmit() {
  if (!props.submission || submitting.value) return;
  errorMsg.value = '';

  submitting.value = true;
  try {
    const res = await apiDelete<UnpairResponse>(
      `/api/${props.mode}/submissions/${props.submission.id}/pair`
    );

    const restoredCount = Array.isArray(res.restoredSubmissionIds)
      ? res.restoredSubmissionIds.length
      : 1;
    const successText =
      restoredCount > 1
        ? '已删除统一脱单记录，双方嘉宾均已同步恢复为单身状态'
        : `已取消「${props.submission.fullName}」的脱单状态，恢复为单身`;

    emit('saved', {
      submission: res.submission,
      partnerSubmission: null,
      message: successText,
    });
    emit('close');
  } catch (err) {
    errorMsg.value =
      err instanceof ApiError ? err.message : '解除脱单状态失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}

function handleWindowKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open && !submitting.value) {
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-[65] bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="handleClose"
    >
      <div
        class="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200/80 w-full sm:max-w-lg max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <!-- Modal Header -->
        <div
          class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-pink-50/90 via-rose-50/55 to-amber-50/45"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div
              class="w-9 h-9 rounded-xl bg-gradient-to-br from-pink-500 to-rose-600 text-white flex items-center justify-center shrink-0 shadow-2xs"
            >
              <Heart class="w-4.5 h-4.5 fill-white/25" />
            </div>
            <div class="min-w-0">
              <h3 class="text-sm sm:text-base font-bold text-slate-900 truncate">
                <template v-if="isAlreadyPaired">
                  统一脱单档案 · {{ submission.guestCode }} {{ submission.fullName }}
                </template>
                <template v-else>
                  标记「💕 已脱单」 · {{ submission.guestCode }} {{ submission.fullName }}
                </template>
              </h3>
              <p class="text-[11px] text-slate-500 truncate">
                <template v-if="isAlreadyPaired">
                  查看关联牵手信息或解除脱单状态恢复单身
                </template>
                <template v-else>
                  支持站内嘉宾双向联动脱单，或线下/站外有缘人单方归档
                </template>
              </p>
            </div>
          </div>

          <button
            type="button"
            :disabled="submitting"
            class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white/80 transition cursor-pointer disabled:opacity-40"
            aria-label="关闭弹窗"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- ==================== MODE A: Mark as Paired Form ==================== -->
        <form
          v-if="!isAlreadyPaired"
          class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
          @submit.prevent="handlePairSubmit"
        >
          <!-- Unified Single Record Info Banner -->
          <div
            class="rounded-xl bg-amber-50/85 border border-amber-200/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900 leading-relaxed"
          >
            <Info class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              一对仅保存 <strong>1 条统一脱单记录</strong>，绝不在两人名下重复建档；站内配对将一次联动双方自动撤出交友圈大厅。
            </span>
          </div>

          <!-- Partner Mode 2-Tab Switch -->
          <div class="space-y-2">
            <label class="block text-xs font-bold text-slate-700">牵手对象来源</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                class="text-left rounded-xl border p-3 transition cursor-pointer space-y-1"
                :class="
                  partnerMode === 'internal'
                    ? 'bg-pink-50/80 border-pink-500 ring-1 ring-pink-400/30'
                    : 'bg-white border-slate-200 hover:border-pink-300'
                "
                @click="
                  partnerMode = 'internal';
                  errorMsg = '';
                "
              >
                <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <Users
                    class="w-3.5 h-3.5 shrink-0"
                    :class="partnerMode === 'internal' ? 'text-pink-600' : 'text-slate-400'"
                  />
                  <span>站内嘉宾牵手</span>
                  <span
                    class="px-1.5 py-0.5 rounded-full bg-pink-600 text-white text-[10px] font-semibold"
                  >
                    推荐
                  </span>
                </div>
                <p class="text-[11px] text-slate-500">一对同步下架 · 统一生成 1 条记录</p>
              </button>

              <button
                type="button"
                class="text-left rounded-xl border p-3 transition cursor-pointer space-y-1"
                :class="
                  partnerMode === 'external'
                    ? 'bg-amber-50/80 border-amber-500 ring-1 ring-amber-400/30'
                    : 'bg-white border-slate-200 hover:border-amber-300'
                "
                @click="
                  partnerMode = 'external';
                  errorMsg = '';
                "
              >
                <div class="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <UserCheck
                    class="w-3.5 h-3.5 shrink-0"
                    :class="partnerMode === 'external' ? 'text-amber-600' : 'text-slate-400'"
                  />
                  <span>站外 / 线下有缘人</span>
                </div>
                <p class="text-[11px] text-slate-500">单方撤出大厅 · 登记线下牵手喜讯</p>
              </button>
            </div>
          </div>

          <!-- Internal Partner Guest Code Input -->
          <div
            v-if="partnerMode === 'internal'"
            class="rounded-xl bg-pink-50/45 border border-pink-200/75 p-3.5 space-y-2"
          >
            <label class="flex items-center justify-between gap-2 text-xs font-bold text-pink-950">
              <span class="inline-flex items-center gap-1.5">
                <Link2 class="w-3.5 h-3.5 text-pink-600" />
                对方嘉宾编号 <span class="text-rose-500">*</span>
              </span>
              <span class="text-[11px] font-normal text-pink-700">自动转大写</span>
            </label>
            <input
              :value="partnerGuestCode"
              type="text"
              maxlength="32"
              placeholder="如 FC-XXXXXX"
              class="w-full rounded-xl border border-pink-200 bg-white px-3.5 py-2.5 text-sm font-mono font-semibold uppercase tracking-wide text-slate-900 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-pink-500 focus:ring-2 focus:ring-pink-100"
              @input="handlePartnerCodeInput"
            />
            <p class="text-[11px] text-pink-800/85 leading-relaxed">
              输入站内另一位嘉宾编号，提交一次即同时标记双方已脱单并撤出大厅。
            </p>
          </div>

          <!-- External Partner Masked Label Input -->
          <div
            v-else
            class="rounded-xl bg-amber-50/45 border border-amber-200/75 p-3.5 space-y-2"
          >
            <label class="block text-xs font-bold text-amber-950">
              对方脱敏称呼（选填）
            </label>
            <input
              v-model="partnerLabel"
              type="text"
              maxlength="60"
              placeholder="默认：线下有缘人，例如 线下94年王先生"
              class="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
            />
            <p class="text-[11px] text-amber-800/85">
              严禁填写真实全名或手机号；留空将默认记录为「线下有缘人」。
            </p>
          </div>

          <!-- Celebrated Date -->
          <div class="space-y-1">
            <label class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Calendar class="w-3.5 h-3.5 text-rose-500" />
              牵手日期
            </label>
            <input
              v-model="celebratedDate"
              type="date"
              class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <!-- Publish to Banner Toggle -->
          <label
            class="flex items-start gap-2.5 rounded-xl border p-3.5 cursor-pointer select-none transition"
            :class="
              publishToBanner
                ? 'bg-gradient-to-r from-amber-50/85 to-rose-50/60 border-amber-200/90'
                : 'bg-slate-50/80 border-slate-200'
            "
          >
            <input
              v-model="publishToBanner"
              type="checkbox"
              class="mt-0.5 h-4 w-4 rounded border-amber-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
            />
            <span class="min-w-0">
              <span class="inline-flex items-center gap-1 text-xs font-bold text-slate-900">
                <Sparkles class="w-3.5 h-3.5 text-amber-500 shrink-0" />
                同步展示到交友圈顶部「真实牵手喜报」滚动条
              </span>
              <span class="block text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                取消勾选则仅作内部脱单归档，不对外滚动播报
              </span>
            </span>
          </label>

          <!-- Custom Celebration Message -->
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-bold text-slate-700">自定义喜报展示文案（选填）</label>
              <span
                class="text-[11px] tabular-nums"
                :class="message.length > 150 ? 'text-rose-600 font-semibold' : 'text-slate-400'"
              >
                {{ message.length }} / 160
              </span>
            </div>
            <textarea
              v-model="message"
              rows="2"
              maxlength="160"
              placeholder="留空将自动生成脱敏喜报，不含真实全名与手机号"
              class="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
            />
          </div>

          <!-- Inline Error -->
          <div
            v-if="errorMsg"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2 font-medium"
          >
            <AlertCircle class="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>

          <!-- Footer Buttons -->
          <div class="sticky bottom-0 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3 bg-white border-t border-slate-100 flex items-center justify-end gap-2 pb-safe">
            <button
              type="button"
              :disabled="submitting"
              class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-600 transition cursor-pointer min-h-[44px]"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="submitting"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-rose-600 hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold shadow-2xs transition cursor-pointer min-h-[44px]"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <Heart v-else class="w-4 h-4 fill-white/25" />
              <span>{{ submitting ? '保存中...' : '确认标记已脱单' }}</span>
            </button>
          </div>
        </form>

        <!-- ==================== MODE B: Already Paired View & Unpair ==================== -->
        <div v-else class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <!-- Warm Pink/Gold Paired Info Card -->
          <div
            class="rounded-2xl bg-gradient-to-br from-pink-50 via-rose-50/70 to-amber-50/80 border border-pink-200/90 p-4 space-y-3"
          >
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-pink-600 text-white text-xs font-bold shadow-2xs"
              >
                💕 已脱单归档
              </span>
              <span
                v-if="submission.pairedStoryId"
                class="text-xs font-mono font-semibold text-amber-800 bg-amber-100/80 border border-amber-200/80 px-2 py-0.5 rounded-lg"
              >
                统一脱单记录编号：#{{ submission.pairedStoryId }}
              </span>
            </div>

            <div class="space-y-2 text-xs sm:text-sm">
              <div class="flex items-center justify-between gap-2 py-1.5 border-b border-pink-200/50">
                <span class="text-slate-500">脱单日期</span>
                <span class="font-semibold text-slate-900 tabular-nums">{{ pairedDateDisplay }}</span>
              </div>

              <div class="flex items-center justify-between gap-2 py-1.5">
                <span class="text-slate-500 shrink-0">关联脱单对象</span>
                <div class="flex items-center gap-1.5 flex-wrap justify-end">
                  <span
                    v-if="hasInternalPartner"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-rose-600 to-amber-500 text-white text-[10px] font-bold"
                  >
                    站内一对
                  </span>
                  <span
                    v-if="submission.pairedPartnerCode"
                    class="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-semibold"
                  >
                    {{ submission.pairedPartnerCode }}
                  </span>
                  <strong class="font-bold text-pink-900">
                    {{ submission.pairedPartnerLabel || '线下有缘人' }}
                  </strong>
                </div>
              </div>
            </div>
          </div>

          <!-- Clear Unpair Warning -->
          <div
            class="rounded-xl bg-amber-50/90 border border-amber-200 px-3.5 py-3 flex items-start gap-2.5 text-xs text-amber-900 leading-relaxed"
          >
            <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div class="space-y-1">
              <p class="font-bold">解除脱单说明</p>
              <p v-if="hasInternalPartner">
                解除后将删除该条统一脱单记录，并<strong>同步将双方嘉宾恢复为单身状态</strong>（不会自动重新上墙）。
              </p>
              <p v-else>
                解除后将删除该条统一脱单记录，并将该嘉宾恢复为单身状态（不会自动重新上墙，如需公开展示请手动重新发布）。
              </p>
            </div>
          </div>

          <!-- Inline Error -->
          <div
            v-if="errorMsg"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2 font-medium"
          >
            <AlertCircle class="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>

          <!-- Footer Buttons -->
          <div class="sticky bottom-0 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3 bg-white border-t border-slate-100 flex items-center justify-end gap-2 pb-safe">
            <button
              type="button"
              :disabled="submitting"
              class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-600 transition cursor-pointer min-h-[44px]"
              @click="handleClose"
            >
              关闭
            </button>
            <button
              type="button"
              :disabled="submitting"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-semibold shadow-2xs transition cursor-pointer min-h-[44px]"
              @click="handleUnpairSubmit"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              <Unlink v-else class="w-4 h-4" />
              <span>{{ submitting ? '处理中...' : '解除脱单状态' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
