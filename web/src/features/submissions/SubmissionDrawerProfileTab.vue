<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  ShieldAlert,
  ShieldCheck,
  Coins,
  Lock,
  EyeOff,
  Loader2,
  Home,
  Car,
  Calendar,
  CalendarClock,
  Sparkles,
  Globe,
  Tag,
  ArrowRightLeft,
  Camera,
  ChevronDown,
  ChevronUp,
  History,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { formatDateTime, formatMoney } from '@/api/client';
import PhotoLightbox from '@/components/PhotoLightbox.vue';
import {
  getTodayDateStr,
  getFollowUpBadge,
  isFollowUpDueDate,
  isProtectionActive,
  formatExtraAnswerValue,
} from './submissionHelpers';
import MemberDrawerStrip from '@/features/membership/MemberDrawerStrip.vue';
import SubmissionDrawerPiiCard from './SubmissionDrawerPiiCard.vue';
import AdminCommissionCard from './AdminCommissionCard.vue';
import SubmissionOwnershipLogs from './SubmissionOwnershipLogs.vue';
import SubmissionDrawerAccountSection from './SubmissionDrawerAccountSection.vue';
import VerifiedBadgesEditor from './VerifiedBadgesEditor.vue';

const props = defineProps<{
  mode: 'matchmaker' | 'admin';
  detail: SubmissionItem;
  loading: boolean;
  togglingFeatured: boolean;
}>();

const emit = defineEmits<{
  openMembership: [item: SubmissionItem];
  openProfileEdit: [];
  openReassign: [];
  openDelete: [item: SubmissionItem];
  toggleFeatured: [item: SubmissionItem];
  passwordReset: [updated: SubmissionItem];
  commissionSaved: [msg: string];
  piiRevealed: [];
  revealQuotaUpdated: [payload: { used?: number; limit?: number }];
  toast: [msg: string, tone?: 'success' | 'error'];
}>();

const isDesktopViewport = () =>
  typeof window !== 'undefined' ? window.innerWidth >= 1024 : false;

// Progressive disclosure: Photos open on Desktop, collapsed on Mobile; secondary sections collapsed by default
const showPhotos = ref(isDesktopViewport());
const showSquareAndExtra = ref(false);
const showAdminFinance = ref(false);
const showAuditLogs = ref(false);

const todayStr = computed(() => getTodayDateStr());
const photoTotal = computed(() => props.detail.photos?.length ?? props.detail.photoCount ?? 0);

const hasCommissionInfo = computed(
  () =>
    props.detail.dealAmount > 0 ||
    props.detail.commissionAmount > 0 ||
    Boolean(props.detail.settlementBatch)
);

watch(
  () => props.detail.id,
  () => {
    showPhotos.value = isDesktopViewport();
    showSquareAndExtra.value = false;
    showAdminFinance.value = false;
    showAuditLogs.value = false;
  }
);
</script>

