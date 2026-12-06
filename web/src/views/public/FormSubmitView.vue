<script setup lang="ts">
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useRoute } from 'vue-router';
import IcpFooter from '@/components/IcpFooter.vue';
import {
  Heart,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Camera,
  X,
  Loader2,
  RefreshCw,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
  ImageOff,
  User,
  FileText,
} from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  MARITAL_OPTIONS,
  INCOME_OPTIONS,
  type PublicFormResponse,
  type CaptchaResponse,
  type UploadedPhotoRef,
  type PublicSubmitPayload,
  type PublicSubmitResponse,
  type ExtraFieldDef,
  type ExtraAnswerItem,
} from '@/types';
import { apiGet, apiPost, ApiError } from '@/api/client';
import { validateIdCard, type IdCardValidationResult } from '@/utils/idcard';
import { compressImageFile } from '@/utils/imageCompress';

interface UploadingPhotoItem {
  tempId: string;
  previewUrl: string;
}

const route = useRoute();

const loadingPage = ref(true);
const loadError = ref('');
const formMeta = ref<PublicFormResponse | null>(null);
const uploadBlocked = ref(false);
const introExpanded = ref(false);
const privacyModalOpen = ref(false);

// Captcha state (rendered safely as data URI img, never v-html)
const captchaId = ref('');
const captchaSvg = ref('');
const captchaLoading = ref(false);

const captchaImgSrc = computed(() =>
  captchaSvg.value ? `data:image/svg+xml;utf8,${encodeURIComponent(captchaSvg.value)}` : ''
);

// Theme color helper
const themeColor = computed(() => {
  const c = formMeta.value?.formConfig?.themeColor?.trim() || '';
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#e11d48';
});

const currentYear = new Date().getFullYear();
const maxBirthYear = currentYear - 18;
const birthYearOptions = computed(() => {
  const years: number[] = [];
  for (let y = maxBirthYear; y >= 1940; y -= 1) {
    years.push(y);
  }
  return years;
});

// Core form state
const form = reactive({
  fullName: '',
  gender: '' as '' | 'male' | 'female',
  phone: '',
  wechat: '',
  idCard: '',
  birthYear: '' as string | number,
  birthDate: '',
  maritalStatus: '',
  heightCm: '' as string | number,
  weightKg: '' as string | number,
  education: '',
  occupation: '',
  annualIncome: '',
  city: '',
  partnerExpectation: '',
  captchaCode: '',
  privacyAccepted: false,
});

const extraValues = reactive<Record<string, string | string[]>>({});
const uploadedPhotos = ref<UploadedPhotoRef[]>([]);
const uploadingQueue = ref<UploadingPhotoItem[]>([]);
const photoNotice = ref('');
const photoInputRef = ref<HTMLInputElement | null>(null);

const phoneTouched = ref(false);
const idCardAutoFilled = ref(false);
const submitting = ref(false);
const submitError = ref('');
const receipt = ref<PublicSubmitResponse | null>(null);
const wechatCopied = ref(false);

const maxPhotos = computed(() => formMeta.value?.maxPhotos ?? 5);
const totalPhotoSlotsUsed = computed(
  () => uploadedPhotos.value.length + uploadingQueue.value.length
);
const canAddMorePhotos = computed(
  () => !uploadBlocked.value && totalPhotoSlotsUsed.value < maxPhotos.value
);

const phoneStatus = computed<'empty' | 'valid' | 'invalid'>(() => {
  const trimmed = form.phone.trim();
  if (!trimmed) return 'empty';
  return /^1[3-9]\d{9}$/.test(trimmed) ? 'valid' : 'invalid';
});

const idCardResult = computed<IdCardValidationResult | null>(() => {
  const raw = form.idCard.trim();
  if (!raw) return null;
  return validateIdCard(raw);
});

watch(idCardResult, (res) => {
  if (res && res.valid) {
    if (res.birthYear) {
      form.birthYear = res.birthYear;
    }
    if (res.birthDate) {
      form.birthDate = res.birthDate;
    }
    if (res.gender) {
      form.gender = res.gender;
    }
    idCardAutoFilled.value = true;
  } else {
    idCardAutoFilled.value = false;
    if (!form.idCard.trim()) {
      form.birthDate = '';
    }
  }
});

const isIntroLong = computed(() => (formMeta.value?.formConfig?.intro?.length || 0) > 64);

function getRouteCode(): string {
  const raw = route.params.code;
  return Array.isArray(raw) ? raw[0] || '' : raw || '';
}

function initExtraValues(fields: ExtraFieldDef[]) {
  for (const key of Object.keys(extraValues)) {
    delete extraValues[key];
  }
  for (const field of fields) {
    extraValues[field.id] = field.type === 'multiselect' ? [] : '';
  }
}

async function fetchCaptcha() {
  captchaLoading.value = true;
  try {
    const res = await apiGet<CaptchaResponse>('/api/public/captcha', undefined, {
      skipAuthRedirect: true,
    });
    captchaId.value = res.captchaId;
    captchaSvg.value = res.svg;
    form.captchaCode = '';
  } catch {
    captchaSvg.value = '';
  } finally {
    captchaLoading.value = false;
  }
}

