<script setup lang="ts">
import { ref } from 'vue';
import {
  Copy,
  Check,
  Pencil,
  KeyRound,
  Power,
  Shield,
  ExternalLink,
} from 'lucide-vue-next';
import { formatDateTime } from '@/api/client';
import type { MatchmakerAdminItem } from '@/types';

const props = defineProps<{
  items: MatchmakerAdminItem[];
  loading: boolean;
  hasAnyItems: boolean;
  currentUserId: number | undefined;
}>();

const emit = defineEmits<{
  (e: 'edit', item: MatchmakerAdminItem): void;
  (e: 'reset-password', item: MatchmakerAdminItem): void;
  (e: 'toggle-active', item: MatchmakerAdminItem): void;
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

const copiedKey = ref('');

function isSelfOrAdmin(item: MatchmakerAdminItem): boolean {
  return item.id === props.currentUserId || item.role === 'admin';
}

function getFormUrl(item: { qrCode: string; formUrl?: string }): string {
  if (item.formUrl && /^https?:\/\//i.test(item.formUrl)) {
    return item.formUrl;
  }
  return `${window.location.origin}/f/${item.qrCode}`;
}

async function copyText(text: string, key: string, successTip = '已复制到剪贴板') {
  try {
    await navigator.clipboard.writeText(text);
    copiedKey.value = key;
    emit('toast', successTip, 'success');
    window.setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = '';
    }, 1800);
  } catch {
    emit('toast', '复制失败，请手动选中复制', 'error');
  }
}
</script>

