import { clientPost } from '@/api/clientApi';
import type { WechatCopyEventPayload } from '@/types';

/**
 * Fire-and-forget telemetry reporter for C-end matchmaker WeChat copies.
 * Never blocks or throws so clipboard copying remains instant and reliable.
 */
export function reportWechatCopyEvent(payload: WechatCopyEventPayload): void {
  void clientPost('/api/client/events/wechat-copy', payload).catch(() => {
    // Intentionally silent — clipboard UX must never be impacted
  });
}
