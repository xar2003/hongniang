<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import {
  PartyPopper,
  Save,
  Loader2,
  AlertCircle,
  X,
  ShieldAlert,
  Zap,
  Wand2,
  Link2,
} from 'lucide-vue-next';
import type { SuccessStoryItem } from '@/types';
import { apiPost, apiPatch, ApiError } from '@/api/client';

const props = defineProps<{
  open: boolean;
  editingStory: SuccessStoryItem | null;
}>();

const emit = defineEmits<{
  close: [];
  saved: [payload: { item?: SuccessStoryItem; isEdit: boolean; message: string }];
}>();

interface StoryFormState {
  message: string;
  guestALabel: string;
  guestBLabel: string;
  guestACode: string;
  guestBCode: string;
  markGuestsPaired: boolean;
  matchmakerName: string;
  celebratedDate: string;
  isPinned: boolean;
  isVisible: boolean;
  sortOrder: number;
}

const QUICK_MESSAGE_TEMPLATES: string[] = [
  '恭喜 XX 女士与 XX 先生在 X 老师牵线下顺利牵手！',
  '喜报！95年林女士与 93年陈先生线下约见情投意合，正式牵手开启甜蜜恋情！',
  '祝贺同城优质嘉宾张女士与王先生经专属红娘精准撮合，成功牵手！',
  '又成一对！线下 VIP 嘉宾李女士与周先生初次见面相谈甚欢，已正式确认恋爱关系！',
];

