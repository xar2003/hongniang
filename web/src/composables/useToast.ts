import { ref, onBeforeUnmount } from 'vue';

export type ToastTone = 'success' | 'error' | 'info';

export function useToast(defaultDurationMs = 2800) {
  const message = ref('');
  const tone = ref<ToastTone>('success');
  let timer: ReturnType<typeof setTimeout> | null = null;

  function clear() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    message.value = '';
  }

  function show(text: string, nextTone: ToastTone = 'success', durationMs = defaultDurationMs) {
    message.value = text;
    tone.value = nextTone;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      message.value = '';
      timer = null;
    }, durationMs);
  }

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer);
  });

  return {
    toastMsg: message,
    toastTone: tone,
    showToast: show,
    clearToast: clear,
  };
}
