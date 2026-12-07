<script setup lang="ts">
import { ref } from 'vue';
import {
  Sparkles,
  BadgeCheck,
  ShieldCheck,
  Copy,
  Check,
  Heart,
  MapPin,
  GraduationCap,
  Briefcase,
  Wallet,
  Home,
  Car,
  Ruler,
  Scale,
  User,
} from 'lucide-vue-next';
import {
  VERIFIED_BADGE_LABELS,
  type PublicGuestCard,
} from '@/types';

const props = defineProps<{
  guest: PublicGuestCard;
}>();

const copiedGuestCode = ref(false);

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyGuestCode() {
  if (!props.guest.guestCode) return;
  if (await copyText(props.guest.guestCode)) {
    copiedGuestCode.value = true;
    setTimeout(() => {
      copiedGuestCode.value = false;
    }, 2200);
  }
}
</script>

<template>
  <div class="p-4 sm:p-5 space-y-5">
    <!-- Title, Copyable Code & Trust Pills -->
    <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-base font-bold text-stone-900">{{ guest.displayTitle }}</span>
        <button
          type="button"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-mono font-semibold transition"
          :class="
            copiedGuestCode
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-[#fef2f2] border-[#fecaca]/80 text-[#c41010] hover:bg-[#fee2e2]/70'
          "
          @click="handleCopyGuestCode"
        >
          <span>{{ guest.guestCode }}</span>
          <Check v-if="copiedGuestCode" class="w-3 h-3" />
          <Copy v-else class="w-3 h-3" />
        </button>
      </div>

      <div class="flex items-center gap-1.5 flex-wrap">
        <span
          v-if="guest.isVip"
          class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#fdf8ee] to-[#f9edd4] text-[#7a5215] border border-[#e8cc92] text-[11px] font-bold shadow-xs"
        >
          👑 {{ guest.memberTierLabel || 'VIP 会员' }}
        </span>
        <span
          v-if="guest.verifiedByMatchmaker"
          class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-semibold"
        >
          <BadgeCheck class="w-3 h-3" />
          红娘已核实
        </span>
        <span
          v-if="guest.idCardVerifiedFormat"
          class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200/80 text-[11px] font-semibold"
        >
          <ShieldCheck class="w-3 h-3" />
          实名存档
        </span>
        <span
          v-if="guest.activityLabel"
          class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-semibold"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
          <span>{{ guest.activityLabel }}</span>
        </span>
        <span
          v-if="guest.ipRegion || guest.city"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 text-stone-500 border border-stone-200/70 text-[11px] font-medium"
        >
          IP·{{ guest.ipRegion || guest.city }}
        </span>
      </div>
    </div>

    <!-- Multi-Dimensional Matchmaker Verified Gold Badges Strip -->
    <div
      v-if="guest.verifiedBadges && guest.verifiedBadges.length > 0"
      class="rounded-2xl bg-gradient-to-r from-[#fdf8ee] via-[#fffdf8] to-[#fef2f2]/70 border border-[#e8cc92] px-3.5 py-3 space-y-2"
    >
      <div class="text-xs font-bold text-[#7a5215] flex items-center gap-1.5">
        <span aria-hidden="true">🏅</span>
        <span>红娘人工核验金标</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="badgeKey in guest.verifiedBadges"
          :key="badgeKey"
          class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[#e8cc92] text-[#7a5215] text-[11px] font-semibold shadow-[0_1px_2px_rgba(200,146,59,0.08)]"
        >
          <BadgeCheck class="w-3.5 h-3.5 text-[#c8923b] shrink-0" />
          <span>{{ VERIFIED_BADGE_LABELS[badgeKey] || badgeKey }}</span>
        </span>
      </div>
    </div>

    <!-- Core Specs Grid -->
    <div class="space-y-2.5">
      <h2 class="text-sm font-bold text-stone-900 flex items-center gap-1.5">
        <User class="w-4 h-4 text-[#c41010]" />
        基本资料
      </h2>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400">性别 / 年龄</div>
          <div class="font-semibold text-stone-800 mt-0.5">
            {{ guest.gender === 'female' ? '女士' : '男士' }}
            <template v-if="guest.age"> · {{ guest.age }}岁</template>
            <template v-if="guest.birthYear"> ({{ guest.birthYear }})</template>
          </div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <Ruler class="w-3 h-3" /> 身高 / <Scale class="w-3 h-3" /> 体重
          </div>
          <div class="font-semibold text-stone-800 mt-0.5">
            {{ guest.heightCm ? `${guest.heightCm}cm` : '未填' }} /
            {{ guest.weightKg ? `${guest.weightKg}kg` : '未填' }}
          </div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <MapPin class="w-3 h-3" /> 现居城市
          </div>
          <div class="font-semibold text-stone-800 mt-0.5">{{ guest.city || '未填写' }}</div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <GraduationCap class="w-3 h-3" /> 最高学历
          </div>
          <div class="font-semibold text-stone-800 mt-0.5">{{ guest.education || '未填写' }}</div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <Briefcase class="w-3 h-3" /> 从事职业
          </div>
          <div class="font-semibold text-stone-800 mt-0.5 truncate">{{ guest.occupation || '未填写' }}</div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <Wallet class="w-3 h-3" /> 年收入
          </div>
          <div class="font-semibold text-stone-800 mt-0.5">{{ guest.annualIncome || '未填写' }}</div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400">婚姻状况</div>
          <div class="font-semibold text-stone-800 mt-0.5">{{ guest.maritalStatus || '未填写' }}</div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <Home class="w-3 h-3" /> 购房情况
          </div>
          <div class="font-semibold text-stone-800 mt-0.5">{{ guest.housingStatus || '未填写' }}</div>
        </div>
        <div class="rounded-xl bg-[#fbf8f5] border border-stone-200/70 p-2.5">
          <div class="text-[11px] text-stone-400 inline-flex items-center gap-1">
            <Car class="w-3 h-3" /> 购车情况
          </div>
          <div class="font-semibold text-stone-800 mt-0.5">{{ guest.carStatus || '未填写' }}</div>
        </div>
      </div>
    </div>

    <!-- Soul Profile & Personality Tags -->
    <div
      v-if="
        guest.soulProfile?.mbti ||
        guest.soulProfile?.lovePace ||
        guest.guestTags?.length ||
        guest.soulProfile?.lifestyle?.length ||
        guest.soulProfile?.hobbies?.length ||
        guest.soulProfile?.bio
      "
      class="rounded-2xl bg-[#fbf8f5] border border-stone-200/70 p-4 space-y-3"
    >
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-bold text-stone-900 flex items-center gap-1.5">
          <Sparkles class="w-4 h-4 text-[#c8923b]" />
          灵魂档案 & 个人标签
        </h2>
        <span
          v-if="guest.soulProfile?.mbti"
          class="px-2.5 py-0.5 rounded-lg bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] font-mono text-xs font-bold"
        >
          MBTI · {{ guest.soulProfile.mbti }}
        </span>
      </div>

      <div v-if="guest.soulProfile?.lovePace" class="text-xs text-stone-700">
        <span class="text-stone-400">婚恋节奏：</span>
        <span class="font-medium text-stone-900">{{ guest.soulProfile.lovePace }}</span>
      </div>

      <div v-if="guest.guestTags?.length" class="flex flex-wrap gap-1.5">
        <span
          v-for="tag in guest.guestTags"
          :key="tag"
          class="px-2.5 py-0.5 rounded-full bg-[#fef2f2] border border-[#fecaca]/80 text-[#c41010] text-xs font-medium"
        >
          # {{ tag }}
        </span>
      </div>

      <div v-if="guest.soulProfile?.lifestyle?.length" class="flex flex-wrap gap-1.5">
        <span
          v-for="item in guest.soulProfile.lifestyle"
          :key="item"
          class="px-2.5 py-0.5 rounded-full bg-white border border-stone-200 text-stone-700 text-xs font-medium"
        >
          {{ item }}
        </span>
      </div>

      <div v-if="guest.soulProfile?.hobbies?.length" class="flex flex-wrap gap-1.5">
        <span
          v-for="hobby in guest.soulProfile.hobbies"
          :key="hobby"
          class="px-2.5 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-xs font-medium"
        >
          {{ hobby }}
        </span>
      </div>

      <div v-if="guest.soulProfile?.bio" class="pt-0.5">
        <div class="text-[11px] text-stone-400 mb-1">TA 的个人独白</div>
        <p class="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-wrap bg-white rounded-xl p-3 border border-stone-200/70">
          {{ guest.soulProfile.bio }}
        </p>
      </div>
    </div>

    <!-- Partner Expectation Quote Card -->
    <div class="rounded-2xl bg-gradient-to-br from-[#fdf8ee] via-[#fffaf2] to-[#fef2f2]/80 border border-[#e8cc92]/80 p-4 space-y-1.5">
      <h2 class="text-sm font-bold text-[#c41010] flex items-center gap-1.5">
        <Heart class="w-4 h-4 fill-current" />
        TA 的择偶期望
      </h2>
      <p class="text-xs sm:text-sm text-stone-800 leading-relaxed whitespace-pre-wrap">
        「{{ guest.partnerExpectation || '希望遇见真诚踏实、三观契合、以结婚为前提认真相处的有缘人，欢迎登记资料由专属红娘协助进一步了解。' }}」
      </p>
    </div>
  </div>
</template>
