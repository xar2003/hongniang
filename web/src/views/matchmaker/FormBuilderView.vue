<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue';
import {
  Save,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  Sparkles,
  Palette,
  Smartphone,
  Check,
  AlertCircle,
  Loader2,
  ExternalLink,
  Info,
  Heart,
  ShieldCheck,
  Camera,
} from 'lucide-vue-next';
import type {
  FormConfig,
  ExtraFieldDef,
  MatchmakerFormConfigResponse,
} from '@/types';
import { apiGet, apiPut, ApiError } from '@/api/client';

interface EditableExtraField {
  id: string;
  label: string;
  type: ExtraFieldDef['type'];
  required: boolean;
  placeholder: string;
  optionsText: string;
}

const MAX_EXTRA_FIELDS = 15;

const THEME_SWATCHES = [
  { name: '玫瑰红', hex: '#e11d48' },
  { name: '浪漫粉', hex: '#db2777' },
  { name: '典雅紫', hex: '#7c3aed' },
  { name: '信任蓝', hex: '#2563eb' },
  { name: '翡翠绿', hex: '#059669' },
] as const;

const FIELD_TYPE_OPTIONS: Array<{ value: ExtraFieldDef['type']; label: string }> = [
  { value: 'text', label: '单行文本' },
  { value: 'textarea', label: '多行文本' },
  { value: 'select', label: '单选题' },
  { value: 'multiselect', label: '多选题' },
];

const LOCKED_CORE_FIELDS = [
  { name: '姓名', tag: '必填' },
  { name: '性别', tag: '必填' },
  { name: '手机号', tag: '必填 · 查重加密' },
  { name: '身份证号', tag: '选填 · 国标粗判' },
  { name: '出生年份', tag: '自动/手选' },
  { name: '婚姻状况', tag: '核心字段' },
  { name: '身高 / 体重', tag: '核心字段' },
  { name: '最高学历', tag: '核心字段' },
  { name: '从事职业', tag: '核心字段' },
  { name: '年收入范围', tag: '核心字段' },
  { name: '现居城市', tag: '核心字段' },
  { name: '微信号', tag: '选填' },
  { name: '择偶期望', tag: '核心字段' },
  { name: '个人生活照', tag: '自动压缩上传' },
] as const;

const QUICK_PRESETS: Array<{
  label: string;
  type: ExtraFieldDef['type'];
  required: boolean;
  placeholder?: string;
  options?: string[];
}> = [
  {
    label: '是否有房有车',
    type: 'select',
    required: false,
    options: ['有房有车', '有房无车', '有车无房', '计划购置'],
  },
  {
    label: '是否接受异地/跨城发展',
    type: 'select',
    required: false,
    options: ['仅限同城', '可接受周边城市', '全国均可商量'],
  },
  {
    label: '期待结婚时间',
    type: 'select',
    required: false,
    options: ['半年内', '1年内', '1~2年', '顺其自然'],
  },
  {
    label: '个人兴趣爱好',
    type: 'multiselect',
    required: false,
    options: ['旅行', '美食烹饪', '运动健身', '阅读电影', '音乐艺术', '宠物'],
  },
];

const loading = ref(true);
const loadError = ref('');
const saving = ref(false);
const saveError = ref('');
const toastMsg = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;

// Mobile tab toggle between editor and live preview
const mobileTab = ref<'edit' | 'preview'>('edit');

const meta = reactive({
  qrCode: '',
  orgName: '良缘婚恋工作室',
  displayName: '专属红娘',
});

const formState = reactive({
  title: '缘分登记表',
  subtitle: '真实资料严格保密，专属红娘一对一为您牵线',
  intro: '',
  contactWechat: '',
  themeColor: '#e11d48',
  privacyNotice: '',
});

const extraFields = ref<EditableExtraField[]>([]);

const liveFormUrl = computed(() =>
  meta.qrCode ? `${window.location.origin}/f/${meta.qrCode}` : ''
);

