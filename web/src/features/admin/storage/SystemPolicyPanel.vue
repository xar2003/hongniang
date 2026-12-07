<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { ShieldAlert, ArrowRight } from 'lucide-vue-next';
import type { SystemSettings } from '@/types';

const settingsForm = defineModel<SystemSettings>({ required: true });
</script>

<template>
  <div class="space-y-5">
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1">
          机构 / 工作室名称 <span class="text-rose-500">*</span>
        </label>
        <input
          v-model="settingsForm.orgName"
          type="text"
          required
          maxlength="40"
          placeholder="非诚勿扰婚恋"
          class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
        />
        <p class="text-[11px] text-slate-400 mt-1">展示在后台标题、红娘推广海报与公开表单页</p>
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1">
          撞单保护期天数 <span class="text-rose-500">*</span>
        </label>
        <div class="relative">
          <input
            v-model.number="settingsForm.protectionDays"
            type="number"
            min="1"
            max="3650"
            required
            class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
          />
          <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">天</span>
        </div>
        <p class="text-[11px] text-slate-400 mt-1">默认 90 天（允许 1 ~ 3650 天），期内重复扫码自动锁定原红娘</p>
      </div>

      <div>
        <label class="block text-sm font-medium text-slate-700 mb-1">
          单客户最多上传照片张数 <span class="text-rose-500">*</span>
        </label>
        <div class="relative">
          <input
            v-model.number="settingsForm.maxPhotos"
            type="number"
            min="1"
            max="9"
            required
            class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 pr-10 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
          />
          <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">张</span>
        </div>
        <p class="text-[11px] text-slate-400 mt-1">范围 1 ~ 9 张，推荐 5 张以兼顾展示效果与 40G 磁盘容量</p>
      </div>
    </div>

    <!-- Disabled QR Policy -->
    <div class="space-y-2">
      <label class="block text-sm font-medium text-slate-700">停用红娘旧二维码处理策略</label>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label
          class="flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition"
          :class="
            settingsForm.disabledQrPolicy === 'fallback_admin'
              ? 'border-rose-500 bg-rose-50/30 ring-2 ring-rose-100'
              : 'border-slate-200 hover:border-slate-300'
          "
        >
          <input
            v-model="settingsForm.disabledQrPolicy"
            type="radio"
            value="fallback_admin"
            class="mt-0.5 text-rose-600 focus:ring-rose-500"
          />
          <div class="text-xs leading-relaxed">
            <div class="font-semibold text-slate-900">
              自动转入公海管理员（推荐，不流失客户）
            </div>
            <div class="text-slate-500 mt-0.5">
              离职红娘流落在外的旧海报仍可正常填表，新线索自动落入总管理员名下由老板二次分配。
            </div>
          </div>
        </label>

        <label
          class="flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition"
          :class="
            settingsForm.disabledQrPolicy === 'reject'
              ? 'border-rose-500 bg-rose-50/30 ring-2 ring-rose-100'
              : 'border-slate-200 hover:border-slate-300'
          "
        >
          <input
            v-model="settingsForm.disabledQrPolicy"
            type="radio"
            value="reject"
            class="mt-0.5 text-rose-600 focus:ring-rose-500"
          />
          <div class="text-xs leading-relaxed">
            <div class="font-semibold text-slate-900">拦截并提示二维码已停用</div>
            <div class="text-slate-500 mt-0.5">
              客户扫码后直接展示“该红娘二维码已停用，请联系客服”，禁止继续提交表单。
            </div>
          </div>
        </label>
      </div>
    </div>

    <!-- Three-level Storage Thresholds -->
    <div class="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
      <div>
        <h3 class="text-sm font-semibold text-slate-900">三级存储空间告警阈值（%）</h3>
        <p class="text-xs text-slate-500 mt-0.5">
          必须严格递增：黄色提醒 &lt; 红色预警 &lt; 熔断止损阈值
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label class="block text-xs font-medium text-amber-800 mb-1">黄色提醒阈值（Warn）</label>
          <div class="relative">
            <input
              v-model.number="settingsForm.storageWarnPercent"
              type="number"
              min="10"
              max="95"
              required
              class="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2 pr-8 text-sm focus:border-amber-500"
            />
            <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-1">顶部展示温和提示条</p>
        </div>

        <div>
          <label class="block text-xs font-medium text-red-700 mb-1">红色预警阈值（Critical）</label>
          <div class="relative">
            <input
              v-model.number="settingsForm.storageCriticalPercent"
              type="number"
              min="15"
              max="98"
              required
              class="w-full rounded-xl border border-red-200 bg-white px-3.5 py-2 pr-8 text-sm focus:border-red-500"
            />
            <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-1">红色横幅 + 登录弹窗提醒</p>
        </div>

        <div>
          <label class="block text-xs font-medium text-rose-800 mb-1">熔断止损阈值（Block）</label>
          <div class="relative">
            <input
              v-model.number="settingsForm.storageBlockPercent"
              type="number"
              min="20"
              max="99"
              required
              class="w-full rounded-xl border border-rose-300 bg-white px-3.5 py-2 pr-8 text-sm focus:border-rose-600"
            />
            <span class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
          </div>
          <p class="text-[11px] text-slate-500 mt-1">暂停公开传图以防写满崩溃</p>
        </div>
      </div>
    </div>

    <!-- Anti-Poaching Security Controls -->
    <div class="rounded-2xl bg-amber-50/45 border border-amber-200/80 p-4 sm:p-5 space-y-3.5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <ShieldAlert class="w-4 h-4" />
          </div>
          <div>
            <h3 class="text-sm font-semibold text-slate-900">防飞单安全控制</h3>
            <p class="text-xs text-slate-500 mt-0.5">
              限制单个红娘每日解密查看客户明文手机号/身份证次数，防范批量导出与飞单流失
            </p>
          </div>
        </div>

        <RouterLink
          to="/admin/audit"
          class="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-rose-700 hover:underline self-start sm:self-auto"
        >
          查看安全审计中心
          <ArrowRight class="w-3.5 h-3.5" />
        </RouterLink>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div>
          <label class="block text-xs font-medium text-slate-700 mb-1">
            红娘单日查看客户明文上限 (次)
          </label>
          <div class="relative">
            <input
              v-model.number="settingsForm.dailyRevealLimit"
              type="number"
              min="0"
              max="5000"
              step="1"
              required
              class="w-full rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 pr-16 text-sm tabular-nums focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
            <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
              次 / 日
            </span>
          </div>
          <p class="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
            填 <strong class="text-slate-700">0</strong> 表示不限制，推荐设置为
            <strong class="text-slate-700">30</strong> 次。总管理员不受此上限限制；红娘触及上限时将被立即拦截并在「安全审计中心」生成红色高危告警日志。
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
