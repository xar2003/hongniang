<script setup lang="ts">
import { ref, watch } from 'vue';
import { X, ShieldCheck, FileText } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    open: boolean;
    initialTab?: 'privacy' | 'terms';
    orgName?: string;
  }>(),
  {
    initialTab: 'privacy',
    orgName: '非诚勿扰婚恋',
  }
);

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const activeTab = ref<'privacy' | 'terms'>(props.initialTab);

watch(
  () => [props.open, props.initialTab] as const,
  ([isOpen, tab]) => {
    if (isOpen) {
      activeTab.value = tab;
    }
  }
);
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      @click.self="emit('close')"
    >
      <div
        class="flex max-h-[86vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-amber-200/70 bg-white shadow-2xl"
      >
        <div
          class="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-[#FDF8F2] to-white px-5 py-4"
        >
          <div class="flex items-center gap-2.5">
            <div
              class="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#C41010]"
            >
              <ShieldCheck v-if="activeTab === 'privacy'" class="h-5 w-5" />
              <FileText v-else class="h-5 w-5" />
            </div>
            <div>
              <h3 class="text-base font-bold text-slate-900">
                {{ orgName }} · 法律与隐私声明
              </h3>
              <p class="text-xs text-slate-500">请认真阅读以下条款，保障您的合法权益与个人隐私</p>
            </div>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭"
            @click="emit('close')"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <div class="flex gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
          <button
            type="button"
            class="rounded-lg px-3.5 py-1.5 text-xs font-semibold transition"
            :class="
              activeTab === 'privacy'
                ? 'bg-[#C41010] text-white shadow-sm'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            "
            @click="activeTab = 'privacy'"
          >
            隐私保护政策
          </button>
          <button
            type="button"
            class="rounded-lg px-3.5 py-1.5 text-xs font-semibold transition"
            :class="
              activeTab === 'terms'
                ? 'bg-[#C41010] text-white shadow-sm'
                : 'text-slate-600 hover:bg-white hover:text-slate-900'
            "
            @click="activeTab = 'terms'"
          >
            用户服务协议
          </button>
        </div>

        <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-6 text-slate-600">
          <template v-if="activeTab === 'privacy'">
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">一、信息收集范围与用途</h4>
              <p>
                {{ orgName }}（下称“本平台”）仅在您主动扫码登记或向专属红娘提交资料时，收集用于婚恋实名核验与人工牵线撮合所必需的基础信息，包括：姓名、性别、出生年份、手机号、微信号、身份证号（选填或核验用）、学历、职业、收入范围、城市、择偶期望及个人生活照。
              </p>
            </section>
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">二、加密存储与双相册脱敏隔离</h4>
              <ul class="list-disc space-y-1 pl-4">
                <li>
                  您的手机号、微信号与身份证号在服务器端采用
                  <strong>AES-256-GCM 高强度加密存储</strong>，普通页面及公开接口严禁传输或展示您的真实全名、手机号、微信号及原始存档照。
                </li>
                <li>
                  交友圈公开展示严格执行<strong>「红娘人工核验 + 展示相册隔离」</strong>机制：仅展示经红娘脱敏筛选的称呼（如“95年·林女士”或自定义昵称）及审核后的公开展示照；任何明文联系方式查看均受每日上限控制并记录审计日志。
                </li>
              </ul>
            </section>
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">三、您的隐私控制权（随时隐身、下架与彻底注销）</h4>
              <ul class="list-disc space-y-1 pl-4">
                <li>
                  <strong>自主暂时隐身</strong>：您可随时登录「我的交友主页」一键开启「暂时隐身」，立即从交友圈大厅撤下个人卡片。
                </li>
                <li>
                  <strong>脱单自动下架保护</strong>：一旦通过本平台牵线成功或告知红娘线下脱单，您的档案将被标记为「已脱单」并自动从交友圈下架，不再对外展示。
                </li>
                <li>
                  <strong>彻底注销（遗忘权）</strong>：您可随时联系专属红娘或平台管理员申请彻底注销个人档案，管理员核验后将物理删除您的加密联系方式及服务器上的全部照片文件。
                </li>
              </ul>
            </section>
          </template>

          <template v-else>
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">一、真实性与严肃交友承诺</h4>
              <p>
                本平台为严肃婚恋交友与人工红娘撮合服务平台。您承诺登记时所填年龄、婚姻状况、学历、工作及照片均真实有效，且当前处于合法单身状态；严禁冒用他人身份、发布虚假广告、恶意骚扰或借交友名义从事诈骗、推销等违法违规活动。
              </p>
            </section>
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">二、红娘专属服务与归属机制</h4>
              <p>
                您通过某位红娘专属二维码或名片页提交登记后，系统将为您指派该红娘作为专属服务顾问（受机构服务保护期规则约束），负责资料核实、意向转达、双向约见协调及进度反馈。
              </p>
            </section>
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">三、资料审核与内容规范</h4>
              <p>
                您在「我的主页」提交的资料变更或新增展示照需经红娘审核通过后方可生效，以确保交友圈信息真实、健康、合规。如发现虚假信息或违规行为，平台有权立即下架或注销相关账号。
              </p>
            </section>
            <section>
              <h4 class="mb-1 text-sm font-bold text-slate-900">四、免责与安全提醒</h4>
              <p>
                本平台红娘尽力协助核实嘉宾基础资料与撮合沟通，但线下约见请务必选择公共场所、保护好个人人身与财产安全，切勿轻信任何借钱、投资、转账等要求。
              </p>
            </section>
          </template>
        </div>

        <div class="flex items-center justify-end border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            class="rounded-xl bg-[#C41010] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#A30D0D]"
            @click="emit('close')"
          >
            我已了解
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
