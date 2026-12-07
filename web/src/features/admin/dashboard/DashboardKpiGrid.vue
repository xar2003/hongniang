<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import {
  Users,
  UserPlus,
  CheckCircle2,
  Award,
  ShieldAlert,
  UserCheck,
  ArrowRight,
  CalendarClock,
  Clock,
  Heart,
  FileText,
  Crown,
} from 'lucide-vue-next';
import { formatMoney } from '@/api/client';
import type { AdminDashboardResponse } from '@/types';

const props = defineProps<{
  summary: AdminDashboardResponse['summary'] | null;
  dateRangeLabel: string;
}>();

const dueFollowUpCount = computed(() => props.summary?.dueFollowUpCount ?? 0);
const pairedCoupleCount = computed(() => props.summary?.pairedCoupleCount ?? 0);
const expiringSoonCount = computed(() => props.summary?.expiringSoonCount ?? 0);
const pendingProfileRequestCount = computed(
  () => props.summary?.pendingProfileRequestCount ?? 0
);
const pendingReportCount = computed(() => props.summary?.pendingReportCount ?? 0);
const activeVipCount = computed(() => props.summary?.activeVipCount ?? 0);
const memberExpiringSoonCount = computed(() => props.summary?.memberExpiringSoonCount ?? 0);
const expiredVipCount = computed(() => props.summary?.expiredVipCount ?? 0);
const membershipRevenueAmount = computed(() => props.summary?.membershipRevenueAmount ?? 0);

const verifiedRate = computed(() => {
  if (!props.summary || props.summary.periodSubmissions <= 0) return '0%';
  return `${Math.round((props.summary.verifiedCount / props.summary.periodSubmissions) * 100)}%`;
});
</script>

