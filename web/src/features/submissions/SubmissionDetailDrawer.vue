<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue';
import {
  X,
  Copy,
  Check,
  Loader2,
  Globe,
  Link2,
  Share2,
  QrCode,
  Pencil,
  Sparkles,
  Printer,
  MoreHorizontal,
  Heart,
  FileText,
  ClipboardList,
} from 'lucide-vue-next';
import type { FollowupItem, SubmissionItem } from '@/types';
import { formatDateTime, getStoredToken } from '@/api/client';
import StatusBadge from '@/components/StatusBadge.vue';
import MemberStatusBadge from '@/features/membership/MemberStatusBadge.vue';
import { copyTextToClipboard } from './profileEditTypes';
import { printDesensitizedGuestBrief } from './printGuestBrief';
import SubmissionDrawerProfileTab from './SubmissionDrawerProfileTab.vue';
import SubmissionDrawerFollowupTab from './SubmissionDrawerFollowupTab.vue';
import SubmissionSmartMatchTab from './SubmissionSmartMatchTab.vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    mode: 'matchmaker' | 'admin';
    detail: SubmissionItem | null;
    loading: boolean;
    error: string;
    togglingFeaturedMap: Record<number, boolean>;
    orgName?: string;
  }>(),
  {
    orgName: '非诚勿扰婚恋',
  }
);

const emit = defineEmits<{
  close: [];
  openMembership: [item: SubmissionItem];
  openMarkPaired: [item: SubmissionItem];
  openPublish: [id: number];
  copyShareLink: [item: SubmissionItem];
  openGuestCard: [];
  openProfileEdit: [];
  openDelete: [item: SubmissionItem];
  openReassign: [];
  toggleFeatured: [item: SubmissionItem];
  followupSaved: [updated: SubmissionItem];
  commissionSaved: [msg: string];
  followupAdded: [item: FollowupItem];
  piiRevealed: [];
  revealQuotaUpdated: [payload: { used?: number; limit?: number }];
  toast: [msg: string, tone?: 'success' | 'error'];
}>();

const drawerTab = ref<'profile' | 'followup' | 'recommendations'>('profile');
const copiedCode = ref(false);
const printingBrief = ref(false);
const toolsMenuOpen = ref(false);

watch(
  () => [props.open, props.detail?.id] as const,
  ([isOpen], [prevOpen, prevId]) => {
    if (!isOpen || props.detail?.id !== prevId || !prevOpen) {
      drawerTab.value = 'profile';
      copiedCode.value = false;
      toolsMenuOpen.value = false;
    }
  }
);

async function handleCopyGuestCode(code: string) {
  const clean = code.trim();
  if (!clean) return;
  const ok = await copyTextToClipboard(clean);
  if (ok) {
    copiedCode.value = true;
    emit('toast', `已复制嘉宾编号 ${clean}`, 'success');
    window.setTimeout(() => {
      copiedCode.value = false;
    }, 1800);
  } else {
    emit('toast', '复制失败，请手动长按复制', 'error');
  }
}

