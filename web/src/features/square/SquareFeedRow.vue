<script setup lang="ts">
import { ref, computed } from 'vue';
import { BadgeCheck, User } from 'lucide-vue-next';
import type { PublicGuestCard } from '@/types';

const props = defineProps<{
  card: PublicGuestCard;
  isLoggedIn: boolean;
}>();

const emit = defineEmits<{
  (e: 'open-detail', card: PublicGuestCard): void;
}>();

const avatarFailed = ref(false);

const coverPhotoId = computed<string | null>(() => {
  if (avatarFailed.value) return null;
  return props.card.showcasePhotos?.[0]?.id ?? null;
});

function avatarUrl(photoId: string): string {
  return `/api/client/media/${encodeURIComponent(photoId)}?variant=thumb&type=thumb`;
}

const ipDisplay = computed(() => {
  const region = (props.card.ipRegion || '').trim();
  if (region) return region;
  const city = (props.card.city || '').trim();
  return city || '未知';
});

const quickChips = computed(() => {
  const out: string[] = [];
  if (props.card.education) out.push(props.card.education);
  if (props.card.maritalStatus) out.push(props.card.maritalStatus);
  if (props.card.heightCm) out.push(`${props.card.heightCm}CM`);
  return out;
});

const expectationText = computed(() => (props.card.partnerExpectation || '').trim());
</script>

<template>
  <article
    class="rounded-2xl bg-white border border-stone-200/70 hover:border-[#e8cc92] px-3.5 py-3 flex items-center gap-3 active:bg-stone-50 transition cursor-pointer shadow-[0_1px_4px_rgba(0,0,0,0.02)]"
    @click="emit('open-detail', card)"
  >
    <!-- Left Circular Portrait Avatar (68x68) -->
    <div
      class="w-[68px] h-[68px] rounded-full overflow-hidden shrink-0 flex items-center justify-center relative"
      :class="[
        card.isVip ? 'ring-2 ring-[#c8923b]/80 ring-offset-1' : 'ring-1 ring-stone-200/80',
        !coverPhotoId
          ? card.gender === 'female'
            ? 'bg-gradient-to-br from-[#fef2f2] to-[#fce7f3] text-[#c41010]/60'
            : 'bg-gradient-to-br from-sky-50 to-blue-100/80 text-sky-600/65'
          : 'bg-stone-100',
      ]"
    >
      <img
        v-if="coverPhotoId"
        :src="avatarUrl(coverPhotoId)"
        :alt="card.displayTitle"
        loading="lazy"
        class="w-full h-full object-cover object-top"
        @error="avatarFailed = true"
      />
      <User v-else class="w-8 h-8" aria-hidden="true" />
    </div>

    <!-- Right Structured Info Column -->
    <div class="min-w-0 flex-1 space-y-1.5">
      <!-- Row 1: Name + Verified + Gender/Age + VIP + IP Region -->
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 min-w-0">
          <h3 class="text-[15px] font-bold text-stone-900 truncate leading-tight">
            {{ card.displayTitle }}
          </h3>
          <BadgeCheck
            v-if="card.verifiedByMatchmaker"
            class="w-4 h-4 text-[#c8923b] shrink-0"
            aria-label="红娘实名核验"
          />
          <span
            class="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[11px] font-semibold leading-none text-white"
            :class="card.gender === 'female' ? 'bg-[#ff4d8d]' : 'bg-[#3b82f6]'"
          >
            {{ card.gender === 'female' ? '♀' : '♂' }}{{ card.age ? `${card.age}岁` : '' }}
          </span>
          <span
            v-if="card.isVip"
            class="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full bg-gradient-to-r from-[#fdf8ee] to-[#f0d7a3] border border-[#e8cc92] text-[#7a5215] text-[10px] font-bold leading-none"
          >
            VIP
          </span>
        </div>

        <span class="shrink-0 text-[11px] text-stone-400 font-medium whitespace-nowrap">
          IP·{{ ipDisplay }}
        </span>
      </div>

      <!-- Row 2: Compact Spec Pills + Featured + Compatibility -->
      <div class="flex items-center gap-1.5 flex-wrap">
        <span
          v-for="(chip, idx) in quickChips"
          :key="idx"
          class="bg-stone-100 text-stone-600 text-[11px] px-2 py-0.5 rounded-md leading-snug font-medium"
        >
          {{ chip }}
        </span>
        <span
          v-if="card.activityLabel"
          class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10px] font-semibold leading-snug"
        >
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
          <span>{{ card.activityLabel }}</span>
        </span>
        <span
          v-if="card.verifiedBadges && card.verifiedBadges.length > 0"
          class="bg-[#fdf8ee] border border-[#e8cc92] text-[#7a5215] text-[10px] font-semibold px-1.5 py-0.5 rounded-md leading-snug"
        >
          🏅 {{ card.verifiedBadges.length }}项已核
        </span>
        <span
          v-if="card.isFeatured"
          class="bg-[#fdf8ee] border border-[#e8cc92]/80 text-[#9a6b1f] text-[10px] font-semibold px-1.5 py-0.5 rounded-md leading-snug"
        >
          ★ 精选
        </span>
        <span
          v-if="isLoggedIn && typeof card.matchScore === 'number'"
          class="bg-[#fef2f2] border border-[#fecaca]/80 text-[#c41010] text-[10px] font-bold px-1.5 py-0.5 rounded-md leading-snug tabular-nums"
        >
          契合 {{ card.matchScore }}%
        </span>
      </div>

      <!-- Row 3: Partner Expectation (Signature/Bio is shown & edited in Detail / Soul Profile) -->
      <p v-if="expectationText" class="text-xs text-stone-500 line-clamp-1 leading-relaxed">
        <span class="text-stone-400">择偶标准：</span>{{ expectationText }}
      </p>
      <p v-else class="text-xs text-stone-400 line-clamp-1 leading-relaxed">
        择偶标准：期待遇见真诚踏实、三观契合的另一半
      </p>
    </div>
  </article>
</template>
