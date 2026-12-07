<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue';
import {
  X,
  UserPlus,
  Crown,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  INCOME_OPTIONS,
  MARITAL_OPTIONS,
  HOUSING_OPTIONS,
  CAR_OPTIONS,
  type MatchmakerAdminItem,
  type MemberTier,
  type SubmissionItem,
  type VipConfigResponse,
} from '@/types';
import { apiGet, apiPost, ApiError } from '@/api/client';
import { validateIdCard } from '@/utils/idcard';
import {
  PAID_TIER_OPTIONS,
  DURATION_PRESET_DAYS,
  getTierPresetDefaults,
  type VipPresetsMap,
} from '@/features/membership/membershipHelpers';

export interface QuickCreateSavedEvent {
  submission: SubmissionItem;
  isCollision: boolean;
  collisionMessage: string;
}

interface QuickCreateApiResponse {
  ok: true;
  isCollision: boolean;
  collisionMessage: string;
  submission: SubmissionItem;
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    mode: 'matchmaker' | 'admin';
    matchmakers?: MatchmakerAdminItem[];
  }>(),
  {
    matchmakers: () => [],
  }
);

const emit = defineEmits<{
  close: [];
  created: [payload: QuickCreateSavedEvent];
}>();

const submitting = ref(false);
const errorMsg = ref('');
const showExtended = ref(false);
const enableVip = ref(false);
const vipPresets = ref<VipPresetsMap | null>(null);

const form = reactive({
  fullName: '',
  gender: 'female' as 'male' | 'female',
  phone: '',
  ownerMatchmakerId: '',
  wechat: '',
  idCard: '',
  birthYear: '',
  city: '',
  heightCm: '',
  education: '',
  occupation: '',
  annualIncome: '',
  maritalStatus: '',
  housingStatus: '',
  carStatus: '',
  partnerExpectation: '',
  matchmakerNote: '',
  clientPassword: '',
  initialMemberTier: 'vip_quarter' as Exclude<MemberTier, 'free'>,
  initialMemberDays: 90,
  initialMemberQuota: 3,
  initialMemberMeetup: 1,
  initialMemberAmountYuan: '',
  initialMemberNote: '',
});

const idCardCheck = computed(() => {
  const raw = form.idCard.trim();
  if (!raw) return null;
  return validateIdCard(raw);
});

const activeMatchmakers = computed(() =>
  props.matchmakers.filter((m) => m.isActive)
);

function applyVipTierDefaults(tier: Exclude<MemberTier, 'free'>) {
  const preset = getTierPresetDefaults(tier, vipPresets.value);
  form.initialMemberDays = preset.days;
  form.initialMemberQuota = preset.quotaTotal;
  form.initialMemberMeetup = preset.meetupTotal;
}

async function fetchVipConfig() {
  try {
    const res = await apiGet<VipConfigResponse>(`/api/${props.mode}/vip-config`);
    if (res?.presets) {
      vipPresets.value = res.presets;
      applyVipTierDefaults(form.initialMemberTier);
    }
  } catch {
    // non-fatal fallback to built-in defaults
  }
}

function resetForm() {
  form.fullName = '';
  form.gender = 'female';
  form.phone = '';
  form.ownerMatchmakerId = '';
  form.wechat = '';
  form.idCard = '';
  form.birthYear = '';
  form.city = '';
  form.heightCm = '';
  form.education = '';
  form.occupation = '';
  form.annualIncome = '';
  form.maritalStatus = '';
  form.housingStatus = '';
  form.carStatus = '';
  form.partnerExpectation = '';
  form.matchmakerNote = '';
  form.clientPassword = '';
  form.initialMemberTier = 'vip_quarter';
  applyVipTierDefaults('vip_quarter');
  form.initialMemberAmountYuan = '';
  form.initialMemberNote = '';
  showExtended.value = false;
  enableVip.value = false;
  errorMsg.value = '';
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      resetForm();
      void fetchVipConfig();
    }
  }
);

