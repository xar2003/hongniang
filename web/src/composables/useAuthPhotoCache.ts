import { reactive, onBeforeUnmount } from 'vue';

export interface AuthPhotoCacheOptions {
  /** Returns bearer token for authenticated media requests */
  getToken: () => string | null;
  /** Builds request URL for a photoId and variant */
  buildUrl?: (photoId: string, variant: 'thumb' | 'orig') => string;
}

/**
 * Fetches authenticated photos as Blob object URLs with automatic deduplication
 * and guaranteed URL.revokeObjectURL cleanup on component unmount.
 */
export function useAuthPhotoCache(options: AuthPhotoCacheOptions) {
  const urls = reactive<Record<string, string>>({});
  const inflight = new Map<string, Promise<string | null>>();

  const buildUrl =
    options.buildUrl ??
    ((photoId: string, variant: 'thumb' | 'orig') =>
      `/api/media/${encodeURIComponent(photoId)}?type=${variant}&variant=${variant}`);

  function cacheKey(photoId: string, variant: 'thumb' | 'orig'): string {
    return variant === 'thumb' ? photoId : `${photoId}:orig`;
  }

  async function loadPhoto(
    photoId: string,
    variant: 'thumb' | 'orig' = 'thumb'
  ): Promise<string | null> {
    if (!photoId) return null;
    const key = cacheKey(photoId, variant);
    if (urls[key]) return urls[key];
    const pending = inflight.get(key);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const token = options.getToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch(buildUrl(photoId, variant), { headers });
        if (!res.ok) return null;
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        urls[key] = objectUrl;
        return objectUrl;
      } catch {
        return null;
      } finally {
        inflight.delete(key);
      }
    })();

    inflight.set(key, promise);
    return promise;
  }

  async function prefetchPhotos(photoIds: string[], variant: 'thumb' | 'orig' = 'thumb') {
    const unique = Array.from(new Set(photoIds.filter(Boolean)));
    await Promise.all(unique.map((id) => loadPhoto(id, variant)));
  }

  function getPhotoUrl(photoId: string, variant: 'thumb' | 'orig' = 'thumb'): string {
    if (!photoId) return '';
    return urls[cacheKey(photoId, variant)] ?? '';
  }

  function revokeAll() {
    for (const key of Object.keys(urls)) {
      const val = urls[key];
      if (val && val.startsWith('blob:')) {
        URL.revokeObjectURL(val);
      }
      delete urls[key];
    }
    inflight.clear();
  }

  onBeforeUnmount(() => {
    revokeAll();
  });

  return {
    photoUrls: urls,
    loadPhoto,
    prefetchPhotos,
    getPhotoUrl,
    revokeAll,
  };
}
