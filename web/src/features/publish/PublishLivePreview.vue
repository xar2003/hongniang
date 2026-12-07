<script setup lang="ts">
import { computed } from 'vue';
import {
  ShieldCheck,
  Camera,
  BadgeCheck,
  Heart,
  Send,
  Eye,
  EyeOff,
} from 'lucide-vue-next';
import {
  VERIFIED_STATUSES,
  getShowcasePhotos,
  computePreviewAge,
  computePreviewDisplayTitle,
  type GuestDraft,
} from './publishTypes';

const props = defineProps<{
  draft: GuestDraft;
  orgName: string;
  thumbUrls: Record<string, string>;
  batchSetFeatured: boolean;
  isMultiMode: boolean;
}>();

const showcasePhotos = computed(() => getShowcasePhotos(props.draft));
const previewDisplayTitle = computed(() => computePreviewDisplayTitle(props.draft));

const previewCoverUrl = computed<string | null>(() => {
  const first = showcasePhotos.value[0];
  if (!first) return null;
  return props.thumbUrls[first.id] || null;
});

const previewVerified = computed(() => VERIFIED_STATUSES.has(props.draft.submission.status));

const previewIsFeatured = computed(
  () => Boolean(props.draft.form.isFeatured) || (props.isMultiMode && props.batchSetFeatured)
);

const previewSpecChips = computed<string[]>(() => {
  const draft = props.draft;
  const parts: string[] = [];
  const age = computePreviewAge(draft);
  if (age) parts.push(`${age}岁`);
  const hStr = String(draft.form.heightCm ?? '').trim();
  if (hStr && Number.isFinite(Number(hStr)) && Number(hStr) > 0) {
    parts.push(`${Math.round(Number(hStr))}cm`);
  }
  if (draft.form.education.trim()) parts.push(draft.form.education.trim());
  if (draft.form.city.trim()) parts.push(draft.form.city.trim());
  if (draft.form.maritalStatus.trim()) parts.push(draft.form.maritalStatus.trim());
  if (draft.form.occupation.trim()) parts.push(draft.form.occupation.trim());
  if (draft.form.housingStatus.trim()) parts.push(draft.form.housingStatus.trim());
  if (draft.form.carStatus.trim()) parts.push(draft.form.carStatus.trim());
  return parts;
});

const previewTags = computed<string[]>(() => {
  const draft = props.draft;
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (t: string) => {
    const clean = (t || '').trim();
    if (clean && !seen.has(clean) && out.length < 6) {
      seen.add(clean);
      out.push(clean);
    }
  };
  for (const t of draft.form.guestTags) push(t);
  for (const t of draft.form.soulProfile.hobbies) push(t);
  for (const t of draft.form.soulProfile.lifestyle) push(t);
  return out;
});
</script>

