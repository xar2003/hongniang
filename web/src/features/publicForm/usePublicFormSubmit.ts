import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type {
  PublicFormResponse,
  CaptchaResponse,
  UploadedPhotoRef,
  PublicSubmitPayload,
  PublicSubmitResponse,
  ExtraFieldDef,
  ExtraAnswerItem,
} from '@/types';
import { apiGet, apiPost, ApiError } from '@/api/client';
import { getSavedRefQrCode, clearSavedRefQrCode } from '@/api/clientApi';
import { useClientAuthStore } from '@/stores/clientAuth';
import { validateIdCard, type IdCardValidationResult } from '@/utils/idcard';
import type { PublicFormState } from './formTypes';

export function usePublicFormSubmit() {
  const route = useRoute();
  const router = useRouter();
  const clientAuth = useClientAuthStore();
  let fallbackRedirected = false;

  const loadingPage = ref(true);
  const loadError = ref('');
  const formMeta = ref<PublicFormResponse | null>(null);
  const uploadBlocked = ref(false);

  // Captcha state (rendered safely as data URI img, never v-html)
  const captchaId = ref('');
  const captchaSvg = ref('');
  const captchaLoading = ref(false);

  const captchaImgSrc = computed(() =>
    captchaSvg.value ? `data:image/svg+xml;utf8,${encodeURIComponent(captchaSvg.value)}` : ''
  );

  // Theme color helper (defaults to brand crimson #c41010 while honoring custom matchmaker themeColor)
  const themeColor = computed(() => {
    const c = formMeta.value?.formConfig?.themeColor?.trim() || '';
    return /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#c41010';
  });

  const fromGuestCode = computed(() => {
    const raw = route.query.fromGuest;
    const val = Array.isArray(raw) ? raw[0] || '' : typeof raw === 'string' ? raw : '';
    const cleaned = val.trim().toUpperCase();
    return /^[A-Z0-9_-]{2,32}$/.test(cleaned) ? cleaned : '';
  });

  const partnerExpectationPlaceholder = computed(() =>
    fromGuestCode.value
      ? `例如：对嘉宾 ${fromGuestCode.value} 很感兴趣，希望红娘协助牵线...`
      : '可填写对另一半的年龄、性格、地域、学历或生活观等方面的期望'
  );

  const currentYear = new Date().getFullYear();
  const maxBirthYear = currentYear - 18;
  const birthYearOptions = computed(() => {
    const years: number[] = [];
    for (let y = maxBirthYear; y >= 1940; y -= 1) years.push(y);
    return years;
  });

  const form = reactive<PublicFormState>({
    fullName: '',
    gender: '',
    phone: '',
    wechat: '',
    idCard: '',
    birthYear: '',
    birthDate: '',
    maritalStatus: '',
    heightCm: '',
    weightKg: '',
    education: '',
    occupation: '',
    annualIncome: '',
    city: '',
    partnerExpectation: '',
    clientPassword: '',
    clientEmail: '',
    soulMbti: '',
    soulHobbies: [],
    soulLovePace: '',
    captchaCode: '',
    privacyAccepted: false,
  });

  const extraValues = reactive<Record<string, string | string[]>>({});
  const uploadedPhotos = ref<UploadedPhotoRef[]>([]);
  const uploadingPhotoCount = ref(0);
  const phoneTouched = ref(false);
  const idCardAutoFilled = ref(false);
  const submitting = ref(false);
  const submitError = ref('');
  const receipt = ref<PublicSubmitResponse | null>(null);

  const maxPhotos = computed(() => formMeta.value?.maxPhotos ?? 5);
  const isIntroLong = computed(() => (formMeta.value?.formConfig?.intro?.length || 0) > 64);

  const idCardResult = computed<IdCardValidationResult | null>(() => {
    const raw = form.idCard.trim();
    if (!raw) return null;
    return validateIdCard(raw);
  });

  watch(idCardResult, (res) => {
    if (res && res.valid) {
      if (res.birthYear) form.birthYear = res.birthYear;
      if (res.birthDate) form.birthDate = res.birthDate;
      if (res.gender) form.gender = res.gender;
      idCardAutoFilled.value = true;
    } else {
      idCardAutoFilled.value = false;
      if (!form.idCard.trim()) form.birthDate = '';
    }
  });

  function getRouteCode(): string {
    const raw = route.params.code;
    return Array.isArray(raw) ? raw[0] || '' : raw || '';
  }

  function initExtraValues(fields: ExtraFieldDef[]) {
    for (const key of Object.keys(extraValues)) delete extraValues[key];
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
        clientAuth.setSavedRef(code);
        await fetchCaptcha();
      } else if (getSavedRefQrCode() === code) {
        clearSavedRefQrCode();
        clientAuth.clearSavedRef();
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        if (getSavedRefQrCode() === code) {
          clearSavedRefQrCode();
          clientAuth.clearSavedRef();
        }
        if (!fallbackRedirected) {
          const boot = await clientAuth.loadBootstrap();
          if (boot.defaultQrCode && boot.defaultQrCode !== code) {
            fallbackRedirected = true;
            await router.replace({
              name: 'PublicForm',
              params: { code: boot.defaultQrCode },
              query: route.query,
            });
            return;
          }
        }
      }
      loadError.value =
        err instanceof ApiError ? err.message : '加载表单失败，请检查网络后重试。';
    } finally {
      loadingPage.value = false;
    }
  }

  function parseOptionalInt(val: string | number): number | undefined {
    if (val === '' || val === null || val === undefined) return undefined;
    const num = Number(val);
    return Number.isFinite(num) ? Math.round(num) : undefined;
  }

  function validateBeforeSubmit(): string | null {
    const fullName = form.fullName.trim();
    if (fullName.length < 2 || fullName.length > 30) return '请填写 2~30 字的真实姓名或常用称呼';
    if (!form.gender) return '请选择您的性别';
    if (!/^1[3-9]\d{9}$/.test(form.phone.trim())) return '请填写正确的 11 位大陆手机号';

    if (form.idCard.trim()) {
      const check = validateIdCard(form.idCard.trim());
      if (!check.valid) return check.error || '身份证号格式校验未通过';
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
        if (!Array.isArray(val) || val.length === 0) return `请完成必填问题：「${field.label}」`;
      } else if (typeof val !== 'string' || !val.trim()) {
        return `请完成必填问题：「${field.label}」`;
      }
    }

    if (uploadingPhotoCount.value > 0) return '照片仍在上传中，请稍候片刻再提交';
    if (form.clientPassword && (form.clientPassword.length < 6 || form.clientPassword.length > 32)) {
      return '交友圈登录密码须为 6~32 位字符（如暂不需要开通可留空）';
    }
    if (form.clientEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.clientEmail.trim())) {
      return '请填写格式正确的备用邮箱（选填，可留空）';
    }
    if (!form.captchaCode.trim()) return '请输入图形验证码';
    if (!form.privacyAccepted) return '请先勾选同意《个人信息保护与隐私告知》';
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

    const hasSoulData =
      Boolean(form.soulMbti) || form.soulHobbies.length > 0 || Boolean(form.soulLovePace);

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
      clientPassword: form.clientPassword || undefined,
      clientEmail: form.clientEmail.trim() || undefined,
      soulProfile: hasSoulData
        ? {
            mbti: form.soulMbti,
            hobbies: [...form.soulHobbies],
            lovePace: form.soulLovePace,
            lifestyle: [],
            bio: '',
          }
        : undefined,
    };

    submitting.value = true;
    try {
      const res = await apiPost<PublicSubmitResponse>(
        `/api/public/submit/${encodeURIComponent(code)}`,
        payload,
        { skipAuthRedirect: true }
      );
      if (res.clientToken) clientAuth.applySessionToken(res.clientToken);
      receipt.value = res;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      submitError.value =
        err instanceof ApiError ? err.message : '提交失败，请检查网络连接后重试';
      await fetchCaptcha();
    } finally {
      submitting.value = false;
    }
  }

  watch(() => route.params.code, () => {
    void loadForm();
  });

  watch(
    fromGuestCode,
    (code) => {
      if (code && !form.partnerExpectation.trim()) {
        form.partnerExpectation = `对嘉宾 ${code} 很感兴趣，希望专属红娘协助牵线了解。`;
      }
    },
    { immediate: true }
  );

  watch(
    () => route.params.code,
    (next, prev) => {
      if (next && next !== prev) {
        void loadForm();
      }
    }
  );

  onMounted(() => {
    void loadForm();
  });

  return {
    loadingPage,
    loadError,
    formMeta,
    uploadBlocked,
    captchaLoading,
    captchaImgSrc,
    themeColor,
    fromGuestCode,
    partnerExpectationPlaceholder,
    currentYear,
    birthYearOptions,
    form,
    extraValues,
    uploadedPhotos,
    uploadingPhotoCount,
    phoneTouched,
    idCardAutoFilled,
    idCardResult,
    submitting,
    submitError,
    receipt,
    maxPhotos,
    isIntroLong,
    fetchCaptcha,
    loadForm,
    handleSubmit,
  };
}
