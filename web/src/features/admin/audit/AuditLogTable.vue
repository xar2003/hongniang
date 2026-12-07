<script setup lang="ts">
import { RouterLink } from 'vue-router';
import {
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ExternalLink,
  Clock,
} from 'lucide-vue-next';
import { formatDateTime } from '@/api/client';
import { AUDIT_ACTION_LABELS, type AuditAction, type AuditLogItem } from '@/types';

defineProps<{
  items: AuditLogItem[];
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
}>();

const emit = defineEmits<{
  (e: 'page-change', nextPage: number): void;
}>();

const ACTION_BADGE_CLASS: Record<AuditAction, string> = {
  reveal_limit_hit: 'bg-red-100 text-red-800 ring-red-600/30',
  purge_submission: 'bg-rose-100 text-rose-800 ring-rose-600/30',
  reveal_pii: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  export_data: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  cleanup_archive: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  admin_reassign: 'bg-orange-50 text-orange-800 ring-orange-600/25',
  collision_locked: 'bg-orange-50 text-orange-800 ring-orange-600/25',
  profile_change_review: 'bg-indigo-50 text-indigo-700 ring-indigo-600/25',
  client_pause: 'bg-slate-100 text-slate-700 ring-slate-500/25',
  edit_profile: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  update_commission: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  update_membership: 'bg-amber-100 text-amber-800 ring-amber-600/30',
  board_ban: 'bg-rose-100 text-rose-800 ring-rose-600/30',
  board_moderate: 'bg-violet-50 text-violet-700 ring-violet-600/25',
  fingerprint_manage: 'bg-amber-50 text-amber-800 ring-amber-600/30',
  initial_bind: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  expired_rebind: 'bg-sky-50 text-sky-700 ring-sky-600/20',
};

function getActionBadgeClass(action: AuditAction): string {
  return ACTION_BADGE_CLASS[action] || 'bg-slate-100 text-slate-700 ring-slate-500/20';
}

function getActionLabel(action: AuditAction): string {
  return AUDIT_ACTION_LABELS[action] || action;
}

function getRoleLabel(role: AuditLogItem['operatorRole']): string {
  if (role === 'admin') return '总管理员';
  if (role === 'matchmaker') return '红娘';
  return '';
}
</script>