async function loadForm() {
  const code = getRouteCode();
  loadingPage.value = true;
  loadError.value = '';
  formMeta.value = null;
  receipt.value = null;

  if (!code) {
    loadError.value = '无效的二维码链接，请重新扫码。';
    loadingPage.value = false;
    return;
  }

  try {
    const data = await apiGet<PublicFormResponse>(
      `/api/public/form/${encodeURIComponent(code)}`,
      undefined,
      { skipAuthRedirect: true }
    );
    formMeta.value = data;
    uploadBlocked.value = Boolean(data.uploadBlocked);
    initExtraValues(data.formConfig?.extraFields || []);
    if (data.available) {
      await fetchCaptcha();
    }
  } catch (err) {
    loadError.value =
      err instanceof ApiError ? err.message : '加载表单失败，请检查网络后重试。';
  } finally {
    loadingPage.value = false;
  }
}

function triggerPhotoPick() {
  if (!canAddMorePhotos.value) return;
  photoInputRef.value?.click();
}

async function handlePhotoSelected(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = '';
  if (!files.length) return;

  photoNotice.value = '';
  const remaining = maxPhotos.value - totalPhotoSlotsUsed.value;
  if (remaining <= 0) {
    photoNotice.value = `最多上传 ${maxPhotos.value} 张个人生活照`;
    return;
  }

  const chosen = files.slice(0, remaining);
  if (files.length > remaining) {
    photoNotice.value = `最多支持 ${maxPhotos.value} 张照片，已自动选取前 ${remaining} 张`;
  }

  for (const file of chosen) {
    if (uploadBlocked.value) break;
    if (!file.type.startsWith('image/')) {
      photoNotice.value = '仅支持上传图片格式文件（JPG/PNG/WebP/HEIC）';
      continue;
    }
    if (file.size > 15 * 1024 * 1024) {
      photoNotice.value = '单张图片体积过大，请选择 10MB 以内的照片';
      continue;
    }

    const tempId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const localPreview = URL.createObjectURL(file);
    uploadingQueue.value.push({ tempId, previewUrl: localPreview });

    try {
      const compressed = await compressImageFile(file, 1280, 0.8);
      if (compressed.size > 10 * 1024 * 1024) {
        photoNotice.value = '压缩后图片仍超过 10MB，请换一张清晰度适中的照片';
        continue;
      }

      const fd = new FormData();
      fd.append('file', compressed, compressed.name);

      const uploaded = await apiPost<UploadedPhotoRef>('/api/public/upload-photo', fd, {
        skipAuthRedirect: true,
      });
      uploadedPhotos.value.push(uploaded);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 507 || err.code === 'STORAGE_FULL_BLOCKED')
      ) {
        uploadBlocked.value = true;
        photoNotice.value = '';
      } else {
        photoNotice.value =
          err instanceof ApiError ? err.message : '照片上传失败，请稍后重试或先提交文字资料';
      }
    } finally {
      uploadingQueue.value = uploadingQueue.value.filter((item) => item.tempId !== tempId);
      URL.revokeObjectURL(localPreview);
    }
  }
}

function removeUploadedPhoto(photoId: string) {
  uploadedPhotos.value = uploadedPhotos.value.filter((p) => p.photoId !== photoId);
}

function toggleMultiselectOption(fieldId: string, option: string) {
  const current = Array.isArray(extraValues[fieldId]) ? [...(extraValues[fieldId] as string[])] : [];
  const idx = current.indexOf(option);
  if (idx >= 0) {
    current.splice(idx, 1);
  } else {
    current.push(option);
  }
  extraValues[fieldId] = current;
}

function isMultiselectChecked(fieldId: string, option: string): boolean {
  const val = extraValues[fieldId];
  return Array.isArray(val) && val.includes(option);
}

function parseOptionalInt(val: string | number): number | undefined {
  if (val === '' || val === null || val === undefined) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : undefined;
}

function validateBeforeSubmit(): string | null {
  const fullName = form.fullName.trim();
  if (fullName.length < 2 || fullName.length > 30) {
    return '请填写 2~30 字的真实姓名或常用称呼';
  }
  if (!form.gender) {
    return '请选择您的性别';
  }
  if (!/^1[3-9]\d{9}$/.test(form.phone.trim())) {
    return '请填写正确的 11 位大陆手机号';
  }
  if (form.idCard.trim()) {
    const check = validateIdCard(form.idCard.trim());
    if (!check.valid) {
      return check.error || '身份证号格式校验未通过';
    }
  }

  const birthYear = parseOptionalInt(form.birthYear);
  if (birthYear !== undefined && (birthYear < 1940 || birthYear > maxBirthYear)) {
    return `出生年份须在 1940 至 ${maxBirthYear} 之间`;
  }

  const heightCm = parseOptionalInt(form.heightCm);
  if (heightCm !== undefined && (heightCm < 120 || heightCm > 230)) {
    return '身高请输入 120~230 cm 之间的合理数值';
  }

  const weightKg = parseOptionalInt(form.weightKg);
  if (weightKg !== undefined && (weightKg < 30 || weightKg > 200)) {
    return '体重请输入 30~200 kg 之间的合理数值';
  }

  const extraFields = formMeta.value?.formConfig?.extraFields || [];
  for (const field of extraFields) {
    if (!field.required) continue;
    const val = extraValues[field.id];
    if (field.type === 'multiselect') {
      if (!Array.isArray(val) || val.length === 0) {
        return `请完成必填问题：「${field.label}」`;
      }
    } else if (typeof val !== 'string' || !val.trim()) {
      return `请完成必填问题：「${field.label}」`;
    }
  }

  if (uploadingQueue.value.length > 0) {
    return '照片仍在上传中，请稍候片刻再提交';
  }

  if (!form.captchaCode.trim()) {
    return '请输入图形验证码';
  }
  if (!form.privacyAccepted) {
    return '请先勾选同意《个人信息保护与隐私告知》';
  }

  return null;
}

