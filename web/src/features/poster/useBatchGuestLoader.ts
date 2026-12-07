import { ref } from 'vue';
import type { SubmissionItem } from '@/types';
import { apiFetchBlob, apiGet, ApiError } from '@/api/client';
import {
  getDefaultHonorific,
  sortPhotosShowcaseFirst,
  type BatchGuestConfig,
  type HonorificStylePair,
} from './posterTypes';

const MAX_BATCH_SIZE = 12;

export function useBatchGuestLoader(options: {
  getMode: () => 'matchmaker' | 'admin';
  isOpen: () => boolean;
  getHonorificPair: () => HonorificStylePair;
  onReadyToRender: () => void;
}) {
  const guestConfigs = ref<BatchGuestConfig[]>([]);
  const photoBlobUrls = ref<Record<string, string>>({});
  const loadingGuests = ref(false);
  const loadingPhotos = ref(false);
  const loadError = ref('');

  const allocatedUrls: string[] = [];
  let loadEpoch = 0;

  function cleanupObjectUrls(): void {
    while (allocatedUrls.length > 0) {
      const u = allocatedUrls.pop();
      if (u) URL.revokeObjectURL(u);
    }
    photoBlobUrls.value = {};
  }

  function reset(): void {
    loadEpoch += 1;
    cleanupObjectUrls();
    guestConfigs.value = [];
    loadError.value = '';
    loadingGuests.value = false;
    loadingPhotos.value = false;
  }

  async function loadSelectedGuests(submissionIds: number[]): Promise<void> {
    loadEpoch += 1;
    const myEpoch = loadEpoch;
    cleanupObjectUrls();
    guestConfigs.value = [];
    loadError.value = '';

    const uniqueIds = Array.from(
      new Set(submissionIds.filter((id) => Number.isInteger(id) && id > 0))
    ).slice(0, MAX_BATCH_SIZE);

    if (!uniqueIds.length) {
      loadError.value = '请先勾选至少 1 位嘉宾';
      return;
    }

    loadingGuests.value = true;
    const apiBase =
      options.getMode() === 'admin'
        ? '/api/admin/submissions'
        : '/api/matchmaker/submissions';

    try {
      const results = await Promise.all(
        uniqueIds.map(async (id) => {
          try {
            return await apiGet<SubmissionItem>(`${apiBase}/${id}`);
          } catch {
            return null;
          }
        })
      );
      if (myEpoch !== loadEpoch || !options.isOpen()) return;

      const loaded = results.filter((item): item is SubmissionItem => item !== null);
      if (!loaded.length) {
        loadError.value = '加载所选嘉宾档案失败，请重试';
        return;
      }

      guestConfigs.value = loaded.map((sub) => {
        const orderedPhotos = sortPhotosShowcaseFirst(sub.photos);
        return {
          submission: sub,
          orderedPhotos,
          selectedPhotoId: orderedPhotos.length > 0 ? orderedPhotos[0].id : null,
          displayMode: sub.guestDisplayMode === 'nickname' ? 'nickname' : 'surname',
          honorific:
            (sub.guestHonorific || '').trim() ||
            getDefaultHonorific(sub.gender, options.getHonorificPair()),
          customNickname: (sub.guestNickname || '').trim(),
          expectationText: (sub.partnerExpectation || '').trim(),
        };
      });

      loadingGuests.value = false;

      const allPhotoIds = loaded.flatMap((sub) => (sub.photos ?? []).map((p) => p.id));
      if (allPhotoIds.length > 0) {
        loadingPhotos.value = true;
        await Promise.all(
          allPhotoIds.map(async (photoId) => {
            try {
              const { blob } = await apiFetchBlob(
                `/api/media/${encodeURIComponent(photoId)}`,
                { type: 'orig' }
              );
              if (myEpoch !== loadEpoch || !options.isOpen()) return;
              const url = URL.createObjectURL(blob);
              allocatedUrls.push(url);
              photoBlobUrls.value = { ...photoBlobUrls.value, [photoId]: url };
            } catch {
              // Skip failed photo gracefully
            }
          })
        );
        if (myEpoch === loadEpoch) loadingPhotos.value = false;
      }

      if (myEpoch === loadEpoch && options.isOpen()) {
        options.onReadyToRender();
      }
    } catch (err) {
      if (myEpoch === loadEpoch) {
        loadError.value =
          err instanceof ApiError ? err.message : '加载嘉宾数据失败，请重试';
      }
    } finally {
      if (myEpoch === loadEpoch) {
        loadingGuests.value = false;
        loadingPhotos.value = false;
      }
    }
  }

  return {
    guestConfigs,
    photoBlobUrls,
    loadingGuests,
    loadingPhotos,
    loadError,
    loadSelectedGuests,
    reset,
    cleanupObjectUrls,
  };
}
