<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Pencil, X, Loader2, AlertCircle } from 'lucide-vue-next';
import {
  EDUCATION_OPTIONS,
  INCOME_OPTIONS,
  MARITAL_OPTIONS,
  HOUSING_OPTIONS,
  CAR_OPTIONS,
  MBTI_OPTIONS,
  type ClientSelfProfile,
  type GuestDisplayMode,
  type ProfileChangePayload,
  type ProfileChangeRequestItem,
} from '@/types';
import { clientPost } from '@/api/clientApi';
import { ApiError } from '@/api/client';
import { useClientAuthStore } from '@/stores/clientAuth';
import ClientNewPhotoGrid, { type UploadedNewPhotoItem } from './ClientNewPhotoGrid.vue';

const props = defineProps<{
  open: boolean;
  profile: ClientSelfProfile | null;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'submitted', message: string): void;
}>();

const router = useRouter();
const clientAuth = useClientAuthStore();

const submitting = ref(false);
const errorMsg = ref('');
const uploadedNewPhotos = ref<UploadedNewPhotoItem[]>([]);
const uploadingPhotoCount = ref(0);

const form = reactive({
  guestDisplayMode: 'surname' as GuestDisplayMode,
  guestNickname: '',
  guestHonorific: '',
  city: '',
  education: '',
  occupation: '',
  annualIncome: '',
  maritalStatus: '',
  heightCm: '' as string | number,
  weightKg: '' as string | number,
  housingStatus: '',
  carStatus: '',
  partnerExpectation: '',
  mbti: '',
  lovePace: '',
  guestTagsText: '',
  lifestyle: [] as string[],
  hobbies: [] as string[],
  bio: '',
  clientNote: '',
});

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen || !props.profile) return;
    const p = props.profile;
    form.guestDisplayMode = p.guestDisplayMode || 'surname';
    form.guestNickname = p.guestNickname || '';
    form.guestHonorific = p.guestHonorific || '';
    form.city = p.city || '';
    form.education = p.education || '';
    form.occupation = p.occupation || '';
    form.annualIncome = '';
    form.maritalStatus = '';
    form.heightCm = '';
    form.weightKg = '';
    form.housingStatus = '';
    form.carStatus = '';
    form.partnerExpectation = p.partnerExpectation || '';
    form.mbti = p.soulProfile?.mbti || '';
    form.lovePace = p.soulProfile?.lovePace || '';
    form.guestTagsText = (p.guestTags || []).join('，');
    form.lifestyle = Array.isArray(p.soulProfile?.lifestyle) ? [...p.soulProfile.lifestyle] : [];
    form.hobbies = Array.isArray(p.soulProfile?.hobbies) ? [...p.soulProfile.hobbies] : [];
    form.bio = p.soulProfile?.bio || '';
    form.clientNote = '';
    uploadedNewPhotos.value = [];
    uploadingPhotoCount.value = 0;
    errorMsg.value = '';
  }
);

function handleClose() {
  if (submitting.value) return;
  emit('close');
}

function parseOptionalIntInput(val: string | number): number | undefined {
  if (val === '' || val === null || val === undefined) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num) : undefined;
}