async function handleSubmit() {
  submitError.value = '';
  phoneTouched.value = true;

  const validationErr = validateBeforeSubmit();
  if (validationErr) {
    submitError.value = validationErr;
    return;
  }

  const code = getRouteCode();
  const extraFields = formMeta.value?.formConfig?.extraFields || [];
  const extraAnswers: ExtraAnswerItem[] = extraFields.map((f) => {
    const rawVal = extraValues[f.id];
    return {
      id: f.id,
      label: f.label,
      type: f.type,
      value:
        f.type === 'multiselect'
          ? Array.isArray(rawVal)
            ? rawVal
            : []
          : typeof rawVal === 'string'
            ? rawVal.trim()
            : '',
    };
  });

  const payload: PublicSubmitPayload = {
    captchaId: captchaId.value,
    captchaCode: form.captchaCode.trim(),
    privacyAccepted: form.privacyAccepted,
    fullName: form.fullName.trim(),
    gender: form.gender as 'male' | 'female',
    birthYear: parseOptionalInt(form.birthYear),
    birthDate: form.birthDate || undefined,
    phone: form.phone.trim(),
    wechat: form.wechat.trim() || undefined,
    idCard: form.idCard.trim().toUpperCase() || undefined,
    heightCm: parseOptionalInt(form.heightCm),
    weightKg: parseOptionalInt(form.weightKg),
    education: form.education || undefined,
    occupation: form.occupation.trim() || undefined,
    annualIncome: form.annualIncome || undefined,
    maritalStatus: form.maritalStatus || undefined,
    city: form.city.trim() || undefined,
    partnerExpectation: form.partnerExpectation.trim() || undefined,
    extraAnswers,
    photos: uploadedPhotos.value.map((p) => ({
      photoId: p.photoId,
      uploadToken: p.uploadToken,
    })),
  };

  submitting.value = true;
  try {
    const res = await apiPost<PublicSubmitResponse>(
      `/api/public/submit/${encodeURIComponent(code)}`,
      payload,
      { skipAuthRedirect: true }
    );
    receipt.value = res;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    submitError.value =
      err instanceof ApiError ? err.message : '提交失败，请检查网络连接后重试';
    // Captcha is single-use on the backend; refresh automatically after any failed submit
    await fetchCaptcha();
  } finally {
    submitting.value = false;
  }
}

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function handleCopyWechat() {
  if (!receipt.value?.contactWechat) return;
  const ok = await copyText(receipt.value.contactWechat);
  if (ok) {
    wechatCopied.value = true;
    setTimeout(() => {
      wechatCopied.value = false;
    }, 2500);
  }
}

watch(() => route.params.code, () => {
  void loadForm();
});

onMounted(() => {
  void loadForm();
});
</script>

