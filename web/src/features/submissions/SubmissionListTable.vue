<script setup lang="ts">
import { computed } from 'vue';
import {
  Users,
  Loader2,
  Globe,
  Sparkles,
  Calendar,
  Coins,
  Image as ImageIcon,
  ShieldCheck,
  UserCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-vue-next';
import type { SubmissionItem } from '@/types';
import { formatDateTime, formatMoney } from '@/api/client';
import StatusBadge from '@/components/StatusBadge.vue';
import MemberStatusBadge from '@/features/membership/MemberStatusBadge.vue';
import {
  getTodayDateStr,
  getFollowUpBadge,
  isFollowUpDueDate,
  isProtectionExpired,
} from './submissionHelpers';
import SubmissionRowActions from './SubmissionRowActions.vue';

const props = withDefaults(
  defineProps<{
    mode: 'matchmaker' | 'admin';
    items: SubmissionItem[];
    total: number;
    page: number;
    totalPages: number;
    loading: boolean;
    error: string;
    selectedIds: number[];
    allSelected: boolean;
    someSelected?: boolean;
    hasSelectableItems?: boolean;
    followUpDueActive?: boolean;
    togglingFeaturedMap: Record<number, boolean>;
  }>(),
  {
    someSelected: false,
    hasSelectableItems: true,
    followUpDueActive: false,
  }
);

const emit = defineEmits<{
  retry: [];
  toggleSelectAll: [];
  toggleSelect: [item: SubmissionItem];
  openDetail: [item: SubmissionItem];
  openMembership: [item: SubmissionItem];
  openMarkPaired: [item: SubmissionItem];
  toggleFeatured: [item: SubmissionItem];
  openPublishSingle: [id: number];
  openDelete: [item: SubmissionItem];
  goPage: [nextPage: number];
}>();

const todayStr = computed(() => getTodayDateStr());
const selectedIdSet = computed(() => new Set(props.selectedIds));

function isSelected(id: number): boolean {
  return selectedIdSet.value.has(id);
}

function isAdminRowSelectable(item: SubmissionItem): boolean {
  return props.mode !== 'admin' || item.status !== 'invalid';
}

function getRowSelectTooltip(item: SubmissionItem): string {
  if (props.mode !== 'admin') return `选择 ${item.fullName}`;
  if (item.status === 'invalid') return '无效作废客户不可参与批量操作';
  if (item.status === 'settled') return '勾选加入批量发布到交友圈（已结提成将自动跳过结算）';
  return '勾选加入批量发布到交友圈或批量结清提成';
}

function getRowVisualClass(item: SubmissionItem): string {
  if (isSelected(item.id)) {
    return props.mode === 'admin'
      ? 'bg-rose-50/60 hover:bg-rose-50/80'
      : 'bg-rose-50/45';
  }
  if (item.status === 'invalid') return 'bg-slate-50/70 opacity-65 hover:bg-slate-100/70';
  if (item.isPaired) return 'bg-pink-50/25 opacity-85 hover:bg-pink-50/45';
  if (item.memberStatus === 'expired') return 'opacity-80 hover:bg-rose-50/30';
  if (isProtectionExpired(item)) return 'opacity-75 hover:bg-rose-50/30';
  return 'hover:bg-rose-50/30';
}
function formatMobileMetaLine(item: SubmissionItem): string {
  const parts: string[] = [item.gender === 'male' ? '男' : '女'];
  if (item.age) parts.push(`${item.age}岁`);
  else if (item.birthYear) parts.push(`${item.birthYear}年`);
  if (item.city) parts.push(item.city);
  if (item.education) parts.push(item.education);
  if (item.occupation) parts.push(item.occupation);
  return parts.join(' · ');
}
</script>

<template>
  <section
    class="bg-white rounded-2xl overflow-hidden"
    :class="
      mode === 'admin'
        ? 'border border-slate-200/80 shadow-2xs'
        : 'shadow-xs border border-slate-100'
    "
  >
    <!-- Header Bar -->
    <div
      v-if="mode === 'matchmaker'"
      class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap"
    >
      <div class="flex items-center gap-2">
        <Users class="w-4 h-4 text-rose-500" />
        <h3 class="font-semibold text-slate-900 text-sm">名下归属客户</h3>
        <span class="text-xs text-slate-400">共 {{ total }} 条</span>
      </div>

      <label
        v-if="items.length"
        class="md:hidden inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 cursor-pointer select-none"
      >
        <input
          type="checkbox"
          :checked="allSelected"
          class="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
          @change="emit('toggleSelectAll')"
        />
        <span>全选本页</span>
      </label>
    </div>

    <div
      v-else
      class="px-5 py-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs text-slate-500"
    >
      <div class="flex items-center gap-2 flex-wrap">
        <span>共检索到 <strong class="text-slate-900">{{ total }}</strong> 条客户登记记录</span>
        <span
          v-if="followUpDueActive"
          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-600/25 font-medium"
        >
          <CalendarClock class="w-3 h-3" />
          仅显示今日/逾期需跟进（最逾期优先）
        </span>
      </div>
      <span>勾选有效客户可批量发布到交友圈或批量结清提成；点击行查看详情</span>
    </div>

    <!-- Loading / Error / Empty (Matchmaker full-card states) -->
    <div v-if="loading && !items.length" class="py-16 text-center text-slate-400 space-y-2">
      <Loader2 class="w-6 h-6 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载客户数据...</p>
    </div>

    <div v-else-if="error && mode === 'matchmaker'" class="py-12 px-4 text-center space-y-3">
      <p class="text-sm text-rose-600">{{ error }}</p>
      <button
        type="button"
        class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
        @click="emit('retry')"
      >
        重试
      </button>
    </div>

    <div v-else-if="!items.length" class="py-16 px-4 text-center space-y-3">
      <div class="w-12 h-12 rounded-2xl bg-rose-50 text-rose-400 flex items-center justify-center mx-auto">
        <Users class="w-6 h-6" />
      </div>
      <p class="text-sm font-medium text-slate-700">暂无符合条件的客户记录</p>
      <p v-if="mode === 'matchmaker'" class="text-xs text-slate-400">
        分享您的专属推广海报二维码，客户扫码填写后将实时出现在这里。
      </p>
    </div>

    <template v-else>
      <!-- Desktop / Admin Table -->
      <div class="overflow-x-auto" :class="mode === 'matchmaker' ? 'hidden md:block' : ''">
        <table
          class="w-full text-left border-collapse"
          :class="mode === 'admin' ? 'min-w-[1160px]' : ''"
        >
          <thead>
            <tr
              class="text-xs border-b"
              :class="
                mode === 'admin'
                  ? 'bg-slate-50/90 border-slate-200/80 font-semibold text-slate-600'
                  : 'bg-slate-50/70 text-slate-500 border-slate-100'
              "
            >
              <th class="py-3 pl-4 pr-2 w-10" :class="mode === 'admin' ? 'text-center' : ''">
                <input
                  type="checkbox"
                  aria-label="全选本页嘉宾"
                  :checked="allSelected"
                  :indeterminate="mode === 'admin' ? someSelected : false"
                  :disabled="mode === 'admin' && !hasSelectableItems"
                  class="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer align-middle"
                  @change="emit('toggleSelectAll')"
                />
              </th>
              <th v-if="mode === 'admin'" class="py-3 pl-2 pr-2 w-16">ID</th>
              <th class="py-3 font-medium" :class="mode === 'admin' ? 'px-3' : 'px-4'">
                {{ mode === 'admin' ? '客户资料' : '客户信息' }}
              </th>
              <th class="py-3 font-medium" :class="mode === 'admin' ? 'px-3' : 'px-4'">
                {{ mode === 'admin' ? '脱敏手机与身份核验' : '脱敏手机号' }}
              </th>
              <th v-if="mode === 'admin'" class="py-3 px-3">提成归属红娘</th>
              <th v-else class="py-3 px-4 font-medium">城市 / 学历</th>
              <th class="py-3 font-medium" :class="mode === 'admin' ? 'px-3' : 'px-4'">
                {{ mode === 'admin' ? '状态 / 提成与跟进' : '跟进状态 / 提成' }}
              </th>
              <th
                class="py-3 font-medium"
                :class="mode === 'admin' ? 'px-3 text-center' : 'px-4'"
              >
                {{ mode === 'admin' ? '生活照' : '照片' }}
              </th>
              <th class="py-3 font-medium" :class="mode === 'admin' ? 'px-3' : 'px-4'">提交时间</th>
              <th
                class="py-3 font-medium text-right"
                :class="mode === 'admin' ? 'pl-3 pr-5' : 'px-4'"
              >
                操作
              </th>
            </tr>
          </thead>

          <tbody class="divide-y divide-slate-100 text-sm">
            <tr
              v-for="item in items"
              :key="item.id"
              class="transition-colors cursor-pointer"
              :class="getRowVisualClass(item)"
              @click="emit('openDetail', item)"
            >
              <td
                class="py-3.5 pl-4 pr-2 w-10"
                :class="mode === 'admin' ? 'text-center' : 'align-top'"
                :title="getRowSelectTooltip(item)"
                @click.stop
              >
                <input
                  type="checkbox"
                  :aria-label="`选择 ${item.fullName}`"
                  :checked="isSelected(item.id)"
                  :disabled="!isAdminRowSelectable(item)"
                  class="w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer align-middle"
                  @click.stop
                  @change="emit('toggleSelect', item)"
                />
              </td>

              <td v-if="mode === 'admin'" class="py-3.5 pl-2 pr-2 text-xs font-mono text-slate-500">
                #{{ item.id }}
              </td>

              <!-- Guest Identity Column -->
              <td class="py-3.5" :class="mode === 'admin' ? 'px-3' : 'px-4'">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-semibold text-slate-900">{{ item.fullName }}</span>
                  <MemberStatusBadge
                    :tier="item.memberTier"
                    :status="item.memberStatus"
                    :days-left="item.memberDaysLeft"
                  />
                  <span
                    v-if="item.guestCode"
                    class="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold tracking-wide"
                  >
                    {{ item.guestCode }}
                  </span>
                  <span
                    class="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium"
                    :class="item.gender === 'male' ? 'bg-sky-50 text-sky-700' : 'bg-rose-50 text-rose-700'"
                  >
                    {{ item.gender === 'male' ? '男' : '女' }}
                    <template v-if="mode === 'matchmaker' && item.age"> · {{ item.age }}岁</template>
                  </span>
                  <template v-if="mode === 'admin'">
                    <span v-if="item.age" class="text-xs text-slate-600">{{ item.age }}岁</span>
                    <span v-else-if="item.birthYear" class="text-xs text-slate-600">{{ item.birthYear }}年</span>
                    <span v-if="item.city" class="text-xs text-slate-500">· {{ item.city }}</span>
                  </template>
                  <span
                    v-if="item.guestPublicVisible && !item.isPaired"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium ring-1 ring-inset"
                    :class="
                      mode === 'admin'
                        ? 'bg-teal-50 text-teal-700 ring-teal-600/20'
                        : 'bg-violet-50 text-violet-700 ring-violet-200/80'
                    "
                  >
                    <Sparkles v-if="mode === 'admin'" class="w-2.5 h-2.5" />
                    <Globe v-else class="w-2.5 h-2.5" />
                    {{ mode === 'admin' ? '可公开嘉宾' : '嘉宾池' }}
                  </span>
                  <span
                    v-if="item.isSlimmed"
                    class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-300/60 text-[10px] font-medium"
                    title="已清理照片与冗余详情释放空间，基础联系方式已保留"
                  >
                    已瘦身
                  </span>
                  <span
                    v-if="isProtectionExpired(item)"
                    class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-300/70 text-[10px] font-medium"
                  >
                    已过保护期
                  </span>
                </div>

                <template v-if="mode === 'matchmaker'">
                  <div v-if="getFollowUpBadge(item.nextFollowUpAt, todayStr)" class="mt-1">
                    <span
                      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] ring-1 ring-inset"
                      :class="getFollowUpBadge(item.nextFollowUpAt, todayStr)!.classes"
                    >
                      <Calendar class="w-3 h-3" />
                      {{ getFollowUpBadge(item.nextFollowUpAt, todayStr)!.label }}
                    </span>
                  </div>
                  <p v-if="item.matchmakerNote" class="text-xs text-slate-400 mt-1 line-clamp-1 max-w-[220px]">
                    备注：{{ item.matchmakerNote }}
                  </p>
                </template>
                <div v-else class="text-xs text-slate-400 mt-0.5 truncate max-w-[260px]">
                  {{
                    [item.maritalStatus, item.education, item.occupation].filter(Boolean).join(' / ') ||
                    '未填更多基础信息'
                  }}
                </div>
              </td>

              <!-- Phone / ID Card Column -->
              <td class="py-3.5" :class="mode === 'admin' ? 'px-3' : 'px-4 font-mono text-xs text-slate-700'">
                <div class="font-mono text-xs text-slate-800">{{ item.phoneMasked }}</div>
                <div v-if="mode === 'matchmaker' && item.wechat" class="text-slate-400 font-sans mt-0.5">
                  微信：{{ item.wechat }}
                </div>
                <div v-else-if="mode === 'admin'" class="mt-1 flex items-center gap-1.5 flex-wrap">
                  <span v-if="item.idCardMasked" class="font-mono text-[11px] text-slate-500">
                    {{ item.idCardMasked }}
                  </span>
                  <span
                    v-if="item.idCardVerifiedFormat"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 text-[10px] font-medium"
                  >
                    <ShieldCheck class="w-3 h-3" />
                    身份证国标核验
                  </span>
                  <span v-else-if="!item.idCardMasked" class="text-[11px] text-slate-400">未填身份证</span>
                </div>
              </td>

              <!-- Owner (Admin) OR City/Education (Matchmaker) -->
              <td v-if="mode === 'admin'" class="py-3.5 px-3">
                <div class="inline-flex items-center gap-1.5 font-medium text-slate-900">
                  <UserCheck class="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{{ item.ownerMatchmakerName }}</span>
                </div>
                <div v-if="item.sourceMatchmakerId !== item.ownerMatchmakerId" class="mt-1">
                  <span class="inline-flex items-center rounded-md bg-orange-50 text-orange-700 ring-1 ring-inset ring-orange-600/20 px-1.5 py-0.5 text-[11px] font-medium">
                    扫码来源：{{ item.sourceMatchmakerName }}
                  </span>
                </div>
              </td>
              <td v-else class="py-3.5 px-4 text-xs text-slate-600">
                <div>{{ item.city || '-' }}</div>
                <div class="text-slate-400 mt-0.5">
                  {{ [item.education, item.maritalStatus].filter(Boolean).join(' · ') || '-' }}
                </div>
              </td>

              <!-- Status / Commission / Followup -->
              <td class="py-3.5" :class="mode === 'admin' ? 'px-3 space-y-1' : 'px-4'">
                <div class="flex flex-col items-start gap-1">
                  <StatusBadge
                    :status="item.status"
                    :is-collision="item.isCollision"
                    :is-paired="item.isPaired"
                  />
                  <div
                    v-if="mode === 'admin' && (item.dealAmount > 0 || item.commissionAmount > 0)"
                    class="flex items-center gap-1.5 flex-wrap text-[11px] tabular-nums"
                  >
                    <span v-if="item.dealAmount > 0" class="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                      成交 {{ formatMoney(item.dealAmount) }}
                    </span>
                    <span
                      v-if="item.commissionAmount > 0"
                      class="inline-flex items-center px-1.5 py-0.5 rounded font-semibold"
                      :class="item.status === 'settled' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'"
                    >
                      提成 {{ formatMoney(item.commissionAmount) }}
                    </span>
                  </div>
                  <span
                    v-else-if="mode === 'matchmaker' && item.commissionAmount > 0"
                    class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset"
                    :class="
                      item.status === 'settled'
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                        : 'bg-amber-50 text-amber-800 ring-amber-600/25'
                    "
                  >
                    <Coins class="w-3 h-3" />
                    提成 {{ formatMoney(item.commissionAmount) }}
                  </span>
                  <span
                    v-if="mode === 'admin' && item.nextFollowUpAt"
                    class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-medium ring-1 ring-inset tabular-nums"
                    :class="
                      isFollowUpDueDate(item.nextFollowUpAt, todayStr)
                        ? 'bg-amber-50 text-amber-800 ring-amber-600/25'
                        : 'bg-sky-50 text-sky-700 ring-sky-600/20'
                    "
                  >
                    <CalendarClock class="w-2.5 h-2.5" />
                    下次跟进 {{ item.nextFollowUpAt }}
                  </span>
                </div>
              </td>

              <!-- Photos Count -->
              <td
                class="py-3.5 text-xs"
                :class="mode === 'admin' ? 'px-3 text-center' : 'px-4 text-slate-500'"
              >
                <span
                  class="inline-flex items-center gap-1"
                  :class="
                    mode === 'admin'
                      ? item.photoCount > 0
                        ? 'px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium'
                        : 'text-slate-400'
                      : ''
                  "
                >
                  <ImageIcon class="w-3.5 h-3.5" :class="mode === 'matchmaker' ? 'text-slate-400' : ''" />
                  {{ item.photoCount }}<template v-if="mode === 'matchmaker'"> 张</template>
                </span>
              </td>

              <!-- CreatedAt -->
              <td
                class="py-3.5 text-xs text-slate-500 tabular-nums whitespace-nowrap"
                :class="mode === 'admin' ? 'px-3' : 'px-4'"
              >
                {{ formatDateTime(item.createdAt) }}
              </td>

              <!-- Actions -->
              <td
                class="py-3.5 text-right whitespace-nowrap"
                :class="mode === 'admin' ? 'pl-3 pr-5' : 'px-4'"
                @click.stop
              >
                <SubmissionRowActions
                  :item="item"
                  :mode="mode"
                  :toggling-featured="Boolean(togglingFeaturedMap[item.id])"
                  @open-membership="emit('openMembership', $event)"
                  @open-mark-paired="emit('openMarkPaired', $event)"
                  @toggle-featured="emit('toggleFeatured', $event)"
                  @open-publish-single="emit('openPublishSingle', $event)"
                  @open-detail="emit('openDetail', $event)"
                  @open-delete="emit('openDelete', $event)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Mobile Cards (Matchmaker: Clean 3-Line Progressive Disclosure) -->
      <div v-if="mode === 'matchmaker'" class="md:hidden divide-y divide-slate-100">
        <div
          v-for="item in items"
          :key="item.id"
          class="p-3.5 active:bg-rose-50/40 transition cursor-pointer space-y-2.5"
          :class="getRowVisualClass(item)"
          @click="emit('openDetail', item)"
        >
          <!-- Line 1: Checkbox + Name + Code + Primary Status & VIP + ChevronRight -->
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 flex-wrap min-w-0">
              <label class="inline-flex items-center justify-center p-1 -ml-1 rounded-lg shrink-0" @click.stop>
                <input
                  type="checkbox"
                  :aria-label="`选择 ${item.fullName}`"
                  :checked="isSelected(item.id)"
                  class="w-4.5 h-4.5 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                  @change="emit('toggleSelect', item)"
                />
              </label>
              <span class="font-bold text-slate-900 text-base truncate max-w-[110px]">{{ item.fullName }}</span>
              <span
                v-if="item.guestCode"
                class="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-semibold tracking-wide shrink-0"
              >
                {{ item.guestCode }}
              </span>
              <StatusBadge
                :status="item.status"
                :is-collision="item.isCollision"
                :is-paired="item.isPaired"
              />
              <MemberStatusBadge
                :tier="item.memberTier"
                :status="item.memberStatus"
                :days-left="item.memberDaysLeft"
              />
            </div>
            <ChevronRight class="w-4 h-4 text-slate-300 shrink-0" />
          </div>

          <!-- Line 2: Compact 1-Line Meta -->
          <p class="text-xs text-slate-600 truncate pl-0.5">
            {{ formatMobileMetaLine(item) }}
          </p>

          <!-- Line 3 (Optional): Single Subtle Follow-Up or Paired Partner Line -->
          <div
            v-if="(item.isPaired && item.pairedPartnerLabel) || getFollowUpBadge(item.nextFollowUpAt, todayStr)"
            class="flex items-center gap-2 text-[11px] pl-0.5 truncate"
          >
            <span
              v-if="item.isPaired && item.pairedPartnerLabel"
              class="inline-flex items-center gap-1 text-pink-700 font-medium truncate"
            >
              💕 已与 {{ item.pairedPartnerLabel }} 牵手
            </span>
            <span
              v-else-if="getFollowUpBadge(item.nextFollowUpAt, todayStr)"
              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full ring-1 ring-inset"
              :class="getFollowUpBadge(item.nextFollowUpAt, todayStr)!.classes"
            >
              <Calendar class="w-3 h-3" />
              {{ getFollowUpBadge(item.nextFollowUpAt, todayStr)!.label }}
            </span>
          </div>

          <!-- Bottom Bar: 2 High-Frequency Buttons + More Sheet -->
          <div class="pt-2 border-t border-slate-100/80">
            <SubmissionRowActions
              mobile
              :item="item"
              :mode="mode"
              :toggling-featured="Boolean(togglingFeaturedMap[item.id])"
              @open-membership="emit('openMembership', $event)"
              @open-mark-paired="emit('openMarkPaired', $event)"
              @toggle-featured="emit('toggleFeatured', $event)"
              @open-publish-single="emit('openPublishSingle', $event)"
              @open-detail="emit('openDetail', $event)"
              @open-delete="emit('openDelete', $event)"
            />
          </div>
        </div>
      </div>

      <!-- Pagination -->
      <div
        v-if="mode === 'admin' ? total > 0 : totalPages > 1"
        class="px-5 py-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600"
      >
        <div>
          第 <strong class="text-slate-900">{{ page }}</strong> / {{ totalPages }} 页 · 共
          <strong class="text-slate-900">{{ total }}</strong> 条
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            :disabled="page <= 1 || loading"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition"
            @click="emit('goPage', page - 1)"
          >
            <ChevronLeft class="w-3.5 h-3.5" /> 上一页
          </button>
          <button
            type="button"
            :disabled="page >= totalPages || loading"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 disabled:opacity-40 hover:bg-slate-50 transition"
            @click="emit('goPage', page + 1)"
          >
            下一页 <ChevronRight class="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </template>
  </section>
</template>
