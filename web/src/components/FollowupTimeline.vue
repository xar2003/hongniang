<script setup lang="ts">
import { ref, reactive, watch, computed } from 'vue';
import {
  MessageSquarePlus,
  Calendar,
  Clock,
  Send,
  Loader2,
  AlertCircle,
  RefreshCw,
  Shield,
  X,
} from 'lucide-vue-next';
import {
  FOLLOWUP_CATEGORY_LABELS,
  type FollowupCategory,
  type FollowupItem,
} from '@/types';
import { apiGet, apiPost, ApiError, formatDateTime } from '@/api/client';

const props = defineProps<{
  submissionId: number;
  mode: 'matchmaker' | 'admin';
}>();

const emit = defineEmits<{
  (e: 'added', item: FollowupItem): void;
}>();

const CATEGORIES: FollowupCategory[] = [
  'contact',
  'verify',
  'match',
  'meetup',
  'deal',
  'other',
];

const items = ref<FollowupItem[]>([]);
const loading = ref(false);
const loadError = ref('');

const form = reactive<{
  category: FollowupCategory;
  content: string;
  nextFollowUpAt: string;
}>({
  category: 'contact',
  content: '',
  nextFollowUpAt: '',
});

const submitting = ref(false);
const submitError = ref('');
const submitSuccess = ref('');

let requestSeq = 0;

const todayStr = computed(() => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
});

function getCategoryStyle(category: FollowupCategory): {
  badge: string;
  dot: string;
  pillActive: string;
} {
  switch (category) {
    case 'contact':
      return {
        badge: 'bg-sky-50 text-sky-700 ring-sky-600/20',
        dot: 'bg-sky-500 ring-sky-100',
        pillActive: 'bg-sky-600 text-white border-sky-600 shadow-2xs',
      };
    case 'verify':
      return {
        badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
        dot: 'bg-emerald-500 ring-emerald-100',
        pillActive: 'bg-emerald-600 text-white border-emerald-600 shadow-2xs',
      };
    case 'match':
      return {
        badge: 'bg-violet-50 text-violet-700 ring-violet-600/20',
        dot: 'bg-violet-500 ring-violet-100',
        pillActive: 'bg-violet-600 text-white border-violet-600 shadow-2xs',
      };
    case 'meetup':
      return {
        badge: 'bg-rose-50 text-rose-700 ring-rose-600/20',
        dot: 'bg-rose-500 ring-rose-100',
        pillActive: 'bg-rose-600 text-white border-rose-600 shadow-2xs',
      };
    case 'deal':
      return {
        badge: 'bg-amber-50 text-amber-700 ring-amber-600/25',
        dot: 'bg-amber-500 ring-amber-100',
        pillActive: 'bg-amber-600 text-white border-amber-600 shadow-2xs',
      };
    case 'other':
    default:
      return {
        badge: 'bg-slate-100 text-slate-600 ring-slate-500/20',
        dot: 'bg-slate-400 ring-slate-100',
        pillActive: 'bg-slate-700 text-white border-slate-700 shadow-2xs',
      };
  }
}

function isDueOrOverdue(dateStr: string): boolean {
  if (!dateStr) return false;
  return dateStr <= todayStr.value;
}

async function fetchFollowups() {
  if (!props.submissionId || props.submissionId <= 0) {
    items.value = [];
    return;
  }
  const currentSeq = ++requestSeq;
  loading.value = true;
  loadError.value = '';

  try {
    const res = await apiGet<{ items: FollowupItem[] }>(
      `/api/${props.mode}/submissions/${props.submissionId}/followups`
    );
    if (currentSeq !== requestSeq) return;
    items.value = Array.isArray(res.items) ? res.items : [];
  } catch (err) {
    if (currentSeq !== requestSeq) return;
    loadError.value =
      err instanceof ApiError ? err.message : '加载跟进时间线失败，请稍后重试';
  } finally {
    if (currentSeq === requestSeq) {
      loading.value = false;
    }
  }
}

