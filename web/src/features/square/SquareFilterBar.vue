<script setup lang="ts">
import { ref, computed } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Search,
  SlidersHorizontal,
  BadgeCheck,
  RotateCcw,
  Lock,
  Crown,
  X,
  LayoutGrid,
  List,
  MapPin,
} from 'lucide-vue-next';
import { EDUCATION_OPTIONS } from '@/types';

export interface SquareFiltersModel {
  tab: 'recommend' | 'nearby';
  gender: '' | 'male' | 'female';
  keyword: string;
  city: string;
  education: string;
  ageMin: string | number;
  ageMax: string | number;
  verifiedOnly: boolean;
  featuredOnly: boolean;
  vipOnly: boolean;
}

const props = defineProps<{
  filters: SquareFiltersModel;
  featuredCount: number;
  isLoggedIn: boolean;
  viewMode: 'list' | 'grid';
}>();

const emit = defineEmits<{
  (e: 'select-tab', tab: 'recommend' | 'nearby'): void;
  (e: 'select-gender', gender: '' | 'male' | 'female'): void;
  (e: 'toggle-featured'): void;
  (e: 'toggle-vip'): void;
  (e: 'set-view-mode', mode: 'list' | 'grid'): void;
  (e: 'submit'): void;
  (e: 'reset'): void;
}>();

const mobileFiltersOpen = ref(false);

const activeExtraFilterCount = computed(() => {
  let count = 0;
  if (props.filters.city.trim()) count += 1;
  if (props.filters.education) count += 1;
  if (props.filters.ageMin !== '' && props.filters.ageMin !== null) count += 1;
  if (props.filters.ageMax !== '' && props.filters.ageMax !== null) count += 1;
  if (props.filters.verifiedOnly) count += 1;
  return count;
});

const mobileFunnelActiveCount = computed(() => {
  let count = activeExtraFilterCount.value;
  if (props.filters.keyword.trim()) count += 1;
  if (props.filters.featuredOnly) count += 1;
  if (props.filters.vipOnly) count += 1;
  if (props.filters.gender) count += 1;
  return count;
});

const hasAnyFilter = computed(
  () =>
    Boolean(props.filters.gender) ||
    Boolean(props.filters.keyword.trim()) ||
    props.filters.featuredOnly ||
    props.filters.vipOnly ||
    activeExtraFilterCount.value > 0
);

function clearKeyword() {
  if (!props.filters.keyword) return;
  props.filters.keyword = '';
  emit('submit');
}

function toggleGenderChip(target: 'male' | 'female') {
  emit('select-gender', props.filters.gender === target ? '' : target);
}