<template>
  <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <div class="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 text-xs text-slate-500">
      <div class="flex items-center gap-2">
        <Clock class="w-4 h-4 text-slate-400" />
        <span>
          共查询到 <strong class="text-slate-900">{{ total }}</strong> 条审计日志记录
        </span>
      </div>
      <span class="hidden sm:inline">点击关联客户可直接跳转查看客户详情档案</span>
    </div>

    <!-- Mobile Cards View -->
    <div class="md:hidden divide-y divide-slate-100">
      <div v-if="loading && !items.length" class="py-12 text-center text-sm text-slate-400">
        正在加载安全审计日志...
      </div>
      <div v-else-if="!items.length" class="py-12 text-center text-sm text-slate-400">
        暂无符合条件的安全审计记录
      </div>
      <div
        v-for="log in items"
        :key="`mobile-${log.id}`"
        class="p-4 space-y-2.5"
        :class="log.action === 'reveal_limit_hit' ? 'bg-red-50/45' : ''"
      >
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <span
            class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset"
            :class="getActionBadgeClass(log.action)"
          >
            <ShieldAlert v-if="log.action === 'reveal_limit_hit'" class="w-3.5 h-3.5 shrink-0" />
            {{ getActionLabel(log.action) }}
          </span>
          <span class="text-[11px] text-slate-500 tabular-nums">
            {{ formatDateTime(log.createdAt) }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-2 text-xs flex-wrap">
          <div class="flex items-center gap-1.5">
            <span class="font-medium text-slate-900">
              {{ log.operatorName || '系统自动引擎' }}
            </span>
            <span
              v-if="log.operatorRole"
              class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium"
              :class="
                log.operatorRole === 'admin'
                  ? 'bg-slate-900 text-white'
                  : 'bg-rose-50 text-rose-700'
              "
            >
              {{ getRoleLabel(log.operatorRole) }}
            </span>
          </div>

          <RouterLink
            v-if="log.submissionId"
            :to="{
              path: '/admin/submissions',
              query: { submissionId: String(log.submissionId) },
            }"
            class="inline-flex items-center gap-1 font-medium text-rose-600 hover:underline"
          >
            <span class="font-mono text-slate-400">#{{ log.submissionId }}</span>
            <span>{{ log.submissionFullName || '查看客户' }}</span>
            <ExternalLink class="w-3 h-3" />
          </RouterLink>
        </div>

        <div
          v-if="log.fromMatchmakerName || log.toMatchmakerName"
          class="inline-flex items-center gap-1 text-xs text-slate-700"
        >
          <span class="text-slate-400">归属：</span>
          <span v-if="log.fromMatchmakerName" class="text-slate-600">
            {{ log.fromMatchmakerName }}
          </span>
          <ArrowRight
            v-if="log.fromMatchmakerName && log.toMatchmakerName"
            class="w-3.5 h-3.5 text-slate-400 shrink-0"
          />
          <span v-if="log.toMatchmakerName" class="font-semibold text-slate-900">
            {{ log.toMatchmakerName }}
          </span>
        </div>

        <p
          class="text-xs leading-relaxed break-words"
          :class="log.action === 'reveal_limit_hit' ? 'text-red-800 font-medium' : 'text-slate-600'"
        >
          {{ log.reason || '-' }}
        </p>
      </div>
    </div>

    <!-- Desktop Table View -->
    <div class="hidden md:block overflow-x-auto">
      <table class="w-full min-w-[960px] text-left border-collapse">
        <thead>
          <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
            <th class="py-3 pl-5 pr-3 whitespace-nowrap">发生时间</th>
            <th class="py-3 px-3 whitespace-nowrap">安全动作</th>
            <th class="py-3 px-3 whitespace-nowrap">操作人</th>
            <th class="py-3 px-3 whitespace-nowrap">目标客户</th>
            <th class="py-3 px-3 whitespace-nowrap">归属变动</th>
            <th class="py-3 pl-3 pr-5">操作详情与原因</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 text-sm">
          <tr v-if="loading && !items.length">
            <td colspan="6" class="py-12 text-center text-slate-400">正在加载安全审计日志...</td>
          </tr>
          <tr v-else-if="!items.length">
            <td colspan="6" class="py-12 text-center text-slate-400">暂无符合条件的安全审计记录</td>
          </tr>
          <tr
            v-for="log in items"
            :key="log.id"
            class="transition-colors"
            :class="
              log.action === 'reveal_limit_hit'
                ? 'bg-red-50/45 hover:bg-red-50/80'
                : 'hover:bg-slate-50/80'
            "
          >
            <!-- Timestamp -->
            <td class="py-3.5 pl-5 pr-3 text-xs text-slate-600 tabular-nums whitespace-nowrap align-top">
              {{ formatDateTime(log.createdAt) }}
            </td>

            <!-- Action Badge -->
            <td class="py-3.5 px-3 whitespace-nowrap align-top">
              <span
                class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset"
                :class="getActionBadgeClass(log.action)"
              >
                <ShieldAlert v-if="log.action === 'reveal_limit_hit'" class="w-3.5 h-3.5 shrink-0" />
                {{ getActionLabel(log.action) }}
              </span>
            </td>

            <!-- Operator -->
            <td class="py-3.5 px-3 whitespace-nowrap align-top">
              <div class="flex items-center gap-1.5">
                <span class="font-medium text-slate-900 text-xs sm:text-sm">
                  {{ log.operatorName || '系统自动引擎' }}
                </span>
                <span
                  v-if="log.operatorRole"
                  class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium"
                  :class="
                    log.operatorRole === 'admin'
                      ? 'bg-slate-900 text-white'
                      : 'bg-rose-50 text-rose-700'
                  "
                >
                  {{ getRoleLabel(log.operatorRole) }}
                </span>
              </div>
            </td>

            <!-- Target Customer -->
            <td class="py-3.5 px-3 whitespace-nowrap align-top">
              <RouterLink
                v-if="log.submissionId"
                :to="{
                  path: '/admin/submissions',
                  query: { submissionId: String(log.submissionId) },
                }"
                class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700 hover:underline"
              >
                <span class="font-mono text-slate-400">#{{ log.submissionId }}</span>
                <span>{{ log.submissionFullName || '查看客户' }}</span>
                <ExternalLink class="w-3 h-3" />
              </RouterLink>
              <span v-else class="text-xs text-slate-400">-</span>
            </td>

            <!-- Ownership Flow -->
            <td class="py-3.5 px-3 whitespace-nowrap align-top">
              <div
                v-if="log.fromMatchmakerName || log.toMatchmakerName"
                class="inline-flex items-center gap-1 text-xs text-slate-700"
              >
                <span v-if="log.fromMatchmakerName" class="text-slate-600">
                  {{ log.fromMatchmakerName }}
                </span>
                <ArrowRight
                  v-if="log.fromMatchmakerName && log.toMatchmakerName"
                  class="w-3.5 h-3.5 text-slate-400 shrink-0"
                />
                <span v-if="log.toMatchmakerName" class="font-semibold text-slate-900">
                  {{ log.toMatchmakerName }}
                </span>
              </div>
              <span v-else class="text-xs text-slate-400">-</span>
            </td>

            <!-- Reason / Details -->
            <td class="py-3.5 pl-3 pr-5 align-top">
              <p
                class="text-xs leading-relaxed break-words max-w-md"
                :class="
                  log.action === 'reveal_limit_hit'
                    ? 'text-red-800 font-medium'
                    : 'text-slate-600'
                "
              >
                {{ log.reason || '-' }}
              </p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Pagination Footer -->
    <div
      v-if="total > 0"
      class="px-5 py-3.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600"
    >
      <div>
        第 <strong class="text-slate-900">{{ page }}</strong> / {{ totalPages }} 页 · 共
        <strong class="text-slate-900">{{ total }}</strong> 条审计日志
      </div>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="page <= 1 || loading"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
          @click="emit('page-change', page - 1)"
        >
          <ChevronLeft class="w-3.5 h-3.5" />
          上一页
        </button>
        <button
          type="button"
          :disabled="page >= totalPages || loading"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 transition"
          @click="emit('page-change', page + 1)"
        >
          下一页
          <ChevronRight class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  </section>
</template>