function getTodayDateStr(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const modalSubmitting = ref(false);
const modalError = ref('');

const storyForm = reactive<StoryFormState>({
  message: '',
  guestALabel: '',
  guestBLabel: '',
  guestACode: '',
  guestBCode: '',
  markGuestsPaired: true,
  matchmakerName: '',
  celebratedDate: getTodayDateStr(),
  isPinned: false,
  isVisible: true,
  sortOrder: 0,
});

const hasCreateLinkedCodes = computed(
  () => Boolean(storyForm.guestACode.trim() || storyForm.guestBCode.trim())
);

function resetForm() {
  const story = props.editingStory;
  if (story) {
    storyForm.message = story.message || '';
    storyForm.guestALabel = story.guestALabel || '';
    storyForm.guestBLabel = story.guestBLabel || '';
    storyForm.guestACode = story.guestACode || '';
    storyForm.guestBCode = story.guestBCode || '';
    storyForm.markGuestsPaired = true;
    storyForm.matchmakerName = story.matchmakerName || '';
    storyForm.celebratedDate = story.celebratedDate || getTodayDateStr();
    storyForm.isPinned = Boolean(story.isPinned);
    storyForm.isVisible = Boolean(story.isVisible);
    storyForm.sortOrder = Number(story.sortOrder ?? 0);
  } else {
    storyForm.message = '';
    storyForm.guestALabel = '';
    storyForm.guestBLabel = '';
    storyForm.guestACode = '';
    storyForm.guestBCode = '';
    storyForm.markGuestsPaired = true;
    storyForm.matchmakerName = '';
    storyForm.celebratedDate = getTodayDateStr();
    storyForm.isPinned = false;
    storyForm.isVisible = true;
    storyForm.sortOrder = 0;
  }
  modalError.value = '';
}

watch(
  () => [props.open, props.editingStory] as const,
  ([isOpen]) => {
    if (isOpen) resetForm();
  },
  { immediate: true }
);

function handleGuestCodeInput(field: 'guestACode' | 'guestBCode', e: Event) {
  const input = e.target as HTMLInputElement;
  storyForm[field] = input.value.toUpperCase();
  modalError.value = '';
}

function closeStoryModal() {
  if (modalSubmitting.value) return;
  emit('close');
}

function applyTemplate(tpl: string) {
  storyForm.message = tpl;
  modalError.value = '';
}

function composeMessageFromLabels() {
  const a = storyForm.guestALabel.trim() || '女方嘉宾';
  const b = storyForm.guestBLabel.trim() || '男方嘉宾';
  const mm = storyForm.matchmakerName.trim();
  storyForm.message = mm
    ? `恭喜 ${a} 与 ${b} 在 ${mm} 牵线下顺利牵手，祝福两位甜甜蜜蜜！`
    : `恭喜 ${a} 与 ${b} 顺利牵手，祝福两位携手同行、幸福美满！`;
  modalError.value = '';
}

async function handleSaveStory() {
  if (modalSubmitting.value) return;
  modalError.value = '';

  const trimmedMsg = storyForm.message.trim();
  if (!trimmedMsg) {
    modalError.value = '请填写喜报展示文案';
    return;
  }
  if (trimmedMsg.length > 160) {
    modalError.value = '喜报展示文案长度不能超过 160 字';
    return;
  }

  const parsedSort = Math.floor(Number(storyForm.sortOrder) || 0);
  const cleanCodeA = storyForm.guestACode.trim().toUpperCase();
  const cleanCodeB = storyForm.guestBCode.trim().toUpperCase();

  if (!props.editingStory && cleanCodeA && cleanCodeB && cleanCodeA === cleanCodeB) {
    modalError.value = '关联嘉宾 A 与嘉宾 B 的编号不能相同';
    return;
  }

  const basePayload = {
    message: trimmedMsg,
    guestALabel: storyForm.guestALabel.trim(),
    guestBLabel: storyForm.guestBLabel.trim(),
    matchmakerName: storyForm.matchmakerName.trim(),
    celebratedDate: storyForm.celebratedDate.trim() || getTodayDateStr(),
    isPinned: storyForm.isPinned,
    isVisible: storyForm.isVisible,
    sortOrder: parsedSort,
  };

  modalSubmitting.value = true;
  try {
    if (props.editingStory) {
      const res = await apiPatch<{ ok: true; item: SuccessStoryItem }>(
        `/api/admin/celebrations/${props.editingStory.id}`,
        basePayload
      );
      emit('saved', { item: res.item, isEdit: true, message: '喜报条目已更新' });
    } else {
      const createPayload: typeof basePayload & {
        guestACode?: string;
        guestBCode?: string;
        markGuestsPaired?: boolean;
      } = { ...basePayload };
      if (cleanCodeA) createPayload.guestACode = cleanCodeA;
      if (cleanCodeB) createPayload.guestBCode = cleanCodeB;
      if (cleanCodeA || cleanCodeB) {
        createPayload.markGuestsPaired = storyForm.markGuestsPaired;
      }

      const res = await apiPost<{ ok: true; item: SuccessStoryItem }>(
        '/api/admin/celebrations',
        createPayload
      );
      emit('saved', {
        item: res.item,
        isEdit: false,
        message:
          (cleanCodeA || cleanCodeB) && storyForm.markGuestsPaired
            ? '已添加喜报并联动标记关联嘉宾「💕 已脱单」'
            : '已成功添加线下牵手喜报',
      });
    }
  } catch (err) {
    modalError.value =
      err instanceof ApiError ? err.message : '保存喜报失败，请稍后重试';
  } finally {
    modalSubmitting.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open && !modalSubmitting.value) {
    emit('close');
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      @click.self="closeStoryModal"
    >
      <div
        class="bg-white rounded-2xl shadow-2xl border border-slate-200/80 w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden my-auto"
      >
        <!-- Modal Header -->
        <div
          class="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-gradient-to-r from-amber-50/80 to-rose-50/50 shrink-0"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div
              class="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0"
            >
              <PartyPopper class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <h3 class="text-base font-bold text-slate-900">
                {{ editingStory ? `编辑喜报 #${editingStory.id}` : '添加线下牵手喜报' }}
              </h3>
              <p class="text-xs text-slate-500 truncate">
                支持自由润色脱敏文案、设置促成红娘、置顶及排序权重
              </p>
            </div>
          </div>
          <button
            type="button"
            :disabled="modalSubmitting"
            class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-white/80 transition cursor-pointer"
            aria-label="关闭弹窗"
            @click="closeStoryModal"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Modal Body -->
        <div class="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          <div
            class="rounded-xl bg-amber-50/85 border border-amber-200/80 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-900"
          >
            <ShieldAlert class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span class="leading-relaxed">
              <strong>隐私脱敏须知：</strong>喜报将向所有交友圈访客公开展示，严禁填写嘉宾真实全名、手机号或微信号，请统一使用姓氏称呼或昵称（如「95年·林女士」「张先生」）。
            </span>
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <label class="text-xs font-bold text-slate-800">
                喜报展示文案 <span class="text-rose-500">*</span>
              </label>
              <span
                class="text-[11px] tabular-nums"
                :class="storyForm.message.length > 150 ? 'text-rose-600 font-semibold' : 'text-slate-400'"
              >
                {{ storyForm.message.length }} / 160
              </span>
            </div>

            <textarea
              v-model="storyForm.message"
              rows="3"
              maxlength="160"
              placeholder="例如：恭喜 XX 女士与 XX 先生在 X 老师牵线下顺利牵手！"
              class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none leading-relaxed"
            />

            <div class="space-y-1.5">
              <div class="flex items-center justify-between gap-2">
                <span class="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Zap class="w-3.5 h-3.5 text-amber-500" />
                  快捷喜报模板（点击填入）：
                </span>
                <button
                  v-if="storyForm.guestALabel.trim() || storyForm.guestBLabel.trim()"
                  type="button"
                  class="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                  @click="composeMessageFromLabels"
                >
                  <Wand2 class="w-3 h-3" />
                  按下方称呼生成文案
                </button>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="(tpl, idx) in QUICK_MESSAGE_TEMPLATES"
                  :key="idx"
                  type="button"
                  class="text-left px-2.5 py-1.5 rounded-xl bg-slate-50 hover:bg-rose-50/60 border border-slate-200 hover:border-rose-300 text-[11px] text-slate-600 hover:text-slate-900 transition leading-snug cursor-pointer"
                  @click="applyTemplate(tpl)"
                >
                  {{ tpl }}
                </button>
              </div>
            </div>
          </div>

          <!-- Optional Linked In-Platform Guest Codes -->
          <div
            v-if="!editingStory"
            class="rounded-xl border border-pink-200/80 bg-pink-50/35 p-3.5 space-y-3"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-xs font-bold text-pink-950">
                <Link2 class="w-3.5 h-3.5 text-pink-600" />
                关联站内嘉宾档案（选填 · 仅保存 1 条统一记录）
              </span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-700">
                  关联站内嘉宾 A 编号（选填）
                </label>
                <input
                  :value="storyForm.guestACode"
                  type="text"
                  maxlength="32"
                  placeholder="如 FC-XXXXXX"
                  class="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs font-mono font-semibold uppercase tracking-wide text-slate-800 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-pink-400 focus:ring-2 focus:ring-pink-100"
                  @input="handleGuestCodeInput('guestACode', $event)"
                />
              </div>
              <div class="space-y-1">
                <label class="block text-[11px] font-semibold text-slate-700">
                  关联站内嘉宾 B 编号（选填）
                </label>
                <input
                  :value="storyForm.guestBCode"
                  type="text"
                  maxlength="32"
                  placeholder="如 FC-YYYYYY"
                  class="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs font-mono font-semibold uppercase tracking-wide text-slate-800 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal placeholder:normal-case focus:border-pink-400 focus:ring-2 focus:ring-pink-100"
                  @input="handleGuestCodeInput('guestBCode', $event)"
                />
              </div>
            </div>
            <label
              v-if="hasCreateLinkedCodes"
              class="flex items-start gap-2 pt-1 cursor-pointer select-none"
            >
              <input
                v-model="storyForm.markGuestsPaired"
                type="checkbox"
                class="mt-0.5 h-4 w-4 rounded border-pink-300 text-pink-600 focus:ring-pink-400 cursor-pointer"
              />
              <span class="text-xs font-semibold text-pink-900 leading-snug">
                自动标记关联嘉宾「💕 已脱单」并撤出大厅
                <span class="block text-[11px] font-normal text-pink-700/85 mt-0.5">
                  勾选后将同步下架关联嘉宾的大厅公开展示与精选状态
                </span>
              </span>
            </label>
          </div>
          <div
            v-else-if="editingStory.guestACode || editingStory.guestBCode"
            class="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
          >
            <span class="text-slate-500 inline-flex items-center gap-1.5">
              <Link2 class="w-3.5 h-3.5 text-rose-500" />
              当前关联站内嘉宾：
            </span>
            <span class="font-mono font-semibold text-slate-800">
              {{ [editingStory.guestACode, editingStory.guestBCode].filter(Boolean).join(' ↔ ') }}
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div class="space-y-1">
              <label class="block text-xs font-bold text-slate-700">女方 / 一方脱敏称呼</label>
              <input
                v-model="storyForm.guestALabel"
                type="text"
                maxlength="60"
                placeholder="例如：95年·林女士"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-bold text-slate-700">男方 / 另一方脱敏称呼</label>
              <input
                v-model="storyForm.guestBLabel"
                type="text"
                maxlength="60"
                placeholder="例如：93年·陈先生"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="space-y-1">
              <label class="block text-xs font-bold text-slate-700">促成红娘</label>
              <input
                v-model="storyForm.matchmakerName"
                type="text"
                maxlength="40"
                placeholder="例如：王老师"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-bold text-slate-700">牵手日期</label>
              <input
                v-model="storyForm.celebratedDate"
                type="date"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div class="space-y-1">
              <label class="block text-xs font-bold text-slate-700">排序权重（越大越靠前）</label>
              <input
                v-model.number="storyForm.sortOrder"
                type="number"
                step="1"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 tabular-nums focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label
              class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 cursor-pointer select-none"
            >
              <div>
                <span class="block text-xs font-bold text-slate-800">上架显示</span>
                <span class="block text-[11px] text-slate-400">允许在交友圈前台展示</span>
              </div>
              <input
                v-model="storyForm.isVisible"
                type="checkbox"
                class="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
              />
            </label>

            <label
              class="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/40 px-3.5 py-2.5 cursor-pointer select-none"
            >
              <div>
                <span class="block text-xs font-bold text-amber-900">置顶显示</span>
                <span class="block text-[11px] text-amber-700/80">标记为精选置顶喜报</span>
              </div>
              <input
                v-model="storyForm.isPinned"
                type="checkbox"
                class="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
              />
            </label>
          </div>

          <div
            v-if="modalError"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2 font-medium"
          >
            <AlertCircle class="w-4 h-4 shrink-0 text-rose-600" />
            <span>{{ modalError }}</span>
          </div>
        </div>

        <!-- Modal Footer -->
        <div
          class="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2.5 shrink-0"
        >
          <button
            type="button"
            :disabled="modalSubmitting"
            class="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-medium text-slate-600 transition cursor-pointer"
            @click="closeStoryModal"
          >
            取消
          </button>
          <button
            type="button"
            :disabled="modalSubmitting || !storyForm.message.trim()"
            class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold shadow-2xs transition cursor-pointer"
            @click="handleSaveStory"
          >
            <Loader2 v-if="modalSubmitting" class="w-4 h-4 animate-spin" />
            <Save v-else class="w-4 h-4" />
            {{ modalSubmitting ? '保存中...' : editingStory ? '保存修改' : '确认添加喜报' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
