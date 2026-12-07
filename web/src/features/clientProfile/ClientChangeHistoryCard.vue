<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  ChevronRight,
  ChevronDown,
  Loader2,
  Camera,
} from 'lucide-vue-next';
import type { ProfileChangeRequestItem, ProfileChangeRequestStatus } from '@/types';
import { formatDateTime } from '@/api/client';

const props = defineProps<{
  items: ProfileChangeRequestItem[];
  loading: boolean;
  photoUrls: Record<string, string>;
}>();

const expanded = ref(false);

const CHANGE_STATUS_LABELS: Record<ProfileChangeRequestStatus, string> = {
  pending: '待红娘审核',
  approved: '已审核通过',
  rejected: '未通过',
};

const CHANGE_STATUS_CLASSES: Record<ProfileChangeRequestStatus, string> = {
  pending: 'bg-[#fdf8ee] text-[#9a6b1f] border-[#e8cc92]',
  approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-[#fef2f2] text-[#c41010] border-[#fecaca]',
};

const pendingCount = computed(
  () => props.items.filter((r) => r.status === 'pending').length
);

function summarizeChangeRequest(req: ProfileChangeRequestItem): string[] {
  const labels: string[] = [];
  const pl = req.payload || {};
  if (
    pl.guestNickname !== undefined ||
    pl.guestDisplayMode !== undefined ||
    pl.guestHonorific !== undefined
  ) {
    labels.push('称呼/昵称');
  }
  if (pl.city !== undefined) labels.push('城市');
  if (pl.education !== undefined) labels.push('学历');
  if (pl.occupation !== undefined) labels.push('职业');
  if (pl.annualIncome !== undefined) labels.push('年收入');
  if (pl.maritalStatus !== undefined) labels.push('婚姻状况');
  if (pl.heightCm !== undefined || pl.weightKg !== undefined) labels.push('身高/体重');
  if (pl.housingStatus !== undefined || pl.carStatus !== undefined) labels.push('房车情况');
  if (pl.partnerExpectation !== undefined) labels.push('择偶期望');
  if (pl.guestTags !== undefined || pl.soulProfile !== undefined) labels.push('灵魂档案/标签');
  if (req.uploadedPhotoIds && req.uploadedPhotoIds.length > 0) {
    labels.push(`补充新照 ×${req.uploadedPhotoIds.length}`);
  }
  return labels.length > 0 ? labels : ['个人资料更新'];
}
</script>

<template>
  <section
    v-if="items.length > 0"
    class="bg-white rounded-2xl border border-stone-200/75 shadow-xs overflow-hidden"
  >
    <button
      type="button"
      :aria-expanded="expanded"
      class="w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#fbf8f5]/70 transition min-h-[48px]"
      @click="expanded = !expanded"
    >
      <div class="flex items-center gap-2 flex-wrap min-w-0">
        <span class="text-xs sm:text-sm font-bold text-stone-900">
          📝 资料变更审核记录 · 共 {{ items.length }} 条
        </span>
        <span
          v-if="pendingCount > 0"
          class="px-2 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[11px] font-semibold"
        >
          含 {{ pendingCount }} 条待审核
        </span>
      </div>
      <span class="inline-flex items-center gap-1 text-xs text-stone-400 shrink-0">
        <span>{{ expanded ? '收起' : '查看' }}</span>
        <ChevronDown v-if="expanded" class="w-4 h-4" />
        <ChevronRight v-else class="w-4 h-4" />
      </span>
    </button>

    <div
      v-show="expanded"
      class="px-4 sm:px-5 pb-4 pt-1 border-t border-stone-100 space-y-2.5"
    >
      <div
        v-if="loading"
        class="py-4 text-center text-xs text-stone-400 flex items-center justify-center gap-1.5"
      >
        <Loader2 class="w-4 h-4 animate-spin text-[#c41010]" />
        <span>正在刷新审核记录...</span>
      </div>

      <article
        v-for="item in items"
        :key="item.id"
        class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-3.5 space-y-2"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              class="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold"
              :class="CHANGE_STATUS_CLASSES[item.status]"
            >
              {{ CHANGE_STATUS_LABELS[item.status] }}
            </span>
            <span
              v-for="fieldLabel in summarizeChangeRequest(item)"
              :key="fieldLabel"
              class="px-2 py-0.5 rounded-md bg-white border border-stone-200/80 text-stone-600 text-[11px]"
            >
              {{ fieldLabel }}
            </span>
          </div>
          <time class="text-[11px] font-mono text-stone-400">
            {{ formatDateTime(item.createdAt) }}
          </time>
        </div>

        <!-- Uploaded New Photos Thumbnails -->
        <div v-if="item.uploadedPhotoIds?.length" class="flex items-center gap-2 flex-wrap pt-0.5">
          <div
            v-for="pid in item.uploadedPhotoIds"
            :key="pid"
            class="w-12 h-14 rounded-lg overflow-hidden border border-stone-200 bg-white flex items-center justify-center"
          >
            <img
              v-if="photoUrls[pid]"
              :src="photoUrls[pid]"
              alt="待审新照"
              class="w-full h-full object-cover object-top"
            />
            <Camera v-else class="w-4 h-4 text-stone-300" />
          </div>
        </div>

        <p v-if="item.clientNote" class="text-xs text-stone-600 leading-relaxed">
          <span class="text-stone-400">我的说明：</span>{{ item.clientNote }}
        </p>

        <div
          v-if="item.reviewNote"
          class="rounded-lg px-3 py-2 text-xs leading-relaxed border"
          :class="
            item.status === 'rejected'
              ? 'bg-[#fef2f2] border-[#fecaca] text-[#9f0d0d]'
              : 'bg-emerald-50/70 border-emerald-200/80 text-emerald-800'
          "
        >
          <span class="font-semibold">
            红娘审核意见{{ item.reviewedByName ? `（${item.reviewedByName}）` : '' }}：
          </span>
          <span>{{ item.reviewNote }}</span>
        </div>
      </article>
    </div>
  </section>
</template>