function applyMobileFilters() {
  mobileFiltersOpen.value = false;
  emit('submit');
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-stone-200/70 shadow-xs px-3.5 py-2.5 md:p-4 space-y-2.5 md:space-y-3">
    <!-- MOBILE MINI-PROGRAM HEADER BAR (< md): 推荐 | 附近 + View Switcher + Filter Funnel -->
    <div class="md:hidden">
      <div class="flex items-center justify-between gap-2 min-h-[40px]">
        <!-- Left: 推荐 / 附近 Underline Tabs -->
        <div class="flex items-center gap-5" role="tablist" aria-label="广场推荐分类">
          <button
            type="button"
            role="tab"
            :aria-selected="filters.tab === 'recommend'"
            class="relative py-2 text-[15px] transition whitespace-nowrap"
            :class="
              filters.tab === 'recommend'
                ? 'font-bold text-stone-900'
                : 'font-medium text-stone-400 hover:text-stone-700'
            "
            @click="emit('select-tab', 'recommend')"
          >
            <span>推荐</span>
            <span
              v-if="filters.tab === 'recommend'"
              aria-hidden="true"
              class="absolute left-1/2 -translate-x-1/2 bottom-0 w-5 h-[3px] rounded-full bg-[#c41010]"
            />
          </button>

          <button
            type="button"
            role="tab"
            :aria-selected="filters.tab === 'nearby'"
            class="relative py-2 text-[15px] transition whitespace-nowrap inline-flex items-center gap-1"
            :class="
              filters.tab === 'nearby'
                ? 'font-bold text-stone-900'
                : 'font-medium text-stone-400 hover:text-stone-700'
            "
            @click="emit('select-tab', 'nearby')"
          >
            <span>附近</span>
            <span
              v-if="filters.tab === 'nearby'"
              aria-hidden="true"
              class="absolute left-1/2 -translate-x-1/2 bottom-0 w-5 h-[3px] rounded-full bg-[#c41010]"
            />
          </button>
        </div>

        <!-- Right: Compact View Switcher + Filter Funnel Button -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            :aria-label="viewMode === 'list' ? '切换为画报卡片视图' : '切换为紧凑列表视图'"
            class="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-stone-200/80 bg-[#fbf8f5] text-stone-600 hover:text-[#c41010] hover:border-[#fecaca] transition active:scale-95"
            @click="emit('set-view-mode', viewMode === 'list' ? 'grid' : 'list')"
          >
            <LayoutGrid v-if="viewMode === 'list'" class="w-4 h-4" />
            <List v-else class="w-4 h-4" />
          </button>

          <button
            type="button"
            :aria-expanded="mobileFiltersOpen"
            class="relative inline-flex items-center justify-center gap-1 px-3 h-9 rounded-xl border text-xs font-semibold transition active:scale-95"
            :class="
              mobileFiltersOpen || mobileFunnelActiveCount > 0
                ? 'border-[#fecaca] bg-[#fef2f2] text-[#c41010]'
                : 'border-stone-200/80 bg-[#fbf8f5] text-stone-700'
            "
            @click="mobileFiltersOpen = !mobileFiltersOpen"
          >
            <SlidersHorizontal class="w-3.5 h-3.5" />
            <span>筛选</span>
            <span
              v-if="mobileFunnelActiveCount > 0"
              class="px-1.5 py-0.5 rounded-full bg-[#c41010] text-white text-[10px] leading-none font-bold tabular-nums"
            >
              {{ mobileFunnelActiveCount }}
            </span>
          </button>
        </div>
      </div>

      <!-- Mobile Collapsible Search + Quick Chips Drawer (only when funnel expanded) -->
      <div v-if="mobileFiltersOpen" class="pt-3 mt-2 border-t border-stone-100 space-y-2.5">
        <form class="flex items-center gap-2 min-w-0" @submit.prevent="applyMobileFilters">
          <div class="relative flex-1 min-w-0">
            <Search class="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="filters.keyword"
              type="text"
              enterkeyhint="search"
              placeholder="搜索城市、职业、学历、标签或编号..."
              class="w-full min-h-[42px] rounded-xl border border-stone-200 pl-9 pr-9 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
            />
            <button
              v-if="filters.keyword"
              type="button"
              aria-label="清空搜索关键词"
              class="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg inline-flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition"
              @click="clearKeyword"
            >
              <X class="w-4 h-4" />
            </button>
          </div>
          <button
            type="submit"
            class="shrink-0 px-3.5 min-h-[42px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-xs font-semibold transition"
          >
            搜索
          </button>
        </form>

        <!-- Quick Chips inside Drawer -->
        <div class="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            :aria-pressed="filters.featuredOnly"
            class="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 min-h-[36px] rounded-full border text-xs font-semibold transition"
            :class="
              filters.featuredOnly
                ? 'bg-gradient-to-r from-[#c41010] via-[#b51818] to-[#c8923b] border-[#c8923b] text-white shadow-xs'
                : 'bg-[#fdf8ee] border-[#e8cc92] text-[#9a6b1f]'
            "
            @click="emit('toggle-featured')"
          >
            <span>★ 红娘精选</span>
            <span
              v-if="featuredCount > 0"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums"
              :class="filters.featuredOnly ? 'bg-white/25 text-white' : 'bg-[#f0d7a3]/80 text-[#7a5215]'"
            >
              {{ featuredCount }}
            </span>
          </button>

          <button
            type="button"
            :aria-pressed="filters.vipOnly"
            class="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-3 min-h-[36px] rounded-full border text-xs font-semibold transition"
            :class="
              filters.vipOnly
                ? 'bg-gradient-to-r from-[#c8923b] via-[#b87b22] to-[#9a6b1f] border-[#c8923b] text-white shadow-xs'
                : 'bg-[#fdf8ee] border-[#e8cc92] text-[#7a5215]'
            "
            @click="emit('toggle-vip')"
          >
            <Crown class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>仅看 VIP</span>
          </button>

          <button
            type="button"
            :aria-pressed="filters.gender === 'female'"
            class="shrink-0 whitespace-nowrap inline-flex items-center px-3 min-h-[36px] rounded-full border text-xs font-semibold transition"
            :class="
              filters.gender === 'female'
                ? 'bg-[#fef2f2] border-[#c41010] text-[#c41010]'
                : 'bg-white border-stone-200 text-stone-600'
            "
            @click="toggleGenderChip('female')"
          >
            ♀ 找女生
          </button>

          <button
            type="button"
            :aria-pressed="filters.gender === 'male'"
            class="shrink-0 whitespace-nowrap inline-flex items-center px-3 min-h-[36px] rounded-full border text-xs font-semibold transition"
            :class="
              filters.gender === 'male'
                ? 'bg-sky-50 border-sky-500 text-sky-700'
                : 'bg-white border-stone-200 text-stone-600'
            "
            @click="toggleGenderChip('male')"
          >
            ♂ 找男生
          </button>
        </div>
      </div>
    </div>

    <!-- DESKTOP FULL HORIZONTAL BAR (md+): 推荐/附近 + Gender + Featured + VIP + View Switcher -->
    <div class="hidden md:flex md:flex-wrap lg:flex-nowrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <!-- Recommend / Nearby Pill Switch -->
        <div class="inline-flex p-1 rounded-xl bg-[#fbf8f5] border border-[#e8cc92]/75">
          <button
            type="button"
            class="px-3.5 min-h-[38px] rounded-lg text-sm font-semibold transition whitespace-nowrap"
            :class="
              filters.tab === 'recommend'
                ? 'bg-[#c41010] text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            "
            @click="emit('select-tab', 'recommend')"
          >
            推荐
          </button>
          <button
            type="button"
            class="px-3.5 min-h-[38px] rounded-lg text-sm font-semibold transition whitespace-nowrap inline-flex items-center gap-1"
            :class="
              filters.tab === 'nearby'
                ? 'bg-[#c41010] text-white shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            "
            @click="emit('select-tab', 'nearby')"
          >
            <MapPin class="w-3.5 h-3.5" />
            <span>附近同城</span>
          </button>
        </div>

        <!-- Gender Tabs -->
        <div class="inline-flex p-1 rounded-xl bg-[#fbf8f5] border border-stone-200/70">
          <button
            type="button"
            class="px-3 min-h-[38px] rounded-lg text-sm font-semibold transition whitespace-nowrap"
            :class="
              filters.gender === ''
                ? 'bg-white text-[#c41010] shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            "
            @click="emit('select-gender', '')"
          >
            全部
          </button>
          <button
            type="button"
            class="px-3 min-h-[38px] rounded-lg text-sm font-semibold transition whitespace-nowrap"
            :class="
              filters.gender === 'female'
                ? 'bg-white text-[#c41010] shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            "
            @click="emit('select-gender', 'female')"
          >
            ♀ 只看女士
          </button>
          <button
            type="button"
            class="px-3 min-h-[38px] rounded-lg text-sm font-semibold transition whitespace-nowrap"
            :class="
              filters.gender === 'male'
                ? 'bg-white text-sky-700 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            "
            @click="emit('select-gender', 'male')"
          >
            ♂ 只看男士
          </button>
        </div>

        <!-- Featured Quick Filter Pill -->
        <button
          type="button"
          :aria-pressed="filters.featuredOnly"
          class="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-xl border text-xs sm:text-sm font-semibold transition active:scale-[0.98] shrink-0 whitespace-nowrap"
          :class="
            filters.featuredOnly
              ? 'bg-gradient-to-r from-[#c41010] via-[#b51818] to-[#c8923b] border-[#c8923b] text-white shadow-xs'
              : 'bg-[#fdf8ee] border-[#e8cc92] text-[#9a6b1f] hover:bg-[#f9edd4] hover:border-[#c8923b]'
          "
          @click="emit('toggle-featured')"
        >
          <span>★ 红娘精选</span>
          <span
            v-if="featuredCount > 0"
            class="px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none tabular-nums"
            :class="
              filters.featuredOnly
                ? 'bg-white/25 text-white'
                : 'bg-[#f0d7a3]/80 text-[#7a5215]'
            "
          >
            {{ featuredCount }}
          </span>
        </button>

        <!-- VIP Quick Filter Pill -->
        <button
          type="button"
          :aria-pressed="filters.vipOnly"
          class="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-xl border text-xs sm:text-sm font-semibold transition active:scale-[0.98] shrink-0 whitespace-nowrap"
          :class="
            filters.vipOnly
              ? 'bg-gradient-to-r from-[#c8923b] via-[#b87b22] to-[#9a6b1f] border-[#c8923b] text-white shadow-xs'
              : 'bg-[#fdf8ee] border-[#e8cc92] text-[#7a5215] hover:bg-[#f9edd4] hover:border-[#c8923b]'
          "
          @click="emit('toggle-vip')"
        >
          <Crown class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>仅看 VIP</span>
        </button>
      </div>

      <!-- Desktop Right: Search + View Mode Switcher -->
      <div class="flex items-center gap-2 shrink-0 flex-1 lg:flex-initial justify-end">
        <form class="flex items-center gap-1.5 flex-1 lg:w-[260px] min-w-[180px]" @submit.prevent="emit('submit')">
          <div class="relative flex-1 min-w-0">
            <Search class="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="filters.keyword"
              type="text"
              placeholder="搜城市/职业/标签/编号..."
              class="w-full min-h-[40px] rounded-xl border border-stone-200 pl-9 pr-8 py-1.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 transition"
            />
            <button
              v-if="filters.keyword"
              type="button"
              aria-label="清空搜索关键词"
              class="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md inline-flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition"
              @click="clearKeyword"
            >
              <X class="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="submit"
            class="shrink-0 px-3.5 min-h-[40px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
          >
            搜索
          </button>
        </form>

        <!-- Desktop View Switcher: 画报 / 列表 -->
        <div class="inline-flex p-1 rounded-xl bg-[#fbf8f5] border border-stone-200/80 shrink-0" role="group" aria-label="视图切换">
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-lg text-xs font-semibold transition whitespace-nowrap"
            :class="
              viewMode === 'grid'
                ? 'bg-white text-[#c41010] shadow-xs'
                : 'text-stone-500 hover:text-stone-800'
            "
            @click="emit('set-view-mode', 'grid')"
          >
            <LayoutGrid class="w-3.5 h-3.5" />
            <span>画报</span>
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-lg text-xs font-semibold transition whitespace-nowrap"
            :class="
              viewMode === 'list'
                ? 'bg-white text-[#c41010] shadow-xs'
                : 'text-stone-500 hover:text-stone-800'
            "
            @click="emit('set-view-mode', 'list')"
          >
            <List class="w-3.5 h-3.5" />
            <span>列表</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Row 2: Extended Filters (always open on md+, shown inside funnel on mobile) -->
    <div
      class="pt-2.5 border-t border-stone-100 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-12 gap-2.5 items-center"
      :class="mobileFiltersOpen ? 'grid' : 'hidden md:grid'"
    >
      <!-- City -->
      <div class="col-span-1 lg:col-span-3">
        <input
          v-model="filters.city"
          type="text"
          placeholder="现居城市（如 济南）"
          class="w-full min-h-[42px] md:min-h-[40px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          @keyup.enter="emit('submit')"
        />
      </div>

      <!-- Education -->
      <div class="col-span-1 lg:col-span-2">
        <select
          v-model="filters.education"
          class="w-full min-h-[42px] md:min-h-[40px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          @change="emit('submit')"
        >
          <option value="">不限学历</option>
          <option v-for="edu in EDUCATION_OPTIONS" :key="edu" :value="edu">{{ edu }}</option>
        </select>
      </div>

      <!-- Age Min / Max -->
      <div class="col-span-2 sm:col-span-2 lg:col-span-3 flex items-center gap-1.5">
        <input
          v-model="filters.ageMin"
          type="number"
          inputmode="numeric"
          min="18"
          max="90"
          placeholder="最小年龄"
          class="w-full min-h-[42px] md:min-h-[40px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          @keyup.enter="emit('submit')"
        />
        <span class="text-stone-400 text-xs shrink-0">至</span>
        <input
          v-model="filters.ageMax"
          type="number"
          inputmode="numeric"
          min="18"
          max="90"
          placeholder="最大年龄"
          class="w-full min-h-[42px] md:min-h-[40px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
          @keyup.enter="emit('submit')"
        />
      </div>

      <!-- Verified Only Toggle + Reset + Mobile Apply -->
      <div class="col-span-2 sm:col-span-4 lg:col-span-4 flex flex-wrap items-center justify-between lg:justify-end gap-2">
        <label class="inline-flex items-center gap-2 cursor-pointer select-none min-h-[42px] md:min-h-[40px] px-1">
          <input
            v-model="filters.verifiedOnly"
            type="checkbox"
            class="w-4 h-4 rounded border-stone-300 accent-emerald-600"
            @change="emit('submit')"
          />
          <span class="text-sm text-stone-700 font-medium inline-flex items-center gap-1">
            <BadgeCheck class="w-4 h-4 text-emerald-600" />
            仅看红娘已核验
          </span>
        </label>

        <div class="flex items-center gap-2 ml-auto">
          <button
            v-if="hasAnyFilter"
            type="button"
            class="inline-flex items-center gap-1 text-xs font-medium text-stone-500 hover:text-[#c41010] px-2.5 min-h-[38px] rounded-lg hover:bg-[#fef2f2] transition"
            @click="emit('reset')"
          >
            <RotateCcw class="w-3.5 h-3.5" />
            重置
          </button>

          <button
            type="button"
            class="md:hidden inline-flex items-center justify-center px-4 min-h-[40px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] text-white text-xs font-semibold transition"
            @click="applyMobileFilters"
          >
            确定筛选
          </button>
        </div>
      </div>
    </div>

    <!-- Gentle Guest Preview Filter Tip -->
    <div
      v-if="!isLoggedIn && hasAnyFilter"
      class="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9a6b1f] bg-[#fdf8ee] -mx-0.5 px-3 py-2 rounded-xl border border-[#e8cc92]/60"
    >
      <span class="inline-flex items-center gap-1.5">
        <Lock class="w-3.5 h-3.5 text-[#c8923b] shrink-0" />
        <span>游客模式仅可预览精选嘉宾，登录后解锁完整筛选与全部嘉宾</span>
      </span>
      <RouterLink
        to="/client/login"
        class="text-[#c41010] font-semibold hover:underline shrink-0"
      >
        去登录解锁 →
      </RouterLink>
    </div>
  </section>
</template>