async function handleSubmit() {
  submitError.value = '';
  submitSuccess.value = '';

  const trimmed = form.content.trim();
  if (!trimmed) {
    submitError.value = '请填写本次跟进内容';
    return;
  }
  if (trimmed.length > 1000) {
    submitError.value = '跟进内容不能超过 1000 字';
    return;
  }

  submitting.value = true;
  try {
    const payload: {
      category: FollowupCategory;
      content: string;
      nextFollowUpAt?: string;
    } = {
      category: form.category,
      content: trimmed,
    };
    if (form.nextFollowUpAt.trim()) {
      payload.nextFollowUpAt = form.nextFollowUpAt.trim();
    }

    const res = await apiPost<{ ok: true; item: FollowupItem }>(
      `/api/${props.mode}/submissions/${props.submissionId}/followups`,
      payload
    );

    if (res.item) {
      items.value = [res.item, ...items.value];
      emit('added', res.item);
    }

    form.content = '';
    form.nextFollowUpAt = '';
    submitSuccess.value = '已记入跟进时间线';
    setTimeout(() => {
      submitSuccess.value = '';
    }, 2500);
  } catch (err) {
    submitError.value =
      err instanceof ApiError ? err.message : '提交跟进记录失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !submitting.value) {
    e.preventDefault();
    void handleSubmit();
  }
}