function showToast(msg: string) {
  toastMsg.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg.value = '';
  }, 2600);
}

function parseOptionsText(raw: string): string[] {
  const parts = raw
    .split(/[\n,，、]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(parts));
}

function generateFieldId(): string {
  return `ef_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

async function loadConfig() {
  loading.value = true;
  loadError.value = '';
  try {
    const res = await apiGet<MatchmakerFormConfigResponse>('/api/matchmaker/form-config');
    meta.qrCode = res.qrCode;
    meta.orgName = res.orgName || '良缘婚恋工作室';
    meta.displayName = res.displayName || '专属红娘';

    const cfg = res.formConfig;
    formState.title = cfg.title || '缘分登记表';
    formState.subtitle = cfg.subtitle || '';
    formState.intro = cfg.intro || '';
    formState.contactWechat = cfg.contactWechat || '';
    formState.themeColor = /^#[0-9a-fA-F]{6}$/.test(cfg.themeColor || '')
      ? cfg.themeColor
      : '#e11d48';
    formState.privacyNotice = cfg.privacyNotice || '';

    extraFields.value = (cfg.extraFields || []).map((f) => ({
      id: f.id || generateFieldId(),
      label: f.label || '',
      type: f.type || 'text',
      required: Boolean(f.required),
      placeholder: f.placeholder || '',
      optionsText: (f.options || []).join('\n'),
    }));
  } catch (err) {
    loadError.value = err instanceof ApiError ? err.message : '加载表单配置失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

function addExtraField() {
  if (extraFields.value.length >= MAX_EXTRA_FIELDS) return;
  extraFields.value.push({
    id: generateFieldId(),
    label: '',
    type: 'text',
    required: false,
    placeholder: '',
    optionsText: '',
  });
}

function addPresetField(preset: (typeof QUICK_PRESETS)[number]) {
  if (extraFields.value.length >= MAX_EXTRA_FIELDS) {
    showToast(`最多支持 ${MAX_EXTRA_FIELDS} 道自定义附加题`);
    return;
  }
  extraFields.value.push({
    id: generateFieldId(),
    label: preset.label,
    type: preset.type,
    required: preset.required,
    placeholder: preset.placeholder || '',
    optionsText: (preset.options || []).join('\n'),
  });
  showToast(`已添加「${preset.label}」`);
}

function moveField(index: number, delta: -1 | 1) {
  const target = index + delta;
  if (target < 0 || target >= extraFields.value.length) return;
  const list = [...extraFields.value];
  const [moved] = list.splice(index, 1);
  list.splice(target, 0, moved);
  extraFields.value = list;
}

function removeField(index: number) {
  extraFields.value.splice(index, 1);
}

function buildPayload(): { config?: FormConfig; error?: string } {
  const title = formState.title.trim();
  if (!title) {
    return { error: '请填写表单主标题' };
  }
  if (title.length > 40) {
    return { error: '表单主标题请控制在 40 字以内' };
  }
  if (extraFields.value.length > MAX_EXTRA_FIELDS) {
    return { error: `自定义附加题最多支持 ${MAX_EXTRA_FIELDS} 题` };
  }

  const normalizedFields: ExtraFieldDef[] = [];
  for (let i = 0; i < extraFields.value.length; i += 1) {
    const f = extraFields.value[i];
    const label = f.label.trim();
    if (!label) {
      return { error: `第 ${i + 1} 道附加题的题干不能为空` };
    }
    if (label.length > 40) {
      return { error: `第 ${i + 1} 道附加题题干不能超过 40 字` };
    }

    const def: ExtraFieldDef = {
      id: f.id || generateFieldId(),
      label,
      type: f.type,
      required: f.required,
    };

    if (f.type === 'text' || f.type === 'textarea') {
      if (f.placeholder.trim()) {
        def.placeholder = f.placeholder.trim();
      }
    } else {
      const options = parseOptionsText(f.optionsText);
      if (options.length < 2) {
        return { error: `第 ${i + 1} 道题「${label}」为选择类题型，请至少配置 2 个选项` };
      }
      def.options = options;
    }

    normalizedFields.push(def);
  }

  return {
    config: {
      title,
      subtitle: formState.subtitle.trim(),
      intro: formState.intro.trim(),
      contactWechat: formState.contactWechat.trim(),
      themeColor: formState.themeColor,
      privacyNotice: formState.privacyNotice.trim(),
      extraFields: normalizedFields,
    },
  };
}

async function handleSave() {
  saveError.value = '';
  const { config, error } = buildPayload();
  if (error || !config) {
    saveError.value = error || '配置校验未通过';
    return;
  }

  saving.value = true;
  try {
    await apiPut<{ ok: boolean; formConfig: FormConfig }>('/api/matchmaker/form-config', {
      formConfig: config,
    });
    showToast('表单配置已保存并立即生效！');
  } catch (err) {
    saveError.value = err instanceof ApiError ? err.message : '保存失败，请检查网络连接';
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void loadConfig();
});
</script>

<template>
  <div class="space-y-4">
    <!-- Top Live-Code Reminder Banner -->
    <div class="rounded-2xl bg-rose-50/90 border border-rose-200/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="flex items-start gap-2.5 text-xs sm:text-sm text-rose-800">
        <Info class="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
        <span>
          <strong>活码即时生效：</strong>修改并保存后即时生效，已发出的二维码链接无需重新打印或替换。
        </span>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <a
          v-if="liveFormUrl"
          :href="liveFormUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-medium transition"
        >
          <ExternalLink class="w-3.5 h-3.5" /> 打开真实页面
        </a>
        <button
          type="button"
          :disabled="saving || loading"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold shadow-2xs transition min-h-[40px]"
          @click="handleSave"
        >
          <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
          <Save v-else class="w-4 h-4" />
          {{ saving ? '保存中...' : '保存配置' }}
        </button>
      </div>
    </div>

    <!-- Loading / Error -->
    <div v-if="loading" class="bg-white rounded-2xl border border-slate-100 py-20 text-center space-y-2 text-slate-400">
      <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载您的专属表单配置...</p>
    </div>

    <div v-else-if="loadError" class="bg-white rounded-2xl border border-slate-100 py-14 text-center space-y-3">
      <p class="text-sm text-rose-600">{{ loadError }}</p>
      <button
        type="button"
        class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
        @click="loadConfig"
      >
        重新加载
      </button>
    </div>

    <template v-else>
      <!-- Mobile Edit / Preview Switcher -->
      <div class="xl:hidden flex rounded-2xl bg-white p-1 border border-slate-100 shadow-2xs">
        <button
          type="button"
          class="flex-1 py-2.5 rounded-xl text-sm font-semibold transition"
          :class="
            mobileTab === 'edit'
              ? 'bg-rose-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          "
          @click="mobileTab = 'edit'"
        >
          编辑表单配置
        </button>
        <button
          type="button"
          class="flex-1 py-2.5 rounded-xl text-sm font-semibold transition inline-flex items-center justify-center gap-1.5"
          :class="
            mobileTab === 'preview'
              ? 'bg-rose-600 text-white shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          "
          @click="mobileTab = 'preview'"
        >
          <Smartphone class="w-4 h-4" /> 实时手机预览
        </button>
      </div>

      <!-- Validation Error Banner -->
      <div
        v-if="saveError"
        class="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-700 flex items-start gap-2"
      >
        <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
        <span>{{ saveError }}</span>
      </div>

      <!-- Main 2-Column Workspace -->
      <div class="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <!-- Left Column: Editor -->
        <div
          class="xl:col-span-7 space-y-5"
          :class="mobileTab === 'preview' ? 'hidden xl:block' : 'block'"
        >
          <!-- Part 1: Basic Copy & Theme Display -->
          <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
            <div class="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Palette class="w-4 h-4 text-rose-600" />
              <h2 class="font-bold text-slate-900 text-base">一、基础文案与展示配置</h2>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">
                表单主标题 <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="formState.title"
                type="text"
                maxlength="40"
                placeholder="如：缘分登记表 / 高端单身实名档案"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">副标题 / 欢迎语</label>
              <input
                v-model="formState.subtitle"
                type="text"
                maxlength="120"
                placeholder="如：资料加密保护，专属红娘一对一为您精准匹配"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">红娘自我介绍</label>
              <textarea
                v-model="formState.intro"
                rows="3"
                maxlength="300"
                placeholder="介绍一下您的从业经验、擅长客群与服务特色，增强客户信任感（选填）"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">
                展示微信号
                <span class="text-xs font-normal text-slate-400">（客户提交成功后展示，支持一键复制添加）</span>
              </label>
              <input
                v-model="formState.contactWechat"
                type="text"
                maxlength="50"
                placeholder="请输入您的工作微信号"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[44px]"
              />
            </div>

            <!-- Theme Color Swatches -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-2">主题配色方案</label>
              <div class="flex flex-wrap gap-2.5">
                <button
                  v-for="swatch in THEME_SWATCHES"
                  :key="swatch.hex"
                  type="button"
                  class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition min-h-[44px]"
                  :class="
                    formState.themeColor === swatch.hex
                      ? 'border-slate-900 bg-slate-50 text-slate-900 shadow-2xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  "
                  @click="formState.themeColor = swatch.hex"
                >
                  <span
                    class="w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                    :style="{ backgroundColor: swatch.hex }"
                  >
                    <Check v-if="formState.themeColor === swatch.hex" class="w-3 h-3" />
                  </span>
                  <span>{{ swatch.name }}</span>
                </button>
              </div>
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">
                隐私补充说明 <span class="text-xs font-normal text-slate-400">（选填，追加显示在隐私协议弹窗中）</span>
              </label>
              <textarea
                v-model="formState.privacyNotice"
                rows="2"
                maxlength="300"
                placeholder="例如：本工作室承诺绝不外泄您的照片与联系方式，线下约见前需经双方同意。"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
              />
            </div>
          </section>

          <!-- Part 2: Locked Core Fields Read-Only Preview -->
          <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-3.5">
            <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div class="flex items-center gap-2">
                <Lock class="w-4 h-4 text-slate-500" />
                <h2 class="font-bold text-slate-900 text-base">二、系统锁定核心字段（只读预览）</h2>
              </div>
              <span class="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
                全公司统一规范
              </span>
            </div>

            <p class="text-xs text-slate-500 leading-relaxed">
              以下核心资料由公司统一锁定配置，确保提成归属查重、身份证国标粗判与基础档案规范。
              <strong class="text-slate-700">您无需重复创建这些基础题</strong>，直接在下方添加个性化附加题即可。
            </p>

            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <div
                v-for="core in LOCKED_CORE_FIELDS"
                :key="core.name"
                class="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 flex items-center justify-between gap-1.5"
              >
                <span class="text-xs font-medium text-slate-700 truncate">{{ core.name }}</span>
                <span class="text-[10px] text-slate-400 shrink-0">{{ core.tag }}</span>
              </div>
            </div>
          </section>

          <!-- Part 3: Custom Extra Questions (Max 15) -->
          <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
            <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 flex-wrap">
              <div class="flex items-center gap-2">
                <Sparkles class="w-4 h-4 text-rose-600" />
                <h2 class="font-bold text-slate-900 text-base">三、红娘自定义附加题</h2>
                <span class="text-xs font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700">
                  {{ extraFields.length }} / {{ MAX_EXTRA_FIELDS }}
                </span>
              </div>
              <button
                type="button"
                :disabled="extraFields.length >= MAX_EXTRA_FIELDS"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-semibold transition min-h-[40px]"
                @click="addExtraField"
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
                  :disabled="extraFields.length >= MAX_EXTRA_FIELDS"
                  class="px-2.5 py-1.5 rounded-lg border border-dashed border-rose-200 bg-rose-50/40 hover:bg-rose-50 text-xs text-rose-700 disabled:opacity-40 transition"
                  @click="addPresetField(preset)"
                >
                  + {{ preset.label }}
                </button>
              </div>
            </div>

            <!-- Empty Extra Fields -->
            <div
              v-if="!extraFields.length"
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
                v-for="(field, idx) in extraFields"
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
                      @click="moveField(idx, -1)"
                    >
                      <ArrowUp class="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="下移"
                      :disabled="idx === extraFields.length - 1"
                      class="p-1.5 rounded-lg text-slate-500 hover:bg-white disabled:opacity-30 transition"
                      @click="moveField(idx, 1)"
                    >
                      <ArrowDown class="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="删除此题"
                      class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      @click="removeField(idx)"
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
                  <label class="block text-xs font-medium text-slate-600 mb-1">输入框提示语（选填）</label>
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
                    选项列表 <span class="text-slate-400 font-normal">（每行一个选项，或使用中英文逗号分隔，至少 2 项）</span>
                  </label>
                  <textarea
                    v-model="field.optionsText"
                    rows="3"
                    placeholder="例如：&#10;选项A&#10;选项B&#10;选项C"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
                  />
                  <div v-if="parseOptionsText(field.optionsText).length" class="flex flex-wrap gap-1.5 pt-0.5">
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
                  <label class="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700">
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
                @click="handleSave"
              >
                <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
                <Save v-else class="w-4 h-4" />
                {{ saving ? '正在保存...' : '保存并立即生效' }}
              </button>
            </div>
          </section>
        </div>

        <!-- Right Column: Sticky Live Mobile Preview -->
        <div
          class="xl:col-span-5 xl:sticky xl:top-20"
          :class="mobileTab === 'edit' ? 'hidden xl:block' : 'block'"
        >
          <div class="bg-white rounded-3xl shadow-sm border border-slate-200/80 p-3.5 max-w-[390px] mx-auto">
            <div class="flex items-center justify-between px-2 pb-2.5">
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Smartphone class="w-4 h-4 text-rose-500" />
                客户扫码实时效果预览
              </span>
              <span class="text-[11px] text-slate-400">H5 手机端视图</span>
            </div>

            <!-- Simulated Phone Viewport -->
            <div class="rounded-2xl overflow-hidden border border-slate-200 bg-[#faf8f7] max-h-[640px] overflow-y-auto">
              <!-- Preview Header -->
              <div
                class="px-4 pt-5 pb-7 text-white space-y-2"
                :style="{ background: `linear-gradient(135deg, ${formState.themeColor}, ${formState.themeColor}d9)` }"
              >
                <div class="flex items-center justify-between gap-1 text-[10px]">
                  <span class="inline-flex items-center gap-1 bg-white/20 px-2.5 py-0.5 rounded-full">
                    <Heart class="w-3 h-3 fill-current" /> {{ meta.orgName }}
                  </span>
                  <span class="bg-black/15 px-2.5 py-0.5 rounded-full">
                    专属红娘：{{ meta.displayName }}
                  </span>
                </div>
                <h3 class="text-lg font-bold leading-snug">
                  {{ formState.title || '缘分登记表' }}
                </h3>
                <p v-if="formState.subtitle" class="text-xs text-white/90 leading-relaxed">
                  {{ formState.subtitle }}
                </p>
                <p
                  v-if="formState.intro"
                  class="text-[11px] text-white/90 bg-white/15 rounded-lg px-2.5 py-1.5 leading-relaxed"
                >
                  {{ formState.intro }}
                </p>
              </div>

              <!-- Preview Body -->
              <div class="px-3 -mt-3 pb-4 space-y-3">
                <div class="bg-white rounded-xl p-2.5 border border-slate-100 flex items-center gap-1.5 text-[10px] text-slate-500">
                  <ShieldCheck class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>资料加密存储，仅专属红娘可见</span>
                </div>

                <!-- Core Fields Compact Card -->
                <div class="bg-white rounded-xl p-3.5 border border-slate-100 space-y-2.5">
                  <div class="flex items-center justify-between text-xs font-semibold text-slate-800">
                    <span>系统锁定基础资料</span>
                    <span class="text-[10px] font-normal text-slate-400">自动包含</span>
                  </div>
                  <div class="space-y-2 text-[11px] text-slate-400">
                    <div class="rounded-lg border border-slate-200 px-2.5 py-2">真实姓名 *</div>
                    <div class="grid grid-cols-2 gap-2">
                      <div class="rounded-lg border border-slate-200 px-2.5 py-2 text-center">♂ 男士</div>
                      <div class="rounded-lg border border-slate-200 px-2.5 py-2 text-center">♀ 女士</div>
                    </div>
                    <div class="rounded-lg border border-slate-200 px-2.5 py-2">11 位手机号 *</div>
                    <div class="rounded-lg border border-slate-200 px-2.5 py-2">
                      身份证号（选填 · 国标粗判）
                    </div>
                    <div class="rounded-lg bg-slate-50 px-2.5 py-2 text-[10px] text-slate-500">
                      + 出生年份、婚姻状况、身高体重、学历职业、年收入、城市、择偶期望
                    </div>
                    <div class="rounded-lg border border-dashed border-slate-200 px-2.5 py-2 flex items-center gap-1.5 text-slate-500">
                      <Camera class="w-3.5 h-3.5" /> 个人生活照上传（最多 5 张）
                    </div>
                  </div>
                </div>

                <!-- Live Extra Fields Preview -->
                <div
                  v-if="extraFields.length"
                  class="bg-white rounded-xl p-3.5 border border-slate-100 space-y-3"
                >
                  <p class="text-xs font-semibold text-slate-800">红娘补充问题</p>
                  <div
                    v-for="(field, i) in extraFields"
                    :key="field.id"
                    class="space-y-1"
                  >
                    <p class="text-[11px] font-medium text-slate-700">
                      {{ field.label || `未命名问题 ${i + 1}` }}
                      <span v-if="field.required" class="text-rose-500">*</span>
                    </p>
                    <div
                      v-if="field.type === 'text'"
                      class="rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] text-slate-400"
                    >
                      {{ field.placeholder || '单行输入...' }}
                    </div>
                    <div
                      v-else-if="field.type === 'textarea'"
                      class="rounded-lg border border-slate-200 px-2.5 py-3 text-[11px] text-slate-400"
                    >
                      {{ field.placeholder || '多行文字说明...' }}
                    </div>
                    <div v-else class="flex flex-wrap gap-1.5">
                      <span
                        v-for="opt in parseOptionsText(field.optionsText).slice(0, 6)"
                        :key="opt"
                        class="px-2 py-1 rounded-lg border border-slate-200 text-[10px] text-slate-600 bg-slate-50/50"
                      >
                        {{ opt }}
                      </span>
                      <span
                        v-if="!parseOptionsText(field.optionsText).length"
                        class="text-[10px] text-amber-600"
                      >
                        待配置选项...
                      </span>
                    </div>
                  </div>
                </div>

                <!-- Preview Submit Button -->
                <div
                  class="rounded-xl py-2.5 text-center text-xs font-semibold text-white shadow-2xs"
                  :style="{ backgroundColor: formState.themeColor }"
                >
                  提交我的缘分资料
                </div>

                <p v-if="formState.contactWechat" class="text-center text-[10px] text-slate-400">
                  提交后展示红娘微信：{{ formState.contactWechat }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Toast -->
    <Teleport to="body">
      <div
        v-if="toastMsg"
        class="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[60] bg-slate-900/90 text-white text-xs sm:text-sm px-4 py-2.5 rounded-full shadow-lg flex items-center gap-2 whitespace-nowrap"
      >
        <Check class="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{{ toastMsg }}</span>
      </div>
    </Teleport>
  </div>
</template>
