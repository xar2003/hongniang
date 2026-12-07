<script setup lang="ts">
import { ref, computed } from 'vue';
import {
  MessageSquareHeart,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Crown,
  Users,
} from 'lucide-vue-next';
import { useAuthStore } from '@/stores/auth';
import type { SystemSettings } from '@/types';

const authStore = useAuthStore();
const settingsForm = defineModel<SystemSettings>({ required: true });

const expanded = ref(false);

const BOARD_QUOTA_DEFAULTS = {
  freeDailyBoardPostLimit: 5,
  vipDailyBoardPostLimit: 40,
  freeDailyBoardReplyLimit: 30,
  vipDailyBoardReplyLimit: 200,
  freePostReplyCapacity: 5,
  vipPostReplyCapacity: 50,
} as const;

type BoardQuotaKey = keyof typeof BOARD_QUOTA_DEFAULTS;

interface QuotaRowDef {
  label: string;
  desc: string;
  unit: string;
  min: number;
  max: number;
  freeKey: BoardQuotaKey;
  vipKey: BoardQuotaKey;
}

const QUOTA_ROWS: QuotaRowDef[] = [
  {
    label: '单日最多发帖数',
    desc: '自然日内每位嘉宾可在留言墙新发主帖的次数上限',
    unit: '条/天',
    min: 1,
    max: 500,
    freeKey: 'freeDailyBoardPostLimit',
    vipKey: 'vipDailyBoardPostLimit',
  },
  {
    label: '单日最多回复数',
    desc: '自然日内每位嘉宾可在留言墙楼层回复的次数上限',
    unit: '条/天',
    min: 1,
    max: 2000,
    freeKey: 'freeDailyBoardReplyLimit',
    vipKey: 'vipDailyBoardReplyLimit',
  },
  {
    label: '单条主帖最多被回复数',
    desc: '普通嘉宾与 VIP 嘉宾所发主帖各自承载的楼层回复上限',
    unit: '条/帖',
    min: 1,
    max: 500,
    freeKey: 'freePostReplyCapacity',
    vipKey: 'vipPostReplyCapacity',
  },
];

const summaryText = computed(() => {
  const s = settingsForm.value;
  const freePost = s.freeDailyBoardPostLimit ?? BOARD_QUOTA_DEFAULTS.freeDailyBoardPostLimit;
  const vipPost = s.vipDailyBoardPostLimit ?? BOARD_QUOTA_DEFAULTS.vipDailyBoardPostLimit;
  const freeReply = s.freeDailyBoardReplyLimit ?? BOARD_QUOTA_DEFAULTS.freeDailyBoardReplyLimit;
  const vipReply = s.vipDailyBoardReplyLimit ?? BOARD_QUOTA_DEFAULTS.vipDailyBoardReplyLimit;
  const freeCap = s.freePostReplyCapacity ?? BOARD_QUOTA_DEFAULTS.freePostReplyCapacity;
  const vipCap = s.vipPostReplyCapacity ?? BOARD_QUOTA_DEFAULTS.vipPostReplyCapacity;
  return `普通 ${freePost}帖/${freeReply}回/${freeCap}容 · VIP ${vipPost}帖/${vipReply}回/${vipCap}容`;
});

function resetRecommendedDefaults() {
  settingsForm.value.freeDailyBoardPostLimit = BOARD_QUOTA_DEFAULTS.freeDailyBoardPostLimit;
  settingsForm.value.vipDailyBoardPostLimit = BOARD_QUOTA_DEFAULTS.vipDailyBoardPostLimit;
  settingsForm.value.freeDailyBoardReplyLimit = BOARD_QUOTA_DEFAULTS.freeDailyBoardReplyLimit;
  settingsForm.value.vipDailyBoardReplyLimit = BOARD_QUOTA_DEFAULTS.vipDailyBoardReplyLimit;
  settingsForm.value.freePostReplyCapacity = BOARD_QUOTA_DEFAULTS.freePostReplyCapacity;
  settingsForm.value.vipPostReplyCapacity = BOARD_QUOTA_DEFAULTS.vipPostReplyCapacity;
}
</script>

