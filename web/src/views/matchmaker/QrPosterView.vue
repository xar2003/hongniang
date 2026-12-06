<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue';
import {
  Copy,
  Check,
  ExternalLink,
  Download,
  QrCode,
  Sparkles,
  Loader2,
  Smartphone,
  Link2,
  FileEdit,
  AlertCircle,
} from 'lucide-vue-next';
import type { MatchmakerFormConfigResponse } from '@/types';
import { apiGet, ApiError } from '@/api/client';
import {
  generateQrOnlyDataUrl,
  generatePromoPosterDataUrl,
  downloadDataUrl,
  type PosterStyle,
} from '@/utils/poster';

const POSTER_TEMPLATES: Array<{
  id: PosterStyle;
  name: string;
  desc: string;
  previewBg: string;
}> = [
  {
    id: 'classic',
    name: '经典喜庆红',
    desc: '大气渐变喜庆风格，适合朋友圈与门店海报',
    previewBg: 'from-rose-500 to-rose-700',
  },
  {
    id: 'elegant',
    name: '优雅玫瑰金',
    desc: '香槟金线精致质感，适合高端婚恋客群',
    previewBg: 'from-amber-200 via-rose-100 to-orange-100',
  },
  {
    id: 'minimal',
    name: '极简商务风',
    desc: '现代留白排版，清晰醒目易扫码',
    previewBg: 'from-slate-100 to-slate-200',
  },
];

const loading = ref(true);
const loadError = ref('');
const configData = ref<MatchmakerFormConfigResponse | null>(null);

const selectedStyle = ref<PosterStyle>('classic');
const posterDataUrl = ref('');
const qrOnlyDataUrl = ref('');
const renderingPoster = ref(false);
const linkCopied = ref(false);

const toastMsg = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function showToast(msg: string) {
  toastMsg.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg.value = '';
  }, 2600);
}

const liveFormUrl = computed(() => {
  if (!configData.value) return '';
  if (configData.value.qrCode) {
    return `${window.location.origin}/f/${configData.value.qrCode}`;
  }
  return configData.value.formUrl || '';
});

async function renderAssets() {
  if (!configData.value || !liveFormUrl.value) return;
  renderingPoster.value = true;
  try {
    const cfg = configData.value.formConfig;
    const themeColor = /^#[0-9a-fA-F]{6}$/.test(cfg.themeColor || '')
      ? cfg.themeColor
      : '#e11d48';

    const [posterUrl, qrUrl] = await Promise.all([
      generatePromoPosterDataUrl({
        url: liveFormUrl.value,
        orgName: configData.value.orgName || '良缘婚恋工作室',
        matchmakerName: configData.value.displayName || '专属红娘',
        title: cfg.title || '缘分登记表',
        subtitle: cfg.subtitle || '真实资料严格保密，专属红娘一对一为您牵线',
        intro: cfg.intro || '',
        contactWechat: cfg.contactWechat || '',
        themeColor,
        style: selectedStyle.value,
      }),
      qrOnlyDataUrl.value
        ? Promise.resolve(qrOnlyDataUrl.value)
        : generateQrOnlyDataUrl(liveFormUrl.value, themeColor),
    ]);

    posterDataUrl.value = posterUrl;
    qrOnlyDataUrl.value = qrUrl;
  } catch {
    showToast('海报渲染失败，请刷新重试');
  } finally {
    renderingPoster.value = false;
  }
}

