<script setup lang="ts">
import { ref, watch } from 'vue';
import { UserPlus, X, CheckCircle2, Check, Copy } from 'lucide-vue-next';
import { apiPost, ApiError } from '@/api/client';
import type { AuthUser } from '@/types';

const props = defineProps<{
  open: boolean;
  orgName: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'created'): void;
  (e: 'toast', msg: string, tone?: 'success' | 'error'): void;
}>();

const createSubmitting = ref(false);
const createError = ref('');
const copied = ref(false);
const createForm = ref({
  username: '',
  displayName: '',
  phone: '',
  region: '',
  note: '',
  password: '',
});
const createdResult = ref<{
  username: string;
  displayName: string;
  initialPassword: string;
  formUrl: string;
} | null>(null);

function getFormUrl(item: { qrCode: string; formUrl?: string }): string {
  if (item.formUrl && /^https?:\/\//i.test(item.formUrl)) {
    return item.formUrl;
  }
  return `${window.location.origin}/f/${item.qrCode}`;
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      createForm.value = { username: '', displayName: '', phone: '', region: '', note: '', password: '' };
      createError.value = '';
      createdResult.value = null;
      copied.value = false;
    }
  }
);

function handleClose() {
  createdResult.value = null;
  emit('close');
}

async function submitCreate() {
  createError.value = '';
  const username = createForm.value.username.trim();
  const displayName = createForm.value.displayName.trim();
  const phone = createForm.value.phone.trim();
  const region = createForm.value.region.trim();
  const note = createForm.value.note.trim();
  const password = createForm.value.password.trim();

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    createError.value = '登录账号须为 3~32 位字母、数字、下划线、点或连字符';
    return;
  }
  if (!displayName) {
    createError.value = '请填写红娘展示姓名/昵称';
    return;
  }
  if (password && password.length < 6) {
    createError.value = '自定义初始密码至少 6 位，或留空自动生成';
    return;
  }

  createSubmitting.value = true;
  try {
    const res = await apiPost<{ user: AuthUser & { formUrl?: string }; initialPassword: string }>(
      '/api/admin/matchmakers',
      {
        username,
        displayName,
        phone: phone || undefined,
        region: region || undefined,
        note: note || undefined,
        password: password || undefined,
      }
    );
    createdResult.value = {
      username: res.user.username,
      displayName: res.user.displayName,
      initialPassword: res.initialPassword,
      formUrl: getFormUrl(res.user),
    };
    emit('toast', `已成功创建红娘账号「${res.user.displayName}」`, 'success');
    emit('created');
  } catch (err) {
    createError.value = err instanceof ApiError ? err.message : '创建红娘账号失败';
  } finally {
    createSubmitting.value = false;
  }
}

function buildNewAccountShareText(): string {
  if (!createdResult.value) return '';
  const loginUrl = `${window.location.origin}/login`;
  return [
    `【${props.orgName || '良缘婚恋工作室'}】红娘工作台账号已开通`,
    `红娘姓名：${createdResult.value.displayName}`,
    `登录地址：${loginUrl}`,
    `登录账号：${createdResult.value.username}`,
    `初始密码：${createdResult.value.initialPassword}`,
    `专属填表链接：${createdResult.value.formUrl}`,
    `提示：请首次登录后及时修改密码，并可在后台下载专属推广海报。`,
  ].join('\n');
}

async function copyCredentials() {
  try {
    await navigator.clipboard.writeText(buildNewAccountShareText());
    copied.value = true;
    emit('toast', '已复制完整账号密码与链接，可直接粘贴发给红娘！', 'success');
    window.setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    emit('toast', '复制失败，请手动选中复制', 'error');
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="handleClose"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <div class="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
              <UserPlus class="w-4 h-4" />
            </div>
            <h3 class="font-semibold text-slate-900">
              {{ createdResult ? '红娘账号开通成功' : '新建红娘账号' }}
            </h3>
          </div>
          <button
            type="button"
            class="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            @click="handleClose"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Success One-Time Credential Card -->
        <div v-if="createdResult" class="p-5 space-y-4">
          <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2.5">
            <CheckCircle2 class="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <div class="font-semibold">账号与专属活码已生成！</div>
              <div class="text-xs text-emerald-700 mt-0.5">
                初始密码仅在此展示一次，请立即复制发送给红娘妥善保存。
              </div>
            </div>
          </div>

          <div class="rounded-2xl bg-slate-900 text-slate-100 p-4 space-y-3 font-mono text-sm">
            <div class="flex items-center justify-between gap-2">
              <span class="text-slate-400 text-xs font-sans">红娘姓名</span>
              <span class="font-sans font-semibold text-white">{{ createdResult.displayName }}</span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <span class="text-slate-400 text-xs font-sans">登录账号</span>
              <span class="text-white select-all">{{ createdResult.username }}</span>
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
              <span class="text-slate-400 text-xs font-sans">初始密码</span>
              <span class="px-2.5 py-1 rounded-lg bg-rose-600/25 text-rose-200 font-bold tracking-wider select-all">
                {{ createdResult.initialPassword }}
              </span>
            </div>
            <div class="pt-2 border-t border-slate-800">
              <div class="text-slate-400 text-xs font-sans mb-1">专属填表链接</div>
              <div class="text-xs text-sky-300 break-all select-all">{{ createdResult.formUrl }}</div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              class="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition"
              @click="copyCredentials"
            >
              <Check v-if="copied" class="w-4 h-4" />
              <Copy v-else class="w-4 h-4" />
              复制账号密码发给红娘
            </button>
            <button
              type="button"
              class="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
              @click="handleClose"
            >
              完成关闭
            </button>
          </div>
        </div>

        <!-- Create Form -->
        <form v-else class="p-5 space-y-4" @submit.prevent="submitCreate">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              登录账号 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="createForm.username"
              type="text"
              required
              minlength="3"
              maxlength="32"
              placeholder="如 zhanglaoshi 或 hn01（3~32位英文/数字）"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              红娘展示姓名 / 昵称 <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="createForm.displayName"
              type="text"
              required
              maxlength="30"
              placeholder="如 张老师（会展示在客户扫码表单与海报上）"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">联系电话（选填）</label>
              <input
                v-model="createForm.phone"
                type="text"
                maxlength="20"
                placeholder="仅用于内部管理联系备注"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>

            <div>
              <label class="block text-sm font-medium text-slate-700 mb-1">负责地区（选填）</label>
              <input
                v-model="createForm.region"
                type="text"
                maxlength="60"
                placeholder="例如：杭州·滨江 / 常州天宁"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
              />
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">总管备注（选填）</label>
            <textarea
              v-model="createForm.note"
              rows="2"
              maxlength="300"
              placeholder="例如：擅长 90 后高学历资源 / 周末值班"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">
              初始密码（选填，留空自动生成强密码）
            </label>
            <input
              v-model="createForm.password"
              type="text"
              autocomplete="off"
              placeholder="留空由系统自动生成 10 位随机强密码"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <p v-if="createError" class="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">
            {{ createError }}
          </p>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
              @click="handleClose"
            >
              取消
            </button>
            <button
              type="submit"
              :disabled="createSubmitting"
              class="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
            >
              {{ createSubmitting ? '创建中...' : '确认创建并生成凭证' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
