<script setup lang="ts">
import { ref, watch } from 'vue';
import { Pin, X, Loader2 } from 'lucide-vue-next';
import { apiPost, ApiError } from '@/api/client';
import { BOARD_CATEGORY_LABELS } from '@/types';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'published', message: string): void;
}>();

const publishing = ref(false);
const publishError = ref('');
const form = ref<{
  category: 'topic' | 'qa';
  aliasName: string;
  content: string;
  isPinned: boolean;
}>({
  category: 'topic',
  aliasName: '非诚勿扰红娘官方',
  content: '',
  isPinned: true,
});

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      form.value = { category: 'topic', aliasName: '非诚勿扰红娘官方', content: '', isPinned: true };
      publishError.value = '';
    }
  }
);

async function submitOfficialPost() {
  publishError.value = '';
  const aliasName = form.value.aliasName.trim();
  const content = form.value.content.trim();
  if (!aliasName) {
    publishError.value = '请填写官方展示署名';
    return;
  }
  if (content.length < 2) {
    publishError.value = '请填写至少 2 字的话题或答疑内容';
    return;
  }
  publishing.value = true;
  try {
    await apiPost('/api/admin/board', {
      category: form.value.category,
      aliasName,
      content,
      isPinned: form.value.isPinned,
    });
    emit('published', form.value.isPinned ? '官方置顶话题已发布' : '官方话题已发布');
    emit('close');
  } catch (err) {
    publishError.value = err instanceof ApiError ? err.message : '发布官方话题失败，请重试';
  } finally {
    publishing.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="!publishing && emit('close')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-[#FDF8EE] text-[#A87526] flex items-center justify-center">
              <Pin class="w-4 h-4" />
            </div>
            <h3 class="font-semibold text-slate-900">📌 发布官方置顶话题</h3>
          </div>
          <button
            v-if="!publishing"
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <form class="p-5 space-y-4" @submit.prevent="submitOfficialPost">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">话题板块</label>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                v-for="cat in (['topic', 'qa'] as const)"
                :key="cat"
                type="button"
                class="px-3.5 py-2.5 rounded-xl border text-sm font-semibold transition text-left cursor-pointer"
                :class="
                  form.category === cat
                    ? 'border-[#C41010] bg-[#FEF2F2]/70 text-[#9F0D0D] ring-2 ring-rose-100'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                "
                @click="form.category = cat"
              >
                {{ BOARD_CATEGORY_LABELS[cat] }}
              </button>
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              官方展示署名 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="form.aliasName"
              type="text"
              required
              maxlength="30"
              placeholder="非诚勿扰红娘官方"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-sm font-medium text-slate-700">
                话题 / 答疑正文 <span class="text-rose-500">*</span>
              </label>
              <span class="text-xs text-slate-400 tabular-nums">{{ form.content.length }} / 800</span>
            </div>
            <textarea
              v-model="form.content"
              rows="4"
              required
              maxlength="800"
              placeholder="例如：【本周相亲热议】初次线下见面，你最看重对方的哪三个细节？欢迎嘉宾们匿名分享～"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <label class="flex items-center gap-2.5 rounded-xl bg-[#FDF8EE] border border-[#F0D7A3] px-3.5 py-2.5 cursor-pointer">
            <input
              v-model="form.isPinned"
              type="checkbox"
              class="rounded border-slate-300 text-[#C41010] focus:ring-[#C41010]"
            />
            <span class="text-xs font-medium text-[#7A5114]">发布后立即置顶展示在留言墙首位</span>
          </label>

          <p v-if="publishError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ publishError }}
          </p>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              :disabled="publishing"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="publishing"
              class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#C41010] hover:bg-[#9F0D0D] disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
            >
              <Loader2 v-if="publishing" class="w-4 h-4 animate-spin" />
              {{ publishing ? '发布中...' : '确认发布' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
