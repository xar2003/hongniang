<script setup lang="ts">
import { ref } from 'vue';
import {
  Heart,
  ShieldCheck,
  AlertCircle,
  Loader2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Lock,
  Sparkles,
} from 'lucide-vue-next';
import IcpFooter from '@/components/IcpFooter.vue';
import LegalPolicyModal from '@/components/LegalPolicyModal.vue';
import FormBasicSection from '@/features/publicForm/FormBasicSection.vue';
import FormDetailSection from '@/features/publicForm/FormDetailSection.vue';
import FormPhotoUploader from '@/features/publicForm/FormPhotoUploader.vue';
import FormAccountSoulSection from '@/features/publicForm/FormAccountSoulSection.vue';
import FormSuccessCard from '@/features/publicForm/FormSuccessCard.vue';
import FormPrivacyNoticeModal from '@/features/publicForm/FormPrivacyNoticeModal.vue';
import { usePublicFormSubmit } from '@/features/publicForm/usePublicFormSubmit';

const introExpanded = ref(false);
const privacyModalOpen = ref(false);
const legalModalOpen = ref(false);
const legalModalTab = ref<'privacy' | 'terms'>('privacy');

function openLegalModal(tab: 'privacy' | 'terms') {
  legalModalTab.value = tab;
  legalModalOpen.value = true;
}

const {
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
} = usePublicFormSubmit();
</script>

