<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { X, Sparkles, Plus, Tag } from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  INCOME_OPTIONS,
  MARITAL_OPTIONS,
  HOUSING_OPTIONS,
  CAR_OPTIONS,
  MBTI_OPTIONS,
  HOBBY_OPTIONS,
  LOVE_PACE_OPTIONS,
  type GuestDisplayMode,
} from '@/types';
import {
  FEMALE_HONORIFIC_PRESETS,
  MALE_HONORIFIC_PRESETS,
  MAX_GUEST_TAGS,
  MAX_TAG_LENGTH,
  MAX_HOBBIES,
  MAX_BIRTH_YEAR,
  QUICK_TAGS,
  buildSelectOptions,
  computePreviewDisplayTitle,
  type GuestDraft,
} from './publishTypes';

const props = defineProps<{
  draft: GuestDraft;
}>();

const emit = defineEmits<{
  dirty: [];
}>();

const customTagInput = ref('');
const tagError = ref('');

watch(
  () => props.draft.id,
  () => {
    customTagInput.value = '';
    tagError.value = '';
  }
);

const honorificPresets = computed<readonly string[]>(() =>
  props.draft.submission.gender === 'male' ? MALE_HONORIFIC_PRESETS : FEMALE_HONORIFIC_PRESETS
);

const surname = computed(() => (props.draft.submission.fullName || '').trim().slice(0, 1) || '嘉宾');
const previewDisplayTitle = computed(() => computePreviewDisplayTitle(props.draft));

const educationOptions = computed(() =>
  buildSelectOptions(EDUCATION_OPTIONS, props.draft.form.education)
);
const maritalOptions = computed(() =>
  buildSelectOptions(MARITAL_OPTIONS, props.draft.form.maritalStatus)
);
const incomeOptions = computed(() =>
  buildSelectOptions(INCOME_OPTIONS, props.draft.form.annualIncome)
);
const housingOptions = computed(() =>
  buildSelectOptions(HOUSING_OPTIONS, props.draft.form.housingStatus)
);
const carOptions = computed(() => buildSelectOptions(CAR_OPTIONS, props.draft.form.carStatus));
const mbtiOptions = computed(() =>
  buildSelectOptions(MBTI_OPTIONS, props.draft.form.soulProfile.mbti)
);
const lovePaceOptions = computed(() =>
  buildSelectOptions(LOVE_PACE_OPTIONS, props.draft.form.soulProfile.lovePace)
);

function markDirty() {
  props.draft.dirty = true;
  emit('dirty');
}

function setDisplayMode(mode: GuestDisplayMode) {
  props.draft.form.guestDisplayMode = mode;
  markDirty();
}

function selectHonorificChip(chip: string) {
  props.draft.form.guestDisplayMode = 'surname';
  props.draft.form.guestHonorific = chip;
  markDirty();
}

function fillSuggestedNickname() {
  const yrStr = String(props.draft.form.birthYear ?? '').trim();
  const yrPrefix = yrStr.length === 4 ? `${yrStr.slice(-2)}年·` : '';
  const suffix =
    props.draft.form.guestHonorific.trim() ||
    (props.draft.submission.gender === 'female' ? '女士' : '先生');
  const occ = props.draft.form.occupation.trim();
  props.draft.form.guestNickname = occ
    ? `${yrPrefix}${occ.slice(0, 8)}${surname.value}${suffix}`
    : `${yrPrefix}${surname.value}${suffix}`;
  markDirty();
}

function toggleQuickTag(tag: string) {
  tagError.value = '';
  const list = props.draft.form.guestTags;
  const idx = list.indexOf(tag);
  if (idx >= 0) {
    list.splice(idx, 1);
    markDirty();
    return;
  }
  if (list.length >= MAX_GUEST_TAGS) {
    tagError.value = `最多添加 ${MAX_GUEST_TAGS} 个个性标签`;
    return;
  }
  list.push(tag);
  markDirty();
}

