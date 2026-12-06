<script setup lang="ts">
import { ref, reactive, computed, watch, onBeforeUnmount } from 'vue';
import {
  X,
  Save,
  Loader2,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Tag,
  Plus,
  Image as ImageIcon,
  Upload,
  Trash2,
  Calendar,
  AlertTriangle,
  Check,
} from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  INCOME_OPTIONS,
  MARITAL_OPTIONS,
  HOUSING_OPTIONS,
  CAR_OPTIONS,
  type SubmissionItem,
  type SubmissionPhotoMeta,
  type ProfileEditPayload,
} from '@/types';
import {
  apiGet,
  apiPut,
  apiPost,
  apiDelete,
  apiFetchBlob,
  ApiError,
} from '@/api/client';
import { validateIdCard, type IdCardValidationResult } from '@/utils/idcard';
import { compressImageFile } from '@/utils/imageCompress';

const props = withDefaults(
  defineProps<{
    open: boolean;
    submission: SubmissionItem | null;
    mode: 'matchmaker' | 'admin';
    maxPhotos?: number;
  }>(),
  {
    maxPhotos: 5,
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saved', updated: SubmissionItem): void;
}>();

const QUICK_TAGS = [
  '有房有车',
  '体制内',
  '本科以上',
  '性格温和',
  '爱旅游',
  '不抽烟',
] as const;

const MAX_GUEST_TAGS = 10;
const MAX_TAG_LENGTH = 16;

const currentYear = new Date().getFullYear();
const maxBirthYear = currentYear - 18;

interface EditFormState {
  fullName: string;
  gender: 'male' | 'female';
  birthYear: string | number;
  birthDate: string;
  phone: string;
  wechat: string;
  idCard: string;
  heightCm: string | number;
  weightKg: string | number;
  education: string;
  occupation: string;
  annualIncome: string;
  maritalStatus: string;
  city: string;
  housingStatus: string;
  carStatus: string;
  partnerExpectation: string;
  nextFollowUpAt: string;
  guestPublicVisible: boolean;
  guestNickname: string;
  guestTags: string[];
}

function toTrimmedStr(val: string | number | null | undefined): string {
  return String(val ?? '').trim();
}

const form = reactive<EditFormState>({
  fullName: '',
  gender: 'female',
  birthYear: '',
  birthDate: '',
  phone: '',
  wechat: '',
  idCard: '',
  heightCm: '',
  weightKg: '',
  education: '',
  occupation: '',
  annualIncome: '',
  maritalStatus: '',
  city: '',
  housingStatus: '',
  carStatus: '',
  partnerExpectation: '',
  nextFollowUpAt: '',
  guestPublicVisible: false,
  guestNickname: '',
  guestTags: [],
});

const customTagInput = ref('');
const tagError = ref('');

const saving = ref(false);
const formError = ref('');

// Photo management
const photos = ref<SubmissionPhotoMeta[]>([]);
const thumbUrls = ref<Record<string, string>>({});
const loadingPhotos = ref(false);
const uploadingPhotos = ref(false);
const deletingPhotoId = ref<string | null>(null);
const confirmDeletePhotoId = ref<string | null>(null);
const photoError = ref('');
const photoNotice = ref('');
const storageBlocked = ref(false);
const photosDirty = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);

const allocatedUrls = new Map<string, string>();
let loadPhotosSeq = 0;

function setThumbUrl(photoId: string, url: string) {
  const prev = allocatedUrls.get(photoId);
  if (prev && prev !== url) {
    URL.revokeObjectURL(prev);
  }
  allocatedUrls.set(photoId, url);
  thumbUrls.value = { ...thumbUrls.value, [photoId]: url };
}

function revokeThumbUrl(photoId: string) {
  const prev = allocatedUrls.get(photoId);
  if (prev) {
    URL.revokeObjectURL(prev);
    allocatedUrls.delete(photoId);
  }
  if (photoId in thumbUrls.value) {
    const next = { ...thumbUrls.value };
    delete next[photoId];
    thumbUrls.value = next;
  }
}

function revokeAllThumbUrls() {
  for (const url of allocatedUrls.values()) {
    URL.revokeObjectURL(url);
  }
  allocatedUrls.clear();
  thumbUrls.value = {};
}

// Real-time ID card validation
const idCardValidation = computed<IdCardValidationResult | null>(() => {
  const trimmed = form.idCard.trim();
  if (!trimmed) return null;
  return validateIdCard(trimmed);
});

watch(idCardValidation, (res) => {
  if (res && res.valid) {
    if (res.birthDate) {
      form.birthDate = res.birthDate;
    }
    if (res.birthYear) {
      form.birthYear = String(res.birthYear);
    }
    if (res.gender) {
      form.gender = res.gender;
    }
  }
});