<template>
  <div class="min-h-screen bg-[#fbf8f5] text-stone-800 pb-12 pb-safe">
    <!-- Loading State -->
    <div v-if="loadingPage" class="max-w-lg md:max-w-xl mx-auto px-4 pt-20 text-center">
      <div class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-10 space-y-4">
        <Loader2 class="w-9 h-9 animate-spin mx-auto text-[#c41010]" />
        <p class="text-sm text-stone-500">正在加载专属登记表单...</p>
      </div>
    </div>

    <!-- Network / Invalid Code Error -->
    <div v-else-if="loadError" class="max-w-lg mx-auto px-4 pt-16">
      <div class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-8 text-center space-y-4">
        <div class="w-14 h-14 rounded-2xl bg-[#fef2f2] text-[#c41010] flex items-center justify-center mx-auto">
          <AlertCircle class="w-7 h-7" />
        </div>
        <h1 class="text-lg font-semibold text-stone-900">暂时无法打开登记表</h1>
        <p class="text-sm text-stone-500 leading-relaxed">{{ loadError }}</p>
        <button
          type="button"
          class="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#c41010] text-white text-sm font-medium hover:bg-[#9f0d0d] transition"
          @click="loadForm"
        >
          <RefreshCw class="w-4 h-4" /> 重新加载
        </button>
      </div>
    </div>

    <!-- Unavailable / Disabled QR Notice -->
    <div v-else-if="formMeta && !formMeta.available" class="max-w-lg mx-auto px-4 pt-16">
      <div class="bg-white rounded-2xl shadow-xs border border-stone-200/70 overflow-hidden">
        <div class="px-6 py-6 bg-gradient-to-br from-stone-700 to-stone-800 text-white text-center">
          <span class="inline-flex items-center gap-1.5 text-xs bg-white/15 px-3 py-1 rounded-full mb-3">
            <Heart class="w-3.5 h-3.5" /> {{ formMeta.orgName }}
          </span>
          <h1 class="text-xl font-bold">当前二维码暂不可用</h1>
        </div>
        <div class="p-8 text-center space-y-4">
          <div class="w-14 h-14 rounded-2xl bg-[#fdf8ee] text-[#c8923b] flex items-center justify-center mx-auto">
            <Lock class="w-7 h-7" />
          </div>
          <p class="text-base font-medium text-stone-800">
            {{ formMeta.reason || '该红娘二维码已停用，请联系客服获取最新登记链接。' }}
          </p>
          <p class="text-xs text-stone-400">
            感谢您的信任与关注，如有疑问请联系机构工作人员协助。
          </p>
        </div>
      </div>
    </div>

    <!-- Submission Receipt Screen -->
    <FormSuccessCard
      v-else-if="receipt && formMeta"
      :receipt="receipt"
      :form-meta="formMeta"
      :theme-color="themeColor"
    />

    <!-- Main Form Screen -->
    <div v-else-if="formMeta" class="max-w-lg md:max-w-2xl mx-auto">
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
        <div class="bg-white rounded-2xl shadow-xs border border-stone-200/70 px-4 py-3 flex items-center gap-2.5 text-xs text-stone-600">
          <ShieldCheck class="w-4 h-4 text-emerald-600 shrink-0" />
          <span>全程加密传输存储，资料严格保密，仅用于专属红娘为您提供婚恋牵线服务</span>
        </div>

        <!-- Warm Referral Banner when arriving from Single-Guest Share Card -->
        <div
          v-if="fromGuestCode"
          class="rounded-2xl bg-gradient-to-r from-[#fdf8ee] via-[#fffaf2] to-[#fef2f2]/80 border border-[#e8cc92] px-4 py-3 text-xs sm:text-sm text-[#7a5215] leading-relaxed shadow-xs"
        >
          💌 您正在通过嘉宾 <strong class="font-mono text-[#c41010]">{{ fromGuestCode }}</strong> 的专属名片登记资料，提交后专属红娘将优先为您对接牵线！
        </div>

        <!-- Section 1: Core Identity & Contact -->
        <FormBasicSection
          :form="form"
          :theme-color="themeColor"
          :phone-touched="phoneTouched"
          :id-card-result="idCardResult"
          @touch-phone="phoneTouched = true"
        />

        <!-- Section 2 (Details) + Section 3 (Photos via slot) + Section 4 (Extra Questions) -->
        <FormDetailSection
          :form="form"
          :extra-fields="formMeta.formConfig.extraFields || []"
          :extra-values="extraValues"
          :birth-year-options="birthYearOptions"
          :current-year="currentYear"
          :id-card-auto-filled="idCardAutoFilled"
          :partner-expectation-placeholder="partnerExpectationPlaceholder"
          :theme-color="themeColor"
        >
          <template #photos>
            <FormPhotoUploader
              v-model:uploaded-photos="uploadedPhotos"
              v-model:upload-blocked="uploadBlocked"
              :max-photos="maxPhotos"
              :theme-color="themeColor"
              @uploading-change="uploadingPhotoCount = $event"
            />
          </template>
        </FormDetailSection>

        <!-- Optional Section: Guest Square Account & Quick Soul Tags -->
        <FormAccountSoulSection :form="form" />

        <!-- Section 5: Captcha & Privacy Consent -->
        <section class="bg-white rounded-2xl shadow-xs border border-stone-200/70 p-5 space-y-4">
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
                class="flex-1 min-w-0 rounded-xl border border-slate-200 px-3.5 py-3 text-base sm:text-sm bg-white focus:border-[#c41010]/60 focus:ring-2 focus:ring-[#c41010]/10"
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
                class="mt-0.5 w-5 h-5 rounded border-stone-300 accent-[#c41010] shrink-0"
              />
              <span class="text-xs text-stone-600 leading-relaxed">
                我已认真阅读并同意
                <button
                  type="button"
                  class="font-semibold underline underline-offset-2"
                  :style="{ color: themeColor }"
                  @click.stop.prevent="privacyModalOpen = true"
                >
                  《个人信息保护与隐私告知》
                </button>
                、
                <button
                  type="button"
                  class="font-semibold underline underline-offset-2"
                  :style="{ color: themeColor }"
                  @click.stop.prevent="openLegalModal('privacy')"
                >
                  《隐私保护政策》
                </button>
                与
                <button
                  type="button"
                  class="font-semibold underline underline-offset-2"
                  :style="{ color: themeColor }"
                  @click.stop.prevent="openLegalModal('terms')"
                >
                  《用户服务协议》
                </button>
                ，确认所填资料真实有效，同意由 {{ formMeta.orgName }} 专属红娘用于婚恋匹配联系。
              </span>
            </label>
          </div>

          <!-- Validation / Submit Error -->
          <div
            v-if="submitError"
            class="rounded-xl bg-[#fef2f2] border border-[#fecaca] px-3.5 py-2.5 text-sm text-[#9f0d0d] flex items-start gap-2"
          >
            <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
            <span>{{ submitError }}</span>
          </div>

          <!-- Submit Button -->
          <button
            type="submit"
            :disabled="submitting || uploadingPhotoCount > 0"
            class="w-full py-3.5 rounded-2xl text-white text-base font-semibold shadow-sm transition active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2 min-h-[50px]"
            :style="{ backgroundColor: themeColor }"
          >
            <Loader2 v-if="submitting" class="w-5 h-5 animate-spin" />
            <span>{{ submitting ? '正在加密提交...' : '提交我的缘分资料' }}</span>
          </button>
        </section>

        <footer class="text-center text-[11px] text-stone-400 pt-2 pb-4 space-y-1">
          <div>{{ formMeta.orgName }} · 专业婚恋信息加密登记服务</div>
          <IcpFooter :org-name="formMeta.orgName" compact />
        </footer>
      </form>
    </div>

    <!-- Legal Policy Modal (Privacy Policy & Terms of Service) -->
    <LegalPolicyModal
      :open="legalModalOpen"
      :initial-tab="legalModalTab"
      :org-name="formMeta?.orgName || '非诚勿扰婚恋'"
      @close="legalModalOpen = false"
    />

    <!-- Privacy Policy Notice Modal -->
    <FormPrivacyNoticeModal
      :open="privacyModalOpen"
      :org-name="formMeta?.orgName || '非诚勿扰婚恋'"
      :privacy-notice="formMeta?.formConfig?.privacyNotice"
      :theme-color="themeColor"
      @close="privacyModalOpen = false"
      @accept="
        form.privacyAccepted = true;
        privacyModalOpen = false;
      "
    />
  </div>
</template>