function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,，、;\s]+/)) {
    const cleaned = part.trim().slice(0, 16);
    if (cleaned && !seen.has(cleaned) && out.length < 8) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

function sameStringArray(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

async function handleSubmit() {
  const p = props.profile;
  if (!p || submitting.value) return;

  errorMsg.value = '';
  if (uploadingPhotoCount.value > 0) {
    errorMsg.value = '新照片仍在上传中，请稍候片刻再提交';
    return;
  }

  const heightCm = parseOptionalIntInput(form.heightCm);
  if (heightCm !== undefined && (heightCm < 120 || heightCm > 230)) {
    errorMsg.value = '身高请输入 120~230 cm 之间的合理数值';
    return;
  }
  const weightKg = parseOptionalIntInput(form.weightKg);
  if (weightKg !== undefined && (weightKg < 30 || weightKg > 200)) {
    errorMsg.value = '体重请输入 30~200 kg 之间的合理数值';
    return;
  }

  const payload: ProfileChangePayload = {};
  if (form.guestDisplayMode !== (p.guestDisplayMode || 'surname')) {
    payload.guestDisplayMode = form.guestDisplayMode;
  }
  const nickname = form.guestNickname.trim();
  if (nickname !== (p.guestNickname || '')) payload.guestNickname = nickname;
  const honorific = form.guestHonorific.trim();
  if (honorific !== (p.guestHonorific || '')) payload.guestHonorific = honorific;
  const city = form.city.trim();
  if (city !== (p.city || '')) payload.city = city;
  if (form.education !== (p.education || '')) payload.education = form.education;
  const occupation = form.occupation.trim();
  if (occupation !== (p.occupation || '')) payload.occupation = occupation;
  if (form.annualIncome) payload.annualIncome = form.annualIncome;
  if (form.maritalStatus) payload.maritalStatus = form.maritalStatus;
  if (heightCm !== undefined) payload.heightCm = heightCm;
  if (weightKg !== undefined) payload.weightKg = weightKg;
  if (form.housingStatus) payload.housingStatus = form.housingStatus;
  if (form.carStatus) payload.carStatus = form.carStatus;
  const expectation = form.partnerExpectation.trim();
  if (expectation !== (p.partnerExpectation || '')) payload.partnerExpectation = expectation;

  const parsedTags = parseTagsInput(form.guestTagsText);
  if (!sameStringArray(parsedTags, p.guestTags || [])) payload.guestTags = parsedTags;

  const soulDiff: NonNullable<ProfileChangePayload['soulProfile']> = {};
  if (form.mbti !== (p.soulProfile?.mbti || '')) soulDiff.mbti = form.mbti;
  if (form.lovePace !== (p.soulProfile?.lovePace || '')) soulDiff.lovePace = form.lovePace;
  if (!sameStringArray(form.lifestyle, p.soulProfile?.lifestyle || [])) {
    soulDiff.lifestyle = [...form.lifestyle];
  }
  if (!sameStringArray(form.hobbies, p.soulProfile?.hobbies || [])) {
    soulDiff.hobbies = [...form.hobbies];
  }
  const bio = form.bio.trim();
  if (bio !== (p.soulProfile?.bio || '')) soulDiff.bio = bio;
  if (Object.keys(soulDiff).length > 0) payload.soulProfile = soulDiff;

  const uploadedPhotoIds = uploadedNewPhotos.value.map((item) => item.photoId);
  const clientNote = form.clientNote.trim();

  if (Object.keys(payload).length === 0 && uploadedPhotoIds.length === 0) {
    errorMsg.value = '请至少修改一项资料或上传 1 张新照片后再提交审核';
    return;
  }

  submitting.value = true;
  try {
    await clientPost<{ ok: true; item?: ProfileChangeRequestItem }>(
      '/api/client/me/profile-requests',
      { payload, uploadedPhotoIds, clientNote }
    );
    emit('submitted', '资料更新申请已提交，专属红娘审核通过后即刻生效！');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clientAuth.logout();
      await router.replace('/client/login');
      return;
    }
    errorMsg.value = err instanceof ApiError ? err.message : '提交资料变更申请失败，请稍后重试';
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      @click.self="handleClose"
    >
      <div class="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92dvh] flex flex-col shadow-2xl overflow-hidden">
        <!-- Mobile Sheet Handle -->
        <div class="sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0 bg-[#fdf8ee]/70" aria-hidden="true">
          <span class="w-10 h-1 rounded-full bg-stone-300/80" />
        </div>

        <!-- Modal Header -->
        <div class="px-5 py-4 border-b border-stone-100 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-[#fdf8ee]/70 to-white">
          <div>
            <h3 class="text-base font-bold text-stone-900 flex items-center gap-2">
              <Pencil class="w-4 h-4 text-[#c41010]" />
              申请更新资料 / 补充新展示照
            </h3>
            <p class="text-xs text-stone-500 mt-0.5">
              提交后由您的专属红娘人工审核通过后即刻更新至公开名片（留空项保持原资料不变）
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭弹窗"
            class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-600 shrink-0"
            @click="handleClose"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Modal Body Form -->
        <form
          id="profile-change-request-form"
          class="flex-1 overflow-y-auto p-5 space-y-5"
          @submit.prevent="handleSubmit"
          novalidate
        >
          <!-- Extracted Photo Upload Grid (with useAuthPhotoCache) -->
          <ClientNewPhotoGrid
            v-model:photos="uploadedNewPhotos"
            @uploading-change="uploadingPhotoCount = $event"
          />

          <!-- Display Mode & Nickname -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">卡片展示称呼模式</label>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  class="min-h-[42px] rounded-xl border text-xs font-semibold transition"
                  :class="
                    form.guestDisplayMode === 'surname'
                      ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  "
                  @click="form.guestDisplayMode = 'surname'"
                >
                  姓氏脱敏（如 95年林女士）
                </button>
                <button
                  type="button"
                  class="min-h-[42px] rounded-xl border text-xs font-semibold transition"
                  :class="
                    form.guestDisplayMode === 'nickname'
                      ? 'border-[#c41010] bg-[#fef2f2] text-[#c41010]'
                      : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
                  "
                  @click="form.guestDisplayMode = 'nickname'"
                >
                  使用自定义昵称
                </button>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">自定义昵称</label>
              <input
                v-model="form.guestNickname"
                type="text"
                maxlength="24"
                placeholder="如：爱旅行的小林"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              />
            </div>
          </div>

          <!-- Core Profile Specs -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">现居城市</label>
              <input
                v-model="form.city"
                type="text"
                maxlength="40"
                placeholder="如：济南市 / 青岛市"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">最高学历</label>
              <select
                v-model="form.education"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              >
                <option value="">保持原学历不变</option>
                <option v-for="edu in EDUCATION_OPTIONS" :key="edu" :value="edu">{{ edu }}</option>
              </select>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">从事职业</label>
              <input
                v-model="form.occupation"
                type="text"
                maxlength="40"
                placeholder="如：教师 / 互联网工程师"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              />
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">年收入区间（选填变更）</label>
              <select
                v-model="form.annualIncome"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              >
                <option value="">保持原信息不变</option>
                <option v-for="inc in INCOME_OPTIONS" :key="inc" :value="inc">{{ inc }}</option>
              </select>
            </div>

            <div class="grid grid-cols-2 gap-2.5">
              <div>
                <label class="block text-xs font-semibold text-stone-700 mb-1.5">身高 (cm)</label>
                <input
                  v-model="form.heightCm"
                  type="number"
                  inputmode="numeric"
                  min="120"
                  max="230"
                  placeholder="留空不变"
                  class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                />
              </div>
              <div>
                <label class="block text-xs font-semibold text-stone-700 mb-1.5">体重 (kg)</label>
                <input
                  v-model="form.weightKg"
                  type="number"
                  inputmode="numeric"
                  min="30"
                  max="200"
                  placeholder="留空不变"
                  class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
                />
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">婚姻状况（选填变更）</label>
              <select
                v-model="form.maritalStatus"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              >
                <option value="">保持原信息不变</option>
                <option v-for="m in MARITAL_OPTIONS" :key="m" :value="m">{{ m }}</option>
              </select>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">购房情况（选填变更）</label>
              <select
                v-model="form.housingStatus"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              >
                <option value="">保持原信息不变</option>
                <option v-for="h in HOUSING_OPTIONS" :key="h" :value="h">{{ h }}</option>
              </select>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">购车情况（选填变更）</label>
              <select
                v-model="form.carStatus"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              >
                <option value="">保持原信息不变</option>
                <option v-for="c in CAR_OPTIONS" :key="c" :value="c">{{ c }}</option>
              </select>
            </div>
          </div>

          <!-- Partner Expectation -->
          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1.5">择偶期望</label>
            <textarea
              v-model="form.partnerExpectation"
              rows="3"
              maxlength="500"
              placeholder="填写您对另一半的期望"
              class="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
            />
          </div>

          <!-- Soul MBTI, Tags, Bio -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">MBTI 性格</label>
              <select
                v-model="form.mbti"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              >
                <option value="">暂不填写</option>
                <option v-for="m in MBTI_OPTIONS" :key="m" :value="m">{{ m }}</option>
              </select>
            </div>

            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1.5">
                个人特点标签 <span class="font-normal text-stone-400">（逗号分隔，最多 8 个）</span>
              </label>
              <input
                v-model="form.guestTagsText"
                type="text"
                maxlength="120"
                placeholder="如：体制内，爱做饭，喜欢旅行"
                class="w-full min-h-[42px] rounded-xl border border-stone-200 px-3 py-2 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1.5">个人独白 / Soul 简介</label>
            <textarea
              v-model="form.bio"
              rows="3"
              maxlength="300"
              placeholder="介绍一下您的性格与生活日常（请勿包含微信号或手机号）"
              class="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
            />
          </div>

          <!-- Note to Matchmaker -->
          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1.5">
              给红娘的补充说明 <span class="font-normal text-stone-400">（选填，最多 300 字）</span>
            </label>
            <textarea
              v-model="form.clientNote"
              rows="2"
              maxlength="300"
              placeholder="例如：近期换了新工作和生活照，麻烦红娘老师帮我更新一下名片~"
              class="w-full rounded-xl border border-stone-200 px-3.5 py-2.5 text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10 resize-none"
            />
          </div>

          <div
            v-if="errorMsg"
            class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ errorMsg }}</span>
          </div>
        </form>

        <!-- Modal Sticky Footer -->
        <div class="px-5 py-3.5 border-t border-stone-100 bg-white pb-safe flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            :disabled="submitting"
            class="px-4 min-h-[46px] rounded-xl border border-stone-200 text-stone-600 text-sm font-medium hover:bg-stone-50 transition"
            @click="handleClose"
          >
            取消
          </button>
          <button
            type="submit"
            form="profile-change-request-form"
            :disabled="submitting || uploadingPhotoCount > 0"
            class="flex-1 min-h-[46px] rounded-xl bg-[#c41010] hover:bg-[#9f0d0d] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <span>{{ submitting ? '正在提交审核...' : '提交红娘审核' }}</span>
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