watch(
  () => form.idCard,
  (val) => {
    const trimmed = val.trim();
    if (trimmed.length !== 18) return;
    const res = validateIdCard(trimmed);
    if (!res.valid) return;
    if (res.birthYear) form.birthYear = String(res.birthYear);
    if (res.gender) form.gender = res.gender;
  }
);

function handleToggleVip() {
  enableVip.value = !enableVip.value;
  if (enableVip.value) applyVipTierDefaults(form.initialMemberTier);
}

function handleSelectVipTier(tier: Exclude<MemberTier, 'free'>) {
  form.initialMemberTier = tier;
  applyVipTierDefaults(tier);
}

async function handleSubmit() {
  if (submitting.value) return;
  errorMsg.value = '';

  const fullName = form.fullName.trim();
  if (!fullName) {
    errorMsg.value = '请填写嘉宾真实姓名';
    return;
  }
  const phone = form.phone.replace(/\s+/g, '');
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    errorMsg.value = '请输入正确的 11 位中国大陆手机号';
    return;
  }
  if (form.idCard.trim() && idCardCheck.value && !idCardCheck.value.valid) {
    errorMsg.value = idCardCheck.value.error || '身份证号校验未通过';
    return;
  }
  if (form.clientPassword && form.clientPassword.length < 6) {
    errorMsg.value = '初始登录密码至少需要 6 位字符';
    return;
  }

  const payload: Record<string, unknown> = {
    fullName,
    gender: form.gender,
    phone,
  };

  if (props.mode === 'admin' && form.ownerMatchmakerId) {
    payload.ownerMatchmakerId = Number(form.ownerMatchmakerId);
  }
  if (form.wechat.trim()) payload.wechat = form.wechat.trim();
  if (form.idCard.trim()) payload.idCard = form.idCard.trim().toUpperCase();
  if (form.birthYear.trim()) payload.birthYear = Number(form.birthYear.trim());
  if (form.city.trim()) payload.city = form.city.trim();
  if (form.heightCm.trim()) payload.heightCm = Number(form.heightCm.trim());
  if (form.education) payload.education = form.education;
  if (form.occupation.trim()) payload.occupation = form.occupation.trim();
  if (form.annualIncome) payload.annualIncome = form.annualIncome;
  if (form.maritalStatus) payload.maritalStatus = form.maritalStatus;
  if (form.housingStatus) payload.housingStatus = form.housingStatus;
  if (form.carStatus) payload.carStatus = form.carStatus;
  if (form.partnerExpectation.trim()) payload.partnerExpectation = form.partnerExpectation.trim();
  if (form.matchmakerNote.trim()) payload.matchmakerNote = form.matchmakerNote.trim();
  if (form.clientPassword) payload.clientPassword = form.clientPassword;

  if (enableVip.value) {
    payload.initialMemberTier = form.initialMemberTier;
    payload.initialMemberDays = Math.max(1, Math.floor(Number(form.initialMemberDays) || 90));
    payload.initialMemberQuota = Math.max(0, Math.floor(Number(form.initialMemberQuota) || 0));
    payload.initialMemberMeetup = Math.max(0, Math.floor(Number(form.initialMemberMeetup) || 0));
    const amt = form.initialMemberAmountYuan.trim();
    if (amt !== '' && Number.isFinite(Number(amt)) && Number(amt) >= 0) {
      payload.initialMemberAmountYuan = Math.round(Number(amt) * 100) / 100;
    }
    if (form.initialMemberNote.trim()) {
      payload.initialMemberNote = form.initialMemberNote.trim();
    }
  }

  submitting.value = true;
  try {
    const res = await apiPost<QuickCreateApiResponse>(
      `/api/${props.mode}/submissions/quick-create`,
      payload
    );
    emit('created', {
      submission: res.submission,
      isCollision: Boolean(res.isCollision),
      collisionMessage: res.collisionMessage || '',
    });
    emit('close');
  } catch (err) {
    errorMsg.value = err instanceof ApiError ? err.message : '快速录客失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="emit('close')"
    >
      <div
        class="bg-[#faf8f7] w-full sm:max-w-2xl max-h-[92dvh] rounded-t-2xl sm:rounded-2xl shadow-2xl border border-rose-200/70 flex flex-col overflow-hidden"
      >
        <!-- Sticky Header -->
        <div
          class="px-4 sm:px-5 py-3.5 sm:py-4 bg-gradient-to-r from-[#881337] via-[#9f1239] to-[#c41010] text-white flex items-center justify-between gap-3 shrink-0"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-9 h-9 rounded-xl bg-amber-300/20 border border-amber-300/40 flex items-center justify-center shrink-0">
              <UserPlus class="w-5 h-5 text-amber-200" />
            </div>
            <div class="min-w-0">
              <h3 class="text-sm sm:text-base font-bold tracking-tight truncate">快速录客建档（免验证码极速录入）</h3>
              <p class="text-[11px] sm:text-xs text-rose-100/85 truncate mt-0.5">
                适用门店来访与微信咨询，自动生成 FC 编号与撞单保护，可顺手开通 VIP
              </p>
            </div>
          </div>
          <button
            type="button"
            class="p-2 rounded-xl text-rose-100 hover:bg-white/10 transition shrink-0 min-w-[40px] min-h-[40px] flex items-center justify-center"
            aria-label="关闭快速录客弹窗"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Scrollable Form Body -->
        <form
          id="quick-create-submission-form"
          class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
          @submit.prevent="handleSubmit"
        >
          <div
            v-if="errorMsg"
            class="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700 flex items-center gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0" />
            <span>{{ errorMsg }}</span>
          </div>

          <!-- Core Required Row -->
          <div class="bg-white rounded-2xl border border-rose-100 p-4 space-y-3">
            <div class="flex items-center justify-between">
              <h4 class="text-xs font-bold text-rose-800 uppercase tracking-wide">必填核心信息</h4>
              <span class="text-[11px] text-slate-400">填完即可直接提交建档</span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div class="sm:col-span-4">
                <label class="block text-xs font-semibold text-slate-700 mb-1">
                  真实姓名 <span class="text-rose-600">*</span>
                </label>
                <input
                  v-model="form.fullName"
                  type="text"
                  required
                  maxlength="50"
                  placeholder="如：林晓雅"
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                />
              </div>

              <div class="sm:col-span-3">
                <label class="block text-xs font-semibold text-slate-700 mb-1">
                  性别 <span class="text-rose-600">*</span>
                </label>
                <div class="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    class="py-2 rounded-xl border text-xs font-semibold transition cursor-pointer"
                    :class="
                      form.gender === 'female'
                        ? 'border-rose-500 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    "
                    @click="form.gender = 'female'"
                  >
                    女
                  </button>
                  <button
                    type="button"
                    class="py-2 rounded-xl border text-xs font-semibold transition cursor-pointer"
                    :class="
                      form.gender === 'male'
                        ? 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    "
                    @click="form.gender = 'male'"
                  >
                    男
                  </button>
                </div>
              </div>

              <div class="sm:col-span-5">
                <label class="block text-xs font-semibold text-slate-700 mb-1">
                  手机号 <span class="text-rose-600">*</span>
                </label>
                <input
                  v-model="form.phone"
                  type="tel"
                  required
                  maxlength="15"
                  placeholder="11位中国大陆手机号"
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">所在城市</label>
                <input
                  v-model="form.city"
                  type="text"
                  maxlength="64"
                  placeholder="如：杭州"
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                />
              </div>
              <div>
                <label class="block text-xs font-medium text-slate-600 mb-1">出生年份</label>
                <input
                  v-model="form.birthYear"
                  type="number"
                  min="1940"
                  max="2010"
                  placeholder="如：1995"
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-0.5">
              <div>
                <label class="block font-medium text-slate-600 mb-1">择偶期望（选填）</label>
                <textarea
                  v-model="form.partnerExpectation"
                  rows="2"
                  maxlength="1000"
                  placeholder="记录对方对年龄、地域、性格的核心期待..."
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 resize-none"
                />
              </div>
              <div>
                <label class="block font-medium text-slate-600 mb-1">红娘内部备注（选填）</label>
                <textarea
                  v-model="form.matchmakerNote"
                  rows="2"
                  maxlength="1000"
                  placeholder="记录来访渠道、意向度与初聊印象..."
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400 resize-none"
                />
              </div>
            </div>
          </div>

          <!-- Optional Collapsible Extended Details -->
          <div class="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <button
              type="button"
              class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-50/80 transition cursor-pointer"
              @click="showExtended = !showExtended"
            >
              <span class="text-xs sm:text-sm font-bold text-slate-700">
                补充详细条件（微信 / 身份证 / 学历职业 / 房车 / 密码，选填）
              </span>
              <ChevronUp v-if="showExtended" class="w-4 h-4 text-slate-400 shrink-0" />
              <ChevronDown v-else class="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <div v-if="showExtended" class="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
              <div v-if="mode === 'admin' && activeMatchmakers.length">
                <label class="block text-xs font-semibold text-slate-700 mb-1">指定归属红娘（默认归属当前管理员）</label>
                <select
                  v-model="form.ownerMatchmakerId"
                  class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-500"
                >
                  <option value="">默认归属当前管理员</option>
                  <option v-for="m in activeMatchmakers" :key="m.id" :value="String(m.id)">
                    {{ m.displayName }} ({{ m.username }})
                  </option>
                </select>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label class="block font-medium text-slate-600 mb-1">微信号</label>
                  <input
                    v-model="form.wechat"
                    type="text"
                    maxlength="64"
                    placeholder="方便红娘联络"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  />
                </div>

                <div>
                  <label class="block font-medium text-slate-600 mb-1">身份证号（自动识别出生年与籍贯）</label>
                  <input
                    v-model="form.idCard"
                    type="text"
                    maxlength="18"
                    placeholder="18位身份证号（选填）"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-mono bg-white focus:border-rose-400"
                  />
                  <p
                    v-if="idCardCheck?.valid"
                    class="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium"
                  >
                    <ShieldCheck class="w-3.5 h-3.5" />
                    校验通过：{{ idCardCheck.birthYear }}年 · {{ idCardCheck.age }}岁 · {{ idCardCheck.region }}
                  </p>
                  <p v-else-if="idCardCheck && !idCardCheck.valid" class="mt-1 text-[11px] text-rose-600">
                    {{ idCardCheck.error }}
                  </p>
                </div>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label class="block font-medium text-slate-600 mb-1">身高 (cm)</label>
                  <input
                    v-model="form.heightCm"
                    type="number"
                    min="120"
                    max="240"
                    placeholder="如 168"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  />
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">最高学历</label>
                  <select
                    v-model="form.education"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  >
                    <option value="">暂不填写</option>
                    <option v-for="opt in EDUCATION_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
                  </select>
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">从事职业</label>
                  <input
                    v-model="form.occupation"
                    type="text"
                    maxlength="64"
                    placeholder="如 产品经理 / 教师"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  />
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">年收入</label>
                  <select
                    v-model="form.annualIncome"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  >
                    <option value="">暂不填写</option>
                    <option v-for="opt in INCOME_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
                  </select>
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">婚姻状况</label>
                  <select
                    v-model="form.maritalStatus"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  >
                    <option value="">暂不填写</option>
                    <option v-for="opt in MARITAL_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
                  </select>
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">购房情况</label>
                  <select
                    v-model="form.housingStatus"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  >
                    <option value="">暂不填写</option>
                    <option v-for="opt in HOUSING_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
                  </select>
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">购车情况</label>
                  <select
                    v-model="form.carStatus"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  >
                    <option value="">暂不填写</option>
                    <option v-for="opt in CAR_OPTIONS" :key="opt" :value="opt">{{ opt }}</option>
                  </select>
                </div>
                <div class="col-span-2">
                  <label class="block font-medium text-slate-600 mb-1">初始登录密码（选填，≥6位）</label>
                  <input
                    v-model="form.clientPassword"
                    type="password"
                    autocomplete="new-password"
                    maxlength="64"
                    placeholder="留空则稍后由嘉宾或红娘在详情最底一键生成"
                    class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm bg-white focus:border-rose-400"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- Optional Collapsible VIP Activation -->
          <div class="rounded-2xl border border-amber-300/80 bg-gradient-to-br from-[#fffbeb] to-white overflow-hidden">
            <button
              type="button"
              class="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-amber-50/70 transition"
              @click="handleToggleVip"
            >
              <span class="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-950">
                <Crown class="w-4 h-4 text-amber-500" />
                👑 顺手开通 VIP 会员（选填）
                <span
                  v-if="enableVip"
                  class="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold"
                >
                  已开启
                </span>
              </span>
              <ChevronUp v-if="enableVip" class="w-4 h-4 text-amber-700" />
              <ChevronDown v-else class="w-4 h-4 text-amber-700" />
            </button>

            <div v-if="enableVip" class="px-4 pb-4 pt-1 border-t border-amber-200/70 space-y-3 text-xs">
              <div class="grid grid-cols-3 gap-2">
                <button
                  v-for="opt in PAID_TIER_OPTIONS"
                  :key="opt.value"
                  type="button"
                  class="rounded-xl border px-2.5 py-2 text-left transition cursor-pointer"
                  :class="
                    form.initialMemberTier === opt.value
                      ? 'border-amber-500 bg-amber-100/70 text-amber-950 font-bold'
                      : 'border-amber-200/70 bg-white text-slate-700 hover:border-amber-400'
                  "
                  @click="handleSelectVipTier(opt.value)"
                >
                  👑 {{ opt.label }}
                </button>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <span class="text-slate-600 font-medium">时长预设：</span>
                <button
                  v-for="preset in DURATION_PRESET_DAYS"
                  :key="preset.days"
                  type="button"
                  class="px-2.5 py-1 rounded-lg border text-xs font-semibold transition cursor-pointer"
                  :class="
                    form.initialMemberDays === preset.days
                      ? 'border-rose-500 bg-rose-50 text-rose-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400'
                  "
                  @click="form.initialMemberDays = preset.days"
                >
                  {{ preset.label }}
                </button>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label class="block font-medium text-slate-600 mb-1">人工牵线 (0=不限)</label>
                  <input
                    v-model.number="form.initialMemberQuota"
                    type="number"
                    min="0"
                    max="999"
                    class="w-full rounded-xl border border-amber-200 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">线下约见 (0=不限)</label>
                  <input
                    v-model.number="form.initialMemberMeetup"
                    type="number"
                    min="0"
                    max="999"
                    class="w-full rounded-xl border border-amber-200 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">实收金额 (元)</label>
                  <input
                    v-model="form.initialMemberAmountYuan"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="如 1980"
                    class="w-full rounded-xl border border-amber-200 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
                <div>
                  <label class="block font-medium text-slate-600 mb-1">会员权益备注</label>
                  <input
                    v-model="form.initialMemberNote"
                    type="text"
                    maxlength="200"
                    placeholder="选填"
                    class="w-full rounded-xl border border-amber-200 px-3 py-1.5 text-sm bg-white"
                  />
                </div>
              </div>
            </div>
          </div>
        </form>

        <!-- Sticky Bottom Footer -->
        <div
          class="bg-white px-4 sm:px-5 py-3 border-t border-slate-200/80 flex items-center justify-end gap-2.5 shrink-0 pb-safe"
        >
          <button
            type="button"
            :disabled="submitting"
            class="flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-sm font-medium transition cursor-pointer min-h-[44px]"
            @click="emit('close')"
          >
            取消
          </button>
          <button
            type="submit"
            form="quick-create-submission-form"
            :disabled="submitting"
            class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#9f1239] to-[#c41010] hover:opacity-95 disabled:opacity-50 text-white text-sm font-semibold shadow-sm transition cursor-pointer min-h-[44px]"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <CheckCircle2 v-else class="w-4 h-4" />
            {{ submitting ? '正在建档...' : enableVip ? '立即建档并开通 VIP' : '确认快速建档' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
