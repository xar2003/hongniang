<script setup lang="ts">
import { AlertTriangle, X, Loader2 } from 'lucide-vue-next';

defineProps<{
  open: boolean;
  submitting: boolean;
  beforeDate: string;
  mode: 'photos_only' | 'records_and_photos';
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm'): void;
}>();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="!submitting && emit('close')"
    >
      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-rose-100 overflow-hidden">
        <div class="px-5 py-4 bg-rose-600 text-white flex items-center justify-between">
          <div class="flex items-center gap-2.5">
            <AlertTriangle class="w-5 h-5 shrink-0" />
            <h3 class="font-bold text-base">高危操作二次确认</h3>
          </div>
          <button
            v-if="!submitting"
            type="button"
            class="p-1 rounded-lg text-rose-100 hover:bg-white/15"
            @click="emit('close')"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-5 space-y-4">
          <p class="text-sm text-slate-700 leading-relaxed">
            请最后核对以下清理参数，<strong>删除后的文件无法从服务器恢复</strong>，请务必确保您已完成第一步 ZIP 备份下载并核对无误：
          </p>

          <div class="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs text-slate-700">
            <div class="flex justify-between">
              <span class="text-slate-500">清理截止日期</span>
              <strong class="font-mono text-slate-900">{{ beforeDate }} 之前</strong>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">执行清理模式</span>
              <strong :class="mode === 'records_and_photos' ? 'text-rose-700' : 'text-slate-900'">
                {{
                  mode === 'records_and_photos'
                    ? '同时删除旧记录与照片'
                    : '仅清理旧照片（保留文字记录）'
                }}
              </strong>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500">保护期防撞单指纹</span>
              <strong class="text-emerald-700">完整保留，不受影响</strong>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-1">
            <button
              type="button"
              :disabled="submitting"
              class="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              @click="emit('close')"
            >
              返回再检查
            </button>
            <button
              type="button"
              :disabled="submitting"
              class="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition"
              @click="emit('confirm')"
            >
              <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
              {{ submitting ? '正在清理并压缩数据库...' : '已备份，确认清理' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
