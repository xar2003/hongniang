function loadHtmlImage(file: File): Promise<{ img: HTMLImageElement; cleanup: () => void }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, cleanup: () => URL.revokeObjectURL(objectUrl) });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image decode failed'));
    };
    img.src = objectUrl;
  });
}

function buildCompressedName(originalName: string): string {
  const dotIdx = originalName.lastIndexOf('.');
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName || 'photo';
  return `${base}.jpg`;
}

/**
 * Downscales and compresses client-side photos before upload to reduce mobile bandwidth usage.
 * Gracefully falls back to the original File if the browser cannot decode/convert the image.
 */
export async function compressImageFile(
  file: File,
  maxDimension = 1280,
  quality = 0.8
): Promise<File> {
  if (!file || !file.type.startsWith('image/')) {
    return file;
  }

  // Skip animated GIFs or SVG vector images
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return file;
  }

  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  let cleanup: (() => void) | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
        cleanup = () => bitmap.close();
      } catch {
        // Fallback to HTMLImageElement below
      }
    }

    if (!source) {
      const loaded = await loadHtmlImage(file);
      source = loaded.img;
      width = loaded.img.naturalWidth || loaded.img.width;
      height = loaded.img.naturalHeight || loaded.img.height;
      cleanup = loaded.cleanup;
    }

    if (!width || !height) {
      return file;
    }

    const longestSide = Math.max(width, height);
    const needsResize = longestSide > maxDimension;

    // If image is already compact and within target bounds, keep original
    if (!needsResize && file.size <= 300 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
      return file;
    }

    const scale = needsResize ? maxDimension / longestSide : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return file;
    }

    // White backdrop prevents black transparency artifacts when converting PNG -> JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', quality);
    });

    if (!blob) {
      return file;
    }

    // Only replace original if we reduced bytes or downscaled dimensions
    if (!needsResize && blob.size >= file.size) {
      return file;
    }

    return new File([blob], buildCompressedName(file.name), {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (cleanup) {
      try {
        cleanup();
      } catch {
        // ignore cleanup error
      }
    }
  }
}
