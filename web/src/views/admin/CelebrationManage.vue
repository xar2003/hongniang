<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { PartyPopper, Plus, Check } from 'lucide-vue-next';
import type { CelebrationConfig, SuccessStoryItem } from '@/types';
import { apiGet, ApiError } from '@/api/client';
import { useToast } from '@/composables/useToast';
import CelebrationConfigPanel from '@/features/celebrations/CelebrationConfigPanel.vue';
import CelebrationStoryList from '@/features/celebrations/CelebrationStoryList.vue';
import CelebrationStoryModal from '@/features/celebrations/CelebrationStoryModal.vue';

interface AdminCelebrationsResponse {
  config: CelebrationConfig;
  items: SuccessStoryItem[];
}

const loading = ref(false);
const loadError = ref('');
const items = ref<SuccessStoryItem[]>([]);

const savedConfig = ref<CelebrationConfig>({
  enabled: true,
  limit: 10,
  mode: 'continuous',
  sortMode: 'auto_first',
});

const modalOpen = ref(false);
const editingStory = ref<SuccessStoryItem | null>(null);

const { toastMsg, showToast } = useToast(2800);

async function fetchCelebrations() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await apiGet<AdminCelebrationsResponse>('/api/admin/celebrations');
    if (res.config) {
      savedConfig.value = { ...res.config };
    }
    items.value = Array.isArray(res.items) ? res.items : [];
  } catch (err) {
    loadError.value =
      err instanceof ApiError ? err.message : '加载牵手喜报数据失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function openCreateModal() {
  editingStory.value = null;
  modalOpen.value = true;
}

function openEditModal(story: SuccessStoryItem) {
  editingStory.value = story;
  modalOpen.value = true;
}

function handleConfigSaved(cfg: CelebrationConfig) {
  savedConfig.value = { ...cfg };
}

function handleStoryUpdated(updated: SuccessStoryItem) {
  const idx = items.value.findIndex((it) => it.id === updated.id);
  if (idx >= 0) {
    items.value[idx] = updated;
  }
}

function handleStoryDeleted(storyId: number) {
  items.value = items.value.filter((it) => it.id !== storyId);
}

async function handleModalSaved(payload: {
  item?: SuccessStoryItem;
  isEdit: boolean;
  message: string;
}) {
  if (payload.item) {
    if (payload.isEdit) {
      handleStoryUpdated(payload.item);
    } else {
      items.value = [payload.item, ...items.value];
    }
  }
  modalOpen.value = false;
  showToast(payload.message);
  await fetchCelebrations();
}

onMounted(() => {
  void fetchCelebrations();
});
</script>

<template>
  <div class="space-y-6">
    <!-- Page Header -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div class="flex items-start gap-3">
        <div
          class="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-rose-500 text-white shadow-sm flex items-center justify-center shrink-0 mt-0.5"
        >
          <PartyPopper class="w-5 h-5" />
        </div>
        <div>
          <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            牵手喜报管理
          </h1>
          <p class="text-sm text-slate-500 mt-1">
            管理交友圈顶部滚动展示的「真实牵手脱敏喜报」，支持红娘牵线成功自动维护 + 总管理员手工补录线下牵手喜报与滚动规则配置。
          </p>
        </div>
      </div>

      <button
        type="button"
        class="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-sm transition shrink-0 cursor-pointer"
        @click="openCreateModal"
      >
        <Plus class="w-4 h-4" />
        添加线下牵手喜报
      </button>
    </div>

    <!-- Display Rules Panel -->
    <CelebrationConfigPanel
      :saved-config="savedConfig"
      :items="items"
      @saved="handleConfigSaved"
      @toast="showToast"
    />

    <!-- Stories List & Delete Modal -->
    <CelebrationStoryList
      :items="items"
      :loading="loading"
      :load-error="loadError"
      @refresh="fetchCelebrations"
      @create="openCreateModal"
      @edit="openEditModal"
      @updated="handleStoryUpdated"
      @deleted="handleStoryDeleted"
      @toast="showToast"
    />

    <!-- Create / Edit Modal -->
    <CelebrationStoryModal
      :open="modalOpen"
      :editing-story="editingStory"
      @close="modalOpen = false"
      @saved="handleModalSaved"
    />

    <!-- Floating Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed bottom-8 left-1/2 -translate-x-1/2 z-[70] bg-slate-900/92 text-white text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
      >
        <Check class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>
  </div>
</template>
