<script setup lang="ts">
import { Star } from 'lucide-vue-next';
import type { GuestDraft } from './publishTypes';

const props = defineProps<{
  draft: GuestDraft;
}>();

const emit = defineEmits<{
  dirty: [];
}>();

function togglePublicVisible() {
  if (props.draft.form.isPaired) return;
  const next = !props.draft.form.guestPublicVisible;
  props.draft.form.guestPublicVisible = next;
  if (!next) {
    props.draft.form.isFeatured = false;
  }
  props.draft.dirty = true;
  emit('dirty');
}

function toggleFeatured() {
  if (props.draft.form.isPaired) return;
  const next = !props.draft.form.isFeatured;
  props.draft.form.isFeatured = next;
  if (next && !props.draft.form.guestPublicVisible) {
    props.draft.form.guestPublicVisible = true;
  }
  props.draft.dirty = true;
  emit('dirty');
}
</script>

<template>
  <div class="space-y-4">
    <!-- 上墙公开开关 -->
    <section
      class="rounded-2xl border p-4 flex items-center justify-between gap-4 transition"
      :class="
        draft.form.isPaired
          ? 'bg-slate-100/80 border-slate-200 opacity-65'
          : draft.form.guestPublicVisible
            ? 'bg-emerald-50/75 border-emerald-200/90'
            : 'bg-white border-slate-200/90'
      "
    >
      <div class="space-y-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="text-sm font-bold text-slate-900">
            开放到「非诚勿扰交友圈」广场
          </span>
          <span
            v-if="draft.form.isPaired"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-pink-100 text-pink-700 text-[10px] font-bold"
          >
            💕 已脱单 · 禁止上墙
          </span>
          <span
            v-else-if="!draft.originalPublicVisible && draft.form.guestPublicVisible"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-semibold"
          >
            已默认开启 · 保存即上墙
          </span>
          <span
            v-else-if="draft.originalPublicVisible && draft.form.guestPublicVisible"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold"
          >
            当前正在上墙展示
          </span>
          <span
            v-else
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-200 text-slate-600 text-[10px] font-semibold"
          >
            暂不公开（保存后将隐藏）
          </span>
        </div>
        <p class="text-xs text-slate-500 leading-relaxed">
          {{
            draft.form.isPaired
              ? '已脱单嘉宾自动撤出大厅，不再对外展示；如需重新上墙请先点击顶部按钮解除脱单状态。'
              : '开启后嘉宾将以严格脱敏卡片形式展示在公开交友圈首页，客户可表达心动并联系专属红娘一对一牵线。'
          }}
        </p>
      </div>

      <button
        type="button"
        role="switch"
        :disabled="draft.form.isPaired"
        :aria-checked="draft.form.guestPublicVisible"
        aria-label="开放到非诚勿扰交友圈广场"
        class="relative inline-flex h-7 w-12 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        :class="draft.form.guestPublicVisible ? 'bg-emerald-500' : 'bg-slate-300'"
        @click="togglePublicVisible"
      >
        <span
          class="pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition duration-200"
          :class="draft.form.guestPublicVisible ? 'translate-x-5' : 'translate-x-0'"
        />
      </button>
    </section>

    <!-- 红娘精选置顶开关 -->
    <section
      class="rounded-2xl border p-4 flex items-center justify-between gap-4 transition"
      :class="
        draft.form.isPaired || !draft.form.guestPublicVisible
          ? 'bg-slate-50/75 border-slate-200/80 opacity-65'
          : draft.form.isFeatured
            ? 'bg-gradient-to-r from-amber-50/95 via-amber-50/80 to-rose-50/70 border-amber-300/90 ring-1 ring-amber-200/70'
            : 'bg-amber-50/30 border-amber-200/70 hover:border-amber-300/80'
      "
    >
      <div class="space-y-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <span class="inline-flex items-center gap-1.5 text-sm font-bold text-amber-950">
            <Star
              class="w-4 h-4 shrink-0"
              :class="draft.form.isFeatured ? 'text-amber-500 fill-amber-400' : 'text-amber-500'"
            />
            ★ 设为「红娘精选」上排置顶展示
          </span>
          <span
            v-if="draft.form.isFeatured && draft.form.guestPublicVisible && !draft.form.isPaired"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-white text-[10px] font-bold shadow-2xs"
          >
            已精选置顶
          </span>
          <span
            v-else-if="draft.form.isPaired"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-pink-100 text-pink-700 text-[10px] font-medium"
          >
            已脱单不可精选
          </span>
          <span
            v-else-if="!draft.form.guestPublicVisible"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-medium"
          >
            开启将同步开放到广场
          </span>
        </div>
        <p class="text-xs text-slate-600 leading-relaxed">
          不限个数，在交友圈广场优先排在最上方与游客可见首行
        </p>
      </div>

      <button
        type="button"
        role="switch"
        :disabled="draft.form.isPaired"
        :aria-checked="draft.form.isFeatured"
        aria-label="设为红娘精选上排置顶展示"
        class="relative inline-flex h-7 w-12 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:ring-offset-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
        :class="draft.form.isFeatured ? 'bg-amber-500' : 'bg-slate-300'"
        @click="toggleFeatured"
      >
        <span
          class="pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm transition duration-200"
          :class="draft.form.isFeatured ? 'translate-x-5' : 'translate-x-0'"
        />
      </button>
    </section>
  </div>
</template>
