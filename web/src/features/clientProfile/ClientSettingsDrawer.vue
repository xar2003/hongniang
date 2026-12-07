<script setup lang="ts">
import {
  X,
  Sparkles,
  Compass,
  Pencil,
  MessageSquareHeart,
  Ban,
  PauseCircle,
  Lock,
  FileText,
  LogOut,
  ChevronRight,
} from 'lucide-vue-next';
import type { ClientSelfProfile } from '@/types';

export type ClientSettingAction =
  | 'soul'
  | 'values'
  | 'profile'
  | 'posts'
  | 'blocked'
  | 'pause'
  | 'password'
  | 'legal'
  | 'logout';

defineProps<{
  open: boolean;
  profile: ClientSelfProfile;
  unreadBoardReplyCount: number;
  pendingProfileRequestsCount: number;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'select', action: ClientSettingAction): void;
}>();

function choose(action: ClientSettingAction) {
  emit('close');
  emit('select', action);
}
</script>

<template>
  <Teleport to="body">
    <Transition name="spring-drawer">
      <div
        v-if="open"
        class="fixed inset-0 z-[60] bg-stone-950/50 backdrop-blur-xs flex justify-end"
        @click.self="emit('close')"
      >
        <aside
          aria-label="个人设置菜单"
          class="spring-drawer-panel w-[86vw] max-w-sm h-full bg-[#fbf8f5] shadow-2xl border-l border-stone-200/80 flex flex-col overflow-hidden"
        >
          <!-- Drawer Header -->
          <div class="px-5 py-4 bg-white border-b border-stone-100 flex items-center justify-between gap-2 shrink-0">
            <div class="min-w-0">
              <h2 class="text-base font-bold text-stone-900">设置与更多</h2>
              <p class="text-xs text-stone-400 truncate mt-0.5">
                {{ profile.displayTitle }} · {{ profile.guestCode }}
              </p>
            </div>
            <button
              type="button"
              aria-label="关闭设置菜单"
              class="p-2 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-700 min-w-[40px] min-h-[40px] flex items-center justify-center"
              @click="emit('close')"
            >
              <X class="w-5 h-5" />
            </button>
          </div>

          <!-- Scrollable Menu Groups -->
          <div class="flex-1 overflow-y-auto p-4 space-y-5">
            <!-- Group 1: 档案与偏好 -->
            <div class="space-y-2">
              <div class="px-2 text-[11px] font-bold text-stone-400 tracking-wider uppercase">
                档案与偏好
              </div>
              <div class="bg-white rounded-2xl border border-stone-200/75 divide-y divide-stone-100 overflow-hidden shadow-xs">
                <button
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('soul')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <Sparkles class="w-4 h-4 text-[#c8923b] shrink-0" />
                    <span>编辑灵魂档案</span>
                  </span>
                  <ChevronRight class="w-4 h-4 text-stone-300 shrink-0" />
                </button>

                <button
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('values')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <Compass class="w-4 h-4 text-[#c41010] shrink-0" />
                    <span>婚恋三观核心 6 题</span>
                  </span>
                  <ChevronRight class="w-4 h-4 text-stone-300 shrink-0" />
                </button>

                <button
                  v-if="!profile.isPaired"
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('profile')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <Pencil class="w-4 h-4 text-[#c41010] shrink-0" />
                    <span>修改基本资料与照片</span>
                  </span>
                  <span class="inline-flex items-center gap-1.5 shrink-0">
                    <span
                      v-if="pendingProfileRequestsCount > 0"
                      class="px-2 py-0.5 rounded-full bg-[#fdf8ee] border border-[#e8cc92] text-[#9a6b1f] text-[10px] font-bold"
                    >
                      {{ pendingProfileRequestsCount }} 待审
                    </span>
                    <ChevronRight class="w-4 h-4 text-stone-300" />
                  </span>
                </button>

                <button
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('posts')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <MessageSquareHeart class="w-4 h-4 text-[#c41010] shrink-0" />
                    <span>我的全部留言</span>
                  </span>
                  <span class="inline-flex items-center gap-1.5 shrink-0">
                    <span
                      v-if="unreadBoardReplyCount > 0"
                      class="px-2 py-0.5 rounded-full bg-[#c41010] text-white text-[10px] font-bold tabular-nums"
                    >
                      {{ unreadBoardReplyCount }} 新回复
                    </span>
                    <ChevronRight class="w-4 h-4 text-stone-300" />
                  </span>
                </button>
              </div>
            </div>

            <!-- Group 2: 隐私与安全 -->
            <div class="space-y-2">
              <div class="px-2 text-[11px] font-bold text-stone-400 tracking-wider uppercase">
                隐私与安全
              </div>
              <div class="bg-white rounded-2xl border border-stone-200/75 divide-y divide-stone-100 overflow-hidden shadow-xs">
                <button
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('blocked')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <Ban class="w-4 h-4 text-stone-500 shrink-0" />
                    <span>已屏蔽名单</span>
                  </span>
                  <ChevronRight class="w-4 h-4 text-stone-300 shrink-0" />
                </button>

                <button
                  v-if="!profile.isPaired && profile.guestPublicVisible"
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('pause')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <PauseCircle class="w-4 h-4 text-[#c8923b] shrink-0" />
                    <span>暂停展示（暂时隐身）</span>
                  </span>
                  <ChevronRight class="w-4 h-4 text-stone-300 shrink-0" />
                </button>

                <button
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('password')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <Lock class="w-4 h-4 text-stone-600 shrink-0" />
                    <span>修改登录密码</span>
                  </span>
                  <ChevronRight class="w-4 h-4 text-stone-300 shrink-0" />
                </button>

                <button
                  type="button"
                  class="w-full px-4 min-h-[50px] flex items-center justify-between gap-3 hover:bg-[#fbf8f5] transition text-left"
                  @click="choose('legal')"
                >
                  <span class="inline-flex items-center gap-2.5 text-sm font-semibold text-stone-800">
                    <FileText class="w-4 h-4 text-stone-500 shrink-0" />
                    <span>用户协议与隐私政策</span>
                  </span>
                  <ChevronRight class="w-4 h-4 text-stone-300 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          <!-- Bottom Danger Zone: Logout -->
          <div class="p-4 border-t border-stone-200/80 bg-white pb-safe shrink-0">
            <button
              type="button"
              class="w-full min-h-[46px] rounded-xl border border-[#fecaca] bg-[#fef2f2]/80 hover:bg-[#fee2e2] text-[#c41010] text-sm font-semibold inline-flex items-center justify-center gap-2 transition active:scale-[0.99]"
              @click="choose('logout')"
            >
              <LogOut class="w-4 h-4" />
              <span>退出登录</span>
            </button>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>