watch(
  () => [props.submissionId, props.mode] as const,
  () => {
    form.content = '';
    form.nextFollowUpAt = '';
    submitError.value = '';
    submitSuccess.value = '';
    void fetchFollowups();
  },
  { immediate: true }
);
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-100 p-4 space-y-4">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <MessageSquarePlus class="w-4 h-4 text-rose-500" />
        <h4 class="text-sm font-semibold text-slate-900">跟进记录时间线</h4>
        <span class="text-xs text-slate-400">({{ items.length }})</span>
      </div>
      <button
        type="button"
        :disabled="loading"
        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-500 hover:text-rose-600 hover:bg-rose-50/60 transition"
        title="刷新时间线"
        @click="fetchFollowups"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
        刷新
      </button>
    </div>

    <!-- Quick-Add Form -->
    <form class="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3.5 space-y-3" @submit.prevent="handleSubmit">
      <!-- Category Pills -->
      <div class="space-y-1.5">
        <span class="block text-[11px] font-medium text-slate-500">跟进分类</span>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="cat in CATEGORIES"
            :key="cat"
            type="button"
            class="px-2.5 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer"
            :class="
              form.category === cat
                ? getCategoryStyle(cat).pillActive
                : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300 hover:text-rose-700'
            "
            @click="form.category = cat"
          >
            {{ FOLLOWUP_CATEGORY_LABELS[cat] }}
          </button>
        </div>
      </div>

      <!-- Content Textarea -->
      <div>
        <div class="flex items-center justify-between mb-1">
          <label class="text-[11px] font-medium text-slate-500">跟进详情</label>
          <span
            class="text-[11px]"
            :class="form.content.length > 950 ? 'text-rose-600 font-medium' : 'text-slate-400'"
          >
            {{ form.content.length }} / 1000
          </span>
        </div>
        <textarea
          v-model="form.content"
          rows="3"
          maxlength="1000"
          placeholder="记录沟通要点、核实情况、推荐人选或约见反馈...（Ctrl+Enter 快捷提交）"
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
          @keydown="handleKeydown"
        />
      </div>

      <!-- Next Follow-up Date & Submit -->
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div class="flex-1 min-w-0">
          <label class="flex items-center gap-1 text-[11px] font-medium text-slate-500 mb-1">
            <Calendar class="w-3 h-3 text-amber-500" />
            下次跟进提醒日期（选填，将同步更新客户提醒）
          </label>
          <div class="flex items-center gap-1.5">
            <input
              v-model="form.nextFollowUpAt"
              type="date"
              class="flex-1 sm:max-w-[180px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[38px]"
            />
            <button
              v-if="form.nextFollowUpAt"
              type="button"
              class="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition"
              title="清除日期"
              @click="form.nextFollowUpAt = ''"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <button
          type="submit"
          :disabled="submitting || !form.content.trim()"
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-medium transition min-h-[38px] shrink-0"
        >
          <Loader2 v-if="submitting" class="w-3.5 h-3.5 animate-spin" />
          <Send v-else class="w-3.5 h-3.5" />
          {{ submitting ? '记录中...' : '添加跟进' }}
        </button>
      </div>

      <p v-if="submitError" class="text-xs text-rose-600 flex items-center gap-1">
        <AlertCircle class="w-3.5 h-3.5 shrink-0" />
        {{ submitError }}
      </p>
      <p v-else-if="submitSuccess" class="text-xs text-emerald-600 font-medium">
        {{ submitSuccess }}
      </p>
    </form>

    <!-- Timeline List -->
    <div v-if="loading && !items.length" class="py-8 text-center text-slate-400 space-y-2">
      <Loader2 class="w-5 h-5 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载历史跟进记录...</p>
    </div>

    <div v-else-if="loadError" class="rounded-xl bg-rose-50/70 border border-rose-100 p-4 text-center space-y-2">
      <p class="text-xs text-rose-600">{{ loadError }}</p>
      <button
        type="button"
        class="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-medium text-rose-700 hover:bg-rose-50 transition"
        @click="fetchFollowups"
      >
        重新加载
      </button>
    </div>

    <div v-else-if="!items.length" class="py-6 text-center space-y-1">
      <p class="text-xs font-medium text-slate-500">暂无时间线跟进记录</p>
      <p class="text-[11px] text-slate-400">每次电话回访、方案匹配或线下约见都可在此沉淀留痕。</p>
    </div>

    <ol v-else class="relative border-l-2 border-slate-100 ml-2.5 space-y-4 py-1">
      <li
        v-for="item in items"
        :key="item.id"
        class="relative pl-5"
      >
        <span
          class="absolute -left-[7px] top-1.5 w-3 h-3 rounded-full ring-4"
          :class="getCategoryStyle(item.category).dot"
        />

        <div class="rounded-xl bg-slate-50/70 border border-slate-100 px-3.5 py-3 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <span
                class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset"
                :class="getCategoryStyle(item.category).badge"
              >
                {{ FOLLOWUP_CATEGORY_LABELS[item.category] || item.category }}
              </span>
              <span class="text-xs font-semibold text-slate-700">
                {{ item.operatorName || '系统操作员' }}
              </span>
              <span
                v-if="item.operatorRole === 'admin'"
                class="inline-flex items-center gap-0.5 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 ring-1 ring-inset ring-rose-600/20"
              >
                <Shield class="w-2.5 h-2.5" />
                管理员
              </span>
            </div>

            <span class="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap">
              <Clock class="w-3 h-3" />
              {{ formatDateTime(item.createdAt) }}
            </span>
          </div>

          <p class="text-xs sm:text-sm text-slate-800 whitespace-pre-wrap break-words leading-relaxed">
            {{ item.content }}
          </p>

          <div v-if="item.nextFollowUpAt" class="pt-0.5">
            <span
              class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset"
              :class="
                isDueOrOverdue(item.nextFollowUpAt)
                  ? 'bg-amber-50 text-amber-800 ring-amber-500/30'
                  : 'bg-white text-slate-600 ring-slate-200'
              "
            >
              <Calendar class="w-3 h-3" :class="isDueOrOverdue(item.nextFollowUpAt) ? 'text-amber-600' : 'text-slate-400'" />
              下次跟进：{{ item.nextFollowUpAt }}
            </span>
          </div>
        </div>
      </li>
    </ol>
  </div>
</template>
