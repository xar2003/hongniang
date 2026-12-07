import { ref, reactive, type Ref } from 'vue';
import type { SubmissionItem } from '@/types';
import { apiPut, ApiError } from '@/api/client';
import { copyTextToClipboard } from './profileEditTypes';

interface SubmissionPortalActionsOptions {
  mode: 'matchmaker' | 'admin';
  items: Ref<SubmissionItem[]>;
  detail: Ref<SubmissionItem | null>;
  showToast: (msg: string, tone?: 'success' | 'error') => void;
  getShareQrCode: (item: SubmissionItem) => string;
}

export function useSubmissionPortalActions(opts: SubmissionPortalActionsOptions) {
  const togglingFeaturedMap = reactive<Record<number, boolean>>({});

  const publishModalOpen = ref(false);
  const publishTargetIds = ref<number[]>([]);
  const markPairedModalOpen = ref(false);
  const markPairedTarget = ref<SubmissionItem | null>(null);
  const membershipModalOpen = ref(false);
  const membershipTarget = ref<SubmissionItem | null>(null);
  const deleteModalOpen = ref(false);
  const deleteTarget = ref<SubmissionItem | null>(null);

  function openPublishModalSingle(id: number) {
    publishTargetIds.value = [id];
    publishModalOpen.value = true;
  }

  function openPublishModalBatch(ids: number[], maxCount?: number) {
    if (!ids.length) return;
    if (maxCount && ids.length > maxCount) {
      opts.showToast(`发布工作台单次最多同时处理 ${maxCount} 位嘉宾，已自动载入前 ${maxCount} 位`);
      publishTargetIds.value = ids.slice(0, maxCount);
    } else {
      publishTargetIds.value = [...ids];
    }
    publishModalOpen.value = true;
  }

  function openMarkPaired(item: SubmissionItem) {
    markPairedTarget.value = item;
    markPairedModalOpen.value = true;
  }

  function openMembership(item: SubmissionItem) {
    membershipTarget.value = item;
    membershipModalOpen.value = true;
  }

  function openDelete(item: SubmissionItem) {
    deleteTarget.value = item;
    deleteModalOpen.value = true;
  }

  async function handleToggleFeatured(item: SubmissionItem) {
    if (!item.guestPublicVisible || togglingFeaturedMap[item.id]) return;
    const nextFeatured = !item.isFeatured;
    togglingFeaturedMap[item.id] = true;
    try {
      const res = await apiPut<{ ok: true; item?: SubmissionItem }>(
        `/api/${opts.mode}/submissions/${item.id}/profile`,
        { isFeatured: nextFeatured }
      );
      const resolvedFeatured = res.item ? Boolean(res.item.isFeatured) : nextFeatured;
      const idx = opts.items.value.findIndex((row) => row.id === item.id);
      if (idx >= 0) {
        opts.items.value[idx] = {
          ...opts.items.value[idx],
          ...(res.item ?? {}),
          isFeatured: resolvedFeatured,
        };
      }
      if (opts.detail.value && opts.detail.value.id === item.id) {
        opts.detail.value = {
          ...opts.detail.value,
          ...(res.item ?? {}),
          photos: opts.detail.value.photos,
          extraAnswers: res.item?.extraAnswers ?? opts.detail.value.extraAnswers,
          ownershipLogs: opts.detail.value.ownershipLogs,
          isFeatured: resolvedFeatured,
        };
      }
      opts.showToast(
        resolvedFeatured
          ? `已将「${item.fullName}」设为红娘精选上排置顶`
          : `已取消「${item.fullName}」的红娘精选`
      );
    } catch (err) {
      opts.showToast(
        err instanceof ApiError ? err.message : '更新精选状态失败，请稍后重试',
        'error'
      );
    } finally {
      delete togglingFeaturedMap[item.id];
    }
  }

  async function handleCopyGuestShareLink(item: SubmissionItem) {
    if (!item.guestCode) return;
    const qr = opts.getShareQrCode(item).trim();
    const url = qr
      ? `${window.location.origin}/g/${encodeURIComponent(item.guestCode)}?ref=${encodeURIComponent(qr)}`
      : `${window.location.origin}/g/${encodeURIComponent(item.guestCode)}`;
    const ok = await copyTextToClipboard(url);
    opts.showToast(
      ok ? '已复制单嘉宾专属名片链接，可直接发微信分享' : '复制失败，请手动复制',
      ok ? 'success' : 'error'
    );
  }

  return {
    togglingFeaturedMap,
    publishModalOpen,
    publishTargetIds,
    markPairedModalOpen,
    markPairedTarget,
    membershipModalOpen,
    membershipTarget,
    deleteModalOpen,
    deleteTarget,
    openPublishModalSingle,
    openPublishModalBatch,
    openMarkPaired,
    openMembership,
    openDelete,
    handleToggleFeatured,
    handleCopyGuestShareLink,
  };
}
