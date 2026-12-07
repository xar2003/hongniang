<script setup lang="ts">
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-vue-next';
import {
  FIELD_TYPE_OPTIONS,
  MAX_EXTRA_FIELDS,
  QUICK_PRESETS,
  parseOptionsText,
  type EditableExtraField,
  type ExtraFieldPreset,
} from './formBuilderTypes';

defineProps<{
  fields: EditableExtraField[];
  saving: boolean;
}>();

const emit = defineEmits<{
  (e: 'add-field'): void;
  (e: 'add-preset', preset: ExtraFieldPreset): void;
  (e: 'move-field', index: number, delta: -1 | 1): void;
  (e: 'remove-field', index: number): void;
  (e: 'save'): void;
}>();
</script>

<template>
  <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
    <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 flex-wrap">
      <div class="flex items-center gap-2">
        <Sparkles class="w-4 h-4 text-rose-600" />
        <h2 class="font-bold text-slate-900 text-base">三、红娘自定义附加题</h2>
        <span class="text-xs font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">
          {{ fields.length }} / {{ MAX_EXTRA_FIELDS }}
        </span>
      </div>
      <button
        type="button"
        :disabled="fields.length >= MAX_EXTRA_FIELDS"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold transition min-h-[40px]"
        @click="emit('add-field')"
      >
        <Plus class="w-4 h-4" /> 添加附加题
      </button>
    </div>

    <!-- Quick Presets -->
    <div class="space-y-1.5">
      <p class="text-xs text-slate-400">快捷添加常用题：</p>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="preset in QUICK_PRESETS"
          :key="preset.label"
          type="button"
          :disabled="fields.length >= MAX_EXTRA_FIELDS"
          class="px-2.5 py-1.5 rounded-lg border border-dashed border-rose-200 bg-rose-50/40 hover:bg-rose-50 text-xs text-rose-700 disabled:opacity-40 transition"
          @click="emit('add-preset', preset)"
        >
          + {{ preset.label }}
        </button>
      </div>
    </div>

    <!-- Empty Extra Fields -->
    <div
      v-if="!fields.length"
      class="rounded-2xl border border-dashed border-slate-200 py-8 px-4 text-center space-y-2"
    >
      <p class="text-sm text-slate-500">当前未添加自定义附加题</p>
      <p class="text-xs text-slate-400">
        可点击上方按钮补充诸如房车情况、家庭观念、兴趣爱好等特色问题（最多 15 题）。
      </p>
    </div>

    <!-- Extra Question Cards -->
    <div v-else class="space-y-3.5">
      <div
        v-for="(field, idx) in fields"
        :key="field.id"
        class="rounded-2xl border border-slate-200/80 bg-[#faf8f7]/60 p-4 space-y-3"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg">
            第 {{ idx + 1 }} 题
          </span>
          <div class="flex items-center gap-1">
            <button
              type="button"
              title="上移"
              :disabled="idx === 0"
              class="p-1.5 rounded-lg text-slate-500 hover:bg-white disabled:opacity-30 transition"
              @click="emit('move-field', idx, -1)"
            >
              <ArrowUp class="w-4 h-4" />
            </button>
            <button
              type="button"
              title="下移"
              :disabled="idx === fields.length - 1"
              class="p-1.5 rounded-lg text-slate-500 hover:bg-white disabled:opacity-30 transition"
              @click="emit('move-field', idx, 1)"
            >
              <ArrowDown class="w-4 h-4" />
            </button>
            <button
              type="button"
              title="删除此题"
              class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
              @click="emit('remove-field', idx)"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div class="sm:col-span-7">
            <label class="block text-xs font-medium text-slate-600 mb-1">
              题干名称 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="field.label"
              type="text"
              maxlength="40"
              placeholder="请输入问题标题（1~40字）"
              class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
            />
          </div>
          <div class="sm:col-span-5">
            <label class="block text-xs font-medium text-slate-600 mb-1">题型</label>
            <select
              v-model="field.type"
              class="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
            >
              <option
                v-for="opt in FIELD_TYPE_OPTIONS"
                :key="opt.value"
                :value="opt.value"
              >
                {{ opt.label }}
              </option>
            </select>
          </div>
        </div>

        <!-- Text/Textarea Placeholder -->
        <div v-if="field.type === 'text' || field.type === 'textarea'">
          <label class="block text-xs font-medium text-slate-600 mb-1">
            输入框提示语（选填）
          </label>
          <input
            v-model="field.placeholder"
            type="text"
            maxlength="60"
            placeholder="如：请简单说明您的想法"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[40px]"
          />
        </div>

        <!-- Select / Multiselect Options -->
        <div v-else class="space-y-1.5">
          <label class="block text-xs font-medium text-slate-600">
            选项列表
            <span class="text-slate-400 font-normal">
              （每行一个选项，或使用中英文逗号分隔，至少 2 项）
            </span>
          </label>
          <textarea
            v-model="field.optionsText"
            rows="3"
            placeholder="例如：&#10;选项A&#10;选项B&#10;选项C"
            class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
          />
          <div
            v-if="parseOptionsText(field.optionsText).length"
            class="flex flex-wrap gap-1.5 pt-0.5"
          >
            <span
              v-for="chip in parseOptionsText(field.optionsText)"
              :key="chip"
              class="text-[11px] px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600"
            >
              {{ chip }}
            </span>
          </div>
        </div>

        <div class="flex items-center justify-between pt-1">
          <label
            class="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700"
          >
            <input
              v-model="field.required"
              type="checkbox"
              class="w-4 h-4 rounded border-slate-300 accent-rose-600"
            />
            <span>设为必填项</span>
          </label>
          <span class="text-[11px] text-slate-400">
            {{ field.required ? '客户必须作答' : '客户可自由选填' }}
          </span>
        </div>
      </div>
    </div>

    <!-- Bottom Save CTA -->
    <div class="pt-2 flex justify-end">
      <button
        type="button"
        :disabled="saving"
        class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition min-h-[46px]"
        @click="emit('save')"
      >
        <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
        <Save v-else class="w-4 h-4" />
        {{ saving ? '正在保存...' : '保存并立即生效' }}
      </button>
    </div>
  </section>
</template>
