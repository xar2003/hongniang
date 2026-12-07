<script setup lang="ts">
import { ref, reactive, computed, onMounted, onBeforeUnmount } from 'vue';
import {
  Save,
  Smartphone,
  Check,
  AlertCircle,
  Loader2,
  ExternalLink,
  Info,
} from 'lucide-vue-next';
import type {
  FormConfig,
  ExtraFieldDef,
  MatchmakerFormConfigResponse,
} from '@/types';
import { apiGet, apiPut, ApiError } from '@/api/client';
import {
  MAX_EXTRA_FIELDS,
  generateFieldId,
  parseOptionsText,
  type EditableExtraField,
  type ExtraFieldPreset,
  type FormBasicState,
  type FormMetaState,
} from '@/features/formBuilder/formBuilderTypes';
import FormBasicSettingsCard from '@/features/formBuilder/FormBasicSettingsCard.vue';
import ExtraFieldEditor from '@/features/formBuilder/ExtraFieldEditor.vue';
import FormMobilePreview from '@/features/formBuilder/FormMobilePreview.vue';

const loading = ref(true);
const loadError = ref('');
const saving = ref(false);
const saveError = ref('');
const toastMsg = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const mobileTab = ref<'edit' | 'preview'>('edit');

const meta = reactive<FormMetaState>({
  qrCode: '',
  orgName: '良缘婚恋工作室',
  displayName: '专属红娘',
});

const formState = reactive<FormBasicState>({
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

function showToast(msg: string): void {
  toastMsg.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg.value = '';
  }, 2600);
}

async function loadConfig(): Promise<void> {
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

function addExtraField(): void {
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

function addPresetField(preset: ExtraFieldPreset): void {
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

function moveField(index: number, delta: -1 | 1): void {
  const target = index + delta;
  if (target < 0 || target >= extraFields.value.length) return;
  const list = [...extraFields.value];
  const [moved] = list.splice(index, 1);
  list.splice(target, 0, moved);
  extraFields.value = list;
}

function removeField(index: number): void {
  extraFields.value.splice(index, 1);
}

function buildPayload(): { config?: FormConfig; error?: string } {
  const title = formState.title.trim();
  if (!title) return { error: '请填写表单主标题' };
  if (title.length > 40) return { error: '表单主标题请控制在 40 字以内' };
  if (extraFields.value.length > MAX_EXTRA_FIELDS) {
    return { error: `自定义附加题最多支持 ${MAX_EXTRA_FIELDS} 题` };
  }

  const normalizedFields: ExtraFieldDef[] = [];
  for (let i = 0; i < extraFields.value.length; i += 1) {
    const f = extraFields.value[i];
    const label = f.label.trim();
    if (!label) return { error: `第 ${i + 1} 道附加题的题干不能为空` };
    if (label.length > 40) return { error: `第 ${i + 1} 道附加题题干不能超过 40 字` };

    const def: ExtraFieldDef = {
      id: f.id || generateFieldId(),
      label,
      type: f.type,
      required: f.required,
    };

    if (f.type === 'text' || f.type === 'textarea') {
      if (f.placeholder.trim()) def.placeholder = f.placeholder.trim();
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

async function handleSave(): Promise<void> {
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

onMounted(() => void loadConfig());

onBeforeUnmount(() => {
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

<template>
  <div class="space-y-4">
    <!-- Top Live-Code Reminder Banner -->
    <div
      class="rounded-2xl bg-rose-50/90 border border-rose-200/70 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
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
    <div
      v-if="loading"
      class="bg-white rounded-2xl border border-slate-100 py-20 text-center space-y-2 text-slate-400"
    >
      <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在加载您的专属表单配置...</p>
    </div>

    <div
      v-else-if="loadError"
      class="bg-white rounded-2xl border border-slate-100 py-14 text-center space-y-3"
    >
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
          :class="mobileTab === 'edit' ? 'bg-rose-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
          @click="mobileTab = 'edit'"
        >
          编辑表单配置
        </button>
        <button
          type="button"
          class="flex-1 py-2.5 rounded-xl text-sm font-semibold transition inline-flex items-center justify-center gap-1.5"
          :class="mobileTab === 'preview' ? 'bg-rose-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'"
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
        <div
          class="xl:col-span-7 space-y-5"
          :class="mobileTab === 'preview' ? 'hidden xl:block' : 'block'"
        >
          <FormBasicSettingsCard :form-state="formState" />
          <ExtraFieldEditor
            :fields="extraFields"
            :saving="saving"
            @add-field="addExtraField"
            @add-preset="addPresetField"
            @move-field="moveField"
            @remove-field="removeField"
            @save="handleSave"
          />
        </div>

        <div
          class="xl:col-span-5 xl:sticky xl:top-20"
          :class="mobileTab === 'edit' ? 'hidden xl:block' : 'block'"
        >
          <FormMobilePreview
            :meta="meta"
            :form-state="formState"
            :extra-fields="extraFields"
          />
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
