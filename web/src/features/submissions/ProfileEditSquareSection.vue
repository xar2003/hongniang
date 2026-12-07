<script setup lang="ts">
import { ref, computed } from 'vue';
import { X, Sparkles, Tag, Plus, Check, Heart, Star } from 'lucide-vue-next';
import {
  MBTI_OPTIONS,
  HOBBY_OPTIONS,
  LIFESTYLE_OPTIONS,
  LOVE_PACE_OPTIONS,
} from '@/types';
import {
  QUICK_TAGS,
  HONORIFIC_CHIPS,
  MAX_GUEST_TAGS,
  MAX_TAG_LENGTH,
  buildSelectOptions,
  toTrimmedStr,
  type EditFormState,
} from './profileEditTypes';

const props = defineProps<{
  form: EditFormState;
}>();

const customTagInput = ref('');
const tagError = ref('');

const liveDisplayNamePreview = computed(() => {
  const birthYearStr = toTrimmedStr(props.form.birthYear);
  const yearPrefix = birthYearStr.length === 4 ? `${birthYearStr.slice(-2)}年 · ` : '';
  const surname = props.form.fullName.trim().slice(0, 1);

  if (props.form.guestDisplayMode === 'nickname') {
    const nick = props.form.guestNickname.trim();
    if (nick) return nick;
  }

  const suffix =
    props.form.guestHonorific.trim() || (props.form.gender === 'female' ? '女士' : '先生');
  const baseName = surname ? `${surname}${suffix}` : `优质${suffix}`;
  return `${yearPrefix}${baseName}`;
});

const mbtiOptions = computed(() => buildSelectOptions(MBTI_OPTIONS, props.form.soulProfile.mbti));
const lovePaceOptions = computed(() =>
  buildSelectOptions(LOVE_PACE_OPTIONS, props.form.soulProfile.lovePace)
);
const extraCustomHobbies = computed(() =>
  props.form.soulProfile.hobbies.filter((h) => !HOBBY_OPTIONS.includes(h))
);
const extraCustomLifestyle = computed(() =>
  props.form.soulProfile.lifestyle.filter((l) => !LIFESTYLE_OPTIONS.includes(l))
);

function handleTogglePaired() {
  const next = !props.form.isPaired;
  props.form.isPaired = next;
  if (next) {
    props.form.guestPublicVisible = false;
    props.form.isFeatured = false;
  }
}

function handleToggleGuestPublicVisible() {
  if (props.form.isPaired) return;
  const next = !props.form.guestPublicVisible;
  props.form.guestPublicVisible = next;
  if (!next) {
    props.form.isFeatured = false;
  }
}

function handleToggleFeatured() {
  if (props.form.isPaired) return;
  const next = !props.form.isFeatured;
  props.form.isFeatured = next;
  if (next && !props.form.guestPublicVisible) {
    props.form.guestPublicVisible = true;
  }
}

function toggleQuickTag(tag: string) {
  tagError.value = '';
  const idx = props.form.guestTags.indexOf(tag);
  if (idx >= 0) {
    props.form.guestTags.splice(idx, 1);
    return;
  }
  if (props.form.guestTags.length >= MAX_GUEST_TAGS) {
    tagError.value = `最多添加 ${MAX_GUEST_TAGS} 个个性标签`;
    return;
  }
  props.form.guestTags.push(tag);
}

function addCustomTag() {
  tagError.value = '';
  const cleaned = customTagInput.value.trim();
  if (!cleaned) return;
  if (cleaned.length > MAX_TAG_LENGTH) {
    tagError.value = `单个标签最多 ${MAX_TAG_LENGTH} 个字`;
    return;
  }
  if (props.form.guestTags.includes(cleaned)) {
    tagError.value = '该标签已存在';
    return;
  }
  if (props.form.guestTags.length >= MAX_GUEST_TAGS) {
    tagError.value = `最多添加 ${MAX_GUEST_TAGS} 个个性标签`;
    return;
  }
  props.form.guestTags.push(cleaned);
  customTagInput.value = '';
}

