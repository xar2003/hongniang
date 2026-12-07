import QRCode from 'qrcode';

export const FONT_SANS =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';

export function normalizeHex(color: string | undefined, fallback = '#e11d48'): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function adjustHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const nr = factor >= 0 ? clamp(r + (255 - r) * factor) : clamp(r * (1 + factor));
  const ng = factor >= 0 ? clamp(g + (255 - g) * factor) : clamp(g * (1 + factor));
  const nb = factor >= 0 ? clamp(b + (255 - b) * factor) : clamp(b * (1 + factor));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}

let cachedLogoImg: HTMLImageElement | null | undefined;

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function loadBrandLogo(): Promise<HTMLImageElement | null> {
  if (cachedLogoImg !== undefined) return cachedLogoImg;
  const img = await loadImage('/logo.png');
  cachedLogoImg = img;
  return img;
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];

  const lines: string[] = [];
  let current = '';

  for (const ch of cleaned) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length === maxLines) {
        break;
      }
    } else {
      current = next;
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  } else if (lines.length === maxLines && current) {
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last}…`;
  }

  return lines;
}

export function wrapMultilineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const paragraphs = (text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);

  if (!paragraphs.length || maxLines <= 0) return [];

  const lines: string[] = [];
  let truncated = false;

  outer: for (let pIdx = 0; pIdx < paragraphs.length; pIdx += 1) {
    const para = paragraphs[pIdx];
    let current = '';
    for (let i = 0; i < para.length; i += 1) {
      const ch = para[i];
      const next = current + ch;
      if (ctx.measureText(next).width > maxWidth && current) {
        lines.push(current);
        current = ch;
        if (lines.length === maxLines) {
          truncated = true;
          break outer;
        }
      } else {
        current = next;
      }
    }
    if (current) {
      if (lines.length < maxLines) {
        lines.push(current);
        if (lines.length === maxLines && pIdx < paragraphs.length - 1) {
          truncated = true;
          break outer;
        }
      } else {
        truncated = true;
        break outer;
      }
    }
  }

  if (truncated && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines;
}

export function truncateSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let cut = clean;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/**
 * Draws an image into (dx, dy, dw, dh) using object-cover semantics (zero distortion).
 * For portrait photos cropped into a wider frame, anchors slightly above center (0.24)
 * so faces and heads are cleanly framed.
 */
export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const srcRatio = iw / ih;
  const dstRatio = dw / dh;

  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (srcRatio > dstRatio) {
    sw = ih * dstRatio;
    sx = (iw - sw) * 0.5;
  } else {
    sh = iw / dstRatio;
    sy = (ih - sh) * 0.24;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

export interface CreateQrCanvasOptions {
  margin?: number;
  adaptiveEcc?: boolean;
  logoImg?: HTMLImageElement | null;
}

export async function createQrCanvas(
  url: string,
  size: number,
  darkColor: string,
  options: CreateQrCanvasOptions = {}
): Promise<HTMLCanvasElement> {
  const margin = options.margin ?? 2;
  const isLongUrl = Boolean(options.adaptiveEcc && url.length > 64);
  const qrCanvas = await new Promise<HTMLCanvasElement>((resolve, reject) => {
    const c = document.createElement('canvas');
    QRCode.toCanvas(
      c,
      url,
      {
        width: size,
        margin,
        errorCorrectionLevel: isLongUrl ? 'Q' : 'H',
        color: {
          dark: darkColor,
          light: '#ffffff',
        },
      },
      (err) => {
        if (err) reject(err);
        else resolve(c);
      }
    );
  });

  const logoImg =
    options.logoImg !== undefined ? options.logoImg : await loadBrandLogo();
  if (logoImg) {
    const qCtx = qrCanvas.getContext('2d');
    if (qCtx) {
      const logoRatio = isLongUrl ? 0.18 : 0.2;
      const boxSize = Math.round(size * logoRatio);
      const pad = Math.max(4, Math.round(size * (options.adaptiveEcc ? 0.02 : 0.012)));
      const bx = Math.round((size - boxSize) / 2);
      const by = Math.round((size - boxSize) / 2);
      const outerRadius = options.adaptiveEcc ? 10 : 14;
      const innerRadius = options.adaptiveEcc ? 7 : 10;
      qCtx.save();
      drawRoundedRect(qCtx, bx - pad, by - pad, boxSize + pad * 2, boxSize + pad * 2, outerRadius);
      qCtx.fillStyle = '#ffffff';
      qCtx.fill();
      drawRoundedRect(qCtx, bx, by, boxSize, boxSize, innerRadius);
      qCtx.clip();
      qCtx.drawImage(logoImg, bx, by, boxSize, boxSize);
      qCtx.restore();
    }
  }

  return qrCanvas;
}

export function drawQrCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  len = 28,
  lineWidth = 5
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + size - len, y);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size, y + len);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x, y + size - len);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x + len, y + size);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + size - len, y + size);
  ctx.lineTo(x + size, y + size);
  ctx.lineTo(x + size, y + size - len);
  ctx.stroke();

  ctx.restore();
}

export function drawEditorialHeartMotif(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  accentColor: string,
  goldColor: string
): void {
  ctx.save();

  ctx.strokeStyle = goldColor;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, 82, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.15;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 130, cy + 54);
  ctx.bezierCurveTo(cx - 60, cy - 30, cx + 40, cy + 88, cx + 110, cy - 42);
  ctx.stroke();

  ctx.fillStyle = accentColor;
  ctx.globalAlpha = 0.11;
  ctx.beginPath();
  const s = 38;
  ctx.moveTo(cx, cy + s * 0.65);
  ctx.bezierCurveTo(cx - s * 1.3, cy - s * 0.1, cx - s * 0.85, cy - s * 1.15, cx, cy - s * 0.42);
  ctx.bezierCurveTo(cx + s * 0.85, cy - s * 1.15, cx + s * 1.3, cy - s * 0.1, cx, cy + s * 0.65);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

export function drawCheckIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 5, y);
  ctx.lineTo(x - 1.5, y + 4);
  ctx.lineTo(x + 6, y - 4.5);
  ctx.stroke();
  ctx.restore();
}

/**
 * Triggers a clean PNG download from a data URL across desktop and mobile browsers.
 */
export function downloadDataUrl(dataUrl: string, filename: string): void {
  try {
    const [header, base64] = dataUrl.split(',');
    const mimeMatch = header?.match(/data:([^;]+);base64/);
    if (mimeMatch && base64) {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: mimeMatch[1] });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      return;
    }
  } catch {
    // Fallback to direct data URL anchor
  }

  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