// Sync birthYear when birthDate changes manually
function handleBirthDateChange() {
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(form.birthDate.trim());
  if (m) {
    const yr = Number(m[1]);
    if (yr >= 1940 && yr <= maxBirthYear) {
      form.birthYear = String(yr);
    }
  }
}

// Live phone validation hint
const phoneError = computed(() => {
  const trimmed = form.phone.trim();
  if (!trimmed) return '';
  if (!/^1[3-9]\d{9}$/.test(trimmed)) {
    return '请输入有效的11位中国大陆手机号';
  }
  return '';
});

function buildSelectOptions(baseOptions: string[], currentValue: string): string[] {
  const val = currentValue.trim();
  if (val && !baseOptions.includes(val)) {
    return [val, ...baseOptions];
  }
  return baseOptions;
}

const educationOptions = computed(() => buildSelectOptions(EDUCATION_OPTIONS, form.education));
const incomeOptions = computed(() => buildSelectOptions(INCOME_OPTIONS, form.annualIncome));
const maritalOptions = computed(() => buildSelectOptions(MARITAL_OPTIONS, form.maritalStatus));
const housingOptions = computed(() => buildSelectOptions(HOUSING_OPTIONS, form.housingStatus));
const carOptions = computed(() => buildSelectOptions(CAR_OPTIONS, form.carStatus));

const remainingPhotoSlots = computed(() =>
  Math.max(0, props.maxPhotos - photos.value.length)
);

async function loadThumbnailsForList(list: SubmissionPhotoMeta[]) {
  const seq = ++loadPhotosSeq;
  revokeAllThumbUrls();
  if (!list.length) return;

  loadingPhotos.value = true;
  try {
    await Promise.all(
      list.map(async (p) => {
        try {
          const { blob } = await apiFetchBlob(
            `/api/media/${encodeURIComponent(p.id)}`,
            { type: 'thumb' }
          );
          if (seq !== loadPhotosSeq) return;
          setThumbUrl(p.id, URL.createObjectURL(blob));
        } catch {
          // ignore individual image failure
        }
      })
    );
  } finally {
    if (seq === loadPhotosSeq) {
      loadingPhotos.value = false;
    }
  }
}

async function hydrateFromSubmission(sub: SubmissionItem) {
  form.fullName = sub.fullName || '';
  form.gender = sub.gender === 'male' ? 'male' : 'female';
  form.birthYear = sub.birthYear != null ? String(sub.birthYear) : '';
  form.birthDate = sub.birthDate || '';
  form.phone = '';
  form.wechat = sub.wechat || '';
  form.idCard = '';
  form.heightCm = sub.heightCm != null ? String(sub.heightCm) : '';
  form.weightKg = sub.weightKg != null ? String(sub.weightKg) : '';
  form.education = sub.education || '';
  form.occupation = sub.occupation || '';
  form.annualIncome = sub.annualIncome || '';
  form.maritalStatus = sub.maritalStatus || '';
  form.city = sub.city || '';
  form.housingStatus = sub.housingStatus || '';
  form.carStatus = sub.carStatus || '';
  form.partnerExpectation = sub.partnerExpectation || '';
  form.nextFollowUpAt = sub.nextFollowUpAt || '';
  form.guestPublicVisible = Boolean(sub.guestPublicVisible);
  form.guestNickname = sub.guestNickname || '';
  form.guestTags = Array.isArray(sub.guestTags) ? [...sub.guestTags] : [];

  customTagInput.value = '';
  tagError.value = '';
  formError.value = '';
  photoError.value = '';
  photoNotice.value = '';
  storageBlocked.value = false;
  confirmDeletePhotoId.value = null;
  photosDirty.value = false;

  if (Array.isArray(sub.photos)) {
    photos.value = [...sub.photos];
    await loadThumbnailsForList(photos.value);
  } else if (sub.photoCount > 0) {
    // Fallback if caller passed a list item without expanded photos
    photos.value = [];
    loadingPhotos.value = true;
    try {
      const detail = await apiGet<SubmissionItem>(
        `/api/${props.mode}/submissions/${sub.id}`
      );
      if (props.open && props.submission?.id === sub.id) {
        photos.value = Array.isArray(detail.photos) ? [...detail.photos] : [];
        await loadThumbnailsForList(photos.value);
      }
    } catch {
      loadingPhotos.value = false;
    }
  } else {
    photos.value = [];
    revokeAllThumbUrls();
  }
}

watch(
  () => [props.open, props.submission?.id] as const,
  ([isOpen]) => {
    if (isOpen && props.submission) {
      void hydrateFromSubmission(props.submission);
    } else if (!isOpen) {
      loadPhotosSeq += 1;
      revokeAllThumbUrls();
      confirmDeletePhotoId.value = null;
    }
  },
  { immediate: true }
);