async function fetchPhotoAsDataUrl(photoId: string): Promise<string | undefined> {
  try {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/media/${encodeURIComponent(photoId)}?type=thumb&variant=thumb`, {
      headers,
      credentials: 'include',
    });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

async function handlePrintBrief() {
  if (!props.detail || printingBrief.value) return;
  toolsMenuOpen.value = false;
  printingBrief.value = true;
  try {
    const photos = props.detail.photos || [];
    const preferredPhoto = photos.find((p) => p.photoType === 'showcase') || photos[0];
    const photoDataUrl = preferredPhoto ? await fetchPhotoAsDataUrl(preferredPhoto.id) : undefined;
    const opened = printDesensitizedGuestBrief(props.detail, photoDataUrl, props.orgName);
    if (!opened) {
      emit('toast', '浏览器拦截了打印弹窗，请允许本站弹窗后重试', 'error');
    }
  } finally {
    printingBrief.value = false;
  }
}

function triggerTool(action: () => void) {
  toolsMenuOpen.value = false;
  action();
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open) {
    emit('close');
  }
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      window.addEventListener('keydown', handleKeydown);
    } else {
      window.removeEventListener('keydown', handleKeydown);
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open"
        class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-5 lg:p-8"
        @click.self="emit('close')"
      >
        <div
          class="spring-sheet-panel relative w-full h-[100dvh] sm:h-[88dvh] sm:max-h-[860px] sm:rounded-3xl sm:border sm:border-slate-200/80 shadow-2xl flex flex-col overflow-hidden"
          :class="
            mode === 'admin'
              ? 'sm:max-w-3xl lg:max-w-4xl bg-white'
              : 'sm:max-w-3xl lg:max-w-4xl bg-[#faf8f7]'
          "
          @click="toolsMenuOpen = false"
        >
        <!-- Slim Compact Header (Max 2 Lines) -->
        <div
          class="px-4 sm:px-5 py-3 border-b border-slate-200/80 flex items-start justify-between gap-2.5 bg-white shrink-0"
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span v-if="mode === 'admin' && detail" class="text-xs font-mono text-slate-400">
                #{{ detail.id }}
              </span>
              <h2 class="text-base sm:text-lg font-bold text-slate-900 truncate">
                {{ detail ? detail.fullName : '客户档案详情' }}
              </h2>
              <button
                v-if="detail?.guestCode"
                type="button"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white font-mono text-[11px] font-semibold tracking-wide transition cursor-pointer"
                title="点击复制嘉宾编号"
                @click="handleCopyGuestCode(detail.guestCode)"
              >
                <span>{{ detail.guestCode }}</span>
                <Check v-if="copiedCode" class="w-3 h-3 text-emerald-400" />
                <Copy v-else class="w-3 h-3 text-slate-300" />
              </button>
              <StatusBadge
                v-if="detail"
                :status="detail.status"
                :is-collision="detail.isCollision"
                :is-paired="detail.isPaired"
              />
              <MemberStatusBadge
                v-if="detail"
                :tier="detail.memberTier"
                :status="detail.memberStatus"
                :days-left="detail.memberDaysLeft"
              />
            </div>
            <div v-if="detail" class="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-slate-400">
              <span>提交于 {{ formatDateTime(detail.createdAt) }}</span>
              <span
                v-if="detail.isPaired && detail.pairedPartnerLabel"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 text-pink-700 font-medium"
              >
                💕 已与 {{ detail.pairedPartnerLabel }} 牵手
              </span>
            </div>
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <!-- Collapsible Tools Popover -->
            <div v-if="detail && !(mode === 'matchmaker' && loading)" class="relative" @click.stop>
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition min-h-[38px] cursor-pointer"
                :aria-expanded="toolsMenuOpen"
                @click="toolsMenuOpen = !toolsMenuOpen"
              >
                <MoreHorizontal class="w-4 h-4" />
                <span>工具</span>
              </button>

              <div
                v-if="toolsMenuOpen"
                class="absolute right-0 top-full mt-1.5 w-48 rounded-2xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-40 text-xs"
              >
                <button
                  type="button"
                  class="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-700 hover:bg-rose-50 hover:text-rose-700 font-medium transition cursor-pointer"
                  @click="triggerTool(() => emit('openGuestCard'))"
                >
                  <QrCode v-if="mode === 'admin'" class="w-4 h-4 text-teal-600 shrink-0" />
                  <Share2 v-else class="w-4 h-4 text-rose-500 shrink-0" />
                  <span>生成脱敏推荐卡</span>
                </button>
                <button
                  v-if="detail.guestPublicVisible && !detail.isPaired"
                  type="button"
                  class="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-700 hover:bg-violet-50 hover:text-violet-700 font-medium transition cursor-pointer"
                  @click="triggerTool(() => emit('copyShareLink', detail!))"
                >
                  <Link2 class="w-4 h-4 text-violet-600 shrink-0" />
                  <span>复制单嘉宾名片链接</span>
                </button>
                <button
                  type="button"
                  :disabled="printingBrief"
                  class="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left text-slate-700 hover:bg-amber-50 hover:text-amber-800 font-medium transition disabled:opacity-50 cursor-pointer"
                  @click="handlePrintBrief"
                >
                  <Loader2 v-if="printingBrief" class="w-4 h-4 animate-spin text-amber-600 shrink-0" />
                  <Printer v-else class="w-4 h-4 text-amber-600 shrink-0" />
                  <span>打印线下约见简报</span>
                </button>
                <div class="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  class="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-left font-medium transition cursor-pointer"
                  :class="detail.isPaired ? 'text-pink-700 hover:bg-pink-50' : 'text-slate-700 hover:bg-pink-50 hover:text-pink-700'"
                  @click="triggerTool(() => emit('openMarkPaired', detail!))"
                >
                  <Heart class="w-4 h-4 text-pink-500 shrink-0" />
                  <span>{{ detail.isPaired ? '查看 / 解除脱单状态' : '标记为已脱单' }}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition min-w-[38px] min-h-[38px] flex items-center justify-center cursor-pointer"
              aria-label="关闭详情"
              @click="emit('close')"
            >
              <X class="w-5 h-5" />
            </button>
          </div>
        </div>

        <!-- 3 Clear Task Tabs -->
        <div
          v-if="detail && !(mode === 'matchmaker' && loading)"
          class="bg-white px-4 sm:px-5 py-2 border-b border-slate-100 flex items-center gap-2 shrink-0 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap cursor-pointer min-h-[36px]"
            :class="
              drawerTab === 'profile'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            "
            @click="drawerTab = 'profile'"
          >
            <FileText class="w-3.5 h-3.5" />
            <span>档案</span>
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap cursor-pointer min-h-[36px]"
            :class="
              drawerTab === 'followup'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
            "
            @click="drawerTab = 'followup'"
          >
            <ClipboardList class="w-3.5 h-3.5" />
            <span>跟进记录</span>
          </button>

          <button
            v-if="!detail.isPaired && detail.status !== 'invalid'"
            type="button"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition whitespace-nowrap cursor-pointer min-h-[36px]"
            :class="
              drawerTab === 'recommendations'
                ? 'bg-gradient-to-r from-rose-600 to-amber-500 text-white shadow-2xs'
                : 'bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100/70'
            "
            @click="drawerTab = 'recommendations'"
          >
            <Sparkles class="w-3.5 h-3.5" />
            <span>智能找对象</span>
          </button>
        </div>

        <!-- Scrollable Body -->
        <div class="flex-1 overflow-y-auto p-3.5 sm:p-5 bg-[#faf9f8]">
          <div v-if="loading && !detail" class="py-20 text-center space-y-2 text-slate-400">
            <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
            <p class="text-xs">正在读取加密档案...</p>
          </div>

          <div
            v-else-if="error && !detail"
            class="bg-white rounded-2xl p-6 text-center text-sm text-rose-600"
          >
            {{ error }}
          </div>

          <template v-else-if="detail">
            <div v-if="error" class="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700">
              {{ error }}
            </div>

            <SubmissionSmartMatchTab
              v-if="drawerTab === 'recommendations' && !detail.isPaired && detail.status !== 'invalid'"
              :mode="mode"
              :submission="detail"
              :active="drawerTab === 'recommendations'"
              @toast="(msg, tone) => emit('toast', msg, tone)"
            />

            <SubmissionDrawerFollowupTab
              v-else-if="drawerTab === 'followup'"
              :mode="mode"
              :detail="detail"
              @followup-saved="emit('followupSaved', $event)"
              @followup-added="emit('followupAdded', $event)"
            />

            <SubmissionDrawerProfileTab
              v-else
              :mode="mode"
              :detail="detail"
              :loading="loading"
              :toggling-featured="Boolean(togglingFeaturedMap[detail.id])"
              @open-membership="emit('openMembership', $event)"
              @open-profile-edit="emit('openProfileEdit')"
              @open-reassign="emit('openReassign')"
              @open-delete="emit('openDelete', $event)"
              @toggle-featured="emit('toggleFeatured', $event)"
              @password-reset="emit('followupSaved', $event)"
              @commission-saved="emit('commissionSaved', $event)"
              @pii-revealed="emit('piiRevealed')"
              @reveal-quota-updated="emit('revealQuotaUpdated', $event)"
              @toast="(msg, tone) => emit('toast', msg, tone)"
            />
          </template>
        </div>

        <!-- Sticky Thumb-Zone Bottom Dual Primary Actions -->
        <div
          v-if="detail && !(mode === 'matchmaker' && loading)"
          class="bg-white px-4 sm:px-5 py-3 border-t border-slate-200/80 flex items-center gap-2.5 shrink-0 pb-safe safe-bottom"
        >
          <button
            type="button"
            class="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition min-h-[44px] cursor-pointer"
            @click="emit('openProfileEdit')"
          >
            <Pencil class="w-4 h-4 text-rose-600" />
            <span>补录 / 编辑资料</span>
          </button>

          <button
            v-if="detail.isPaired"
            type="button"
            class="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-pink-300 bg-pink-50 hover:bg-pink-100 text-pink-700 text-xs sm:text-sm font-semibold transition min-h-[44px] cursor-pointer"
            @click="emit('openMarkPaired', detail)"
          >
            <span>💕 管理脱单状态</span>
          </button>

          <button
            v-else
            type="button"
            class="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition min-h-[44px] cursor-pointer"
            :class="
              detail.guestPublicVisible
                ? 'border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                : 'bg-gradient-to-r from-[#c41010] to-[#e11d48] hover:opacity-95 text-white shadow-xs'
            "
            @click="emit('openPublish', detail.id)"
          >
            <Globe class="w-4 h-4" />
            <span>{{ detail.guestPublicVisible ? '管理交友圈展示' : '发布到交友圈' }}</span>
          </button>
        </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
