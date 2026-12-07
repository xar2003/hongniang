import { ref } from 'vue';
import type { SubmissionPhotoMeta } from '@/types';
import { apiFetchBlob } from '@/api/client';

export function useGuestPhotoBlobs(isOpen: () => boolean) {
  const photoBlobUrls = ref<Record<string, string>>({});
  const loadingPhotos = ref(false);
  const allocatedUrls: string[] = [];
  let loadEpoch = 0;

  function cleanup(): void {
    while (allocatedUrls.length > 0) {
      const u = allocatedUrls.pop();
      if (u) URL.revokeObjectURL(u);
    }
    photoBlobUrls.value = {};
  }

  function cancelAndCleanup(): void {
    loadEpoch += 1;
    loadingPhotos.value = false;
    cleanup();
  }

  async function loadPhotos(photos: SubmissionPhotoMeta[] | undefined): Promise<void> {
    loadEpoch += 1;
    const myEpoch = loadEpoch;
    cleanup();

    const list = photos ?? [];
    if (!list.length) {
      loadingPhotos.value = false;
      return;
    }

    loadingPhotos.value = true;
    try {
      await Promise.all(
        list.map(async (photo) => {
          try {
            const { blob } = await apiFetchBlob(
              `/api/media/${encodeURIComponent(photo.id)}`,
              { type: 'orig' }
            );
            if (myEpoch !== loadEpoch || !isOpen()) return;
            const url = URL.createObjectURL(blob);
            allocatedUrls.push(url);
            photoBlobUrls.value = { ...photoBlobUrls.value, [photo.id]: url };
          } catch {
            // Ignore single photo fetch failure gracefully
          }
        })
      );
    } finally {
      if (myEpoch === loadEpoch) loadingPhotos.value = false;
    }
  }

  return {
    photoBlobUrls,
    loadingPhotos,
    loadPhotos,
    cancelAndCleanup,
  };
}