// Tag management
function toggleQuickTag(tag: string) {
  tagError.value = '';
  const idx = form.guestTags.indexOf(tag);
  if (idx >= 0) {
    form.guestTags.splice(idx, 1);
    return;
  }
  if (form.guestTags.length >= MAX_GUEST_TAGS) {
    tagError.value = `最多添加 ${MAX_GUEST_TAGS} 个个性标签`;
    return;
  }
  form.guestTags.push(tag);
}

function addCustomTag() {
  tagError.value = '';
  const cleaned = customTagInput.value.trim();
  if (!cleaned) return;
  if (cleaned.length > MAX_TAG_LENGTH) {
    tagError.value = `单个标签最多 ${MAX_TAG_LENGTH} 个字`;
    return;
  }
  if (form.guestTags.includes(cleaned)) {
    tagError.value = '该标签已存在';
    return;
  }
  if (form.guestTags.length >= MAX_GUEST_TAGS) {
    tagError.value = `最多添加 ${MAX_GUEST_TAGS} 个个性标签`;
    return;
  }
  form.guestTags.push(cleaned);
  customTagInput.value = '';
}

function removeTag(idx: number) {
  tagError.value = '';
  form.guestTags.splice(idx, 1);
}

function fillSuggestedNickname() {
  const birthYearStr = toTrimmedStr(form.birthYear);
  const yearShort = birthYearStr ? `${birthYearStr.slice(-2)}年` : '';
  const surname = form.fullName.trim().slice(0, 1);
  const title = surname
    ? form.gender === 'male'
      ? `${surname}先生`
      : `${surname}女士`
    : form.gender === 'male'
      ? '男嘉宾'
      : '女嘉宾';
  form.guestNickname = yearShort ? `${yearShort}·${title}` : title;
}

// Photo upload & delete
function triggerPhotoPicker() {
  if (uploadingPhotos.value || remainingPhotoSlots.value <= 0 || storageBlocked.value) return;
  fileInputRef.value?.click();
}

async function handlePhotoSelected(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = input.files ? Array.from(input.files) : [];
  input.value = '';
  if (!files.length || !props.submission) return;

  photoError.value = '';
  photoNotice.value = '';

  const slots = remainingPhotoSlots.value;
  if (slots <= 0) {
    photoError.value = `最多上传 ${props.maxPhotos} 张生活照`;
    return;
  }

  const queue = files.slice(0, slots);
  if (files.length > slots) {
    photoNotice.value = `最多还可上传 ${slots} 张，已自动选取前 ${slots} 张`;
  }

  uploadingPhotos.value = true;
  let uploadedCount = 0;

  try {
    for (const rawFile of queue) {
      if (!rawFile.type.startsWith('image/')) {
        photoError.value = `「${rawFile.name}」不是有效的图片格式`;
        continue;
      }

      const compressed = await compressImageFile(rawFile);
      const fd = new FormData();
      fd.append('file', compressed);

      try {
        const res = await apiPost<{ ok: true; photo: SubmissionPhotoMeta }>(
          `/api/${props.mode}/submissions/${props.submission.id}/photos`,
          fd
        );
        if (res.photo) {
          photos.value = [...photos.value, res.photo];
          photosDirty.value = true;
          uploadedCount += 1;

          // Load authenticated WebP thumbnail from server; fallback to compressed preview
          try {
            const { blob } = await apiFetchBlob(
              `/api/media/${encodeURIComponent(res.photo.id)}`,
              { type: 'thumb' }
            );
            setThumbUrl(res.photo.id, URL.createObjectURL(blob));
          } catch {
            setThumbUrl(res.photo.id, URL.createObjectURL(compressed));
          }
        }
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 507 || err.code === 'STORAGE_FULL_BLOCKED') {
            storageBlocked.value = true;
            photoError.value =
              err.message ||
              '服务器磁盘空间已达熔断上限，已暂停上传新照片，请联系管理员清理存储空间。';
            break;
          }
          photoError.value = err.message;
        } else {
          photoError.value = '上传图片失败，请检查网络后重试';
        }
        break;
      }
    }

    if (uploadedCount > 0 && !photoError.value) {
      photoNotice.value = `已成功补传 ${uploadedCount} 张生活照`;
    }
  } finally {
    uploadingPhotos.value = false;
  }
}

async function handleDeletePhoto(photoId: string) {
  if (!props.submission || deletingPhotoId.value) return;
  deletingPhotoId.value = photoId;
  photoError.value = '';
  photoNotice.value = '';

  try {
    await apiDelete<{ ok: true }>(
      `/api/${props.mode}/submissions/${props.submission.id}/photos/${encodeURIComponent(photoId)}`
    );
    photos.value = photos.value.filter((p) => p.id !== photoId);
    revokeThumbUrl(photoId);
    confirmDeletePhotoId.value = null;
    photosDirty.value = true;
    photoNotice.value = '已删除该生活照';
  } catch (err) {
    photoError.value =
      err instanceof ApiError ? err.message : '删除照片失败，请稍后重试';
  } finally {
    deletingPhotoId.value = null;
  }
}