<template>
  <div class="w-full max-w-[380px] space-y-3">
    <div class="flex items-center justify-between gap-2 px-1">
      <span class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
        <Eye class="w-3.5 h-3.5 text-[#c41010]" />
        交友圈广场实时预览
      </span>
      <span class="text-[11px] text-rose-700 bg-rose-50 border border-rose-200/70 px-2 py-0.5 rounded-full font-medium">
        {{ orgName }}
      </span>
    </div>

    <div
      v-if="draft.form.isPaired"
      class="rounded-xl bg-pink-600 text-white px-3 py-2 text-[11px] flex items-center gap-1.5 font-medium"
    >
      <EyeOff class="w-3.5 h-3.5 text-pink-100 shrink-0" />
      <span>💕 该嘉宾已脱单，禁止在交友圈大厅公开展示</span>
    </div>
    <div
      v-else-if="!draft.form.guestPublicVisible"
      class="rounded-xl bg-slate-800 text-white px-3 py-2 text-[11px] flex items-center gap-1.5"
    >
      <EyeOff class="w-3.5 h-3.5 text-amber-300 shrink-0" />
      <span>当前公开开关已关闭，保存后将不会展示在交友圈广场</span>
    </div>

    <article
      class="bg-white rounded-3xl border shadow-md overflow-hidden flex flex-col w-full transition"
      :class="[
        !draft.form.guestPublicVisible ? 'opacity-70' : '',
        previewIsFeatured
          ? 'border-amber-300/80 ring-1 ring-amber-200/70'
          : 'border-slate-100/90',
      ]"
    >
      <div
        v-if="previewIsFeatured"
        class="h-1 w-full bg-gradient-to-r from-amber-400 via-amber-500 to-rose-500 shrink-0"
      />

      <!-- Cover Media -->
      <div class="relative aspect-[4/3] overflow-hidden bg-slate-100">
        <img
          v-if="previewCoverUrl"
          :src="previewCoverUrl"
          :alt="previewDisplayTitle"
          class="w-full h-full object-cover"
        />
        <div
          v-else
          class="w-full h-full relative flex flex-col items-center justify-center p-6 text-center overflow-hidden"
          :class="
            draft.submission.gender === 'female'
              ? 'bg-gradient-to-br from-[#fff1f2] via-[#ffe4e6] to-[#fdf2f8]'
              : 'bg-gradient-to-br from-[#f0f9ff] via-[#e0f2fe] to-[#eef2ff]'
          "
        >
          <img
            src="/logo.png"
            alt=""
            aria-hidden="true"
            class="w-32 h-32 rounded-full object-cover opacity-[0.11] absolute -bottom-6 -right-6 pointer-events-none select-none"
          />
          <div
            class="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-bold shadow-xs mb-3 border"
            :class="
              draft.submission.gender === 'female'
                ? 'bg-white/90 text-[#c41010] border-rose-200/70'
                : 'bg-white/90 text-sky-700 border-sky-200/70'
            "
          >
            {{ previewDisplayTitle.slice(0, 1) || (draft.submission.gender === 'female' ? '♀' : '♂') }}
          </div>
          <div class="text-lg font-bold text-slate-900 tracking-tight">{{ previewDisplayTitle }}</div>
          <div class="mt-1 font-mono text-xs text-slate-500">
            {{ draft.submission.guestCode || `ID-${draft.id}` }}
          </div>
          <div class="mt-2 text-[11px] text-slate-400">红娘私密档案 · 联系红娘看更多资料</div>
        </div>

        <div
          v-if="previewCoverUrl"
          class="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 via-black/15 to-transparent pointer-events-none"
        />

        <div class="absolute top-3 left-3 flex flex-col items-start gap-1.5 max-w-[66%]">
          <span
            v-if="previewIsFeatured"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gradient-to-r from-amber-500 via-amber-400 to-rose-500 text-white text-[11px] font-bold tracking-wide shadow-sm ring-1 ring-white/50"
          >
            ★ 红娘精选
          </span>
          <span
            class="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-900/65 backdrop-blur-xs text-white font-mono text-[11px] font-medium tracking-wide"
          >
            编号 {{ draft.submission.guestCode || `ID-${draft.id}` }}
          </span>
        </div>

        <span
          v-if="previewVerified"
          class="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600/90 backdrop-blur-xs text-white text-[11px] font-semibold shadow-xs"
        >
          <BadgeCheck class="w-3.5 h-3.5" />
          红娘核验
        </span>

        <span
          v-if="showcasePhotos.length > 1"
          class="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-xs text-white text-[11px]"
        >
          <Camera class="w-3 h-3" />
          {{ showcasePhotos.length }}
        </span>
      </div>

      <!-- Card Body -->
      <div class="p-4 sm:p-5 flex-1 flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2 min-w-0">
            <h2 class="text-lg font-bold text-slate-900 truncate">{{ previewDisplayTitle }}</h2>
            <span
              class="shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold"
              :class="draft.submission.gender === 'female' ? 'bg-rose-50 text-rose-600' : 'bg-sky-50 text-sky-600'"
            >
              {{ draft.submission.gender === 'female' ? '♀' : '♂' }}
            </span>
          </div>
          <span
            v-if="draft.form.soulProfile.mbti"
            class="shrink-0 px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 border border-violet-100 font-mono text-[11px] font-bold"
          >
            {{ draft.form.soulProfile.mbti }}
          </span>
        </div>

        <div v-if="previewSpecChips.length > 0" class="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
          <span
            v-for="(spec, sIdx) in previewSpecChips"
            :key="sIdx"
            class="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-100 font-medium"
          >
            {{ spec }}
          </span>
        </div>
        <div v-else class="text-xs text-slate-400">
          在左侧补充年龄、身高、城市等条件，此处实时呈现
        </div>

        <div v-if="previewTags.length > 0" class="flex flex-wrap gap-1.5">
          <span
            v-for="tag in previewTags"
            :key="tag"
            class="px-2.5 py-0.5 rounded-full bg-rose-50/70 text-rose-700 border border-rose-100/90 text-[11px] font-medium"
          >
            # {{ tag }}
          </span>
        </div>

        <div class="mt-auto rounded-2xl bg-[#fff7f7] border border-rose-100/90 p-3 space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-[#c41010] tracking-wide">求偶标准 / 期望</span>
            <span class="text-[11px] text-rose-400">查看详情 →</span>
          </div>
          <p class="text-xs sm:text-[13px] text-slate-700 leading-relaxed line-clamp-3 whitespace-pre-wrap">
            {{
              draft.form.partnerExpectation.trim() ||
              '希望遇见真诚踏实、三观契合的有缘人，详情可点击查看或请红娘一对一介绍。'
            }}
          </p>
        </div>
      </div>

      <div class="px-4 pb-4 sm:px-5 sm:pb-5 pt-1 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled
          class="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-1.5 opacity-85 cursor-not-allowed"
        >
          <Heart class="w-4 h-4 text-rose-500" />
          <span>心动</span>
        </button>
        <button
          type="button"
          disabled
          class="min-h-[42px] px-3 rounded-xl bg-gradient-to-r from-[#c41010] to-[#e11d48] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs opacity-90 cursor-not-allowed"
        >
          <Send class="w-3.5 h-3.5" />
          <span>请红娘牵线</span>
        </button>
      </div>
    </article>

    <div
      class="rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-emerald-800 leading-relaxed"
    >
      <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
      <span>
        以上为客户在交友圈首页看到的真实脱敏效果，不含任何联系方式、真实全名或身份证信息。
      </span>
    </div>

    <p v-if="!previewVerified" class="text-[11px] text-slate-400 text-center px-2 leading-relaxed">
      提示：当前档案状态为「新提交」，核实设为「已核实有效」后右上角将自动点亮绿色「红娘核验」徽章。
    </p>
  </div>
</template>
