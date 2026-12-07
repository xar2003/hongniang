<script setup lang="ts">
import { ref } from 'vue';
import {
  Loader2,
  Globe,
  Eye,
  Trash2,
  Crown,
  MoreHorizontal,
  Heart,
  Star,
  X,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';

const props = defineProps<{
  item: SubmissionItem;
  mode: 'matchmaker' | 'admin';
  togglingFeatured?: boolean;
  mobile?: boolean;
}>();

const emit = defineEmits<{
  openMembership: [item: SubmissionItem];
  openMarkPaired: [item: SubmissionItem];
  toggleFeatured: [item: SubmissionItem];
  openPublishSingle: [id: number];
  openDetail: [item: SubmissionItem];
  openDelete: [item: SubmissionItem];
}>();

const moreSheetOpen = ref(false);

function handleMoreAction(fn: () => void) {
  moreSheetOpen.value = false;
  fn();
}
</script>

<template>
  <!-- Mobile Clean Action Row: 2 High-Frequency Buttons + More Sheet -->
  <div v-if="mobile" class="grid grid-cols-3 gap-2 w-full" @click.stop>
    <button
      type="button"
      class="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold border min-h-[38px] whitespace-nowrap transition cursor-pointer"
      :class="
        item.memberStatus === 'active' || item.memberStatus === 'expiring_soon'
          ? 'border-amber-400 bg-gradient-to-r from-amber-50 to-yellow-50 text-amber-900'
          : item.memberStatus === 'expired'
            ? 'border-slate-300 bg-slate-50 text-slate-600'
            : 'border-amber-200/80 bg-white text-amber-700 active:bg-amber-50'
      "
      @click.stop="emit('openMembership', item)"
    >
      <Crown class="w-3.5 h-3.5 text-amber-500 shrink-0" />
      <span>会员</span>
    </button>

    <button
      type="button"
      :disabled="
        item.isPaired ||
        (mode === 'admin' && item.status === 'invalid' && !item.guestPublicVisible)
      "
      class="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold border min-h-[38px] whitespace-nowrap transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
      :class="
        item.isPaired
          ? 'border-slate-200 bg-slate-50 text-slate-400'
          : item.guestPublicVisible
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : 'border-rose-200 bg-white text-rose-600 active:bg-rose-50'
      "
      @click.stop="!item.isPaired && emit('openPublishSingle', item.id)"
    >
      <Globe class="w-3.5 h-3.5 shrink-0" />
      <span>{{ item.guestPublicVisible && !item.isPaired ? '已上墙' : '上墙' }}</span>
    </button>

    <button
      type="button"
      class="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 active:bg-slate-100 text-slate-600 text-xs font-semibold min-h-[38px] whitespace-nowrap transition cursor-pointer"
      aria-label="更多操作"
      @click.stop="moreSheetOpen = true"
    >
      <MoreHorizontal class="w-4 h-4 shrink-0" />
      <span>更多</span>
    </button>

    <!-- Lightweight Mobile Bottom-Sheet for Secondary & Destructive Actions -->
    <Teleport to="body">
      <div
        v-if="moreSheetOpen"
        class="fixed inset-0 z-[75] bg-slate-950/50 backdrop-blur-xs flex items-end justify-center p-0"
        @click.self="moreSheetOpen = false"
      >
        <div
          class="bg-white w-full rounded-t-2xl shadow-2xl border-t border-slate-200 overflow-hidden pb-safe"
          @click.stop
        >
          <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
            <div class="min-w-0">
              <p class="text-sm font-bold text-slate-900 truncate">
                {{ item.fullName }}
                <span v-if="item.guestCode" class="font-mono text-xs text-slate-400 ml-1">{{ item.guestCode }}</span>
              </p>
              <p class="text-[11px] text-slate-400">更多档案快捷操作</p>
            </div>
            <button
              type="button"
              class="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100"
              aria-label="关闭操作菜单"
              @click="moreSheetOpen = false"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <div class="p-3 space-y-2">
            <button
              type="button"
              class="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-semibold transition min-h-[46px] cursor-pointer"
              :class="
                item.isPaired
                  ? 'border-pink-200 bg-pink-50 text-pink-700'
                  : 'border-slate-200 bg-white active:bg-pink-50/60 text-slate-800'
              "
              @click="handleMoreAction(() => emit('openMarkPaired', props.item))"
            >
              <Heart class="w-4 h-4 text-pink-500 shrink-0" />
              <span>{{ item.isPaired ? '💕 管理脱单档案 / 解除脱单' : '💕 标记为已脱单' }}</span>
            </button>

            <button
              v-if="item.guestPublicVisible && !item.isPaired"
              type="button"
              :disabled="Boolean(togglingFeatured)"
              class="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50/60 active:bg-amber-100 text-amber-900 text-sm font-semibold transition min-h-[46px] disabled:opacity-50 cursor-pointer"
              @click="handleMoreAction(() => emit('toggleFeatured', props.item))"
            >
              <Loader2 v-if="togglingFeatured" class="w-4 h-4 animate-spin text-amber-600 shrink-0" />
              <Star v-else class="w-4 h-4 text-amber-500 shrink-0" />
              <span>{{ item.isFeatured ? '★ 取消红娘精选置顶' : '★ 设为红娘精选上排置顶' }}</span>
            </button>

            <button
              type="button"
              class="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border border-red-200/80 bg-red-50/50 active:bg-red-100 text-red-600 text-sm font-semibold transition min-h-[46px] cursor-pointer"
              @click="handleMoreAction(() => emit('openDelete', props.item))"
            >
              <Trash2 class="w-4 h-4 shrink-0" />
              <span>🗑️ 清理照片 / 删除档案</span>
            </button>

            <button
              type="button"
              class="w-full py-2.5 rounded-xl bg-slate-100 active:bg-slate-200 text-slate-600 text-sm font-medium min-h-[44px] cursor-pointer"
              @click="moreSheetOpen = false"
            >
              取消
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>

  <!-- Desktop Inline Action Row -->
  <div v-else class="inline-flex items-center justify-end gap-1.5" @click.stop>
    <button
      type="button"
      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer"
      :class="
        item.memberStatus === 'active' || item.memberStatus === 'expiring_soon'
          ? 'border-amber-400 bg-gradient-to-r from-amber-50 to-yellow-50 text-amber-900 hover:bg-amber-100'
          : item.memberStatus === 'expired'
            ? 'border-slate-300 bg-slate-50 text-slate-600 hover:border-amber-400 hover:text-amber-800'
            : 'border-amber-200/80 bg-white text-amber-700 hover:bg-amber-50'
      "
      :title="
        item.memberStatus === 'active' || item.memberStatus === 'expiring_soon'
          ? '管理 VIP 会员续费、双额度核销与台账'
          : item.memberStatus === 'expired'
            ? 'VIP 已过期，点击续费延期'
            : '为该嘉宾开通 VIP 会员套餐'
      "
      @click.stop="emit('openMembership', item)"
    >
      <Crown class="w-3 h-3 text-amber-500 shrink-0" />
      <span>会员</span>
    </button>

    <button
      type="button"
      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer"
      :class="
        item.isPaired
          ? 'border-pink-300 bg-pink-50 text-pink-700 hover:bg-pink-100'
          : 'border-slate-200 bg-white text-slate-600 hover:border-pink-300 hover:text-pink-700 hover:bg-pink-50/50'
      "
      :title="
        item.isPaired
          ? '点击查看统一脱单档案或解除脱单恢复单身'
          : '标记为已脱单（支持站内一对联动或线下归档）'
      "
      @click.stop="emit('openMarkPaired', item)"
    >
      <span>{{ item.isPaired ? '💕 已脱单' : '标记脱单' }}</span>
    </button>

    <button
      v-if="item.guestPublicVisible && !item.isPaired"
      type="button"
      :disabled="Boolean(togglingFeatured)"
      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold border transition disabled:opacity-50"
      :class="
        item.isFeatured
          ? 'border-amber-500 bg-gradient-to-r from-amber-400 to-amber-500 text-white shadow-2xs hover:opacity-95'
          : 'border-amber-300/80 bg-white text-amber-700 hover:bg-amber-50'
      "
      :title="
        item.isFeatured
          ? '当前为红娘精选上排置顶，点击取消'
          : '点击设为红娘精选，在交友圈广场上排置顶展示'
      "
      @click.stop="emit('toggleFeatured', item)"
    >
      <Loader2 v-if="togglingFeatured" class="w-3 h-3 animate-spin" />
      <span>{{ item.isFeatured ? '★ 精选' : '设为精选' }}</span>
    </button>

    <button
      type="button"
      :disabled="
        item.isPaired ||
        (mode === 'admin' && item.status === 'invalid' && !item.guestPublicVisible)
      "
      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition disabled:opacity-40 disabled:cursor-not-allowed"
      :class="
        item.isPaired
          ? 'border-slate-200 bg-slate-50 text-slate-400'
          : item.guestPublicVisible
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            : 'border-rose-200 bg-white text-rose-600 hover:bg-rose-50'
      "
      :title="
        item.isPaired
          ? '已脱单嘉宾不可上墙'
          : mode === 'admin' && item.status === 'invalid' && !item.guestPublicVisible
            ? '无效作废客户不可发布上墙'
            : item.guestPublicVisible
              ? '已在交友圈公开展示，点击管理或下架'
              : '打开工作台发布到非诚勿扰交友圈'
      "
      @click="!item.isPaired && emit('openPublishSingle', item.id)"
    >
      <Globe class="w-3.5 h-3.5" />
      {{ item.guestPublicVisible && !item.isPaired ? '已在交友圈' : '发布上墙' }}
    </button>

    <button
      type="button"
      class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition"
      :class="
        mode === 'matchmaker'
          ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
          : 'bg-slate-100 hover:bg-rose-600 hover:text-white text-slate-700'
      "
      @click="emit('openDetail', item)"
    >
      <Eye v-if="mode === 'matchmaker'" class="w-3.5 h-3.5" />
      {{ mode === 'matchmaker' ? '详情' : '查看详情' }}
    </button>

    <button
      type="button"
      class="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50 text-slate-500 hover:text-red-600 text-xs font-medium transition cursor-pointer"
      title="清理照片或彻底删除档案"
      @click="emit('openDelete', item)"
    >
      <Trash2 class="w-3.5 h-3.5" />
    </button>
  </div>
</template>
