<script setup lang="ts">
import { Search, Check, MapPin } from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';

defineProps<{
  side: 'A' | 'B';
  mode: 'matchmaker' | 'admin';
  search: string;
  guests: SubmissionItem[];
  selectedId: number | null;
  otherSelectedId: number | null;
}>();

const emit = defineEmits<{
  'update:search': [val: string];
  select: [guestId: number];
}>();
</script>

<template>
  <div
    class="rounded-xl border p-3 space-y-2.5 flex flex-col"
    :class="side === 'A' ? 'border-slate-200/90 bg-slate-50/50' : 'border-rose-200/80 bg-rose-50/25'"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-bold" :class="side === 'A' ? 'text-slate-800' : 'text-rose-700'">
        {{ side === 'A' ? '发起 / 一方嘉宾' : '意向 / 另一方嘉宾' }}
        <span class="text-rose-500">*</span>
      </span>
      <span class="text-[11px] text-slate-400 tabular-nums">共 {{ guests.length }} 位</span>
    </div>

    <div class="relative">
      <Search class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
      <input
        :value="search"
        type="text"
        placeholder="按编号 / 姓名 / 城市搜索..."
        class="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
        @input="emit('update:search', ($event.target as HTMLInputElement).value)"
      />
    </div>

    <div class="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
      <p v-if="!guests.length" class="py-6 text-center text-xs text-slate-400">
        未找到匹配的嘉宾
      </p>
      <button
        v-for="guest in guests"
        :key="guest.id"
        type="button"
        :disabled="guest.id === otherSelectedId"
        class="w-full text-left px-2.5 py-2 rounded-xl border transition flex items-center justify-between gap-2 text-xs"
        :class="
          guest.id === selectedId
            ? side === 'A'
              ? 'bg-slate-900 border-slate-900 text-white shadow-2xs'
              : 'bg-rose-600 border-rose-600 text-white shadow-2xs'
            : guest.id === otherSelectedId
              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-65'
              : 'bg-white border-slate-200/80 text-slate-700 hover:border-rose-300 hover:bg-rose-50/30 cursor-pointer'
        "
        @click="emit('select', guest.id)"
      >
        <div class="min-w-0 space-y-0.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span
              class="font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold"
              :class="
                guest.id === selectedId
                  ? 'bg-white/20 text-white'
                  : side === 'A'
                    ? 'bg-slate-100 text-slate-600'
                    : 'bg-rose-50 text-rose-700'
              "
            >
              {{ guest.guestCode }}
            </span>
            <span class="font-bold truncate">{{ guest.fullName }}</span>
            <span
              class="text-[10px] px-1.5 py-0.5 rounded font-medium"
              :class="
                guest.id === selectedId
                  ? 'bg-white/20 text-white'
                  : guest.gender === 'female'
                    ? 'bg-rose-50 text-rose-700'
                    : 'bg-sky-50 text-sky-700'
              "
            >
              {{ guest.gender === 'female' ? '女' : '男' }}{{ guest.age ? `·${guest.age}岁` : '' }}
            </span>
          </div>
          <div
            class="flex items-center gap-2 text-[11px] truncate"
            :class="
              guest.id === selectedId
                ? side === 'A'
                  ? 'text-slate-300'
                  : 'text-rose-100'
                : 'text-slate-400'
            "
          >
            <span v-if="guest.city" class="inline-flex items-center gap-0.5">
              <MapPin class="w-3 h-3 shrink-0" />
              {{ guest.city }}
            </span>
            <span v-if="mode === 'admin' && guest.ownerMatchmakerName">
              归属：{{ guest.ownerMatchmakerName }}
            </span>
          </div>
        </div>

        <span
          v-if="guest.id === selectedId"
          class="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
          :class="side === 'A' ? 'bg-rose-500 text-white' : 'bg-white text-rose-600'"
        >
          <Check class="w-3 h-3 stroke-[2.5]" />
        </span>
        <span
          v-else-if="guest.id === otherSelectedId"
          class="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-500 shrink-0"
        >
          {{ side === 'A' ? '已选另一方' : '已选一方' }}
        </span>
      </button>
    </div>
  </div>
</template>