<template>
  <div class="min-h-screen bg-[#faf8f7] text-slate-800 pb-12">
    <!-- Loading State -->
    <div v-if="loadingPage" class="max-w-lg mx-auto px-4 pt-20 text-center">
      <div class="bg-white rounded-2xl shadow-xs border border-slate-100 p-10 space-y-4">
        <Loader2 class="w-9 h-9 animate-spin mx-auto text-rose-500" />
        <p class="text-sm text-slate-500">正在加载专属登记表单...</p>
      </div>
    </div>

    <!-- Network / Invalid Code Error -->
    <div v-else-if="loadError" class="max-w-lg mx-auto px-4 pt-16">
      <div class="bg-white rounded-2xl shadow-xs border border-slate-100 p-8 text-center space-y-4">
        <div class="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
          <AlertCircle class="w-7 h-7" />
        </div>
        <h1 class="text-lg font-semibold text-slate-900">暂时无法打开登记表</h1>
        <p class="text-sm text-slate-500 leading-relaxed">{{ loadError }}</p>
        <button
          type="button"
          class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 transition"
          @click="loadForm"
        >
          <RefreshCw class="w-4 h-4" /> 重新加载
        </button>
      </div>
    </div>

    <!-- Unavailable / Disabled QR Notice -->
    <div v-else-if="formMeta && !formMeta.available" class="max-w-lg mx-auto px-4 pt-16">
      <div class="bg-white rounded-2xl shadow-xs border border-slate-100 overflow-hidden">
        <div class="px-6 py-6 bg-gradient-to-br from-slate-700 to-slate-800 text-white text-center">
          <span class="inline-flex items-center gap-1.5 text-xs bg-white/15 px-3 py-1 rounded-full mb-3">
            <Heart class="w-3.5 h-3.5" /> {{ formMeta.orgName }}
          </span>
          <h1 class="text-xl font-bold">当前二维码暂不可用</h1>
        </div>
        <div class="p-8 text-center space-y-4">
          <div class="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <Lock class="w-7 h-7" />
          </div>
          <p class="text-base font-medium text-slate-800">
            {{ formMeta.reason || '该红娘二维码已停用，请联系客服获取最新登记链接。' }}
          </p>
          <p class="text-xs text-slate-400">
            感谢您的信任与关注，如有疑问请联系机构工作人员协助。
          </p>
        </div>
      </div>
    </div>

    <!-- Submission Receipt Screen -->
    <div v-else-if="receipt && formMeta" class="max-w-lg mx-auto px-4 pt-10">
      <div class="bg-white rounded-2xl shadow-xs border border-slate-100 overflow-hidden">
        <div
          class="px-6 py-9 text-center text-white relative overflow-hidden"
          :style="{ background: `linear-gradient(135deg, ${themeColor}, ${themeColor}dd)` }"
        >
          <div class="w-16 h-16 rounded-full bg-white/20 backdrop-blur-xs flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 class="w-9 h-9 text-white" />
          </div>
          <h1 class="text-2xl font-bold tracking-tight">资料提交成功</h1>
          <p class="text-sm text-white/90 mt-2">
            {{ receipt.message || '您的资料已加密收录，红娘将尽快与您一对一联系' }}
          </p>
        </div>

        <div class="p-6 space-y-5">
          <div class="rounded-xl bg-[#faf8f7] border border-rose-100/70 p-4 space-y-2.5 text-sm">
            <div class="flex items-center justify-between">
              <span class="text-slate-500">登记编号</span>
              <span class="font-mono font-semibold text-slate-800">#{{ receipt.submissionId }}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-500">服务机构</span>
              <span class="font-medium text-slate-800">{{ formMeta.orgName }}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-slate-500">专属对接红娘</span>
              <span class="font-semibold" :style="{ color: themeColor }">
                {{ receipt.matchmakerName || formMeta.matchmaker.displayName }}
              </span>
            </div>
          </div>

          <div
            v-if="receipt.contactWechat"
            class="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div class="flex items-center justify-between gap-3">
              <div>
                <p class="text-xs text-slate-500">添加专属红娘微信，加快为您牵线</p>
                <p class="text-lg font-bold text-slate-900 mt-0.5 select-all break-all">
                  {{ receipt.contactWechat }}
                </p>
              </div>
              <button
                type="button"
                class="shrink-0 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-medium transition active:scale-[0.98]"
                :style="{ backgroundColor: wechatCopied ? '#059669' : themeColor }"
                @click="handleCopyWechat"
              >
                <Check v-if="wechatCopied" class="w-4 h-4" />
                <Copy v-else class="w-4 h-4" />
                {{ wechatCopied ? '已复制' : '一键复制' }}
              </button>
            </div>
            <p class="text-xs text-slate-400">
              复制微信号后，前往微信「添加朋友」粘贴搜索即可备注您的姓名。
            </p>
          </div>

          <div class="flex items-start gap-2.5 text-xs text-slate-500 bg-slate-50 rounded-xl p-3.5 leading-relaxed">
            <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>
              您的手机号、身份证号及生活照均采用加密方式妥善保存，仅限专属红娘及机构审核用于婚恋匹配服务，不会对外公开展示。
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Main Form Screen -->
    <div v-else-if="formMeta" class="max-w-lg mx-auto">
      <!-- Warm Header Banner -->
      <header
        class="relative text-white px-5 pt-7 pb-10 rounded-b-[2rem] shadow-sm overflow-hidden"
        :style="{ background: `linear-gradient(135deg, ${themeColor}, ${themeColor}d9)` }"
      >
        <div class="absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10 pointer-events-none" />
        <div class="absolute bottom-0 -left-8 w-32 h-32 rounded-full bg-white/10 pointer-events-none" />

        <div class="relative space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <span class="inline-flex items-center gap-2 text-xs font-semibold bg-white/20 backdrop-blur-xs pl-1.5 pr-3 py-1 rounded-full">
              <img
                src="/logo.png"
                :alt="formMeta.orgName"
                class="w-6 h-6 rounded-full object-cover ring-1 ring-white/50 shrink-0"
              />
              {{ formMeta.orgName }}
            </span>
            <span class="inline-flex items-center gap-1.5 text-xs font-medium bg-black/15 px-3 py-1 rounded-full">
              <Sparkles class="w-3.5 h-3.5" />
              专属红娘：{{ formMeta.matchmaker.displayName }}
            </span>
          </div>

          <div class="pt-1">
            <h1 class="text-2xl font-bold tracking-tight leading-snug">
              {{ formMeta.formConfig.title || '缘分登记表' }}
            </h1>
            <p v-if="formMeta.formConfig.subtitle" class="text-sm text-white/90 mt-1.5 leading-relaxed">
              {{ formMeta.formConfig.subtitle }}
            </p>
          </div>

          <!-- Matchmaker Intro Collapsible -->
          <div
            v-if="formMeta.formConfig.intro"
            class="mt-3 rounded-xl bg-white/15 backdrop-blur-xs px-3.5 py-2.5 text-xs text-white/95 leading-relaxed"
          >
            <p :class="{ 'line-clamp-2': isIntroLong && !introExpanded }">
              {{ formMeta.formConfig.intro }}
            </p>
            <button
              v-if="isIntroLong"
              type="button"
              class="mt-1 inline-flex items-center gap-0.5 text-white font-medium underline underline-offset-2"
              @click="introExpanded = !introExpanded"
            >
              {{ introExpanded ? '收起红娘简介' : '展开全部简介' }}
              <ChevronUp v-if="introExpanded" class="w-3.5 h-3.5" />
              <ChevronDown v-else class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      <!-- Form Body -->
      <form class="px-4 -mt-5 space-y-4 relative z-10" @submit.prevent="handleSubmit" novalidate>
        <!-- Trust bar -->
        <div class="bg-white rounded-2xl shadow-xs border border-slate-100 px-4 py-3 flex items-center gap-2.5 text-xs text-slate-600">
          <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
          <span>全程加密传输存储，资料严格保密，仅用于专属红娘为您提供婚恋牵线服务</span>
        </div>

        <!-- Section 1: Core Identity & Contact -->
        <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
          <div class="flex items-center gap-2 pb-1 border-b border-slate-100">
            <User class="w-4 h-4" :style="{ color: themeColor }" />
            <h2 class="text-base font-semibold text-slate-900">基本联系信息</h2>
            <span class="text-xs text-slate-400 ml-auto">* 为必填项</span>
          </div>

          <!-- Full Name -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">
              真实姓名 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="form.fullName"
              type="text"
              maxlength="30"
              required
              placeholder="请输入您的真实姓名（2~30字）"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            />
          </div>

          <!-- Gender Card Switcher -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">
              性别 <span class="text-rose-500">*</span>
            </label>
            <div class="grid grid-cols-2 gap-3">
              <button
                type="button"
                class="flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition"
                :class="
                  form.gender === 'male'
                    ? 'border-sky-500 bg-sky-50 text-sky-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                "
                @click="form.gender = 'male'"
              >
                <span class="text-base">♂</span> 男士
              </button>
              <button
                type="button"
                class="flex items-center justify-center gap-2 py-3 rounded-xl border-2 text-sm font-semibold transition"
                :class="
                  form.gender === 'female'
                    ? 'border-rose-500 bg-rose-50 text-rose-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                "
                @click="form.gender = 'female'"
              >
                <span class="text-base">♀</span> 女士
              </button>
            </div>
          </div>

          <!-- Phone -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">
              手机号 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="form.phone"
              type="tel"
              inputmode="numeric"
              maxlength="11"
              required
              placeholder="请输入 11 位大陆手机号"
              class="w-full rounded-xl border px-3.5 py-3 text-base sm:text-sm bg-white transition"
              :class="
                phoneStatus === 'valid'
                  ? 'border-emerald-300 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'
                  : phoneTouched && phoneStatus === 'invalid'
                    ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100'
                    : 'border-slate-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-100'
              "
              @blur="phoneTouched = true"
            />
            <p
              v-if="phoneStatus === 'valid'"
              class="mt-1.5 text-xs text-emerald-600 flex items-center gap-1"
            >
              <CheckCircle2 class="w-3.5 h-3.5" /> 手机号格式正确
            </p>
            <p
              v-else-if="(phoneTouched || form.phone.length >= 11) && phoneStatus === 'invalid'"
              class="mt-1.5 text-xs text-rose-600 flex items-center gap-1"
            >
              <AlertCircle class="w-3.5 h-3.5" /> 请输入以 1 开头、共 11 位的有效大陆手机号
            </p>
          </div>

          <!-- WeChat -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">
              微信号 <span class="text-xs font-normal text-slate-400">（选填，便于红娘快速沟通）</span>
            </label>
            <input
              v-model="form.wechat"
              type="text"
              maxlength="40"
              placeholder="请输入您的微信号"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 transition"
            />
          </div>

          <!-- Optional ID Card with Real-time GB 11643-1999 Validation -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">
              身份证号 <span class="text-xs font-normal text-slate-400">（选填 · 仅用于真实性核验并加密脱敏）</span>
            </label>
            <input
              v-model="form.idCard"
              type="text"
              maxlength="18"
              placeholder="选填 18 位身份证号，填写后自动识别年份与性别"
              class="w-full rounded-xl border px-3.5 py-3 text-base sm:text-sm font-mono uppercase bg-white transition"
              :class="
                idCardResult
                  ? idCardResult.valid
                    ? 'border-emerald-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100'
                    : 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100'
                  : 'border-slate-200 focus:border-rose-400 focus:ring-2 focus:ring-rose-100'
              "
            />
            <div
              v-if="idCardResult?.valid"
              class="mt-2 rounded-xl bg-emerald-50 border border-emerald-200/80 px-3 py-2 text-xs text-emerald-700 flex items-center gap-1.5"
            >
              <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-600" />
              <span>
                格式粗判通过 · 自动识别：{{ idCardResult.birthYear }}年 /
                {{ idCardResult.gender === 'male' ? '男' : '女' }} /
                {{ idCardResult.region }}
              </span>
            </div>
            <div
              v-else-if="idCardResult && !idCardResult.valid"
              class="mt-2 rounded-xl bg-rose-50 border border-rose-200/80 px-3 py-2 text-xs text-rose-600 flex items-center gap-1.5"
            >
              <AlertCircle class="w-4 h-4 shrink-0" />
              <span>{{ idCardResult.error }}</span>
            </div>
          </div>
        </section>

        <!-- Section 2: Personal Profile Details -->
        <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
          <div class="flex items-center gap-2 pb-1 border-b border-slate-100">
            <FileText class="w-4 h-4" :style="{ color: themeColor }" />
            <h2 class="text-base font-semibold text-slate-900">个人详细资料</h2>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <!-- Birth Year -->
            <div>
              <label class="flex items-center justify-between text-sm font-medium text-slate-700 mb-1.5">
                <span>出生年份</span>
                <span v-if="idCardAutoFilled" class="text-[11px] font-normal text-emerald-600">
                  已由身份证回填
                </span>
              </label>
              <select
                v-model="form.birthYear"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              >
                <option value="">请选择出生年份</option>
                <option v-for="y in birthYearOptions" :key="y" :value="y">
                  {{ y }} 年（{{ currentYear - y }} 岁）
                </option>
              </select>
            </div>

            <!-- Marital Status -->
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">婚姻状况</label>
              <select
                v-model="form.maritalStatus"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              >
                <option value="">请选择婚姻状况</option>
                <option v-for="opt in MARITAL_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </div>
          </div>

          <!-- Height & Weight -->
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">身高 (cm)</label>
              <input
                v-model="form.heightCm"
                type="number"
                inputmode="numeric"
                min="120"
                max="230"
                placeholder="如 175"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">体重 (kg)</label>
              <input
                v-model="form.weightKg"
                type="number"
                inputmode="numeric"
                min="30"
                max="200"
                placeholder="如 65"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          <!-- Education & Annual Income -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">最高学历</label>
              <select
                v-model="form.education"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              >
                <option value="">请选择学历</option>
                <option v-for="opt in EDUCATION_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">年收入范围</label>
              <select
                v-model="form.annualIncome"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              >
                <option value="">请选择年收入</option>
                <option v-for="opt in INCOME_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </div>
          </div>

          <!-- Occupation & City -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">从事职业</label>
              <input
                v-model="form.occupation"
                type="text"
                maxlength="40"
                placeholder="如：教师 / 互联网工程师 / 自主创业"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1.5">现居城市</label>
              <input
                v-model="form.city"
                type="text"
                maxlength="40"
                placeholder="如：上海市 / 杭州市"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          <!-- Partner Expectation -->
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">择偶期望</label>
            <textarea
              v-model="form.partnerExpectation"
              rows="3"
              maxlength="500"
              placeholder="可填写对另一半的年龄、性格、地域、学历或生活观等方面的期望"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
            />
            <p class="text-right text-[11px] text-slate-400 mt-0.5">
              {{ form.partnerExpectation.length }} / 500
            </p>
          </div>
        </section>

        <!-- Section 3: Personal Life Photos -->
        <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-3.5">
          <div class="flex items-center justify-between pb-1 border-b border-slate-100">
            <div class="flex items-center gap-2">
              <Camera class="w-4 h-4" :style="{ color: themeColor }" />
              <h2 class="text-base font-semibold text-slate-900">个人生活照</h2>
            </div>
            <span v-if="!uploadBlocked" class="text-xs text-slate-400">
              {{ uploadedPhotos.length }} / {{ maxPhotos }} 张（选填）
            </span>
          </div>

          <!-- Upload Blocked Graceful Notice -->
          <div
            v-if="uploadBlocked"
            class="rounded-xl bg-amber-50 border border-amber-200/80 px-4 py-3.5 flex items-start gap-2.5 text-sm text-amber-800"
          >
            <ImageOff class="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p class="font-medium">系统相册维护中，暂不支持上传照片，请直接提交文字信息</p>
              <p class="text-xs text-amber-700/80 mt-0.5">
                不影响本次报名登记，提交后您也可以直接发生活照给专属红娘微信。
              </p>
            </div>
          </div>

          <template v-else>
            <p class="text-xs text-slate-500">
              上传近期清晰生活照有助于红娘更精准为您推荐，照片将自动压缩并加密存储，仅专属红娘可见。
            </p>

            <input
              ref="photoInputRef"
              type="file"
              accept="image/*"
              multiple
              class="hidden"
              @change="handlePhotoSelected"
            />

            <div class="grid grid-cols-3 gap-3">
              <!-- Uploaded Thumbnails -->
              <div
                v-for="photo in uploadedPhotos"
                :key="photo.photoId"
                class="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-50"
              >
                <img
                  :src="photo.previewDataUrl"
                  alt="已上传生活照"
                  class="w-full h-full object-cover"
                />
                <button
                  type="button"
                  aria-label="删除照片"
                  class="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-900/65 text-white flex items-center justify-center hover:bg-slate-900 transition"
                  @click="removeUploadedPhoto(photo.photoId)"
                >
                  <X class="w-4 h-4" />
                </button>
              </div>

              <!-- Uploading Spinners -->
              <div
                v-for="item in uploadingQueue"
                :key="item.tempId"
                class="relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
              >
                <img
                  :src="item.previewUrl"
                  alt="上传中"
                  class="w-full h-full object-cover opacity-50"
                />
                <div class="absolute inset-0 bg-slate-900/35 flex flex-col items-center justify-center text-white gap-1">
                  <Loader2 class="w-5 h-5 animate-spin" />
                  <span class="text-[11px]">压缩上传中</span>
                </div>
              </div>

              <!-- Add Button Tile -->
              <button
                v-if="canAddMorePhotos"
                type="button"
                class="aspect-square rounded-xl border-2 border-dashed border-slate-200 hover:border-rose-300 bg-slate-50/70 hover:bg-rose-50/40 flex flex-col items-center justify-center gap-1.5 text-slate-500 transition active:scale-[0.98]"
                @click="triggerPhotoPick"
              >
                <Camera class="w-6 h-6 text-slate-400" />
                <span class="text-xs font-medium">添加照片</span>
              </button>
            </div>

            <p v-if="photoNotice" class="text-xs text-rose-600 flex items-center gap-1">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" /> {{ photoNotice }}
            </p>
          </template>
        </section>

        <!-- Section 4: Dynamic Extra Questions -->
        <section
          v-if="formMeta.formConfig.extraFields?.length"
          class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4"
        >
          <div class="flex items-center gap-2 pb-1 border-b border-slate-100">
            <Sparkles class="w-4 h-4" :style="{ color: themeColor }" />
            <h2 class="text-base font-semibold text-slate-900">红娘补充问题</h2>
          </div>

          <div
            v-for="field in formMeta.formConfig.extraFields"
            :key="field.id"
            class="space-y-1.5"
          >
            <label class="block text-sm font-medium text-slate-700">
              {{ field.label }}
              <span v-if="field.required" class="text-rose-500">*</span>
              <span v-if="field.type === 'multiselect'" class="text-xs font-normal text-slate-400 ml-1">
                （可多选）
              </span>
            </label>

            <!-- Text -->
            <input
              v-if="field.type === 'text'"
              v-model="extraValues[field.id]"
              type="text"
              maxlength="200"
              :placeholder="field.placeholder || '请填写'"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            />

            <!-- Textarea -->
            <textarea
              v-else-if="field.type === 'textarea'"
              v-model="extraValues[field.id]"
              rows="3"
              maxlength="500"
              :placeholder="field.placeholder || '请输入详细说明'"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
            />

            <!-- Single Select -->
            <template v-else-if="field.type === 'select'">
              <div
                v-if="(field.options?.length || 0) <= 8"
                class="flex flex-wrap gap-2 pt-0.5"
              >
                <button
                  v-for="opt in field.options || []"
                  :key="opt"
                  type="button"
                  class="px-3.5 py-2.5 rounded-xl border text-sm font-medium transition min-h-[44px]"
                  :style="
                    extraValues[field.id] === opt
                      ? { borderColor: themeColor, backgroundColor: `${themeColor}14`, color: themeColor }
                      : {}
                  "
                  :class="
                    extraValues[field.id] === opt
                      ? ''
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  "
                  @click="extraValues[field.id] = extraValues[field.id] === opt ? '' : opt"
                >
                  {{ opt }}
                </button>
              </div>
              <select
                v-else
                v-model="extraValues[field.id]"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              >
                <option value="">请选择</option>
                <option v-for="opt in field.options || []" :key="opt" :value="opt">{{ opt }}</option>
              </select>
            </template>

            <!-- Multiselect Pills -->
            <div v-else-if="field.type === 'multiselect'" class="flex flex-wrap gap-2 pt-0.5">
              <button
                v-for="opt in field.options || []"
                :key="opt"
                type="button"
                class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium transition min-h-[44px]"
                :style="
                  isMultiselectChecked(field.id, opt)
                    ? { borderColor: themeColor, backgroundColor: `${themeColor}14`, color: themeColor }
                    : {}
                "
                :class="
                  isMultiselectChecked(field.id, opt)
                    ? ''
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                "
                @click="toggleMultiselectOption(field.id, opt)"
              >
                <Check v-if="isMultiselectChecked(field.id, opt)" class="w-3.5 h-3.5" />
                <span>{{ opt }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Section 5: Captcha & Privacy Consent -->
        <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1.5">
              图形验证码 <span class="text-rose-500">*</span>
            </label>
            <div class="flex items-center gap-2.5">
              <input
                v-model="form.captchaCode"
                type="text"
                maxlength="8"
                autocomplete="off"
                placeholder="请输入右侧字符"
                class="flex-1 min-w-0 rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
              />
              <button
                type="button"
                title="点击刷新验证码"
                class="shrink-0 h-[46px] w-[124px] rounded-xl border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center relative hover:border-slate-300 transition"
                @click="fetchCaptcha"
              >
                <Loader2 v-if="captchaLoading" class="w-5 h-5 animate-spin text-slate-400" />
                <img
                  v-else-if="captchaImgSrc"
                  :src="captchaImgSrc"
                  alt="点击刷新图形验证码"
                  class="w-full h-full object-contain"
                />
                <span v-else class="text-xs text-slate-400">点击重试</span>
              </button>
            </div>
            <p class="text-[11px] text-slate-400 mt-1">看不清？点击验证码图片即可刷新（不区分大小写）</p>
          </div>

          <!-- Privacy Consent Checkbox -->
          <div class="pt-1">
            <label class="flex items-start gap-2.5 cursor-pointer select-none">
              <input
                v-model="form.privacyAccepted"
                type="checkbox"
                class="mt-0.5 w-5 h-5 rounded border-slate-300 accent-rose-600 shrink-0"
              />
              <span class="text-xs text-slate-600 leading-relaxed">
                我已认真阅读并同意
                <button
                  type="button"
                  class="font-semibold underline underline-offset-2"
                  :style="{ color: themeColor }"
                  @click.stop="privacyModalOpen = true"
                >
                  《个人信息保护与隐私告知》
                </button>
                ，确认所填资料真实有效，同意由 {{ formMeta.orgName }} 专属红娘用于婚恋匹配联系。
              </span>
            </label>
          </div>

          <!-- Validation / Submit Error -->
          <div
            v-if="submitError"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700 flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ submitError }}</span>
          </div>

          <!-- Submit Button -->
          <button
            type="submit"
            :disabled="submitting || uploadingQueue.length > 0"
            class="w-full py-3.5 rounded-2xl text-white text-base font-semibold shadow-sm transition active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 min-h-[50px]"
            :style="{ backgroundColor: themeColor }"
          >
            <Loader2 v-if="submitting" class="w-5 h-5 animate-spin" />
            <span>{{ submitting ? '正在加密提交...' : '提交我的缘分资料' }}</span>
          </button>
        </section>

        <footer class="text-center text-[11px] text-slate-400 pt-2 pb-4 space-y-1">
          <div>{{ formMeta.orgName }} · 专业婚恋信息加密登记服务</div>
          <IcpFooter compact />
        </footer>
      </form>
    </div>

    <!-- Privacy Policy Modal -->
    <Teleport to="body">
      <div
        v-if="privacyModalOpen"
        class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        @click.self="privacyModalOpen = false"
      >
        <div class="bg-white rounded-t-3xl sm:rounded-2xl w-full max-w-lg max-h-[82vh] flex flex-col shadow-xl overflow-hidden">
          <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div class="flex items-center gap-2">
              <ShieldCheck class="w-5 h-5 text-emerald-600" />
              <h3 class="font-semibold text-slate-900 text-base">个人信息保护与隐私告知</h3>
            </div>
            <button
              type="button"
              class="p-2 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              @click="privacyModalOpen = false"
            >
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="p-5 overflow-y-auto space-y-3.5 text-sm text-slate-600 leading-relaxed">
            <p>
              感谢您选择 <strong class="text-slate-900">{{ formMeta?.orgName }}</strong>。为向您提供精准、真实、安全的婚恋匹配服务，在您提交资料前请知悉以下隐私保护承诺：
            </p>
            <div class="space-y-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-4">
              <p><strong>1. 信息收集目的：</strong>您所填写的姓名、性别、联系方式、个人基本资料、选填身份证号及个人生活照，仅用于实名真实性核验及专属红娘为您牵线搭桥。</p>
              <p><strong>2. 敏感信息加密存储：</strong>系统对您的手机号与身份证号采用 AES-256 强加密与脱敏展示机制；个人生活照不对外网公开暴露，仅通过内部权限校验方可查看。</p>
              <p><strong>3. 严格限定访问范围：</strong>您的完整资料仅对为您服务的专属红娘及机构总管理员可见，未经您的明确同意，绝不向第三方无关机构出售或泄露。</p>
              <p><strong>4. 更正与删除权：</strong>您可随时联系您的专属红娘或机构客服申请更正资料或删除个人档案。</p>
            </div>
            <div
              v-if="formMeta?.formConfig?.privacyNotice"
              class="rounded-xl bg-rose-50/70 border border-rose-100 p-4 text-xs text-slate-700 space-y-1"
            >
              <p class="font-semibold text-rose-700">专属红娘补充说明：</p>
              <p class="whitespace-pre-wrap">{{ formMeta.formConfig.privacyNotice }}</p>
            </div>
          </div>
          <div class="px-5 py-4 border-t border-slate-100 bg-white flex gap-3">
            <button
              type="button"
              class="flex-1 py-3 rounded-xl text-white text-sm font-semibold transition"
              :style="{ backgroundColor: themeColor }"
              @click="
                form.privacyAccepted = true;
                privacyModalOpen = false;
              "
            >
              我已阅读并同意
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