function removeTag(idx: number) {
  tagError.value = '';
  props.form.guestTags.splice(idx, 1);
}

function fillSuggestedNickname() {
  const birthYearStr = toTrimmedStr(props.form.birthYear);
  const yearShort = birthYearStr ? `${birthYearStr.slice(-2)}年` : '';
  const surname = props.form.fullName.trim().slice(0, 1);
  const suffix =
    props.form.guestHonorific.trim() || (props.form.gender === 'male' ? '先生' : '女士');
  const title = surname ? `${surname}${suffix}` : `优质${suffix}`;
  props.form.guestNickname = yearShort ? `${yearShort}·${title}` : title;
}

function toggleSoulChip(list: string[], value: string, maxCount: number) {
  const idx = list.indexOf(value);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else if (list.length < maxCount) {
    list.push(value);
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Section 2: 对外展示名称与交友圈公开设置 -->
    <section class="bg-white rounded-2xl border border-violet-100 p-4 sm:p-5 space-y-4">
      <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5 flex-wrap">
        <div class="flex items-center gap-2">
          <Sparkles class="w-4 h-4 text-violet-500" />
          <h4 class="text-sm font-bold text-slate-900">交友圈对外展示名称与标签</h4>
        </div>
        <span class="rounded-full bg-violet-50 text-violet-700 text-[11px] font-medium px-2.5 py-0.5">
          脱敏展示 · 严防隐私泄露
        </span>
      </div>

      <!-- Paired ("已脱单") Status Switch -->
      <div
        class="rounded-xl border p-3.5 flex items-start justify-between gap-4 transition"
        :class="
          form.isPaired
            ? 'bg-gradient-to-r from-pink-50 via-rose-50/75 to-amber-50/50 border-pink-300 ring-1 ring-pink-200/70'
            : 'bg-pink-50/30 border-pink-200/70'
        "
      >
        <div class="space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <p class="text-xs sm:text-sm font-bold text-pink-950">
              💕 标记为「已脱单」（线下/线上牵手成功）
            </p>
            <span
              v-if="form.isPaired"
              class="px-2 py-0.5 rounded-full bg-pink-600 text-white text-[10px] font-bold"
            >
              已脱单 · 已撤出大厅
            </span>
          </div>
          <p
            class="text-[11px] leading-relaxed"
            :class="form.isPaired ? 'text-pink-800 font-medium' : 'text-slate-500'"
          >
            {{
              form.isPaired
                ? '已脱单嘉宾自动撤出大厅，不再对外展示；如需重新上墙请先关闭脱单状态'
                : '开启后自动撤出交友圈大厅并取消红娘精选置顶，避免已牵手嘉宾再被打扰'
            }}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :aria-checked="form.isPaired"
          aria-label="标记为已脱单"
          class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-pink-400 focus:ring-offset-1 mt-0.5"
          :class="form.isPaired ? 'bg-pink-600' : 'bg-slate-300'"
          @click="handleTogglePaired"
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out"
            :class="form.isPaired ? 'translate-x-5' : 'translate-x-0'"
          />
        </button>
      </div>

      <!-- Visibility Switch -->
      <div
        class="rounded-xl border p-3.5 flex items-start justify-between gap-4 transition"
        :class="
          form.isPaired
            ? 'bg-slate-100/80 border-slate-200 opacity-65'
            : 'bg-violet-50/60 border-violet-100'
        "
      >
        <div class="space-y-1">
          <p class="text-xs sm:text-sm font-semibold text-slate-900">
            允许在「非诚勿扰交友圈」广场脱敏展示
          </p>
          <p class="text-[11px] text-slate-500 leading-relaxed">
            {{
              form.isPaired
                ? '已脱单嘉宾自动撤出大厅，不再对外展示；如需重新上墙请先关闭脱单状态'
                : '开启后仅展示嘉宾编号、对外展示称呼与「对外公开展示照」，绝不暴露真实姓名、手机号、微信号、身份证与内部原图'
            }}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :disabled="form.isPaired"
          :aria-checked="form.guestPublicVisible"
          class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-violet-400 focus:ring-offset-1 mt-0.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          :class="form.guestPublicVisible ? 'bg-violet-600' : 'bg-slate-300'"
          @click="handleToggleGuestPublicVisible"
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out"
            :class="form.guestPublicVisible ? 'translate-x-5' : 'translate-x-0'"
          />
        </button>
      </div>

      <!-- Featured Switch -->
      <div
        class="rounded-xl border p-3.5 flex items-start justify-between gap-4 transition"
        :class="
          form.isPaired || !form.guestPublicVisible
            ? 'bg-slate-50/80 border-slate-200/80 opacity-65'
            : form.isFeatured
              ? 'bg-gradient-to-r from-amber-50/95 via-amber-50/80 to-rose-50/60 border-amber-300/90 ring-1 ring-amber-200/70'
              : 'bg-amber-50/35 border-amber-200/70'
        "
      >
        <div class="space-y-1">
          <div class="flex items-center gap-1.5 flex-wrap">
            <Star
              class="w-3.5 h-3.5 shrink-0"
              :class="form.isFeatured ? 'text-amber-500 fill-amber-400' : 'text-amber-500'"
            />
            <p class="text-xs sm:text-sm font-semibold text-amber-950">
              ★ 设为「红娘精选」上排置顶展示
            </p>
            <span
              v-if="form.isFeatured && form.guestPublicVisible && !form.isPaired"
              class="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-white text-[10px] font-bold"
            >
              已精选置顶
            </span>
          </div>
          <p class="text-[11px] text-slate-500 leading-relaxed">
            {{
              form.isPaired
                ? '已脱单嘉宾自动撤出大厅，不再对外展示；如需重新上墙请先关闭脱单状态'
                : '不限个数，在交友圈广场优先排在最上方与游客可见首行（若公开开关未开启，开启此项将同步公开上墙）'
            }}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          :disabled="form.isPaired"
          :aria-checked="form.isFeatured"
          aria-label="设为红娘精选上排置顶展示"
          class="relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-amber-400 focus:ring-offset-1 mt-0.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          :class="form.isFeatured ? 'bg-amber-500' : 'bg-slate-300'"
          @click="handleToggleFeatured"
        >
          <span
            class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out"
            :class="form.isFeatured ? 'translate-x-5' : 'translate-x-0'"
          />
        </button>
      </div>

      <!-- Display Mode Toggle & Live Preview -->
      <div class="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <label class="text-xs font-semibold text-slate-700">对外展示名称模式</label>
          <div class="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 self-start sm:self-auto">
            <button
              type="button"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold transition"
              :class="
                form.guestDisplayMode === 'surname'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
              @click="form.guestDisplayMode = 'surname'"
            >
              姓氏 + 称呼后缀
            </button>
            <button
              type="button"
              class="px-3 py-1.5 rounded-lg text-xs font-semibold transition"
              :class="
                form.guestDisplayMode === 'nickname'
                  ? 'bg-violet-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
              @click="form.guestDisplayMode = 'nickname'"
            >
              完全自定义对外昵称
            </button>
          </div>
        </div>

        <div v-if="form.guestDisplayMode === 'surname'" class="space-y-2.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              v-for="chip in HONORIFIC_CHIPS"
              :key="chip"
              type="button"
              class="px-2.5 py-1 rounded-lg text-xs font-medium border transition"
              :class="
                form.guestHonorific === chip
                  ? 'bg-violet-600 border-violet-600 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-violet-300 hover:bg-violet-50/60'
              "
              @click="form.guestHonorific = chip"
            >
              {{ form.fullName.trim().slice(0, 1) ? `${form.fullName.trim().slice(0, 1)}${chip}` : chip }}
            </button>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              v-model="form.guestHonorific"
              type="text"
              maxlength="12"
              placeholder="或自由输入称呼后缀（如：女神 / 绅士 / 博士）"
              class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-400 focus:ring-2 focus:ring-violet-100 min-h-[40px]"
            />
            <div class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-violet-200 text-xs shrink-0">
              <span class="text-slate-400">实时预览：</span>
              <strong class="text-violet-700 font-bold">{{ liveDisplayNamePreview }}</strong>
            </div>
          </div>
        </div>

        <div v-else class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <label class="text-xs font-medium text-slate-600">
              完全自定义对外昵称（切勿包含真实全名）
            </label>
            <button
              type="button"
              class="text-[11px] text-violet-600 hover:text-violet-700 font-medium"
              @click="fillSuggestedNickname"
            >
              自动生成建议昵称
            </button>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              v-model="form.guestNickname"
              type="text"
              maxlength="32"
              placeholder="如：95年·爱猫的建筑师"
              class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-violet-400 focus:ring-2 focus:ring-violet-100 min-h-[40px]"
            />
            <div class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-violet-200 text-xs shrink-0">
              <span class="text-slate-400">实时预览：</span>
              <strong class="text-violet-700 font-bold">{{ liveDisplayNamePreview }}</strong>
            </div>
          </div>
        </div>
      </div>

      <!-- Guest Tags Editor -->
      <div class="space-y-2.5">
        <div class="flex items-center justify-between">
          <label class="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
            <Tag class="w-3.5 h-3.5 text-violet-500" />
            个性亮点标签
          </label>
          <span class="text-[11px] text-slate-400">
            {{ form.guestTags.length }} / {{ MAX_GUEST_TAGS }}（单标签 ≤ {{ MAX_TAG_LENGTH }} 字）
          </span>
        </div>

        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="qt in QUICK_TAGS"
            :key="qt"
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition"
            :class="
              form.guestTags.includes(qt)
                ? 'bg-violet-600 text-white border-violet-600'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-violet-300 hover:text-violet-700'
            "
            @click="toggleQuickTag(qt)"
          >
            <Check v-if="form.guestTags.includes(qt)" class="w-3 h-3" />
            <Plus v-else class="w-3 h-3" />
            {{ qt }}
          </button>
        </div>

        <div class="flex items-center gap-2">
          <input
            v-model="customTagInput"
            type="text"
            :maxlength="MAX_TAG_LENGTH"
            :disabled="form.guestTags.length >= MAX_GUEST_TAGS"
            placeholder="输入自定义标签后按回车添加（如：喜欢健身、江浙沪独生女）"
            class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:bg-slate-50 min-h-[40px]"
            @keydown.enter.prevent="addCustomTag"
          />
          <button
            type="button"
            :disabled="!customTagInput.trim() || form.guestTags.length >= MAX_GUEST_TAGS"
            class="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 disabled:opacity-40 text-violet-700 text-xs font-medium transition min-h-[40px] shrink-0"
            @click="addCustomTag"
          >
            <Plus class="w-3.5 h-3.5" /> 添加
          </button>
        </div>

        <p v-if="tagError" class="text-[11px] text-rose-600">{{ tagError }}</p>

        <div v-if="form.guestTags.length" class="flex flex-wrap gap-1.5 pt-1">
          <span
            v-for="(tag, idx) in form.guestTags"
            :key="tag"
            class="inline-flex items-center gap-1 rounded-full bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200 pl-2.5 pr-1.5 py-1 text-xs font-medium"
          >
            {{ tag }}
            <button
              type="button"
              class="w-4 h-4 rounded-full hover:bg-violet-200/70 inline-flex items-center justify-center text-violet-600 transition"
              :aria-label="`移除标签 ${tag}`"
              @click="removeTag(idx)"
            >
              <X class="w-3 h-3" />
            </button>
          </span>
        </div>
        <p v-else class="text-[11px] text-slate-400">
          暂未设置个性标签，可点击上方快捷标签或输入自定义标签。
        </p>
      </div>
    </section>

    <!-- Section 3: 灵魂标签快速配置 (SoulProfile) -->
    <section class="bg-white rounded-2xl border border-rose-100 p-4 sm:p-5 space-y-4">
      <div class="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div class="flex items-center gap-2">
          <Heart class="w-4 h-4 text-rose-500" />
          <h4 class="text-sm font-bold text-slate-900">灵魂标签快速配置</h4>
        </div>
        <span class="text-[11px] text-slate-400">用于交友圈智能契合度计算与个性展示</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label class="block text-xs font-medium text-slate-600 mb-1">MBTI 性格类型</label>
          <select
            v-model="form.soulProfile.mbti"
            class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
          >
            <option value="">暂不设置</option>
            <option v-for="m in mbtiOptions" :key="m" :value="m">{{ m }}</option>
          </select>
        </div>

        <div>
          <label class="block text-xs font-medium text-slate-600 mb-1">恋爱与结婚节奏</label>
          <select
            v-model="form.soulProfile.lovePace"
            class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
          >
            <option value="">暂不设置</option>
            <option v-for="pace in lovePaceOptions" :key="pace" :value="pace">{{ pace }}</option>
          </select>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-xs font-medium text-slate-600">兴趣爱好（最多选 10 项）</label>
          <span class="text-[11px] text-slate-400">已选 {{ form.soulProfile.hobbies.length }} / 10 项</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="hobby in HOBBY_OPTIONS"
            :key="hobby"
            type="button"
            :disabled="!form.soulProfile.hobbies.includes(hobby) && form.soulProfile.hobbies.length >= 10"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition disabled:opacity-45"
            :class="
              form.soulProfile.hobbies.includes(hobby)
                ? 'bg-rose-600 border-rose-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-700'
            "
            @click="toggleSoulChip(form.soulProfile.hobbies, hobby, 10)"
          >
            <Check v-if="form.soulProfile.hobbies.includes(hobby)" class="w-3 h-3" />
            {{ hobby }}
          </button>
          <button
            v-for="extra in extraCustomHobbies"
            :key="extra"
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border bg-rose-600 border-rose-600 text-white transition"
            @click="toggleSoulChip(form.soulProfile.hobbies, extra, 10)"
          >
            <Check class="w-3 h-3" />
            {{ extra }}
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <label class="text-xs font-medium text-slate-600">生活习惯与态度（最多选 8 项）</label>
          <span class="text-[11px] text-slate-400">已选 {{ form.soulProfile.lifestyle.length }} / 8 项</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="life in LIFESTYLE_OPTIONS"
            :key="life"
            type="button"
            :disabled="!form.soulProfile.lifestyle.includes(life) && form.soulProfile.lifestyle.length >= 8"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition disabled:opacity-45"
            :class="
              form.soulProfile.lifestyle.includes(life)
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-emerald-300 hover:text-emerald-700'
            "
            @click="toggleSoulChip(form.soulProfile.lifestyle, life, 8)"
          >
            <Check v-if="form.soulProfile.lifestyle.includes(life)" class="w-3 h-3" />
            {{ life }}
          </button>
          <button
            v-for="extra in extraCustomLifestyle"
            :key="extra"
            type="button"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border bg-emerald-600 border-emerald-600 text-white transition"
            @click="toggleSoulChip(form.soulProfile.lifestyle, extra, 8)"
          >
            <Check class="w-3 h-3" />
            {{ extra }}
          </button>
        </div>
      </div>

      <div>
        <div class="flex items-center justify-between mb-1">
          <label class="text-xs font-medium text-slate-600">交友宣言 / 自我介绍</label>
          <span class="text-[11px] text-slate-400">{{ form.soulProfile.bio.length }} / 300</span>
        </div>
        <textarea
          v-model="form.soulProfile.bio"
          rows="3"
          maxlength="300"
          placeholder="帮客户润色一段真诚有趣的自我介绍（将展示在交友圈个人卡片详情中，切勿含联系方式）..."
          class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
        />
      </div>
    </section>
  </div>
</template>
