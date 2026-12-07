<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  X,
  Heart,
  Sparkles,
  MessageSquareHeart,
  ArrowRight,
  CalendarHeart,
  MapPin,
} from 'lucide-vue-next';
import { BOARD_CATEGORY_LABELS, type AmbientStreamItem } from '@/types';

const props = defineProps<{
  open: boolean;
  item: AmbientStreamItem | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const router = useRouter();
const blessed = ref(false);
const blessPop = ref(false);

watch(
  () => [props.open, props.item?.id] as const,
  ([isOpen]) => {
    if (isOpen) {
      blessed.value = false;
      blessPop.value = false;
    }
  }
);

function sendBlessing() {
  if (blessed.value) return;
  blessed.value = true;
  blessPop.value = true;
  setTimeout(() => {
    blessPop.value = false;
  }, 400);
}

function goToBoardPost() {
  const postId = props.item?.boardPostId;
  emit('close');
  if (postId) {
    void router.push({ path: '/board', query: { highlight: String(postId) } });
  } else {
    void router.push('/board');
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-sheet">
      <div
        v-if="open && item"
        class="fixed inset-0 z-[70] bg-stone-950/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="emit('close')"
      >
        <div
          class="spring-sheet-panel bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-md max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden border border-[#e8cc92]/60"
        >
          <!-- Celebration Detail -->
          <template v-if="item.type === 'celebration'">
            <div class="h-1.5 w-full bg-gradient-to-r from-[#c41010] via-[#c8923b] to-[#f0d7a3] shrink-0" />
            <div class="px-5 py-4 border-b border-[#f0d7a3]/60 bg-gradient-to-r from-[#fdf8ee] to-[#fef2f2]/70 flex items-center justify-between gap-2 shrink-0">
              <div class="inline-flex items-center gap-2 min-w-0">
                <span class="w-8 h-8 rounded-xl bg-gradient-to-br from-[#c41010] to-[#c8923b] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Sparkles class="w-4 h-4" />
                </span>
                <div class="min-w-0">
                  <div class="text-xs font-bold text-[#c41010]">🌹 真实牵手喜报</div>
                  <div class="text-sm font-bold text-stone-900 truncate">
                    {{ item.coupleTitle || item.badge || '有缘人牵手成功' }}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="关闭喜报详情"
                class="p-2 rounded-xl text-stone-400 hover:bg-white/80 hover:text-stone-700 min-w-[38px] min-h-[38px] flex items-center justify-center"
                @click="emit('close')"
              >
                <X class="w-5 h-5" />
              </button>
            </div>

            <div class="flex-1 overflow-y-auto p-5 space-y-4">
              <div class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-[#fffdf8] to-[#fef2f2]/80 border border-[#e8cc92] p-4 space-y-2.5">
                <p class="text-sm sm:text-[15px] text-stone-800 leading-relaxed whitespace-pre-wrap font-medium">
                  {{ item.fullContent || item.summary }}
                </p>
                <div class="flex flex-wrap items-center gap-2 pt-1 text-xs text-[#9a6b1f]">
                  <span
                    v-if="item.pairedAtLabel"
                    class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 border border-[#e8cc92]"
                  >
                    <CalendarHeart class="w-3.5 h-3.5 text-[#c41010]" />
                    {{ item.pairedAtLabel }}
                  </span>
                  <span
                    v-if="item.matchmakerName"
                    class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 border border-[#e8cc92]"
                  >
                    牵线红娘：{{ item.matchmakerName }}
                  </span>
                  <span
                    v-if="item.ipRegion"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/80 text-stone-500 border border-stone-200/70"
                  >
                    <MapPin class="w-3 h-3" />
                    IP·{{ item.ipRegion }}
                  </span>
                </div>
              </div>
            </div>

            <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                class="flex-1 min-h-[46px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 shadow-xs transition active:scale-[0.98]"
                :class="
                  blessed
                    ? 'bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f]'
                    : 'bg-gradient-to-r from-[#c41010] to-[#c8923b] hover:opacity-95 text-white'
                "
                @click="sendBlessing"
              >
                <Heart
                  class="w-4 h-4"
                  :class="[
                    blessed ? 'fill-[#c41010] text-[#c41010]' : 'fill-white/25',
                    blessPop ? 'animate-heart-pop' : '',
                  ]"
                />
                <span>{{ blessed ? '已送上祝福，愿好缘分也降临到你 ✨' : '沾沾喜气 · 送上祝福' }}</span>
              </button>
            </div>
          </template>

          <!-- Board Post Detail -->
          <template v-else>
            <div class="px-5 py-4 border-b border-stone-100 bg-gradient-to-r from-[#fbf8f5] to-white flex items-center justify-between gap-2 shrink-0">
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-8 h-8 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#c41010] flex items-center justify-center shrink-0">
                  <MessageSquareHeart class="w-4 h-4" />
                </span>
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-sm font-bold text-stone-900 truncate">
                      {{ item.authorLabel || '匿名嘉宾' }}
                    </span>
                    <span
                      v-if="item.boardCategory"
                      class="px-2 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[10px] font-semibold"
                    >
                      {{ BOARD_CATEGORY_LABELS[item.boardCategory] || item.badge }}
                    </span>
                  </div>
                  <div class="text-[11px] text-stone-400 mt-0.5">
                    IP·{{ item.ipRegion || '未知' }}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="关闭留言预览"
                class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-700 min-w-[38px] min-h-[38px] flex items-center justify-center"
                @click="emit('close')"
              >
                <X class="w-5 h-5" />
              </button>
            </div>

            <div class="flex-1 overflow-y-auto p-5 space-y-4">
              <p class="text-sm sm:text-[15px] text-stone-800 leading-relaxed whitespace-pre-wrap break-words bg-[#fbf8f5] rounded-2xl border border-stone-200/70 p-4">
                {{ item.fullContent || item.summary }}
              </p>

              <div class="flex items-center gap-3 text-xs text-stone-500 px-1">
                <span class="inline-flex items-center gap-1 font-medium">
                  <span aria-hidden="true">🌸</span>
                  <span>共鸣 {{ item.likeCount ?? 0 }}</span>
                </span>
                <span class="inline-flex items-center gap-1 font-medium">
                  <span aria-hidden="true">💬</span>
                  <span>回复 {{ item.replyCount ?? 0 }}</span>
                </span>
              </div>
            </div>

            <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
                @click="emit('close')"
              >
                关闭
              </button>
              <button
                type="button"
                class="flex-1 min-h-[46px] px-4 rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition active:scale-[0.98]"
                @click="goToBoardPost"
              >
                <span>前往留言墙查看与回复</span>
                <ArrowRight class="w-4 h-4" />
              </button>
            </div>
          </template>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