<template>
  <div
    v-if="authStore.isAdmin"
    class="rounded-2xl border border-slate-200/90 bg-white overflow-hidden transition"
  >
    <!-- Default Collapsed Summary Bar -->
    <button
      type="button"
      :aria-expanded="expanded"
      class="w-full px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-left hover:bg-slate-50/80 transition cursor-pointer"
      @click="expanded = !expanded"
    >
      <div class="flex items-center gap-2.5 min-w-0 flex-wrap">
        <div class="w-7 h-7 rounded-lg bg-[#FDF8EE] text-[#A87526] flex items-center justify-center shrink-0">
          <MessageSquareHeart class="w-4 h-4" />
        </div>
        <span class="text-xs sm:text-sm font-semibold text-slate-900">
          3. 社区留言与互动特权配额（普通 vs VIP，仅总管理员）
        </span>
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FDF8EE] text-[#9A6310] ring-1 ring-inset ring-[#E7C67E] text-[11px] font-semibold tabular-nums">
          {{ summaryText }}
        </span>
      </div>

      <span class="inline-flex items-center gap-1 text-xs font-semibold text-[#C41010] shrink-0">
        <span>{{ expanded ? '收起配置' : '点击展开配置' }}</span>
        <ChevronUp v-if="expanded" class="w-4 h-4" />
        <ChevronDown v-else class="w-4 h-4" />
      </span>
    </button>

    <!-- Expanded 2-Column Comparison Matrix -->
    <div v-if="expanded" class="border-t border-slate-100 p-4 space-y-3.5 bg-[#FBF8F5]/55">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <span class="text-slate-500">
          通过阶梯式互动配额拉开普通嘉宾与 VIP 会员的社区体验差距，修改后随下方保存按钮统一生效
        </span>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-[#C41010]/40 hover:text-[#C41010] text-slate-700 font-semibold transition self-start sm:self-auto shrink-0 cursor-pointer"
          @click="resetRecommendedDefaults"
        >
          <RotateCcw class="w-3.5 h-3.5" />
          恢复默认推荐值 (5/40 · 30/200 · 5/50)
        </button>
      </div>

      <div class="rounded-xl border border-slate-200/90 bg-white overflow-hidden">
        <!-- Column Header -->
        <div class="hidden sm:grid sm:grid-cols-12 gap-3 px-4 py-2.5 bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold">
          <div class="col-span-4 text-slate-600">社区特权指标</div>
          <div class="col-span-4 text-slate-700 inline-flex items-center gap-1.5">
            <Users class="w-3.5 h-3.5 text-slate-500" /> 普通免费嘉宾
          </div>
          <div class="col-span-4 text-[#9A6310] inline-flex items-center gap-1.5">
            <Crown class="w-3.5 h-3.5 text-[#C8923B]" /> 生效中 VIP 会员
          </div>
        </div>

        <div class="divide-y divide-slate-100">
          <div
            v-for="row in QUOTA_ROWS"
            :key="row.freeKey"
            class="px-4 py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center hover:bg-[#FDF8EE]/35 transition-colors"
          >
            <div class="sm:col-span-4">
              <div class="text-sm font-semibold text-slate-900">{{ row.label }}</div>
              <p class="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{{ row.desc }}</p>
            </div>

            <div class="sm:col-span-4">
              <label class="sm:hidden block text-[11px] font-medium text-slate-500 mb-1">普通免费嘉宾</label>
              <div class="relative w-full sm:max-w-[180px]">
                <input
                  v-model.number="settingsForm[row.freeKey]"
                  type="number"
                  :min="row.min"
                  :max="row.max"
                  step="1"
                  required
                  class="w-full rounded-xl border border-slate-200 bg-white pl-3 pr-12 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                />
                <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                  {{ row.unit }}
                </span>
              </div>
            </div>

            <div class="sm:col-span-4">
              <label class="sm:hidden block text-[11px] font-medium text-[#9A6310] mb-1">生效中 VIP 会员</label>
              <div class="relative w-full sm:max-w-[180px]">
                <input
                  v-model.number="settingsForm[row.vipKey]"
                  type="number"
                  :min="row.min"
                  :max="row.max"
                  step="1"
                  required
                  class="w-full rounded-xl border border-[#E7C67E] bg-[#FDF8EE]/45 pl-3 pr-12 py-2 text-sm font-semibold tabular-nums text-[#7A5114] focus:border-[#C41010] focus:ring-2 focus:ring-rose-100"
                />
                <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#A87526]">
                  {{ row.unit }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