function validateBeforeSave(): string | null {
  const name = form.fullName.trim();
  if (name.length < 2 || name.length > 30) {
    return '客户姓名长度应为 2~30 个字';
  }

  if (form.phone.trim() && !/^1[3-9]\d{9}$/.test(form.phone.trim())) {
    return '新手机号格式不正确，请输入 11 位中国大陆手机号（或留空保持原值）';
  }

  if (form.idCard.trim()) {
    const res = validateIdCard(form.idCard);
    if (!res.valid) {
      return res.error || '身份证号未通过国标校验';
    }
  }

  const birthYearStr = toTrimmedStr(form.birthYear);
  if (birthYearStr) {
    const yr = Number(birthYearStr);
    if (!Number.isInteger(yr) || yr < 1940 || yr > maxBirthYear) {
      return `出生年份应在 1940 ~ ${maxBirthYear} 之间`;
    }
  }

  if (form.birthDate.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(form.birthDate.trim())) {
    return '出生日期格式应为 YYYY-MM-DD';
  }

  const heightStr = toTrimmedStr(form.heightCm);
  if (heightStr) {
    const h = Number(heightStr);
    if (!Number.isFinite(h) || h < 120 || h > 230) {
      return '身高应在 120 ~ 230 cm 之间';
    }
  }

  const weightStr = toTrimmedStr(form.weightKg);
  if (weightStr) {
    const w = Number(weightStr);
    if (!Number.isFinite(w) || w < 30 || w > 200) {
      return '体重应在 30 ~ 200 kg 之间';
    }
  }

  if (form.nextFollowUpAt.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(form.nextFollowUpAt.trim())) {
    return '下次跟进提醒日期格式不正确';
  }

  if (form.guestTags.length > MAX_GUEST_TAGS) {
    return `个性标签最多 ${MAX_GUEST_TAGS} 个`;
  }

  return null;
}

async function handleSave() {
  if (!props.submission || saving.value) return;
  formError.value = '';

  const errMsg = validateBeforeSave();
  if (errMsg) {
    formError.value = errMsg;
    return;
  }

  const birthYearStr = toTrimmedStr(form.birthYear);
  const heightStr = toTrimmedStr(form.heightCm);
  const weightStr = toTrimmedStr(form.weightKg);

  const payload: ProfileEditPayload = {
    fullName: form.fullName.trim(),
    gender: form.gender,
    birthYear: birthYearStr ? Number(birthYearStr) : null,
    birthDate: form.birthDate.trim(),
    wechat: form.wechat.trim(),
    heightCm: heightStr ? Math.round(Number(heightStr)) : null,
    weightKg: weightStr ? Math.round(Number(weightStr)) : null,
    education: form.education.trim(),
    occupation: form.occupation.trim(),
    annualIncome: form.annualIncome.trim(),
    maritalStatus: form.maritalStatus.trim(),
    city: form.city.trim(),
    housingStatus: form.housingStatus.trim(),
    carStatus: form.carStatus.trim(),
    partnerExpectation: form.partnerExpectation.trim(),
    guestPublicVisible: form.guestPublicVisible,
    guestNickname: form.guestNickname.trim(),
    guestTags: [...form.guestTags],
    nextFollowUpAt: form.nextFollowUpAt.trim(),
  };

  if (form.phone.trim()) {
    payload.phone = form.phone.trim();
  }
  if (form.idCard.trim()) {
    payload.idCard = form.idCard.trim().toUpperCase();
  }

  saving.value = true;
  try {
    const res = await apiPut<{ ok: true; item: SubmissionItem }>(
      `/api/${props.mode}/submissions/${props.submission.id}/profile`,
      payload
    );

    const updated: SubmissionItem = {
      ...res.item,
      photos: res.item.photos ?? [...photos.value],
      photoCount: res.item.photoCount ?? photos.value.length,
    };

    photosDirty.value = false;
    emit('saved', updated);
    emit('close');
  } catch (err) {
    formError.value =
      err instanceof ApiError ? err.message : '保存客户资料失败，请稍后重试';
  } finally {
    saving.value = false;
  }
}

function handleClose() {
  if (saving.value || uploadingPhotos.value) return;
  if (photosDirty.value && props.submission) {
    // Sync photo changes back to parent even if user only uploaded/deleted photos and closed modal
    const synced: SubmissionItem = {
      ...props.submission,
      photos: [...photos.value],
      photoCount: photos.value.length,
    };
    photosDirty.value = false;
    emit('saved', synced);
  }
  emit('close');
}