<template>
  <div class="space-y-3.5">
    <!-- High-Priority Collision Alert (Only expanded when collision) -->
    <div
      v-if="detail.isCollision"
      class="rounded-2xl bg-orange-50 border border-orange-200/80 p-3.5 flex items-start gap-2.5 text-xs text-orange-800"
    >
      <ShieldAlert class="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
      <div class="space-y-1">
        <p class="font-semibold">保护期撞单提醒 · 归属：{{ detail.ownerMatchmakerName }}</p>
        <p>{{ detail.collisionNote || '该客户在保护期内重复提交，提成归属已自动锁定。' }}</p>
        <p class="text-orange-700/80">
          扫码来源：{{ detail.sourceMatchmakerName }} · 锁定截止：{{ formatDateTime(detail.lockedUntil) }}
        </p>
      </div>
    </div>

    <!-- 1. Exposed High-Frequency: Sensitive Contact / PII Reveal Card -->
    <SubmissionDrawerPiiCard
      :mode="mode"
      :detail="detail"
      @pii-revealed="emit('piiRevealed')"
      @reveal-quota-updated="emit('revealQuotaUpdated', $event)"
      @toast="(msg, tone) => emit('toast', msg, tone)"
    />

    <!-- 2. Exposed High-Frequency: VIP Membership Summary Strip -->
    <MemberDrawerStrip
      :detail="detail"
      @open-membership="emit('openMembership', detail)"
    />

    <!-- 2b. Exposed High-Frequency: Matchmaker Multi-Dimensional Verified Badges -->
    <VerifiedBadgesEditor
      :mode="mode"
      :detail="detail"
      @updated="emit('passwordReset', $event)"
      @toast="(msg, tone) => emit('toast', msg, tone)"
    />

    <!-- 3. Exposed High-Frequency: Core Profile & Partner Expectation -->
    <div class="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2 flex-wrap">
          <h4 class="text-sm font-semibold text-slate-900">核心档案</h4>
          <span
            v-if="detail.ipRegion"
            class="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-medium"
          >
            IP·{{ detail.ipRegion }}
          </span>
          <span
            v-if="detail.activityLabel"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium"
          >
            <span class="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {{ detail.activityLabel }}
          </span>
        </div>
        <span class="inline-flex items-center gap-1 text-[11px] text-slate-500">
          <ShieldCheck class="w-3.5 h-3.5 text-emerald-600" />
          保护期至 {{ formatDateTime(detail.lockedUntil).slice(0, 10) }}
        </span>
      </div>

      <div class="grid grid-cols-2 gap-2.5 text-xs">
        <div class="bg-slate-50/80 rounded-xl p-2.5">
          <span class="text-slate-400 block">性别 / 年龄</span>
          <span class="font-medium text-slate-800 mt-0.5 block">
            {{ detail.gender === 'male' ? '男' : '女' }}
            {{ detail.age ? ` · ${detail.age}岁` : '' }}
            {{ detail.birthYear ? ` (${detail.birthYear}年)` : '' }}
          </span>
        </div>
        <div class="bg-slate-50/80 rounded-xl p-2.5">
          <span class="text-slate-400 block">婚姻 / 城市</span>
          <span class="font-medium text-slate-800 mt-0.5 block truncate">
            {{ detail.maritalStatus || '-' }} · {{ detail.city || '-' }}
          </span>
        </div>
        <div class="bg-slate-50/80 rounded-xl p-2.5">
          <span class="text-slate-400 block">身高 / 体重</span>
          <span class="font-medium text-slate-800 mt-0.5 block">
            {{ detail.heightCm ? `${detail.heightCm} cm` : '-' }} /
            {{ detail.weightKg ? `${detail.weightKg} kg` : '-' }}
          </span>
        </div>
        <div class="bg-slate-50/80 rounded-xl p-2.5">
          <span class="text-slate-400 block">学历 / 职业</span>
          <span class="font-medium text-slate-800 mt-0.5 block truncate">
            {{ detail.education || '-' }} · {{ detail.occupation || '-' }}
          </span>
        </div>
        <div class="bg-slate-50/80 rounded-xl p-2.5">
          <span class="text-slate-400 block">年收入</span>
          <span class="font-medium text-slate-800 mt-0.5 block">{{ detail.annualIncome || '-' }}</span>
        </div>
        <div class="bg-slate-50/80 rounded-xl p-2.5">
          <span class="text-slate-400 flex items-center gap-1">
            <Home class="w-3 h-3 text-slate-400" /> 房车
          </span>
          <span class="font-medium text-slate-800 mt-0.5 block truncate">
            {{ detail.housingStatus || '-' }} / {{ detail.carStatus || '-' }}
          </span>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2 rounded-xl bg-slate-50/80 px-3 py-2 text-xs">
        <span class="text-slate-400 inline-flex items-center gap-1">
          <Calendar class="w-3.5 h-3.5 text-amber-500" /> 下次跟进日期
        </span>
        <div>
          <span
            v-if="mode === 'matchmaker' && getFollowUpBadge(detail.nextFollowUpAt, todayStr)"
            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] ring-1 ring-inset"
            :class="getFollowUpBadge(detail.nextFollowUpAt, todayStr)!.classes"
          >
            {{ getFollowUpBadge(detail.nextFollowUpAt, todayStr)!.label }}
          </span>
          <span
            v-else-if="mode === 'admin' && detail.nextFollowUpAt"
            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium ring-1 ring-inset tabular-nums"
            :class="isFollowUpDueDate(detail.nextFollowUpAt, todayStr) ? 'bg-amber-50 text-amber-800 ring-amber-600/25' : 'bg-sky-50 text-sky-700 ring-sky-600/20'"
          >
            <CalendarClock class="w-3 h-3" />
            {{ detail.nextFollowUpAt }}
          </span>
          <span v-else class="font-medium text-slate-500">未设置</span>
        </div>
      </div>

      <div class="bg-slate-50/80 rounded-xl p-3 text-xs space-y-1">
        <span class="text-slate-400 block">择偶期望</span>
        <p class="text-slate-800 whitespace-pre-wrap leading-relaxed">{{ detail.partnerExpectation || '未填写' }}</p>
      </div>
    </div>

    <!-- 4. Accordion: Guest Photos (Open on Desktop, Collapsed on Mobile) -->
    <section class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
      <button
        type="button"
        class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
        @click="showPhotos = !showPhotos"
      >
        <div class="flex items-center gap-2 min-w-0">
          <Camera class="w-4 h-4 text-rose-500 shrink-0" />
          <span class="text-xs sm:text-sm font-semibold text-slate-800">
            嘉宾相册与展示照（{{ photoTotal }} 张）
          </span>
        </div>
        <ChevronUp v-if="showPhotos" class="w-4 h-4 text-slate-400 shrink-0" />
        <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <div v-if="showPhotos" class="px-4 pb-4 pt-2 border-t border-slate-100 space-y-2.5">
        <div v-if="loading && detail.photos === undefined" class="py-4 flex items-center gap-2 text-xs text-slate-400">
          <Loader2 class="w-4 h-4 animate-spin" />
          正在加载生活照列表...
        </div>
        <PhotoLightbox v-else :photos="detail.photos || []" />
        <div class="flex justify-end">
          <button
            type="button"
            class="text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
            @click="emit('openProfileEdit')"
          >
            去补传 / 管理照片 →
          </button>
        </div>
      </div>
    </section>

    <!-- 5. Accordion: Showcase Settings, Soul & Extra Answers (Default Collapsed) -->
    <section class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
      <button
        type="button"
        class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
        @click="showSquareAndExtra = !showSquareAndExtra"
      >
        <div class="flex items-center gap-2 min-w-0">
          <Sparkles class="w-4 h-4 text-violet-500 shrink-0" />
          <span class="text-xs sm:text-sm font-semibold text-slate-800 truncate">
            交友圈展示、标签与附加问答
          </span>
          <span
            class="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
            :class="detail.guestPublicVisible && !detail.isPaired ? 'bg-violet-50 text-violet-700' : 'bg-slate-100 text-slate-500'"
          >
            {{ detail.guestPublicVisible && !detail.isPaired ? '已上墙' : '未公开' }}
          </span>
        </div>
        <ChevronUp v-if="showSquareAndExtra" class="w-4 h-4 text-slate-400 shrink-0" />
        <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <div v-if="showSquareAndExtra" class="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3 text-xs">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span class="inline-flex items-center gap-1 text-slate-600 font-medium">
            <Globe v-if="detail.guestPublicVisible && !detail.isPaired" class="w-3.5 h-3.5 text-violet-600" />
            <EyeOff v-else class="w-3.5 h-3.5 text-slate-400" />
            {{ detail.guestPublicVisible && !detail.isPaired ? '交友圈公开展示中' : '仅内部红娘可见' }}
          </span>
          <button
            v-if="detail.guestPublicVisible && !detail.isPaired"
            type="button"
            :disabled="togglingFeatured"
            class="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition disabled:opacity-50 cursor-pointer"
            :class="
              detail.isFeatured
                ? 'border-amber-500 bg-gradient-to-r from-amber-400 to-amber-500 text-white shadow-2xs'
                : 'border-amber-300/80 bg-white text-amber-700 hover:bg-amber-50'
            "
            @click="emit('toggleFeatured', detail)"
          >
            <Loader2 v-if="togglingFeatured" class="w-3 h-3 animate-spin" />
            <span>{{ detail.isFeatured ? '★ 红娘精选' : '设为精选' }}</span>
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div class="bg-slate-50/80 rounded-xl p-2.5">
            <span class="text-slate-400 block">脱敏展示昵称</span>
            <span class="font-medium text-slate-800 mt-0.5 block">{{ detail.guestNickname || '未设置' }}</span>
          </div>
          <div class="bg-slate-50/80 rounded-xl p-2.5">
            <span class="text-slate-400 flex items-center gap-1"><Tag class="w-3 h-3 text-violet-400" /> 个性标签</span>
            <div v-if="detail.guestTags?.length" class="flex flex-wrap gap-1 mt-1">
              <span
                v-for="tag in detail.guestTags"
                :key="tag"
                class="inline-flex items-center rounded-full bg-violet-50 text-violet-700 px-2 py-0.5 text-[11px] font-medium"
              >
                {{ tag }}
              </span>
            </div>
            <span v-else class="font-medium text-slate-500 mt-0.5 block">未设置</span>
          </div>
        </div>

        <div v-if="detail.extraAnswers?.length" class="space-y-2 pt-1">
          <p class="font-semibold text-slate-700">自定义附加题回答</p>
          <div v-for="ans in detail.extraAnswers" :key="ans.id" class="bg-slate-50/80 rounded-xl p-2.5 space-y-0.5">
            <p class="text-slate-500 font-medium">{{ ans.label }}</p>
            <p class="text-slate-900 whitespace-pre-wrap leading-relaxed">{{ formatExtraAnswerValue(ans.value) }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 6. Accordion: Commission & Ownership (Admin or Matchmaker with Commission) -->
    <section
      v-if="mode === 'admin' || hasCommissionInfo"
      class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden"
    >
      <button
        type="button"
        class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
        @click="showAdminFinance = !showAdminFinance"
      >
        <div class="flex items-center gap-2 min-w-0">
          <Coins class="w-4 h-4 text-amber-600 shrink-0" />
          <span class="text-xs sm:text-sm font-semibold text-slate-800 truncate">
            {{ mode === 'admin' ? '提成核算与归属改派' : '提成核算信息（只读）' }}
          </span>
          <span v-if="detail.commissionAmount > 0" class="text-xs font-bold text-amber-700 tabular-nums shrink-0">
            {{ formatMoney(detail.commissionAmount) }}
          </span>
        </div>
        <ChevronUp v-if="showAdminFinance" class="w-4 h-4 text-slate-400 shrink-0" />
        <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <div v-if="showAdminFinance" class="px-4 pb-4 pt-3 border-t border-slate-100 space-y-3">
        <template v-if="mode === 'admin'">
          <div class="rounded-xl bg-slate-50 border border-slate-200/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div class="space-y-0.5">
              <div>
                归属红娘：<strong class="text-slate-900">{{ detail.ownerMatchmakerName }}</strong>
                <span class="ml-2 px-1.5 py-0.5 rounded text-[10px] font-medium" :class="isProtectionActive(detail.lockedUntil) ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'">
                  {{ isProtectionActive(detail.lockedUntil) ? '保护期内' : '已过保护期' }}
                </span>
              </div>
              <div class="text-slate-500">保护期截止：{{ formatDateTime(detail.lockedUntil) }}</div>
            </div>
            <button
              type="button"
              class="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition shrink-0 cursor-pointer"
              @click="emit('openReassign')"
            >
              <ArrowRightLeft class="w-3.5 h-3.5" />
              手动改派归属
            </button>
          </div>
          <AdminCommissionCard
            :submission="detail"
            @saved="emit('commissionSaved', $event)"
            @error="emit('toast', $event, 'error')"
          />
        </template>

        <template v-else>
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div class="rounded-xl bg-slate-50 p-2.5">
              <span class="text-slate-400 block">成交合同额</span>
              <span class="font-bold text-slate-900 tabular-nums mt-0.5 block">{{ formatMoney(detail.dealAmount) }}</span>
            </div>
            <div class="rounded-xl bg-amber-50/70 p-2.5">
              <span class="text-amber-700/80 block">应发提成</span>
              <span class="font-bold text-amber-800 tabular-nums mt-0.5 block">{{ formatMoney(detail.commissionAmount) }}</span>
            </div>
            <div class="rounded-xl bg-slate-50 p-2.5 col-span-2 sm:col-span-1">
              <span class="text-slate-400 block">结算状态</span>
              <span class="font-medium text-slate-800 mt-0.5 block truncate">
                {{ detail.settlementBatch || (detail.status === 'settled' ? '已结算' : '待结算') }}
              </span>
            </div>
          </div>
          <p v-if="detail.settledAt" class="text-[11px] text-emerald-700 inline-flex items-center gap-1">
            <Lock class="w-3 h-3" /> 结算时间：{{ formatDateTime(detail.settledAt) }}
          </p>
        </template>
      </div>
    </section>

    <!-- 7. Accordion: Admin Audit Logs (Default Collapsed) -->
    <section v-if="mode === 'admin'" class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
      <button
        type="button"
        class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
        @click="showAuditLogs = !showAuditLogs"
      >
        <div class="flex items-center gap-2 min-w-0">
          <History class="w-4 h-4 text-slate-500 shrink-0" />
          <span class="text-xs sm:text-sm font-semibold text-slate-800">
            归属与操作审计日志（{{ detail.ownershipLogs?.length ?? 0 }} 条）
          </span>
        </div>
        <ChevronUp v-if="showAuditLogs" class="w-4 h-4 text-slate-400 shrink-0" />
        <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      <div v-if="showAuditLogs" class="px-4 pb-4 pt-2 border-t border-slate-100">
        <SubmissionOwnershipLogs :logs="detail.ownershipLogs" :loading="loading" />
      </div>
    </section>

    <!-- 8. Bottom: Relocated Client Password Reset & Danger Delete/Slim -->
    <SubmissionDrawerAccountSection
      :mode="mode"
      :detail="detail"
      @open-delete="emit('openDelete', $event)"
      @password-reset="emit('passwordReset', $event)"
      @toast="(msg, tone) => emit('toast', msg, tone)"
    />
  </div>
</template>