async function loadData() {
  loading.value = true;
  loadError.value = '';
  qrOnlyDataUrl.value = '';
  try {
    const res = await apiGet<MatchmakerFormConfigResponse>('/api/matchmaker/form-config');
    configData.value = res;
    await renderAssets();
  } catch (err) {
    loadError.value = err instanceof ApiError ? err.message : '加载专属二维码信息失败';
  } finally {
    loading.value = false;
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
    // fallback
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

async function handleCopyLink() {
  if (!liveFormUrl.value) return;
  const ok = await copyText(liveFormUrl.value);
  if (ok) {
    linkCopied.value = true;
    showToast('专属登记链接已复制');
    setTimeout(() => {
      linkCopied.value = false;
    }, 2500);
  } else {
    showToast('复制失败，请长按链接手动复制');
  }
}

function handleDownloadPoster() {
  if (!posterDataUrl.value || !configData.value) return;
  const safeName = (configData.value.displayName || '红娘').replace(/[\\/:*?"<>|]/g, '_');
  downloadDataUrl(posterDataUrl.value, `${safeName}-推广海报-${selectedStyle.value}.png`);
  showToast('正在下载高清推广海报 (PNG)');
}

function handleDownloadQrOnly() {
  if (!qrOnlyDataUrl.value || !configData.value) return;
  const safeName = (configData.value.displayName || '红娘').replace(/[\\/:*?"<>|]/g, '_');
  downloadDataUrl(qrOnlyDataUrl.value, `${safeName}-专属二维码.png`);
  showToast('正在下载纯二维码 (PNG)');
}

watch(selectedStyle, () => {
  void renderAssets();
});

onMounted(() => {
  void loadData();
});
</script>

<template>
  <div class="space-y-5">
    <!-- Loading -->
    <div v-if="loading" class="bg-white rounded-2xl border border-slate-100 py-20 text-center space-y-2 text-slate-400">
      <Loader2 class="w-7 h-7 animate-spin mx-auto text-rose-500" />
      <p class="text-xs">正在生成您的专属活码与高清推广海报...</p>
    </div>

    <!-- Error -->
    <div v-else-if="loadError" class="bg-white rounded-2xl border border-slate-100 py-14 text-center space-y-3">
      <AlertCircle class="w-8 h-8 text-rose-500 mx-auto" />
      <p class="text-sm text-rose-600">{{ loadError }}</p>
      <button
        type="button"
        class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
        @click="loadData"
      >
        重新加载
      </button>
    </div>

    <template v-else-if="configData">
      <!-- Permanent Link Card -->
      <section class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Link2 class="w-4 h-4 text-rose-600" />
            <h2 class="font-bold text-slate-900 text-base">我的专属永久活码链接</h2>
            <span class="text-[11px] font-mono px-2 py-0.5 rounded-md bg-rose-50 text-rose-700">
              短码：{{ configData.qrCode }}
            </span>
          </div>
          <router-link
            to="/m/form"
            class="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:text-rose-700"
          >
            <FileEdit class="w-3.5 h-3.5" /> 修改海报标题与文案 &rsaquo;
          </router-link>
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div class="flex-1 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3 text-xs sm:text-sm font-mono text-slate-700 break-all select-all">
            {{ liveFormUrl }}
          </div>
          <div class="flex items-center gap-2 shrink-0">
            <button
              type="button"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl text-sm font-semibold text-white transition min-h-[46px]"
              :class="linkCopied ? 'bg-emerald-600' : 'bg-rose-600 hover:bg-rose-700'"
              @click="handleCopyLink"
            >
              <Check v-if="linkCopied" class="w-4 h-4" />
              <Copy v-else class="w-4 h-4" />
              {{ linkCopied ? '已复制' : '一键复制链接' }}
            </button>
            <a
              :href="liveFormUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition min-h-[46px]"
            >
              <ExternalLink class="w-4 h-4" />
              新窗口预览表单
            </a>
          </div>
        </div>

        <p class="text-xs text-slate-500">
          微信、支付宝、抖音、手机系统相机扫描该二维码均可直接打开登记表，客户提交后自动归属到您的名下并启动保护期锁定。
        </p>
      </section>

      <!-- Poster Studio -->
      <section class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <!-- Left: Controls & Download Actions -->
        <div class="lg:col-span-5 space-y-4">
          <!-- Template Switcher -->
          <div class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-3.5">
            <div class="flex items-center gap-2">
              <Sparkles class="w-4 h-4 text-rose-600" />
              <h3 class="font-bold text-slate-900 text-base">选择推广海报风格</h3>
            </div>

            <div class="space-y-2.5">
              <button
                v-for="tpl in POSTER_TEMPLATES"
                :key="tpl.id"
                type="button"
                class="w-full text-left p-3.5 rounded-2xl border-2 transition flex items-center gap-3.5 min-h-[68px]"
                :class="
                  selectedStyle === tpl.id
                    ? 'border-rose-500 bg-rose-50/40 shadow-2xs'
                    : 'border-slate-100 hover:border-slate-200 bg-white'
                "
                @click="selectedStyle = tpl.id"
              >
                <div
                  class="w-11 h-14 rounded-xl bg-gradient-to-br shrink-0 border border-black/5"
                  :class="tpl.previewBg"
                />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-sm text-slate-900">{{ tpl.name }}</span>
                    <span
                      v-if="selectedStyle === tpl.id"
                      class="w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shrink-0"
                    >
                      <Check class="w-3 h-3" />
                    </span>
                  </div>
                  <p class="text-xs text-slate-500 mt-0.5">{{ tpl.desc }}</p>
                </div>
              </button>
            </div>
          </div>

          <!-- Pure QR Card & Download Buttons -->
          <div class="bg-white rounded-2xl shadow-xs border border-slate-100 p-5 space-y-4">
            <div class="flex items-center gap-4">
              <div class="w-20 h-20 rounded-xl border border-slate-200 bg-white p-1.5 shrink-0 flex items-center justify-center">
                <img
                  v-if="qrOnlyDataUrl"
                  :src="qrOnlyDataUrl"
                  alt="纯二维码预览"
                  class="w-full h-full object-contain"
                />
                <QrCode v-else class="w-8 h-8 text-slate-300" />
              </div>
              <div class="space-y-1">
                <h4 class="font-semibold text-sm text-slate-900">高清物料导出 (PNG)</h4>
                <p class="text-xs text-slate-500 leading-relaxed">
                  海报尺寸 900×1400 px，纯二维码 600×600 px，支持朋友圈直发、易拉宝或门店桌牌印刷。
                </p>
              </div>
            </div>

            <div class="space-y-2.5">
              <button
                type="button"
                :disabled="!posterDataUrl || renderingPoster"
                class="w-full py-3.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold shadow-xs transition flex items-center justify-center gap-2 min-h-[48px]"
                @click="handleDownloadPoster"
              >
                <Download class="w-4 h-4" />
                下载高清推广海报 (PNG)
              </button>

              <button
                type="button"
                :disabled="!qrOnlyDataUrl"
                class="w-full py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-sm font-medium transition flex items-center justify-center gap-2 min-h-[46px]"
                @click="handleDownloadQrOnly"
              >
                <QrCode class="w-4 h-4 text-rose-500" />
                下载纯二维码 (PNG)
              </button>
            </div>

            <div class="rounded-xl bg-amber-50/90 border border-amber-200/70 px-3.5 py-2.5 flex items-start gap-2 text-xs text-amber-800">
              <Smartphone class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>手机微信内打开可直接长按上方海报保存到相册，再转发给客户或朋友圈。</span>
            </div>
          </div>
        </div>

        <!-- Right: Live Poster Canvas Output Preview -->
        <div class="lg:col-span-7">
          <div class="bg-white rounded-2xl shadow-xs border border-slate-100 p-4 sm:p-6 flex flex-col items-center">
            <div class="w-full flex items-center justify-between mb-3">
              <span class="text-sm font-semibold text-slate-900">高清推广海报实时预览</span>
              <span class="text-xs text-slate-400">900 × 1400 PNG</span>
            </div>

            <div class="relative w-full max-w-[380px] aspect-[9/14] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 shadow-sm flex items-center justify-center">
              <img
                v-if="posterDataUrl"
                :src="posterDataUrl"
                alt="红娘专属推广海报"
                class="w-full h-full object-contain select-none"
              />
              <div
                v-if="renderingPoster || !posterDataUrl"
                class="absolute inset-0 bg-white/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 text-slate-500"
              >
                <Loader2 class="w-7 h-7 animate-spin text-rose-500" />
                <span class="text-xs">正在渲染高清海报...</span>
              </div>
            </div>

            <p class="text-xs text-slate-400 mt-3 text-center">
              手机端长按上方图片即可直接保存或分享给微信好友
            </p>
          </div>
        </div>
      </section>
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