onBeforeUnmount(() => {
  loadPhotosSeq += 1;
  revokeAllThumbUrls();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && submission"
      class="fixed inset-0 z-[60] bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      @click.self="handleClose"
    >
      <div
        class="bg-[#faf8f7] w-full sm:max-w-3xl max-h-[94vh] sm:max-h-[90vh] rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200/70"
      >
        <!-- Modal Header -->
        <div class="bg-white px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div class="min-w-0">
            <h3 class="font-bold text-slate-900 text-base truncate">
              补录 / 编辑客户资料 · {{ submission.fullName }}
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">
              档案 #{{ submission.id }} · 保存后自动写入操作审计日志
            </p>
          </div>
          <button
            type="button"
            :disabled="saving || uploadingPhotos"
            class="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 transition"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Scrollable Modal Body -->
        <form
          id="profile-edit-form"
          class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5"
          @submit.prevent="handleSave"
        >
          <!-- Error Banner -->
          <div
            v-if="formError"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <span>{{ formError }}</span>
          </div>

          <!-- Section 1: 基础资料补录 -->
          <section class="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 space-y-4">
            <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h4 class="text-sm font-bold text-slate-900">基础资料补录</h4>
              <span class="text-[11px] text-slate-400">带 * 为必填项</span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <!-- Full Name -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">
                  姓名 <span class="text-rose-500">*</span>
                </label>
                <input
                  v-model="form.fullName"
                  type="text"
                  required
                  minlength="2"
                  maxlength="30"
                  placeholder="请输入真实姓名"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <!-- Gender -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">
                  性别 <span class="text-rose-500">*</span>
                </label>
                <div class="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    class="py-2.5 rounded-xl border text-sm font-medium transition min-h-[42px]"
                    :class="
                      form.gender === 'male'
                        ? 'bg-sky-50 border-sky-400 text-sky-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    "
                    @click="form.gender = 'male'"
                  >
                    男
                  </button>
                  <button
                    type="button"
                    class="py-2.5 rounded-xl border text-sm font-medium transition min-h-[42px]"
                    :class="
                      form.gender === 'female'
                        ? 'bg-rose-50 border-rose-400 text-rose-700'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    "
                    @click="form.gender = 'female'"
                  >
                    女
                  </button>
                </div>
              </div>

              <!-- Birth Year -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">出生年份</label>
                <input
                  v-model="form.birthYear"
                  type="number"
                  min="1940"
                  :max="maxBirthYear"
                  placeholder="如：1995"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <!-- Birth Date -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">出生日期</label>
                <input
                  v-model="form.birthDate"
                  type="date"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                  @change="handleBirthDateChange"
                />
              </div>

              <!-- Phone -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">
                  手机号
                  <span class="text-[11px] font-normal text-slate-400 ml-1">
                    (原：{{ submission.phoneMasked }})
                  </span>
                </label>
                <input
                  v-model="form.phone"
                  type="tel"
                  maxlength="11"
                  placeholder="留空保持原手机号不变"
                  class="w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-mono focus:ring-2 min-h-[42px]"
                  :class="
                    phoneError
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
                      : 'border-slate-200 focus:border-rose-400 focus:ring-rose-100'
                  "
                />
                <p v-if="phoneError" class="text-[11px] text-rose-600 mt-1">{{ phoneError }}</p>
                <p v-else class="text-[11px] text-slate-400 mt-1">
                  留空保持原手机号不变；输入11位新号将覆盖
                </p>
              </div>

              <!-- WeChat -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">微信号</label>
                <input
                  v-model="form.wechat"
                  type="text"
                  maxlength="64"
                  placeholder="请输入客户微信号"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <!-- ID Card -->
              <div class="sm:col-span-2">
                <label class="block text-xs font-medium text-slate-600 mb-1">
                  身份证号
                  <span class="text-[11px] font-normal text-slate-400 ml-1">
                    ({{ submission.idCardMasked ? `原：${submission.idCardMasked}` : '当前未填写' }})
                  </span>
                </label>
                <input
                  v-model="form.idCard"
                  type="text"
                  maxlength="18"
                  placeholder="留空保持原值；输入18位新身份证号自动校验并回填出生年份与性别"
                  class="w-full rounded-xl border bg-white px-3 py-2.5 text-sm font-mono uppercase focus:ring-2 min-h-[42px]"
                  :class="
                    idCardValidation
                      ? idCardValidation.valid
                        ? 'border-emerald-400 focus:border-emerald-500 focus:ring-emerald-100'
                        : 'border-rose-400 focus:border-rose-500 focus:ring-rose-100'
                      : 'border-slate-200 focus:border-rose-400 focus:ring-rose-100'
                  "
                />
                <div v-if="idCardValidation" class="mt-1.5">
                  <p
                    v-if="idCardValidation.valid"
                    class="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1"
                  >
                    <ShieldCheck class="w-3.5 h-3.5 shrink-0" />
                    国标校验通过 · {{ idCardValidation.region }} · {{ idCardValidation.birthDate }} ·
                    {{ idCardValidation.gender === 'male' ? '男' : '女' }}（{{ idCardValidation.age }}岁，已自动回填）
                  </p>
                  <p v-else class="text-[11px] text-rose-600 flex items-center gap-1">
                    <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                    {{ idCardValidation.error }}
                  </p>
                </div>
                <p v-else class="text-[11px] text-slate-400 mt-1">
                  留空保持原值；输入新18位号自动执行国标校验并回填年份性别
                </p>
              </div>

              <!-- Height & Weight -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">身高 (cm)</label>
                <input
                  v-model="form.heightCm"
                  type="number"
                  min="120"
                  max="230"
                  placeholder="120 ~ 230"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">体重 (kg)</label>
                <input
                  v-model="form.weightKg"
                  type="number"
                  min="30"
                  max="200"
                  placeholder="30 ~ 200"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <!-- Education -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">学历</label>
                <select
                  v-model="form.education"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                >
                  <option value="">请选择学历</option>
                  <option v-for="opt in educationOptions" :key="opt" :value="opt">
                    {{ opt }}
                  </option>
                </select>
              </div>

              <!-- Occupation -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">职业</label>
                <input
                  v-model="form.occupation"
                  type="text"
                  maxlength="60"
                  placeholder="如：互联网产品经理 / 公务员 / 教师"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <!-- Annual Income -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">年收入</label>
                <select
                  v-model="form.annualIncome"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                >
                  <option value="">请选择年收入区间</option>
                  <option v-for="opt in incomeOptions" :key="opt" :value="opt">
                    {{ opt }}
                  </option>
                </select>
              </div>

              <!-- Marital Status -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">婚姻状况</label>
                <select
                  v-model="form.maritalStatus"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                >
                  <option value="">请选择婚姻状况</option>
                  <option v-for="opt in maritalOptions" :key="opt" :value="opt">
                    {{ opt }}
                  </option>
                </select>
              </div>

              <!-- City -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">现居城市</label>
                <input
                  v-model="form.city"
                  type="text"
                  maxlength="40"
                  placeholder="如：杭州 / 上海 / 成都"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                />
              </div>

              <!-- Next Follow-up Reminder Date -->
              <div>
                <label class="flex items-center gap-1 text-xs font-medium text-slate-600 mb-1">
                  <Calendar class="w-3.5 h-3.5 text-amber-500" />
                  下次跟进提醒日期
                </label>
                <div class="flex items-center gap-1.5">
                  <input
                    v-model="form.nextFollowUpAt"
                    type="date"
                    class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                  />
                  <button
                    v-if="form.nextFollowUpAt"
                    type="button"
                    class="p-2.5 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition"
                    title="清空提醒日期"
                    @click="form.nextFollowUpAt = ''"
                  >
                    <X class="w-4 h-4" />
                  </button>
                </div>
              </div>

              <!-- Housing Status -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">房产状况</label>
                <select
                  v-model="form.housingStatus"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                >
                  <option value="">请选择房产状况</option>
                  <option v-for="opt in housingOptions" :key="opt" :value="opt">
                    {{ opt }}
                  </option>
                </select>
              </div>

              <!-- Car Status -->
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">购车状况</label>
                <select
                  v-model="form.carStatus"
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 min-h-[42px]"
                >
                  <option value="">请选择购车状况</option>
                  <option v-for="opt in carOptions" :key="opt" :value="opt">
                    {{ opt }}
                  </option>
                </select>
              </div>

              <!-- Partner Expectation -->
              <div class="sm:col-span-2">
                <label class="block text-xs font-medium text-slate-600 mb-1">择偶期望</label>
                <textarea
                  v-model="form.partnerExpectation"
                  rows="3"
                  maxlength="1000"
                  placeholder="补充记录客户对另一半的年龄、身高、城市、性格、家庭观等期望..."
                  class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-rose-400 focus:ring-2 focus:ring-rose-100 resize-none"
                />
              </div>
            </div>
          </section>

          <!-- Section 2: 未来嘉宾展示底座（预留交友小程序字段） -->
          <section class="bg-white rounded-2xl border border-violet-100 p-4 sm:p-5 space-y-4">
            <div class="flex items-center gap-2 border-b border-slate-100 pb-2.5">
              <Sparkles class="w-4 h-4 text-violet-500" />
              <h4 class="text-sm font-bold text-slate-900">未来嘉宾展示底座</h4>
              <span class="rounded-full bg-violet-50 text-violet-700 text-[11px] font-medium px-2 py-0.5">
                预留交友小程序字段
              </span>
            </div>

            <!-- Visibility Switch -->
            <div class="rounded-xl bg-violet-50/60 border border-violet-100 p-3.5 flex items-start justify-between gap-4">
              <div class="space-y-1">
                <p class="text-xs sm:text-sm font-semibold text-slate-900">
                  允许未来在嘉宾交友小程序脱敏展示
                </p>
                <p class="text-[11px] text-slate-500 leading-relaxed">
                  开启后仅用于未来嘉宾端脱敏展示，不会暴露真实手机号与身份证
                </p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="form.guestPublicVisible"
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-violet-400 focus:ring-offset-1 mt-0.5"
                :class="form.guestPublicVisible ? 'bg-violet-600' : 'bg-slate-300'"
                @click="form.guestPublicVisible = !form.guestPublicVisible"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ease-in-out"
                  :class="form.guestPublicVisible ? 'translate-x-5' : 'translate-x-0'"
                />
              </button>
            </div>

            <!-- Guest Nickname -->
            <div>
              <div class="flex items-center justify-between mb-1">
                <label class="text-xs font-medium text-slate-600">脱敏展示昵称</label>
                <button
                  type="button"
                  class="text-[11px] text-violet-600 hover:text-violet-700 font-medium"
                  @click="fillSuggestedNickname"
                >
                  自动生成建议昵称
                </button>
              </div>
              <input
                v-model="form.guestNickname"
                type="text"
                maxlength="32"
                placeholder="如：95年·小张"
                class="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-violet-400 focus:ring-2 focus:ring-violet-100 min-h-[42px]"
              />
            </div>

            <!-- Guest Tags Editor -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between">
                <label class="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                  <Tag class="w-3.5 h-3.5 text-violet-500" />
                  个性标签
                </label>
                <span class="text-[11px] text-slate-400">
                  {{ form.guestTags.length }} / {{ MAX_GUEST_TAGS }}（单标签 ≤ {{ MAX_TAG_LENGTH }} 字）
                </span>
              </div>

              <!-- Quick Preset Tags -->
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="qt in QUICK_TAGS"
                  :key="qt"
                  type="button"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border transition"
                  :class="
                    form.guestTags.includes(qt)
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-violet-300 hover:text-violet-700'
                  "
                  @click="toggleQuickTag(qt)"
                >
                  <Check v-if="form.guestTags.includes(qt)" class="w-3 h-3" />
                  <Plus v-else class="w-3 h-3" />
                  {{ qt }}
                </button>
              </div>

              <!-- Custom Tag Input -->
              <div class="flex items-center gap-2">
                <input
                  v-model="customTagInput"
                  type="text"
                  :maxlength="MAX_TAG_LENGTH"
                  :disabled="form.guestTags.length >= MAX_GUEST_TAGS"
                  placeholder="输入自定义标签后按回车添加（如：喜欢健身、江浙沪独生女）"
                  class="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm focus:border-violet-400 focus:ring-2 focus:ring-violet-100 disabled:bg-slate-50 min-h-[40px]"
                  @keydown.enter.prevent="addCustomTag"
                />
                <button
                  type="button"
                  :disabled="!customTagInput.trim() || form.guestTags.length >= MAX_GUEST_TAGS"
                  class="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 disabled:opacity-40 text-violet-700 text-xs font-medium transition min-h-[40px] shrink-0"
                  @click="addCustomTag"
                >
                  <Plus class="w-3.5 h-3.5" /> 添加
                </button>
              </div>

              <p v-if="tagError" class="text-[11px] text-rose-600">{{ tagError }}</p>

              <!-- Selected Tags -->
              <div v-if="form.guestTags.length" class="flex flex-wrap gap-1.5 pt-1">
                <span
                  v-for="(tag, idx) in form.guestTags"
                  :key="tag"
                  class="inline-flex items-center gap-1 rounded-full bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200 pl-2.5 pr-1.5 py-1 text-xs font-medium"
                >
                  {{ tag }}
                  <button
                    type="button"
                    class="w-4 h-4 rounded-full hover:bg-violet-200/70 inline-flex items-center justify-center text-violet-600 transition"
                    :aria-label="`移除标签 ${tag}`"
                    @click="removeTag(idx)"
                  >
                    <X class="w-3 h-3" />
                  </button>
                </span>
              </div>
              <p v-else class="text-[11px] text-slate-400">
                暂未设置个性标签，可点击上方快捷标签或输入自定义标签。
              </p>
            </div>
          </section>

          <!-- Section 3: 客户生活照补传与管理 -->
          <section class="bg-white rounded-2xl border border-slate-100 p-4 sm:p-5 space-y-3.5">
            <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <div class="flex items-center gap-2">
                <ImageIcon class="w-4 h-4 text-rose-500" />
                <h4 class="text-sm font-bold text-slate-900">客户生活照补传与管理</h4>
              </div>
              <span class="inline-flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <Loader2 v-if="loadingPhotos" class="w-3.5 h-3.5 animate-spin text-rose-500" />
                已上传 {{ photos.length }} / {{ maxPhotos }} 张
              </span>
            </div>

            <!-- Storage Full Blocked Warning -->
            <div
              v-if="storageBlocked"
              class="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2"
            >
              <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{{ photoError }}</span>
            </div>
            <div
              v-else-if="photoError"
              class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700 flex items-start gap-2"
            >
              <AlertCircle class="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{{ photoError }}</span>
            </div>
            <div
              v-else-if="photoNotice"
              class="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs text-emerald-700 flex items-center gap-1.5"
            >
              <Check class="w-3.5 h-3.5 shrink-0" />
              <span>{{ photoNotice }}</span>
            </div>

            <div class="grid grid-cols-3 sm:grid-cols-5 gap-3">
              <!-- Existing Photo Tiles -->
              <div
                v-for="photo in photos"
                :key="photo.id"
                class="relative aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200 group"
              >
                <img
                  v-if="thumbUrls[photo.id]"
                  :src="thumbUrls[photo.id]"
                  alt="客户生活照"
                  class="w-full h-full object-cover"
                />
                <div v-else class="w-full h-full flex items-center justify-center text-slate-400">
                  <Loader2 class="w-5 h-5 animate-spin" />
                </div>

                <!-- Confirm Delete Overlay -->
                <div
                  v-if="confirmDeletePhotoId === photo.id"
                  class="absolute inset-0 bg-slate-900/75 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1.5 p-2 text-center"
                >
                  <span class="text-[11px] font-medium text-white">确认删除？</span>
                  <div class="flex items-center gap-1.5">
                    <button
                      type="button"
                      :disabled="deletingPhotoId === photo.id"
                      class="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-medium"
                      @click="handleDeletePhoto(photo.id)"
                    >
                      <Loader2 v-if="deletingPhotoId === photo.id" class="w-3 h-3 animate-spin" />
                      <template v-else>删除</template>
                    </button>
                    <button
                      type="button"
                      :disabled="deletingPhotoId === photo.id"
                      class="px-2 py-1 rounded-md bg-white/20 hover:bg-white/30 text-white text-[11px]"
                      @click="confirmDeletePhotoId = null"
                    >
                      取消
                    </button>
                  </div>
                </div>

                <!-- Delete Trigger Button -->
                <button
                  v-else
                  type="button"
                  :disabled="Boolean(deletingPhotoId)"
                  class="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-slate-900/65 hover:bg-rose-600 text-white flex items-center justify-center transition shadow-xs"
                  title="删除此照片"
                  @click="confirmDeletePhotoId = photo.id"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>

              <!-- Upload Tile -->
              <button
                v-if="remainingPhotoSlots > 0"
                type="button"
                :disabled="uploadingPhotos || storageBlocked"
                class="aspect-square rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-1.5 p-2 text-center transition"
                :class="
                  storageBlocked
                    ? 'border-amber-200 bg-amber-50/40 text-amber-500 cursor-not-allowed'
                    : 'border-slate-200 hover:border-rose-400 hover:bg-rose-50/40 text-slate-500 hover:text-rose-600 cursor-pointer'
                "
                @click="triggerPhotoPicker"
              >
                <Loader2 v-if="uploadingPhotos" class="w-5 h-5 animate-spin text-rose-500" />
                <Upload v-else class="w-5 h-5" />
                <span class="text-[11px] font-medium leading-tight">
                  {{ uploadingPhotos ? '压缩上传中...' : storageBlocked ? '已暂停上传' : '补传照片' }}
                </span>
              </button>
            </div>

            <input
              ref="fileInputRef"
              type="file"
              accept="image/*"
              multiple
              class="hidden"
              @change="handlePhotoSelected"
            />

            <p class="text-[11px] text-slate-400">
              图片将先在浏览器自动压缩再安全加密上传，最多保留 {{ maxPhotos }} 张；照片增删立即生效。
            </p>
          </section>
        </form>

        <!-- Modal Footer -->
        <div class="bg-white px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0 safe-bottom">
          <span class="text-xs text-slate-400 hidden sm:inline">
            敏感字段留空不覆盖原值，保存后立即同步
          </span>
          <div class="flex items-center gap-2.5 ml-auto w-full sm:w-auto">
            <button
              type="button"
              :disabled="saving || uploadingPhotos"
              class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 text-sm font-medium transition min-h-[44px]"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              form="profile-edit-form"
              :disabled="saving || uploadingPhotos"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-medium shadow-2xs transition min-h-[44px]"
            >
              <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
              <Save v-else class="w-4 h-4" />
              {{ saving ? '保存中...' : '保存客户资料' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