<template>
  <div class="space-y-6">
    <!-- Due Follow-up Attention Pill / Card -->
    <RouterLink
      v-if="summary"
      :to="{ path: '/admin/submissions', query: { followUpDue: 'true' } }"
      class="group rounded-2xl border px-4 sm:px-5 py-3.5 shadow-2xs transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      :class="
        dueFollowUpCount > 0
          ? 'bg-linear-to-r from-amber-50 via-amber-50/85 to-orange-50/75 border-amber-300/90 hover:border-amber-400 hover:shadow-xs'
          : 'bg-emerald-50/65 border-emerald-200/85 hover:border-emerald-300'
      "
    >
      <div class="flex items-center gap-3 min-w-0">
        <div
          class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          :class="
            dueFollowUpCount > 0
              ? 'bg-amber-500 text-white shadow-xs'
              : 'bg-emerald-100 text-emerald-700'
          "
        >
          <CalendarClock v-if="dueFollowUpCount > 0" class="w-4.5 h-4.5" />
          <CheckCircle2 v-else class="w-4.5 h-4.5" />
        </div>
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span
              class="text-sm font-bold"
              :class="dueFollowUpCount > 0 ? 'text-amber-950' : 'text-emerald-950'"
            >
              今日/逾期需跟进：
              <span
                class="text-base tabular-nums"
                :class="dueFollowUpCount > 0 ? 'text-amber-700' : 'text-emerald-700'"
              >
                {{ dueFollowUpCount }} 人
              </span>
            </span>
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ring-1 ring-inset"
              :class="
                dueFollowUpCount > 0
                  ? 'bg-amber-100/90 text-amber-800 ring-amber-600/25'
                  : 'bg-emerald-100/80 text-emerald-700 ring-emerald-600/20'
              "
            >
              {{ dueFollowUpCount > 0 ? '需尽快跟进' : '全部跟进正常' }}
            </span>
          </div>
          <p
            class="text-xs mt-0.5"
            :class="dueFollowUpCount > 0 ? 'text-amber-900/75' : 'text-emerald-800/75'"
          >
            {{
              dueFollowUpCount > 0
                ? '全公司存在今日到期或已逾期未结的客户跟进计划，点击直达筛选列表（按最逾期优先）'
                : '全公司今日暂无到期或逾期未处理的跟进计划，点击仍可查看跟进筛选视图'
            }}
          </p>
        </div>
      </div>

      <span
        class="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition shrink-0 self-start sm:self-auto"
        :class="
          dueFollowUpCount > 0
            ? 'bg-amber-600 group-hover:bg-amber-700 text-white shadow-xs'
            : 'bg-white/90 group-hover:bg-emerald-100/80 text-emerald-700 border border-emerald-200'
        "
      >
        立即查看
        <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
      </span>
    </RouterLink>

    <!-- Operational Alert Pills (Risk Reports, VIP Expiring, Protection Expiring Soon & Pending Profile Reviews) -->
    <div
      v-if="
        summary &&
        (pendingReportCount > 0 ||
          memberExpiringSoonCount > 0 ||
          expiringSoonCount > 0 ||
          pendingProfileRequestCount > 0)
      "
      class="flex flex-wrap items-center gap-3"
    >
      <RouterLink
        v-if="pendingReportCount > 0"
        to="/admin/reports"
        class="group inline-flex items-center gap-2.5 rounded-2xl border border-red-400/75 bg-linear-to-r from-red-50 via-[#FEF2F2] to-rose-50/90 hover:border-red-500 hover:shadow-xs px-4 py-2.5 transition"
      >
        <span class="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-red-600 text-white shrink-0 shadow-2xs">
          <ShieldAlert class="w-3.5 h-3.5" />
        </span>
        <span class="text-xs sm:text-sm font-semibold text-red-900 tabular-nums">
          🛡️ {{ pendingReportCount }} 条风控举报待处置
        </span>
        <span class="inline-flex items-center gap-0.5 text-xs font-semibold text-red-700 group-hover:text-red-900">
          立即处置
          <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </RouterLink>

      <RouterLink
        v-if="memberExpiringSoonCount > 0"
        :to="{ path: '/admin/submissions', query: { memberFilter: 'expiring' } }"
        class="group inline-flex items-center gap-2.5 rounded-2xl border border-amber-400/70 bg-linear-to-r from-amber-50 via-[#FDF8EE] to-amber-100/60 hover:border-amber-500 hover:shadow-xs px-4 py-2.5 transition"
      >
        <span class="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-amber-500 text-white shrink-0">
          <Crown class="w-3.5 h-3.5" />
        </span>
        <span class="text-xs sm:text-sm font-semibold text-amber-950 tabular-nums">
          👑 {{ memberExpiringSoonCount }} 位 VIP 7天内到期续费
        </span>
        <span class="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-800 group-hover:text-amber-950">
          去续费
          <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </RouterLink>

      <RouterLink
        v-if="expiringSoonCount > 0"
        :to="{ path: '/admin/submissions', query: { expiringDays: '7' } }"
        class="group inline-flex items-center gap-2.5 rounded-2xl border border-[#C8923B]/45 bg-linear-to-r from-[#FDF8EE] via-amber-50/90 to-[#F9EDD4]/70 hover:border-[#C8923B] hover:shadow-xs px-4 py-2.5 transition"
      >
        <span class="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-[#C8923B] text-white shrink-0">
          <Clock class="w-3.5 h-3.5" />
        </span>
        <span class="text-xs sm:text-sm font-semibold text-[#7A5114] tabular-nums">
          ⏰ {{ expiringSoonCount }} 位客户 7 天内保护期到期
        </span>
        <span class="inline-flex items-center gap-0.5 text-xs font-semibold text-[#A87526] group-hover:text-[#7A5114]">
          立即查看
          <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </RouterLink>

      <RouterLink
        v-if="pendingProfileRequestCount > 0"
        to="/admin/profile-requests"
        class="group inline-flex items-center gap-2.5 rounded-2xl border border-[#C41010]/30 bg-linear-to-r from-[#FEF2F2] via-rose-50/90 to-white hover:border-[#C41010]/65 hover:shadow-xs px-4 py-2.5 transition"
      >
        <span class="inline-flex items-center justify-center w-7 h-7 rounded-xl bg-[#C41010] text-white shrink-0">
          <FileText class="w-3.5 h-3.5" />
        </span>
        <span class="text-xs sm:text-sm font-semibold text-[#7F1010] tabular-nums">
          📝 {{ pendingProfileRequestCount }} 条资料变更待审核
        </span>
        <span class="inline-flex items-center gap-0.5 text-xs font-semibold text-[#C41010] group-hover:text-[#9F0D0D]">
          前往审核
          <ArrowRight class="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      </RouterLink>
    </div>

    <!-- KPI Summary Cards (8 Cards) -->
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
      <!-- 1. 区间新增客户 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">区间新增客户</span>
          <div class="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <UserPlus class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-slate-900 tabular-nums">
            {{ summary ? summary.periodSubmissions : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1 truncate" :title="dateRangeLabel">
            {{ dateRangeLabel }}
          </div>
        </div>
      </div>

      <!-- 2. 累计总客户 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">累计总客户</span>
          <div class="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Users class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-slate-900 tabular-nums">
            {{ summary ? summary.totalSubmissions : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1">系统全量有效沉淀</div>
        </div>
      </div>

      <!-- 3. 已核实有效 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">已核实有效</span>
          <div class="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-emerald-700 tabular-nums">
            {{ summary ? summary.verifiedCount : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1">区间核实率 {{ verifiedRate }}</div>
        </div>
      </div>

      <!-- 4. 💕 累计牵手脱单对数 (Unified Couple KPI) -->
      <div
        class="rounded-2xl border border-[#F0D7A3] bg-linear-to-br from-[#FEF2F2] via-white to-[#FDF8EE] shadow-2xs p-4 flex flex-col justify-between"
      >
        <div class="flex items-center justify-between gap-1">
          <span class="text-xs font-semibold text-[#9F0D0D]">💕 累计牵手脱单对数</span>
          <div class="w-8 h-8 rounded-xl bg-[#C41010] text-white flex items-center justify-center shadow-xs shrink-0">
            <Heart class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="flex items-baseline gap-1 tabular-nums">
            <span class="text-2xl font-extrabold text-[#C41010]">
              {{ summary ? pairedCoupleCount : '-' }}
            </span>
            <span class="text-xs font-semibold text-[#A87526]">对</span>
          </div>
          <div class="text-[11px] text-[#8F631F] font-medium mt-1">一对计 1 条 · 真实去重</div>
        </div>
      </div>

      <!-- 5. 👑 活跃 VIP 会员 (Champagne-Gold VIP KPI) -->
      <div
        class="rounded-2xl border border-[#E7C67E] bg-linear-to-br from-[#FDF8EE] via-[#FFFDF8] to-[#F9EDD4]/80 shadow-2xs p-4 flex flex-col justify-between"
      >
        <div class="flex items-center justify-between gap-1">
          <span class="text-xs font-semibold text-[#8A5A12]">👑 活跃 VIP 会员</span>
          <div class="w-8 h-8 rounded-xl bg-linear-to-br from-[#D49B3E] to-[#A87526] text-white flex items-center justify-center shadow-xs shrink-0">
            <Crown class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="flex items-baseline gap-1 tabular-nums">
            <span class="text-2xl font-extrabold text-[#9A6310]">
              {{ summary ? activeVipCount : '-' }}
            </span>
            <span class="text-xs font-semibold text-[#B47D27]">位</span>
          </div>
          <div class="text-[11px] text-[#8A5A12]/90 font-medium mt-1 tabular-nums leading-snug">
            <span>累计会员营收 {{ formatMoney(membershipRevenueAmount) }}</span>
            <span v-if="expiredVipCount > 0" class="text-amber-900/70">
              · 已过期 {{ expiredVipCount }} 位
            </span>
          </div>
        </div>
      </div>

      <!-- 5. 已成交 / 已结提成 -->
      <div
        class="bg-linear-to-br from-rose-50/80 to-amber-50/50 rounded-2xl border border-rose-200/80 shadow-2xs p-4 flex flex-col justify-between"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-rose-700">已成交 / 已结提成</span>
          <div class="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center">
            <Award class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="flex items-baseline gap-1.5 tabular-nums">
            <span class="text-2xl font-bold text-amber-700">
              {{ summary ? summary.dealCount : '-' }}
            </span>
            <span class="text-slate-400 text-sm">/</span>
            <span class="text-2xl font-bold text-rose-600">
              {{ summary ? summary.settledCount : '-' }}
            </span>
          </div>
          <div class="text-[11px] text-rose-700/80 mt-1">待结算与已结单数</div>
        </div>
      </div>

      <!-- 6. 撞单拦截数 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">撞单拦截数</span>
          <div class="w-8 h-8 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
            <ShieldAlert class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="text-2xl font-bold text-orange-600 tabular-nums">
            {{ summary ? summary.collisionCount : '-' }}
          </div>
          <div class="text-[11px] text-slate-400 mt-1">保护期内归属锁定</div>
        </div>
      </div>

      <!-- 7. 在职红娘数 -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">在职红娘数</span>
          <div class="w-8 h-8 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center">
            <UserCheck class="w-4 h-4" />
          </div>
        </div>
        <div class="mt-3">
          <div class="flex items-baseline gap-1 tabular-nums">
            <span class="text-2xl font-bold text-slate-900">
              {{ summary ? summary.activeMatchmakers : '-' }}
            </span>
            <span class="text-xs text-slate-400">
              / {{ summary ? summary.totalMatchmakers : '-' }}
            </span>
          </div>
          <div class="text-[11px] text-slate-400 mt-1">启用账号 / 团队总数</div>
        </div>
      </div>
    </div>
  </div>
</template>