<template>
  <div class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
    <!-- Mobile Cards View -->
    <div class="md:hidden divide-y divide-slate-100">
      <div v-if="loading && !hasAnyItems" class="py-12 text-center text-sm text-slate-400">
        正在加载红娘团队列表...
      </div>
      <div v-else-if="!items.length" class="py-12 text-center text-sm text-slate-400">
        没有符合条件的红娘账号
      </div>
      <div v-for="item in items" :key="`mobile-${item.id}`" class="p-4 space-y-3">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="font-semibold text-slate-900">{{ item.displayName }}</span>
              <span
                v-if="item.role === 'admin'"
                class="inline-flex items-center gap-0.5 rounded-md bg-slate-900 text-white px-1.5 py-0.5 text-[10px] font-medium"
              >
                <Shield class="w-2.5 h-2.5" />
                总管理员
              </span>
              <span
                v-if="item.region"
                class="inline-flex items-center rounded-md bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20 px-1.5 py-0.5 text-[10px] font-semibold"
              >
                📍 {{ item.region }}
              </span>
              <span
                v-if="item.mustChangePassword"
                class="inline-flex items-center rounded-md bg-amber-50 text-amber-700 ring-1 ring-amber-600/20 px-1.5 py-0.5 text-[10px] font-medium"
              >
                待改密
              </span>
            </div>
            <div class="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
              <span>@{{ item.username }}</span>
              <span v-if="item.phone" class="text-slate-400">· {{ item.phone }}</span>
            </div>
            <p v-if="item.note" class="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
              备注：{{ item.note }}
            </p>
          </div>

          <span
            class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset shrink-0"
            :class="
              item.isActive
                ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                : 'bg-slate-100 text-slate-500 ring-slate-500/20'
            "
          >
            <span
              class="w-1.5 h-1.5 rounded-full"
              :class="item.isActive ? 'bg-emerald-500' : 'bg-slate-400'"
            />
            {{ item.isActive ? '启用' : '已停用' }}
          </span>
        </div>

        <div class="flex items-center gap-1.5 flex-wrap">
          <code class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono">
            {{ item.qrCode }}
          </code>
          <button
            type="button"
            class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-xs text-slate-600 transition"
            @click="copyText(getFormUrl(item), `url-${item.id}`, '已复制专属填表链接')"
          >
            <Check v-if="copiedKey === `url-${item.id}`" class="w-3.5 h-3.5 text-emerald-600" />
            <Copy v-else class="w-3.5 h-3.5" />
            复制链接
          </button>
          <a
            :href="getFormUrl(item)"
            target="_blank"
            rel="noopener noreferrer"
            title="新窗口预览填表页"
            class="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <ExternalLink class="w-3.5 h-3.5" />
          </a>
        </div>

        <div class="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
          <div class="rounded-xl bg-slate-50 py-2">
            <div class="text-slate-400">累计</div>
            <div class="font-semibold text-slate-900 mt-0.5">{{ item.totalCount }}</div>
          </div>
          <div class="rounded-xl bg-slate-50 py-2">
            <div class="text-slate-400">本月</div>
            <div class="font-semibold text-slate-700 mt-0.5">{{ item.thisMonthCount }}</div>
          </div>
          <div class="rounded-xl bg-amber-50/70 py-2">
            <div class="text-amber-700/80">已成交</div>
            <div class="font-semibold text-amber-700 mt-0.5">{{ item.dealCount }}</div>
          </div>
          <div class="rounded-xl bg-rose-50/70 py-2">
            <div class="text-rose-700/80">已结</div>
            <div class="font-semibold text-rose-600 mt-0.5">{{ item.settledCount }}</div>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <span class="text-[11px] text-slate-400 tabular-nums">{{ formatDateTime(item.createdAt) }}</span>
          <div class="inline-flex items-center gap-1">
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
              @click="emit('edit', item)"
            >
              <Pencil class="w-3.5 h-3.5" />
              编辑
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-amber-700 hover:bg-amber-50"
              @click="emit('reset-password', item)"
            >
              <KeyRound class="w-3.5 h-3.5" />
              改密
            </button>
            <button
              type="button"
              :disabled="isSelfOrAdmin(item)"
              class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium disabled:opacity-40"
              :class="item.isActive ? 'text-rose-600 hover:bg-rose-50' : 'text-emerald-700 hover:bg-emerald-50'"
              @click="emit('toggle-active', item)"
            >
              <Power class="w-3.5 h-3.5" />
              {{ item.isActive ? '停用' : '启用' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Desktop Table View -->
    <div class="hidden md:block overflow-x-auto">
      <table class="w-full min-w-[960px] text-left border-collapse">
        <thead>
          <tr class="bg-slate-50/90 border-b border-slate-200/80 text-xs font-semibold text-slate-600">
            <th class="py-3.5 pl-5 pr-3">红娘信息</th>
            <th class="py-3.5 px-3">账号状态</th>
            <th class="py-3.5 px-3">专属短码与填表链接</th>
            <th class="py-3.5 px-3 text-right">累计客户</th>
            <th class="py-3.5 px-3 text-right">本月新增</th>
            <th class="py-3.5 px-3 text-right">已成交</th>
            <th class="py-3.5 px-3 text-right">已结提成</th>
            <th class="py-3.5 px-3">创建时间</th>
            <th class="py-3.5 pl-3 pr-5 text-right">操作</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 text-sm">
          <tr v-if="loading && !hasAnyItems">
            <td colspan="9" class="py-12 text-center text-slate-400">正在加载红娘团队列表...</td>
          </tr>
          <tr v-else-if="!items.length">
            <td colspan="9" class="py-12 text-center text-slate-400">没有符合条件的红娘账号</td>
          </tr>
          <tr
            v-for="item in items"
            :key="item.id"
            class="hover:bg-rose-50/25 transition-colors"
          >
            <td class="py-3.5 pl-5 pr-3">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-semibold text-slate-900">{{ item.displayName }}</span>
                <span
                  v-if="item.role === 'admin'"
                  class="inline-flex items-center gap-0.5 rounded-md bg-slate-900 text-white px-1.5 py-0.5 text-[10px] font-medium"
                >
                  <Shield class="w-2.5 h-2.5" />
                  总管理员
                </span>
                <span
                  v-if="item.region"
                  class="inline-flex items-center rounded-md bg-sky-50 text-sky-700 ring-1 ring-inset ring-sky-600/20 px-1.5 py-0.5 text-[10px] font-semibold"
                >
                  📍 {{ item.region }}
                </span>
                <span
                  v-if="item.mustChangePassword"
                  class="inline-flex items-center rounded-md bg-amber-50 text-amber-700 ring-1 ring-amber-600/20 px-1.5 py-0.5 text-[10px] font-medium"
                >
                  待改密
                </span>
              </div>
              <div class="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>@{{ item.username }}</span>
                <span v-if="item.phone" class="text-slate-400">· {{ item.phone }}</span>
              </div>
              <p v-if="item.note" class="text-[11px] text-slate-500 mt-1 max-w-xs line-clamp-2 leading-relaxed" :title="item.note">
                备注：{{ item.note }}
              </p>
            </td>

            <td class="py-3.5 px-3">
              <span
                class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset"
                :class="
                  item.isActive
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                    : 'bg-slate-100 text-slate-500 ring-slate-500/20'
                "
              >
                <span
                  class="w-1.5 h-1.5 rounded-full"
                  :class="item.isActive ? 'bg-emerald-500' : 'bg-slate-400'"
                />
                {{ item.isActive ? '启用' : '已停用' }}
              </span>
            </td>

            <td class="py-3.5 px-3">
              <div class="flex items-center gap-1.5">
                <code class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-mono">
                  {{ item.qrCode }}
                </code>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 hover:border-rose-300 hover:text-rose-600 text-xs text-slate-600 transition"
                  @click="copyText(getFormUrl(item), `url-${item.id}`, '已复制专属填表链接')"
                >
                  <Check v-if="copiedKey === `url-${item.id}`" class="w-3.5 h-3.5 text-emerald-600" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  复制链接
                </button>
                <a
                  :href="getFormUrl(item)"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="新窗口预览填表页"
                  class="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                >
                  <ExternalLink class="w-3.5 h-3.5" />
                </a>
              </div>
            </td>

            <td class="py-3.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
              {{ item.totalCount }}
            </td>
            <td class="py-3.5 px-3 text-right text-slate-700 tabular-nums">
              {{ item.thisMonthCount }}
            </td>
            <td class="py-3.5 px-3 text-right font-semibold text-amber-700 tabular-nums">
              {{ item.dealCount }}
            </td>
            <td class="py-3.5 px-3 text-right font-semibold text-rose-600 tabular-nums">
              {{ item.settledCount }}
            </td>

            <td class="py-3.5 px-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {{ formatDateTime(item.createdAt) }}
            </td>

            <td class="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition"
                  @click="emit('edit', item)"
                >
                  <Pencil class="w-3.5 h-3.5" />
                  编辑
                </button>
                <button
                  type="button"
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-700 hover:bg-amber-50 transition"
                  @click="emit('reset-password', item)"
                >
                  <KeyRound class="w-3.5 h-3.5" />
                  重置密码
                </button>
                <button
                  type="button"
                  :disabled="isSelfOrAdmin(item)"
                  :title="isSelfOrAdmin(item) ? '总管理员账号不可停用' : ''"
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                  :class="
                    item.isActive
                      ? 'text-rose-600 hover:bg-rose-50'
                      : 'text-emerald-700 hover:bg-emerald-50'
                  "
                  @click="emit('toggle-active', item)"
                >
                  <Power class="w-3.5 h-3.5" />
                  {{ item.isActive ? '停用' : '启用' }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
