<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue';
import {
  Ban,
  ChevronRight,
  ChevronDown,
  Loader2,
  AlertCircle,
  RotateCcw,
} from 'lucide-vue-next';
import type { BlockedGuestItem } from '@/types';
import { clientGet, clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';

interface BlocksListResponse {
  items?: BlockedGuestItem[];
}

const props = defineProps<{
  alwaysExpanded?: boolean;
}>();

const expanded = ref(Boolean(props.alwaysExpanded));
const loadedOnce = ref(false);
const loading = ref(false);
const errorMsg = ref('');
const items = ref<BlockedGuestItem[]>([]);
const unblockingMap = reactive<Record<string, boolean>>({});

onMounted(() => {
  if (props.alwaysExpanded) {
    void fetchBlocks();
  }
});

async function fetchBlocks() {
  loading.value = true;
  errorMsg.value = '';
  try {
    const res = await clientGet<BlocksListResponse | BlockedGuestItem[]>('/api/client/blocks');
    items.value = Array.isArray(res) ? res : Array.isArray(res.items) ? res.items : [];
    loadedOnce.value = true;
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '加载已屏蔽名单失败，请重试';
  } finally {
    loading.value = false;
  }
}

function toggleAccordion() {
  expanded.value = !expanded.value;
  if (expanded.value && !loadedOnce.value && !loading.value) {
    void fetchBlocks();
  }
}

async function handleUnblock(guest: BlockedGuestItem) {
  if (unblockingMap[guest.guestCode]) return;
  unblockingMap[guest.guestCode] = true;
  errorMsg.value = '';
  try {
    await clientPost<{ ok: true; blocked: boolean }>(
      `/api/client/blocks/${encodeURIComponent(guest.guestCode)}`
    );
    items.value = items.value.filter((item) => item.guestCode !== guest.guestCode);
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '解除屏蔽失败，请稍后重试';
  } finally {
    unblockingMap[guest.guestCode] = false;
  }
}

function formatDate(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return trimmed;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-stone-200/75 shadow-xs overflow-hidden">
    <button
      type="button"
      :aria-expanded="expanded"
      class="w-full px-5 py-4 flex items-center justify-between gap-2 text-left hover:bg-[#fbf8f5]/70 transition min-h-[52px]"
      @click="toggleAccordion"
    >
      <div class="flex items-center gap-2 min-w-0">
        <Ban class="w-4 h-4 text-stone-500 shrink-0" />
        <span class="text-sm sm:text-base font-bold text-stone-900">
          🚫 已屏蔽名单
        </span>
        <span
          v-if="loadedOnce"
          class="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 text-[11px] font-semibold tabular-nums"
        >
          {{ items.length }}
        </span>
      </div>
      <span class="inline-flex items-center gap-1 text-xs text-stone-400 shrink-0">
        <span>{{ expanded ? '收起' : '管理' }}</span>
        <ChevronDown v-if="expanded" class="w-4 h-4" />
        <ChevronRight v-else class="w-4 h-4" />
      </span>
    </button>

    <div v-show="expanded" class="px-5 pb-5 pt-1 border-t border-stone-100 space-y-3">
      <p class="text-xs text-stone-500 leading-relaxed">
        屏蔽后双方在交友圈与树洞中互不可见，适合避开熟人、同事或无意向对象；随时可在此解除屏蔽。
      </p>

      <div v-if="loading" class="py-5 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
        <Loader2 class="w-4 h-4 animate-spin text-[#c41010]" />
        <span>正在加载已屏蔽名单...</span>
      </div>

      <div
        v-else-if="errorMsg"
        class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-xs sm:text-sm text-[#9f0d0d] flex items-center justify-between gap-2"
      >
        <span class="inline-flex items-center gap-1.5">
          <AlertCircle class="w-4 h-4 shrink-0" />
          <span>{{ errorMsg }}</span>
        </span>
        <button
          type="button"
          class="shrink-0 text-xs font-semibold text-[#c41010] hover:underline"
          @click="fetchBlocks"
        >
          重试
        </button>
      </div>

      <div
        v-else-if="items.length === 0"
        class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-5 text-center text-xs text-stone-500"
      >
        当前没有已屏蔽的嘉宾
      </div>

      <div v-else class="space-y-2">
        <article
          v-for="guest in items"
          :key="guest.guestCode"
          class="rounded-xl bg-[#fbf8f5] border border-stone-200/75 px-3.5 py-3 flex items-center justify-between gap-3"
        >
          <div class="min-w-0 space-y-0.5">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="text-sm font-bold text-stone-900">{{ guest.displayTitle }}</span>
              <span class="font-mono text-[11px] text-stone-500">{{ guest.guestCode }}</span>
            </div>
            <div class="text-xs text-stone-500 flex flex-wrap gap-x-2">
              <span v-if="guest.age">{{ guest.age }}岁</span>
              <span v-if="guest.city">{{ guest.city }}</span>
              <span v-if="guest.blockedAt">屏蔽于 {{ formatDate(guest.blockedAt) }}</span>
            </div>
          </div>

          <button
            type="button"
            :disabled="Boolean(unblockingMap[guest.guestCode])"
            class="shrink-0 inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl border border-stone-200 bg-white hover:bg-[#fef2f2] hover:border-[#fecaca] hover:text-[#c41010] text-xs font-semibold text-stone-700 transition disabled:opacity-50"
            @click="handleUnblock(guest)"
          >
            <Loader2 v-if="unblockingMap[guest.guestCode]" class="w-3.5 h-3.5 animate-spin" />
            <RotateCcw v-else class="w-3.5 h-3.5" />
            <span>解除屏蔽</span>
          </button>
        </article>
      </div>
    </div>
  </section>
</template>