function addCustomTag() {
  tagError.value = '';
  const cleaned = customTagInput.value.trim();
  if (!cleaned) return;
  if (cleaned.length > MAX_TAG_LENGTH) {
    tagError.value = `单个标签最多 ${MAX_TAG_LENGTH} 个字`;
    return;
  }
  const list = props.draft.form.guestTags;
  if (list.includes(cleaned)) {
    tagError.value = '该标签已存在';
    return;
  }
  if (list.length >= MAX_GUEST_TAGS) {
    tagError.value = `最多添加 ${MAX_GUEST_TAGS} 个个性标签`;
    return;
  }
  list.push(cleaned);
  customTagInput.value = '';
  markDirty();
}

function removeTag(idx: number) {
  tagError.value = '';
  props.draft.form.guestTags.splice(idx, 1);
  markDirty();
}

function toggleHobby(hobby: string) {
  const list = props.draft.form.soulProfile.hobbies;
  const idx = list.indexOf(hobby);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else if (list.length < MAX_HOBBIES) {
    list.push(hobby);
  }
  markDirty();
}
</script>

<template>
  <div class="space-y-4">
    <!-- 对外展示名称设置 -->
    <section class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <h4 class="text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Sparkles class="w-4 h-4 text-rose-500" />
          对外展示名称设置
        </h4>
        <span class="text-xs text-slate-500">
          脱敏效果：<strong class="text-rose-700">{{ previewDisplayTitle }}</strong>
        </span>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="py-2 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-center gap-1.5"
          :class="
            draft.form.guestDisplayMode === 'surname'
              ? 'border-rose-500 bg-rose-50 text-rose-700'
              : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
          "
          @click="setDisplayMode('surname')"
        >
          <span>姓氏 + 称呼</span>
          <span class="text-[10px] opacity-75">（推荐）</span>
        </button>
        <button
          type="button"
          class="py-2 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-center gap-1.5"
          :class="
            draft.form.guestDisplayMode === 'nickname'
              ? 'border-rose-500 bg-rose-50 text-rose-700'
              : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200'
          "
          @click="setDisplayMode('nickname')"
        >
          <span>完全自定义昵称</span>
        </button>
      </div>

      <div v-if="draft.form.guestDisplayMode === 'surname'" class="space-y-2.5 pt-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="text-[11px] text-slate-500 mr-1">
            姓氏「{{ surname }}」+ 快捷称呼：
          </span>
          <button
            v-for="chip in honorificPresets"
            :key="chip"
            type="button"
            class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
            :class="
              (draft.form.guestHonorific || (draft.submission.gender === 'female' ? '女士' : '先生')) === chip
                ? 'bg-rose-600 border-rose-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
            "
            @click="selectHonorificChip(chip)"
          >
            {{ surname }}{{ chip }}
          </button>
        </div>

        <div class="flex items-center gap-2">
          <label class="text-xs text-slate-500 shrink-0">自定义称呼后缀：</label>
          <input
            v-model="draft.form.guestHonorific"
            type="text"
            maxlength="12"
            :placeholder="draft.submission.gender === 'female' ? '如：女士 / 姑娘 / 老师' : '如：先生 / 男士 / 博士'"
            class="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="markDirty"
          />
        </div>
      </div>

      <div v-else class="space-y-2 pt-1">
        <div class="flex items-center gap-2">
          <input
            v-model="draft.form.guestNickname"
            type="text"
            maxlength="40"
            placeholder="例如：95年·阳光设计师 / 温柔爱旅行的林小姐"
            class="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @input="markDirty"
          />
          <button
            type="button"
            class="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold whitespace-nowrap transition"
            @click="fillSuggestedNickname"
          >
            智能生成
          </button>
        </div>
        <p class="text-[11px] text-slate-400">
          请勿在昵称中包含真实全名、手机号或微信号，留空时将自动回退为「姓氏+称呼」。
        </p>
      </div>
    </section>

    <!-- 缺失信息快速补齐区 -->
    <section class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h4 class="text-sm font-bold text-slate-900">嘉宾公开档案快速补齐</h4>
        <span class="text-[11px] text-amber-700">黄色高亮项为待补齐字段</span>
      </div>

      <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div>
          <label class="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span>出生年份</span>
            <span v-if="!draft.form.birthYear.trim()" class="text-[10px] text-amber-700 font-semibold">待补齐</span>
          </label>
          <input
            v-model="draft.form.birthYear"
            type="number"
            inputmode="numeric"
            min="1940"
            :max="MAX_BIRTH_YEAR"
            placeholder="如 1995"
            class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            :class="!draft.form.birthYear.trim() ? 'border-amber-300 bg-amber-50/45' : 'border-slate-200 bg-white'"
            @input="markDirty"
          />
        </div>

        <div>
          <label class="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span>身高 (cm)</span>
            <span v-if="!draft.form.heightCm.trim()" class="text-[10px] text-amber-700 font-semibold">待补齐</span>
          </label>
          <input
            v-model="draft.form.heightCm"
            type="number"
            inputmode="numeric"
            min="120"
            max="230"
            placeholder="如 168"
            class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            :class="!draft.form.heightCm.trim() ? 'border-amber-300 bg-amber-50/45' : 'border-slate-200 bg-white'"
            @input="markDirty"
          />
        </div>

        <div>
          <label class="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span>学历</span>
            <span v-if="!draft.form.education.trim()" class="text-[10px] text-amber-700 font-semibold">待补齐</span>
          </label>
          <select
            v-model="draft.form.education"
            class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            :class="!draft.form.education.trim() ? 'border-amber-300 bg-amber-50/45' : 'border-slate-200 bg-white'"
            @change="markDirty"
          >
            <option value="">请选择学历</option>
            <option v-for="opt in educationOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-600 mb-1">婚姻状况</label>
          <select
            v-model="draft.form.maritalStatus"
            class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            :class="!draft.form.maritalStatus.trim() ? 'border-amber-200 bg-amber-50/25' : 'border-slate-200 bg-white'"
            @change="markDirty"
          >
            <option value="">请选择婚姻状况</option>
            <option v-for="opt in maritalOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>
        </div>

        <div>
          <label class="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span>现居城市</span>
            <span v-if="!draft.form.city.trim()" class="text-[10px] text-amber-700 font-semibold">待补齐</span>
          </label>
          <input
            v-model="draft.form.city"
            type="text"
            maxlength="64"
            placeholder="如 济南 / 青岛"
            class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            :class="!draft.form.city.trim() ? 'border-amber-300 bg-amber-50/45' : 'border-slate-200 bg-white'"
            @input="markDirty"
          />
        </div>

        <div>
          <label class="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span>从事职业</span>
            <span v-if="!draft.form.occupation.trim()" class="text-[10px] text-amber-700 font-semibold">待补齐</span>
          </label>
          <input
            v-model="draft.form.occupation"
            type="text"
            maxlength="64"
            placeholder="如 公务员 / 教师 / 工程师"
            class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            :class="!draft.form.occupation.trim() ? 'border-amber-300 bg-amber-50/45' : 'border-slate-200 bg-white'"
            @input="markDirty"
          />
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-600 mb-1">年收入区间</label>
          <select
            v-model="draft.form.annualIncome"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @change="markDirty"
          >
            <option value="">暂不填写</option>
            <option v-for="opt in incomeOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-600 mb-1">房产状况</label>
          <select
            v-model="draft.form.housingStatus"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @change="markDirty"
          >
            <option value="">暂不填写</option>
            <option v-for="opt in housingOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-600 mb-1">购车状况</label>
          <select
            v-model="draft.form.carStatus"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @change="markDirty"
          >
            <option value="">暂不填写</option>
            <option v-for="opt in carOptions" :key="opt" :value="opt">{{ opt }}</option>
          </select>
        </div>
      </div>

      <div>
        <label class="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5">
          <span>求偶标准 / 择偶期望（交友圈核心亮点）</span>
          <span v-if="!draft.form.partnerExpectation.trim()" class="text-[11px] text-amber-700 font-semibold">
            建议补齐，显著提升心动率
          </span>
        </label>
        <textarea
          v-model="draft.form.partnerExpectation"
          rows="3"
          maxlength="1000"
          placeholder="例如：希望对方 90~98 年、身高 175+、本科以上、工作稳定、真诚善良，以结婚为前提认真相处..."
          class="w-full rounded-xl border px-3 py-2 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-y transition"
          :class="!draft.form.partnerExpectation.trim() ? 'border-amber-300 bg-amber-50/45' : 'border-slate-200 bg-white'"
          @input="markDirty"
        />
      </div>

      <!-- 个性标签 -->
      <div class="pt-2 border-t border-slate-100 space-y-2.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-slate-700 inline-flex items-center gap-1">
            <Tag class="w-3.5 h-3.5 text-rose-500" />
            个性标签（{{ draft.form.guestTags.length }} / {{ MAX_GUEST_TAGS }}）
          </span>
        </div>

        <div v-if="draft.form.guestTags.length > 0" class="flex flex-wrap gap-1.5">
          <span
            v-for="(tag, tIdx) in draft.form.guestTags"
            :key="tag"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 text-xs font-medium"
          >
            # {{ tag }}
            <button type="button" class="hover:text-rose-900" aria-label="删除标签" @click="removeTag(tIdx)">
              <X class="w-3 h-3" />
            </button>
          </span>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="qt in QUICK_TAGS"
            :key="qt"
            type="button"
            class="px-2.5 py-1 rounded-full border text-[11px] font-medium transition"
            :class="
              draft.form.guestTags.includes(qt)
                ? 'border-rose-500 bg-rose-600 text-white'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-rose-300'
            "
            @click="toggleQuickTag(qt)"
          >
            + {{ qt }}
          </button>
        </div>

        <div class="flex items-center gap-2">
          <input
            v-model="customTagInput"
            type="text"
            :maxlength="MAX_TAG_LENGTH"
            placeholder="输入自定义标签后按回车添加..."
            class="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            @keydown.enter.prevent="addCustomTag"
          />
          <button
            type="button"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold transition"
            @click="addCustomTag"
          >
            <Plus class="w-3.5 h-3.5" /> 添加
          </button>
        </div>
        <p v-if="tagError" class="text-[11px] text-rose-600">{{ tagError }}</p>
      </div>

      <!-- 灵魂标签 -->
      <div class="pt-3 border-t border-slate-100 space-y-3">
        <span class="text-xs font-semibold text-slate-700 block">
          灵魂契合标签（提升交友圈智能匹配度）
        </span>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-[11px] font-medium text-slate-500 mb-1">MBTI 性格</label>
            <select
              v-model="draft.form.soulProfile.mbti"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              @change="markDirty"
            >
              <option value="">未填写</option>
              <option v-for="opt in mbtiOptions" :key="opt" :value="opt">{{ opt }}</option>
            </select>
          </div>

          <div>
            <label class="block text-[11px] font-medium text-slate-500 mb-1">恋爱与结婚节奏</label>
            <select
              v-model="draft.form.soulProfile.lovePace"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              @change="markDirty"
            >
              <option value="">未填写</option>
              <option v-for="opt in lovePaceOptions" :key="opt" :value="opt">{{ opt }}</option>
            </select>
          </div>
        </div>

        <div>
          <label class="block text-[11px] font-medium text-slate-500 mb-1.5">
            常用兴趣爱好（{{ draft.form.soulProfile.hobbies.length }} / {{ MAX_HOBBIES }}）
          </label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="hobby in HOBBY_OPTIONS"
              :key="hobby"
              type="button"
              class="px-2.5 py-1 rounded-full border text-[11px] font-medium transition"
              :class="
                draft.form.soulProfile.hobbies.includes(hobby)
                  ? 'border-violet-500 bg-violet-600 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-violet-300'
              "
              @click="toggleHobby(hobby)"
            >
              {{ hobby }}
            </button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
