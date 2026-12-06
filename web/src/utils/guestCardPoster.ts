import QRCode from 'qrcode';
import type { SubmissionItem } from '@/types';
export { downloadDataUrl } from '@/utils/poster';

export type GuestCardStyle = 'rose' | 'editorial';
export type HonorificStylePair = 'formal' | 'charming' | 'youth';

export const FEMALE_HONORIFIC_PRESETS = ['女士', '美女', '小姐姐'] as const;
export const MALE_HONORIFIC_PRESETS = ['男士', '帅哥', '小哥哥', '先生'] as const;

export interface GuestCardPosterOptions {
  submission: SubmissionItem;
  qrUrl: string;
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
  style: GuestCardStyle;
  photoBlobUrl?: string | null;
  showIncome: boolean;
  showAssets: boolean;
  showMaskedPhone?: boolean;
  honorific?: string;
  customTitle?: string;
  customHeadline?: string;
  customBio?: string;
}

export interface MultiGuestCatalogItem {
  submission: SubmissionItem;
  displayTitle: string;
  photoBlobUrl?: string | null;
  expectationText?: string;
}

export interface MultiGuestCatalogOptions {
  items: MultiGuestCatalogItem[];
  qrUrl: string;
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
  style: GuestCardStyle;
  catalogTitle?: string;
  catalogSubtitle?: string;
  showMaskedPhone: boolean;
  showIncome: boolean;
  showAssets: boolean;
}

interface ThemePalette {
  style: GuestCardStyle;
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  frameStroke: string;
  accent: string;
  accentDark: string;
  accentSoft: string;
  accentBorder: string;
  gold: string;
  goldSoft: string;
  surface: string;
  surfaceBorder: string;
  surfaceShadow: string;
  cellBg: string;
  cellBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  tagBg: string;
  tagBorder: string;
  tagText: string;
  bioBg: string;
  bioBorder: string;
  footerStart: string;
  footerEnd: string;
  footerBorder: string;
  footerTitle: string;
  footerSub: string;
  footerMuted: string;
  footerChipBg: string;
  footerChipText: string;
  qrDark: string;
}

const FONT_SANS =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';

const MAX_CATALOG_CANVAS_HEIGHT = 14000;

const ROSE_PALETTE: ThemePalette = {
  style: 'rose',
  bgStart: '#fffaf7',
  bgMid: '#fdf2ed',
  bgEnd: '#f7e5df',
  frameStroke: 'rgba(198, 148, 114, 0.42)',
  accent: '#c81e4a',
  accentDark: '#9f1239',
  accentSoft: 'rgba(200, 30, 74, 0.09)',
  accentBorder: 'rgba(200, 30, 74, 0.22)',
  gold: '#b8845a',
  goldSoft: 'rgba(184, 132, 90, 0.14)',
  surface: '#ffffff',
  surfaceBorder: 'rgba(200, 155, 125, 0.34)',
  surfaceShadow: 'rgba(130, 45, 65, 0.10)',
  cellBg: '#fffaf8',
  cellBorder: 'rgba(200, 155, 125, 0.25)',
  textPrimary: '#2b161e',
  textSecondary: '#664751',
  textMuted: '#997a83',
  tagBg: '#fff1f3',
  tagBorder: 'rgba(200, 30, 74, 0.20)',
  tagText: '#b01840',
  bioBg: '#fff6f7',
  bioBorder: 'rgba(200, 30, 74, 0.24)',
  footerStart: '#3a1523',
  footerEnd: '#260d17',
  footerBorder: 'rgba(218, 173, 132, 0.42)',
  footerTitle: '#ffffff',
  footerSub: '#f8e3d8',
  footerMuted: '#c5a4ac',
  footerChipBg: 'rgba(255, 240, 232, 0.13)',
  footerChipText: '#fde8dc',
  qrDark: '#260d17',
};

const EDITORIAL_PALETTE: ThemePalette = {
  style: 'editorial',
  bgStart: '#ffffff',
  bgMid: '#fafbfc',
  bgEnd: '#f4f6f9',
  frameStroke: '#e2e8f0',
  accent: '#e11d48',
  accentDark: '#be123c',
  accentSoft: 'rgba(225, 29, 72, 0.08)',
  accentBorder: 'rgba(225, 29, 72, 0.22)',
  gold: '#64748b',
  goldSoft: 'rgba(15, 23, 42, 0.05)',
  surface: '#ffffff',
  surfaceBorder: '#e2e8f0',
  surfaceShadow: 'rgba(15, 23, 42, 0.07)',
  cellBg: '#f8fafc',
  cellBorder: '#e2e8f0',
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#94a3b8',
  tagBg: '#f8fafc',
  tagBorder: '#cbd5e1',
  tagText: '#334155',
  bioBg: '#fff7f8',
  bioBorder: 'rgba(225, 29, 72, 0.24)',
  footerStart: '#0f172a',
  footerEnd: '#1e293b',
  footerBorder: '#334155',
  footerTitle: '#ffffff',
  footerSub: '#e2e8f0',
  footerMuted: '#94a3b8',
  footerChipBg: 'rgba(255, 255, 255, 0.10)',
  footerChipText: '#f1f5f9',
  qrDark: '#0f172a',
};

export function getHonorificPresets(gender: 'male' | 'female'): readonly string[] {
  return gender === 'female' ? FEMALE_HONORIFIC_PRESETS : MALE_HONORIFIC_PRESETS;
}

export function getDefaultHonorific(
  gender: 'male' | 'female',
  pair: HonorificStylePair = 'formal'
): string {
  if (pair === 'charming') {
    return gender === 'female' ? '美女' : '帅哥';
  }
  if (pair === 'youth') {
    return gender === 'female' ? '小姐姐' : '小哥哥';
  }
  return gender === 'female' ? '女士' : '男士';
}

/**
 * Safely derives a birth year (4-digit) if available from birthYear or birthDate.
 */
function extractBirthYear(sub: SubmissionItem): number | null {
  if (
    typeof sub.birthYear === 'number' &&
    Number.isFinite(sub.birthYear) &&
    sub.birthYear >= 1940 &&
    sub.birthYear <= 2020
  ) {
    return Math.trunc(sub.birthYear);
  }
  const dateStr = (sub.birthDate || '').trim();
  const match = dateStr.match(/^(\d{4})/);
  if (match) {
    const parsed = Number(match[1]);
    if (parsed >= 1940 && parsed <= 2020) return parsed;
  }
  return null;
}

/**
 * Safely extracts ONLY the 1-character surname from fullName.
 * STRICT PRIVACY: Never returns full real name.
 */
export function extractGuestSurname(sub: SubmissionItem): string {
  return (sub.fullName || '').trim().slice(0, 1);
}

/**
 * Builds a strictly masked title using ONLY the 1-character surname + custom honorific,
 * optionally prefixed with 2-digit birth year (e.g. "95年 · 张美女" or "张美女").
 */
export function buildSurnameHonorificTitle(
  sub: SubmissionItem,
  honorific: string,
  includeBirthYear = true
): string {
  const cleanSuffix =
    honorific.trim() || (sub.gender === 'female' ? '女士' : '先生');
  const surname = extractGuestSurname(sub);
  const baseName = surname
    ? `${surname}${cleanSuffix}`
    : sub.gender === 'female'
      ? `优质${cleanSuffix}`
      : `优质${cleanSuffix}`;

  if (includeBirthYear) {
    const year = extractBirthYear(sub);
    if (year !== null) {
      const shortYear = String(year).slice(-2);
      return `${shortYear}年 · ${baseName}`;
    }
  }
  return baseName;
}

/**
 * Builds a privacy-safe masked guest title for recommendation cards.
 * STRICT PRIVACY: Never returns fullName, raw phone, guest wechat, or idCard.
 * If an explicit `honorific` option is provided, always formats `姓氏 + 称呼`
 * (optionally prefixed with birth year). Otherwise prefers `guestNickname`,
 * falling back to `95年 · 张女士` / `李先生`.
 */
export function buildMaskedGuestTitle(
  sub: SubmissionItem,
  options?: { honorific?: string; includeBirthYear?: boolean }
): string {
  const customHonorific = options?.honorific?.trim();
  if (customHonorific) {
    return buildSurnameHonorificTitle(
      sub,
      customHonorific,
      options?.includeBirthYear ?? true
    );
  }

  const nickname = (sub.guestNickname || '').trim();
  if (nickname) {
    return nickname;
  }

  const defaultSuffix = sub.gender === 'female' ? '女士' : '先生';
  return buildSurnameHonorificTitle(
    sub,
    defaultSuffix,
    options?.includeBirthYear ?? true
  );
}

/**
 * Defense-in-depth sanitizer ensuring any phone displayed on a poster/export
 * is ALWAYS strictly masked (e.g. 138****8888), never an unmasked 11-digit number.
 */
export function sanitizeMaskedPhone(phoneMasked: string | undefined | null): string {
  const raw = (phoneMasked || '').trim();
  if (!raw) return '';
  if (raw.includes('*')) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
  }
  return '';
}

let cachedLogoImg: HTMLImageElement | null | undefined;

function loadImage(src: string): Promise<HTMLImageElement | null> {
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

async function loadBrandLogo(): Promise<HTMLImageElement | null> {
  if (cachedLogoImg !== undefined) return cachedLogoImg;
  const img = await loadImage('/logo.png');
  cachedLogoImg = img;
  return img;
}

function drawRoundedRect(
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

function wrapMultilineText(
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

function truncateSingleLine(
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
 * For portrait photos cropped into a wider frame, anchors slightly above center (0.26)
 * so faces and heads are cleanly framed.
 */
function drawCoverImage(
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

async function createQrCanvas(
  url: string,
  size: number,
  darkColor: string,
  logoImg: HTMLImageElement | null
): Promise<HTMLCanvasElement> {
  const qrCanvas = await new Promise<HTMLCanvasElement>((resolve, reject) => {
    const c = document.createElement('canvas');
    QRCode.toCanvas(
      c,
      url,
      {
        width: size,
        margin: 1,
        errorCorrectionLevel: 'H',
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

  if (logoImg) {
    const qCtx = qrCanvas.getContext('2d');
    if (qCtx) {
      const boxSize = Math.round(size * 0.21);
      const pad = Math.max(4, Math.round(size * 0.022));
      const bx = Math.round((size - boxSize) / 2);
      const by = Math.round((size - boxSize) / 2);
      qCtx.save();
      drawRoundedRect(qCtx, bx - pad, by - pad, boxSize + pad * 2, boxSize + pad * 2, 10);
      qCtx.fillStyle = '#ffffff';
      qCtx.fill();
      drawRoundedRect(qCtx, bx, by, boxSize, boxSize, 7);
      qCtx.clip();
      qCtx.drawImage(logoImg, bx, by, boxSize, boxSize);
      qCtx.restore();
    }
  }

  return qrCanvas;
}

function drawEditorialHeartMotif(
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

function drawCheckIcon(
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

interface SpecItem {
  label: string;
  value: string;
}

function buildGuestSpecs(
  sub: SubmissionItem,
  showIncome: boolean,
  showAssets: boolean
): SpecItem[] {
  const heightWeightParts: string[] = [];
  if (sub.heightCm) heightWeightParts.push(`${sub.heightCm}cm`);
  if (sub.weightKg) heightWeightParts.push(`${sub.weightKg}kg`);
  const heightWeight = heightWeightParts.length ? heightWeightParts.join(' / ') : '详询红娘';

  const year = extractBirthYear(sub);
  let ageYear = sub.gender === 'female' ? '女嘉宾' : '男嘉宾';
  if (sub.age && year) {
    ageYear = `${sub.age}岁 · ${year}年`;
  } else if (sub.age) {
    ageYear = `${sub.age}岁`;
  } else if (year) {
    ageYear = `${year}年生`;
  }

  const specs: SpecItem[] = [
    { label: '最高学历', value: sub.education?.trim() || '详询红娘' },
    { label: '从事职业', value: sub.occupation?.trim() || '详询红娘' },
    { label: '身高体重', value: heightWeight },
    { label: '婚姻状况', value: sub.maritalStatus?.trim() || '详询红娘' },
    { label: '现居城市', value: sub.city?.trim() || '详询红娘' },
    { label: '年龄年份', value: ageYear },
  ];

  if (showIncome) {
    specs.push({
      label: '年收入区间',
      value: sub.annualIncome?.trim() || '详询红娘',
    });
  }

  if (showAssets) {
    const assetsText = [sub.housingStatus?.trim(), sub.carStatus?.trim()]
      .filter(Boolean)
      .join(' · ');
    specs.push({
      label: '房车情况',
      value: assetsText || '详询红娘',
    });
  }

  return specs;
}

function buildHeroMetaLine(sub: SubmissionItem): string {
  const parts: string[] = [];
  if (sub.city?.trim()) parts.push(sub.city.trim());
  if (sub.age) parts.push(`${sub.age}岁`);
  if (sub.heightCm) parts.push(`${sub.heightCm}cm`);
  if (sub.education?.trim()) parts.push(sub.education.trim());
  if (sub.maritalStatus?.trim() && parts.length < 4) parts.push(sub.maritalStatus.trim());
  if (!parts.length) {
    parts.push(sub.gender === 'female' ? '优质单身女嘉宾' : '优质单身男嘉宾');
  }
  return parts.join(' · ');
}

function buildGuestStatPills(sub: SubmissionItem): string[] {
  const pills: string[] = [];
  if (sub.age) pills.push(`${sub.age}岁`);
  if (sub.heightCm) pills.push(`${sub.heightCm}cm`);
  if (sub.education?.trim()) pills.push(sub.education.trim());
  if (sub.maritalStatus?.trim()) pills.push(sub.maritalStatus.trim());
  if (sub.city?.trim()) pills.push(sub.city.trim());
  if (!pills.length) {
    pills.push(sub.gender === 'female' ? '女嘉宾' : '男嘉宾', '红娘严选');
  }
  return pills.slice(0, 5);
}

function drawConversionFooter(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  qrCanvas: HTMLCanvasElement,
  qrSize: number,
  contentX: number,
  contentW: number,
  footerY: number,
  footerH: number,
  matchmakerName: string,
  contactWechat: string,
  ctaLabel: string,
  privacyFootnote: string
): void {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  drawRoundedRect(ctx, contentX, footerY, contentW, footerH, 28);
  const footGrad = ctx.createLinearGradient(
    contentX,
    footerY,
    contentX + contentW,
    footerY + footerH
  );
  footGrad.addColorStop(0, palette.footerStart);
  footGrad.addColorStop(1, palette.footerEnd);
  ctx.fillStyle = footGrad;
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = palette.footerBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, contentX, footerY, contentW, footerH, 28);
  ctx.stroke();

  const qrBoxSize = 196;
  const qrBoxX = contentX + 22;
  const qrBoxY = footerY + Math.round((footerH - qrBoxSize) / 2);

  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const qrOffset = Math.round((qrBoxSize - qrSize) / 2);
  ctx.drawImage(qrCanvas, qrBoxX + qrOffset, qrBoxY + qrOffset, qrSize, qrSize);

  const rightX = qrBoxX + qrBoxSize + 28;
  const rightW = contentX + contentW - rightX - 24;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.font = `700 31px ${FONT_SANS}`;
  ctx.fillStyle = palette.footerTitle;
  const mmLineY = contactWechat ? footerY + 48 : footerY + 60;
  ctx.fillText(
    truncateSingleLine(ctx, `专属红娘：${matchmakerName}`, rightW),
    rightX,
    mmLineY
  );

  if (contactWechat) {
    const wxText = `红娘微信：${contactWechat}`;
    ctx.font = `500 21px ${FONT_SANS}`;
    const wxDisplay = truncateSingleLine(ctx, wxText, rightW - 28);
    const wxPillW = Math.min(rightW, ctx.measureText(wxDisplay).width + 32);
    const wxPillY = footerY + 80;

    drawRoundedRect(ctx, rightX, wxPillY, wxPillW, 38, 19);
    ctx.fillStyle = palette.footerChipBg;
    ctx.fill();
    ctx.fillStyle = palette.footerChipText;
    ctx.fillText(wxDisplay, rightX + 16, wxPillY + 19);
  }

  const ctaY = contactWechat ? footerY + 132 : footerY + 114;
  const ctaH = 48;
  const ctaGrad = ctx.createLinearGradient(rightX, ctaY, rightX + rightW, ctaY);
  ctaGrad.addColorStop(0, palette.accent);
  ctaGrad.addColorStop(1, '#e11d48');
  drawRoundedRect(ctx, rightX, ctaY, rightW, ctaH, 24);
  ctx.fillStyle = ctaGrad;
  ctx.fill();

  ctx.font = `600 22px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(ctaLabel, rightX + rightW / 2, ctaY + ctaH / 2 + 1, rightW - 20);

  ctx.textAlign = 'left';
  ctx.font = `400 18px ${FONT_SANS}`;
  ctx.fillStyle = palette.footerMuted;
  ctx.fillText(
    truncateSingleLine(ctx, privacyFootnote, rightW),
    rightX + 4,
    footerY + footerH - 28
  );
}

/**
 * Generates an ultra-clean, magazine-grade 900x1400 PNG privacy-masked
 * guest recommendation card via HTML5 Canvas.
 *
 * STRICT PRIVACY GUARANTEE:
 * Never renders submission.fullName, raw phone, submission.wechat, or idCard/idCardMasked.
 * Only renders submission.phoneMasked (e.g. 138****8888) when `showMaskedPhone !== false`.
 */
export async function generateGuestCardDataUrl(
  opts: GuestCardPosterOptions
): Promise<string> {
  const width = 900;
  const height = 1400;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建画布上下文');
  }

  const palette = opts.style === 'editorial' ? EDITORIAL_PALETTE : ROSE_PALETTE;
  const sub = opts.submission;

  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const contactWechat = (opts.contactWechat || '').trim();
  const displayTitle =
    (opts.customTitle || '').trim() ||
    buildMaskedGuestTitle(sub, { honorific: opts.honorific });
  const customHeadline = (opts.customHeadline || '').trim();
  const showMaskedPhone = opts.showMaskedPhone !== false;
  const safeMaskedPhone = showMaskedPhone ? sanitizeMaskedPhone(sub.phoneMasked) : '';

  const bioRaw =
    opts.customBio !== undefined
      ? opts.customBio.trim()
      : (sub.partnerExpectation || '').trim();
  const bioText =
    bioRaw ||
    '真诚寻觅三观契合、温暖踏实的另一半，详细情况与更多生活近照欢迎扫码登记，由专属红娘一对一为您牵线引荐。';

  const [logoImg, photoImg] = await Promise.all([
    loadBrandLogo(),
    opts.photoBlobUrl ? loadImage(opts.photoBlobUrl) : Promise.resolve(null),
  ]);

  const qrSize = 180;
  const qrUrlSafe = (opts.qrUrl || window.location.origin).trim();
  const qrCanvas = await createQrCanvas(qrUrlSafe, qrSize, palette.qrDark, logoImg);

  // =========================================================================
  // 1. Canvas Background & Editorial Frame
  // =========================================================================
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, palette.bgStart);
  bgGrad.addColorStop(0.55, palette.bgMid);
  bgGrad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  if (palette.style === 'rose') {
    const auraTop = ctx.createRadialGradient(width - 90, 90, 20, width - 90, 90, 380);
    auraTop.addColorStop(0, 'rgba(200, 30, 74, 0.08)');
    auraTop.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = auraTop;
    ctx.fillRect(0, 0, width, 520);

    const auraBottom = ctx.createRadialGradient(110, height - 240, 20, 110, height - 240, 360);
    auraBottom.addColorStop(0, 'rgba(184, 132, 90, 0.12)');
    auraBottom.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = auraBottom;
    ctx.fillRect(0, height - 600, width, 600);

    ctx.strokeStyle = palette.frameStroke;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 20, 20, width - 40, height - 40, 30);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(198, 148, 114, 0.20)';
    ctx.lineWidth = 1;
    drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 24);
    ctx.stroke();
  } else {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, width, 10);

    ctx.strokeStyle = palette.frameStroke;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, 22, 26, width - 44, height - 48, 24);
    ctx.stroke();
  }

  const contentX = 48;
  const contentW = width - contentX * 2; // 804

  // =========================================================================
  // 2. Top Brand Strip
  // =========================================================================
  const brandY = 50;
  const logoSize = 52;

  ctx.save();
  ctx.shadowColor = palette.surfaceShadow;
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, contentX, brandY, logoSize, logoSize, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, contentX, brandY, logoSize, logoSize, 14);
    ctx.clip();
    ctx.drawImage(logoImg, contentX, brandY, logoSize, logoSize);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, contentX, brandY, logoSize, logoSize, 14);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('缘', contentX + logoSize / 2, brandY + logoSize / 2 + 1);
  }

  ctx.strokeStyle = palette.surfaceBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, contentX, brandY, logoSize, logoSize, 14);
  ctx.stroke();

  const orgTextX = contentX + logoSize + 14;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 27px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  const maxOrgW = sub.idCardVerifiedFormat ? 290 : 410;
  ctx.fillText(truncateSingleLine(ctx, orgName, maxOrgW), orgTextX, brandY + 18);

  ctx.font = `500 14px ${FONT_SANS}`;
  ctx.fillStyle = palette.textMuted;
  ctx.fillText('高端一对一实名婚恋 · 严选优质单身', orgTextX, brandY + 42);

  let rightCursorX = contentX + contentW;

  const recLabel = '精选优质嘉宾推荐';
  ctx.font = `600 19px ${FONT_SANS}`;
  const recPillW = ctx.measureText(recLabel).width + 36;
  const recPillH = 38;
  const recPillX = rightCursorX - recPillW;
  const recPillY = brandY + 7;

  const pillGrad = ctx.createLinearGradient(recPillX, recPillY, recPillX + recPillW, recPillY);
  pillGrad.addColorStop(0, palette.accent);
  pillGrad.addColorStop(1, palette.accentDark);
  drawRoundedRect(ctx, recPillX, recPillY, recPillW, recPillH, 19);
  ctx.fillStyle = pillGrad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(recLabel, recPillX + recPillW / 2, recPillY + recPillH / 2 + 1);

  rightCursorX = recPillX - 10;

  if (sub.idCardVerifiedFormat) {
    const verLabel = '实名格式核验';
    ctx.font = `600 17px ${FONT_SANS}`;
    const verTextW = ctx.measureText(verLabel).width;
    const verPillW = verTextW + 44;
    const verPillH = 38;
    const verPillX = rightCursorX - verPillW;
    const verPillY = brandY + 7;

    drawRoundedRect(ctx, verPillX, verPillY, verPillW, verPillH, 19);
    ctx.fillStyle = '#ecfdf5';
    ctx.fill();
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawCheckIcon(ctx, verPillX + 18, verPillY + verPillH / 2, '#059669');
    ctx.fillStyle = '#047857';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(verLabel, verPillX + 30, verPillY + verPillH / 2 + 1);
  }

  // =========================================================================
  // 3. Hero Section (Photo Card OR Magazine Typographic Guest Card)
  // =========================================================================
  const heroY = 124;
  let heroBottomY: number;

  if (photoImg) {
    const heroH = 468;
    heroBottomY = heroY + heroH;

    ctx.save();
    ctx.shadowColor = palette.surfaceShadow;
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;
    drawRoundedRect(ctx, contentX, heroY, contentW, heroH, 28);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, contentX, heroY, contentW, heroH, 28);
    ctx.clip();

    ctx.fillStyle = palette.style === 'rose' ? '#f5e6e0' : '#f1f5f9';
    ctx.fillRect(contentX, heroY, contentW, heroH);
    drawCoverImage(ctx, photoImg, contentX, heroY, contentW, heroH);

    const scrimGrad = ctx.createLinearGradient(0, heroY + heroH * 0.44, 0, heroBottomY);
    scrimGrad.addColorStop(0, 'rgba(18, 10, 14, 0)');
    scrimGrad.addColorStop(0.54, 'rgba(18, 10, 14, 0.50)');
    scrimGrad.addColorStop(1, 'rgba(18, 10, 14, 0.86)');
    ctx.fillStyle = scrimGrad;
    ctx.fillRect(contentX, heroY + heroH * 0.44, contentW, heroH * 0.56);

    if (customHeadline) {
      ctx.font = `600 19px ${FONT_SANS}`;
      const hlText = truncateSingleLine(ctx, customHeadline, contentW - 96);
      const hlW = ctx.measureText(hlText).width + 34;
      const hlX = contentX + 24;
      const hlY = heroY + 24;
      drawRoundedRect(ctx, hlX, hlY, hlW, 38, 19);
      ctx.fillStyle = 'rgba(20, 14, 18, 0.54)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(hlText, hlX + 17, hlY + 19);
    }

    // Frosted bottom info card
    const badgeX = contentX + 22;
    const badgeW = contentW - 44;
    const badgeH = 108;
    const badgeY = heroBottomY - badgeH - 20;

    drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 20);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Right top: Gender tag pill
    const genderLabel = sub.gender === 'female' ? '女嘉宾' : '男嘉宾';
    ctx.font = `600 18px ${FONT_SANS}`;
    const gPillW = ctx.measureText(genderLabel).width + 30;
    const gPillX = badgeX + badgeW - gPillW - 22;
    const gPillY = badgeY + 18;
    drawRoundedRect(ctx, gPillX, gPillY, gPillW, 32, 16);
    ctx.fillStyle =
      sub.gender === 'female' ? 'rgba(225, 29, 72, 0.85)' : 'rgba(14, 116, 144, 0.88)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(genderLabel, gPillX + gPillW / 2, gPillY + 16);

    // Optional right bottom: Masked phone pill
    let metaMaxW = badgeW - 48;
    if (safeMaskedPhone) {
      const phoneLabel = `脱敏手机 ${safeMaskedPhone}`;
      ctx.font = `600 18px ${FONT_SANS}`;
      const pPillW = ctx.measureText(phoneLabel).width + 28;
      const pPillX = badgeX + badgeW - pPillW - 22;
      const pPillY = badgeY + 60;
      drawRoundedRect(ctx, pPillX, pPillY, pPillW, 32, 16);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#fef2f2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(phoneLabel, pPillX + pPillW / 2, pPillY + 16);
      metaMaxW = pPillX - (badgeX + 24) - 16;
    }

    // Left top: Title
    const titleMaxW = badgeW - gPillW - 64;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 37px ${FONT_SANS}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(
      truncateSingleLine(ctx, displayTitle, titleMaxW),
      badgeX + 24,
      badgeY + 35
    );

    // Left bottom: Meta line
    ctx.font = `500 21px ${FONT_SANS}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillText(
      truncateSingleLine(ctx, buildHeroMetaLine(sub), Math.max(180, metaMaxW)),
      badgeX + 24,
      badgeY + 77
    );

    ctx.restore();

    ctx.strokeStyle = palette.surfaceBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, contentX, heroY, contentW, heroH, 28);
    ctx.stroke();
  } else {
    const heroH = 356;
    heroBottomY = heroY + heroH;

    ctx.save();
    ctx.shadowColor = palette.surfaceShadow;
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    drawRoundedRect(ctx, contentX, heroY, contentW, heroH, 28);
    const heroGrad = ctx.createLinearGradient(contentX, heroY, contentX + contentW, heroBottomY);
    if (palette.style === 'rose') {
      heroGrad.addColorStop(0, '#ffffff');
      heroGrad.addColorStop(0.55, '#fff5f2');
      heroGrad.addColorStop(1, '#fce7e4');
    } else {
      heroGrad.addColorStop(0, '#ffffff');
      heroGrad.addColorStop(1, '#f8fafc');
    }
    ctx.fillStyle = heroGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, contentX, heroY, contentW, heroH, 28);
    ctx.clip();

    ctx.fillStyle = palette.accent;
    ctx.fillRect(contentX, heroY, 8, heroH);

    drawEditorialHeartMotif(
      ctx,
      contentX + contentW - 118,
      heroY + 114,
      palette.accent,
      palette.gold
    );

    // Top eyebrow row: left eyebrow pill + right optional masked phone pill
    const eyebrowText =
      sub.gender === 'female' ? 'FEATURED GUEST · 优质女嘉宾档案' : 'FEATURED GUEST · 优质男嘉宾档案';
    ctx.font = `600 17px ${FONT_SANS}`;
    const ebW = ctx.measureText(eyebrowText).width + 32;
    drawRoundedRect(ctx, contentX + 44, heroY + 34, ebW, 34, 17);
    ctx.fillStyle = palette.accentSoft;
    ctx.fill();
    ctx.strokeStyle = palette.accentBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(eyebrowText, contentX + 60, heroY + 51);

    if (safeMaskedPhone) {
      const phoneLabel = `脱敏手机：${safeMaskedPhone}`;
      ctx.font = `600 18px ${FONT_SANS}`;
      const pW = ctx.measureText(phoneLabel).width + 30;
      const pX = contentX + contentW - pW - 36;
      drawRoundedRect(ctx, pX, heroY + 33, pW, 36, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = palette.surfaceBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(phoneLabel, pX + pW / 2, heroY + 51);
    }

    ctx.textAlign = 'left';
    ctx.font = `700 56px ${FONT_SANS}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(
      truncateSingleLine(ctx, displayTitle, contentW - 120),
      contentX + 44,
      heroY + 126
    );

    const subHeadline =
      customHeadline || '真实资料经专属红娘核验 · 隐私已脱敏保护，诚寻良缘';
    ctx.font = `500 22px ${FONT_SANS}`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(
      truncateSingleLine(ctx, subHeadline, contentW - 96),
      contentX + 44,
      heroY + 184
    );

    ctx.strokeStyle = palette.cellBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentX + 44, heroY + 220);
    ctx.lineTo(contentX + contentW - 44, heroY + 220);
    ctx.stroke();

    const statPills = buildGuestStatPills(sub);
    ctx.font = `600 22px ${FONT_SANS}`;
    let pillX = contentX + 44;
    let pillY = heroY + 248;
    const pillH = 48;
    const maxPillRight = contentX + contentW - 44;

    for (const label of statPills) {
      const pw = Math.min(220, ctx.measureText(label).width + 38);
      if (pillX + pw > maxPillRight && pillX > contentX + 44) {
        pillX = contentX + 44;
        pillY += pillH + 10;
      }
      if (pillY + pillH > heroBottomY - 14) break;

      drawRoundedRect(ctx, pillX, pillY, pw, pillH, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = palette.accentBorder;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateSingleLine(ctx, label, pw - 20), pillX + pw / 2, pillY + pillH / 2 + 1);
      pillX += pw + 12;
    }

    ctx.restore();

    ctx.strokeStyle = palette.surfaceBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, contentX, heroY, contentW, heroH, 28);
    ctx.stroke();
  }

  // =========================================================================
  // 4. Structured Profile Highlights + Prominent 求偶标准/择偶期望
  // =========================================================================
  const footerY = 1122;
  const footerH = 234;
  const sectionEndY = footerY - 22; // 1100

  let cursorY = heroBottomY + 20;
  const specs = buildGuestSpecs(sub, opts.showIncome, opts.showAssets);
  const rowCount = Math.ceil(specs.length / 2);
  const colGap = 14;
  const colW = (contentW - colGap) / 2;
  const rowH = photoImg ? (rowCount >= 4 ? 48 : 54) : 56;
  const rowGap = 10;

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const rowIdx = Math.floor(i / 2);
    const colIdx = i % 2;
    const isLastOdd = i === specs.length - 1 && specs.length % 2 === 1;

    const cellX = contentX + (isLastOdd ? 0 : colIdx * (colW + colGap));
    const cellY = cursorY + rowIdx * (rowH + rowGap);
    const cellW = isLastOdd ? contentW : colW;

    drawRoundedRect(ctx, cellX, cellY, cellW, rowH, 16);
    ctx.fillStyle = palette.cellBg;
    ctx.fill();
    ctx.strokeStyle = palette.cellBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cellX + 20, cellY + rowH / 2, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `500 19px ${FONT_SANS}`;
    ctx.fillStyle = palette.textMuted;
    ctx.fillText(spec.label, cellX + 32, cellY + rowH / 2 + 1);

    const labelW = ctx.measureText(spec.label).width;
    const maxValW = cellW - labelW - 64;
    ctx.textAlign = 'right';
    ctx.font = `600 21px ${FONT_SANS}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.fillText(
      truncateSingleLine(ctx, spec.value, maxValW),
      cellX + cellW - 20,
      cellY + rowH / 2 + 1
    );
  }

  cursorY += rowCount * rowH + Math.max(0, rowCount - 1) * rowGap + 14;

  // Personality tags (guestTags) if present
  const guestTags = (sub.guestTags || []).map((t) => t.trim()).filter(Boolean);
  if (guestTags.length > 0) {
    const tagH = 34;
    const tagGap = 10;
    const maxTagRows = photoImg ? 1 : 2;
    let tagRow = 0;
    let tx = contentX;
    const maxRight = contentX + contentW;

    ctx.font = `600 18px ${FONT_SANS}`;
    for (let i = 0; i < guestTags.length; i += 1) {
      const text = `# ${guestTags[i]}`;
      const tw = Math.min(240, ctx.measureText(text).width + 28);

      if (tx + tw > maxRight && tx > contentX) {
        if (tagRow + 1 >= maxTagRows) {
          const remaining = guestTags.length - i;
          const moreLabel = `+${remaining}`;
          const mw = ctx.measureText(moreLabel).width + 24;
          if (tx + mw <= maxRight) {
            drawRoundedRect(ctx, tx, cursorY + tagRow * (tagH + 8), mw, tagH, 17);
            ctx.fillStyle = palette.goldSoft;
            ctx.fill();
            ctx.fillStyle = palette.textSecondary;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(moreLabel, tx + mw / 2, cursorY + tagRow * (tagH + 8) + tagH / 2 + 1);
          }
          break;
        }
        tagRow += 1;
        tx = contentX;
      }

      const ty = cursorY + tagRow * (tagH + 8);
      drawRoundedRect(ctx, tx, ty, tw, tagH, 17);
      ctx.fillStyle = palette.tagBg;
      ctx.fill();
      ctx.strokeStyle = palette.tagBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = palette.tagText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateSingleLine(ctx, text, tw - 16), tx + tw / 2, ty + tagH / 2 + 1);

      tx += tw + tagGap;
    }

    cursorY += (tagRow + 1) * tagH + tagRow * 8 + 14;
  }

  // Prominent Highlighted 「求偶标准 / 择偶期望」 Card
  const bioH = Math.max(138, sectionEndY - cursorY);
  if (bioH >= 100) {
    ctx.save();
    ctx.shadowColor = palette.surfaceShadow;
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    drawRoundedRect(ctx, contentX, cursorY, contentW, bioH, 22);
    ctx.fillStyle = palette.bioBg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRect(ctx, contentX, cursorY, contentW, bioH, 22);
    ctx.clip();
    // Prominent crimson left accent stripe
    ctx.fillStyle = palette.accent;
    ctx.fillRect(contentX, cursorY, 7, bioH);
    ctx.restore();

    ctx.strokeStyle = palette.bioBorder;
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, contentX, cursorY, contentW, bioH, 22);
    ctx.stroke();

    // Highlighted label badge
    const bioHeading = '求偶标准 / 择偶期望';
    ctx.font = `700 20px ${FONT_SANS}`;
    const headingPillW = ctx.measureText(bioHeading).width + 28;
    drawRoundedRect(ctx, contentX + 26, cursorY + 18, headingPillW, 34, 17);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bioHeading, contentX + 26 + headingPillW / 2, cursorY + 35);

    ctx.font = `700 54px Georgia, serif`;
    ctx.fillStyle = palette.accentSoft;
    ctx.textAlign = 'right';
    ctx.fillText('“', contentX + contentW - 22, cursorY + 46);

    const bodyTop = cursorY + 66;
    const lineHeight = 33;
    const availLines = Math.max(2, Math.floor((bioH - 76) / lineHeight));
    ctx.font = `500 22px ${FONT_SANS}`;
    ctx.fillStyle = palette.textPrimary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';

    const bioLines = wrapMultilineText(ctx, bioText, contentW - 58, availLines);
    for (let i = 0; i < bioLines.length; i += 1) {
      ctx.fillText(bioLines[i], contentX + 28, bodyTop + i * lineHeight);
    }
  }

  // =========================================================================
  // 5. Bottom Conversion Footer
  // =========================================================================
  drawConversionFooter(
    ctx,
    palette,
    qrCanvas,
    qrSize,
    contentX,
    contentW,
    footerY,
    footerH,
    matchmakerName,
    contactWechat,
    '微信长按识别 / 扫码登记联系红娘牵线',
    '信息已脱敏 · 仅限真实婚恋交友'
  );

  return canvas.toDataURL('image/png');
}

interface MeasuredCatalogCard {
  item: MultiGuestCatalogItem;
  photoImg: HTMLImageElement | null;
  statPills: string[];
  statRowsCount: number;
  metaLine: string;
  maskedPhone: string;
  expectationLines: string[];
  cardHeight: number;
}

/**
 * Generates a gorgeous 900px-wide multi-guest showcase compilation PNG (1~12 guests),
 * dynamically adapting canvas height (safely capped <= 14000px).
 *
 * STRICT PRIVACY GUARANTEE:
 * Never renders fullName, raw phone, guest wechat, or idCard/idCardMasked.
 */
export async function generateMultiGuestCatalogDataUrl(
  opts: MultiGuestCatalogOptions
): Promise<string> {
  const safeItems = opts.items.slice(0, 12);
  if (!safeItems.length) {
    throw new Error('请至少选择 1 位嘉宾');
  }

  const width = 900;
  const contentX = 44;
  const contentW = width - contentX * 2; // 812
  const palette = opts.style === 'editorial' ? EDITORIAL_PALETTE : ROSE_PALETTE;

  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const contactWechat = (opts.contactWechat || '').trim();
  const catalogTitle = (opts.catalogTitle || '精选优质单身嘉宾推荐').trim();
  const catalogSubtitle = (
    opts.catalogSubtitle ||
    '真实资料红娘严选 · 隐私严格脱敏 · 扫码联系专属红娘一对一牵线'
  ).trim();

  // Load logo, all selected photos, and QR code in parallel
  const [logoImg, ...photoImgs] = await Promise.all([
    loadBrandLogo(),
    ...safeItems.map((it) =>
      it.photoBlobUrl ? loadImage(it.photoBlobUrl) : Promise.resolve(null)
    ),
  ]);

  const qrSize = 180;
  const qrUrlSafe = (opts.qrUrl || window.location.origin).trim();
  const qrCanvas = await createQrCanvas(qrUrlSafe, qrSize, palette.qrDark, logoImg);

  // Measure each guest card dynamically using an offscreen measure canvas
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('无法创建画布上下文');
  }

  const cardPad = 22;
  const photoW = 216;
  const photoH = 264;
  const rightColW = contentW - cardPad * 2 - photoW - 22; // 530
  const expTextMaxW = rightColW - 34;

  const measuredCards: MeasuredCatalogCard[] = safeItems.map((item, idx) => {
    const sub = item.submission;
    const statPills = buildGuestStatPills(sub);

    // Measure stat pills row count
    mCtx.font = `600 18px ${FONT_SANS}`;
    let px = 0;
    let statRowsCount = 1;
    for (const pill of statPills) {
      const pw = Math.min(180, mCtx.measureText(pill).width + 24);
      if (px + pw > rightColW && px > 0) {
        statRowsCount += 1;
        px = 0;
      }
      px += pw + 8;
    }
    statRowsCount = Math.min(2, statRowsCount);

    // Build optional secondary meta line (occupation / income / assets)
    const metaParts: string[] = [];
    if (sub.occupation?.trim()) metaParts.push(`职业：${sub.occupation.trim()}`);
    if (opts.showIncome && sub.annualIncome?.trim()) {
      metaParts.push(`年收入：${sub.annualIncome.trim()}`);
    }
    if (opts.showAssets) {
      const assets = [sub.housingStatus?.trim(), sub.carStatus?.trim()]
        .filter(Boolean)
        .join('/');
      if (assets) metaParts.push(`房车：${assets}`);
    }
    const metaLine = metaParts.join('  ·  ');

    const maskedPhone = opts.showMaskedPhone
      ? sanitizeMaskedPhone(sub.phoneMasked)
      : '';

    const expRaw =
      item.expectationText !== undefined
        ? item.expectationText.trim()
        : (sub.partnerExpectation || '').trim();
    const expCopy =
      expRaw || '诚意寻觅三观合拍、温暖踏实的另一半，详细资料欢迎联系红娘了解。';

    mCtx.font = `500 19px ${FONT_SANS}`;
    const expectationLines = wrapMultilineText(mCtx, expCopy, expTextMaxW, 4);

    // Compute exact vertical stack height of right column
    const titleBlockH = 42;
    const pillsBlockH = statRowsCount * 32 + (statRowsCount - 1) * 8 + 12;
    const metaBlockH = metaLine ? 30 : 0;
    const expBoxH = 42 + Math.max(1, expectationLines.length) * 28 + 14;
    const rightTotalH = titleBlockH + pillsBlockH + metaBlockH + expBoxH;
    const leftTotalH = photoH + (sub.idCardVerifiedFormat ? 34 : 0);

    const cardHeight = Math.max(leftTotalH, rightTotalH) + cardPad * 2;

    return {
      item,
      photoImg: photoImgs[idx] || null,
      statPills,
      statRowsCount,
      metaLine,
      maskedPhone,
      expectationLines,
      cardHeight,
    };
  });

  const headerH = 242;
  const cardGap = 22;
  const cardsTotalH =
    measuredCards.reduce((sum, c) => sum + c.cardHeight, 0) +
    Math.max(0, measuredCards.length - 1) * cardGap;
  const footerH = 234;
  const bottomPad = 48;

  const rawTotalH = headerH + cardsTotalH + 28 + footerH + bottomPad;
  const height = Math.min(MAX_CATALOG_CANVAS_HEIGHT, rawTotalH);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建画布上下文');
  }

  // =========================================================================
  // 1. Background & Outer Frame
  // =========================================================================
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, palette.bgStart);
  bgGrad.addColorStop(0.5, palette.bgMid);
  bgGrad.addColorStop(1, palette.bgEnd);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  if (palette.style === 'rose') {
    const auraTop = ctx.createRadialGradient(width - 90, 90, 20, width - 90, 90, 420);
    auraTop.addColorStop(0, 'rgba(200, 30, 74, 0.09)');
    auraTop.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = auraTop;
    ctx.fillRect(0, 0, width, 540);

    ctx.strokeStyle = palette.frameStroke;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 18, 18, width - 36, height - 36, 28);
    ctx.stroke();
  } else {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, width, 10);

    ctx.strokeStyle = palette.frameStroke;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, 20, 24, width - 40, height - 44, 24);
    ctx.stroke();
  }

  // =========================================================================
  // 2. Magazine Header
  // =========================================================================
  const topY = 46;
  const logoSize = 52;

  ctx.save();
  ctx.shadowColor = palette.surfaceShadow;
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, contentX, topY, logoSize, logoSize, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, contentX, topY, logoSize, logoSize, 14);
    ctx.clip();
    ctx.drawImage(logoImg, contentX, topY, logoSize, logoSize);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, contentX, topY, logoSize, logoSize, 14);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('缘', contentX + logoSize / 2, topY + logoSize / 2 + 1);
  }

  ctx.strokeStyle = palette.surfaceBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, contentX, topY, logoSize, logoSize, 14);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 26px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText(truncateSingleLine(ctx, orgName, 440), contentX + logoSize + 14, topY + 18);

  ctx.font = `500 14px ${FONT_SANS}`;
  ctx.fillStyle = palette.textMuted;
  ctx.fillText('EXCLUSIVE MATCHMAKING CATALOG · 精选嘉宾合集', contentX + logoSize + 14, topY + 41);

  // Right count pill
  const countLabel = `本期精选 · ${measuredCards.length} 位嘉宾`;
  ctx.font = `600 19px ${FONT_SANS}`;
  const countPillW = ctx.measureText(countLabel).width + 36;
  const countPillX = contentX + contentW - countPillW;
  const countGrad = ctx.createLinearGradient(
    countPillX,
    topY + 7,
    countPillX + countPillW,
    topY + 7
  );
  countGrad.addColorStop(0, palette.accent);
  countGrad.addColorStop(1, palette.accentDark);
  drawRoundedRect(ctx, countPillX, topY + 7, countPillW, 38, 19);
  ctx.fillStyle = countGrad;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(countLabel, countPillX + countPillW / 2, topY + 27);

  // Main Catalog Title & Subtitle
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 44px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText(truncateSingleLine(ctx, catalogTitle, contentW - 20), width / 2, 152);

  ctx.font = `500 20px ${FONT_SANS}`;
  ctx.fillStyle = palette.textSecondary;
  ctx.fillText(truncateSingleLine(ctx, catalogSubtitle, contentW - 20), width / 2, 198);

  // Decorative divider
  ctx.strokeStyle = palette.surfaceBorder;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(contentX, 226);
  ctx.lineTo(width / 2 - 24, 226);
  ctx.moveTo(width / 2 + 24, 226);
  ctx.lineTo(contentX + contentW, 226);
  ctx.stroke();

  ctx.fillStyle = palette.accent;
  ctx.save();
  ctx.translate(width / 2, 226);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-5, -5, 10, 10);
  ctx.restore();

  // =========================================================================
  // 3. Guest Editorial Horizontal Cards
  // =========================================================================
  let cursorY = headerH;
  const maxContentBottom = height - footerH - bottomPad - 20;

  for (let i = 0; i < measuredCards.length; i += 1) {
    const card = measuredCards[i];
    if (cursorY + card.cardHeight > maxContentBottom) break;

    const sub = card.item.submission;
    const cardY = cursorY;

    // Card surface + soft shadow
    ctx.save();
    ctx.shadowColor = palette.surfaceShadow;
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, contentX, cardY, contentW, card.cardHeight, 24);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = palette.surfaceBorder;
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, contentX, cardY, contentW, card.cardHeight, 24);
    ctx.stroke();

    // Left: Featured Photo with red-badge frame (or clean gender monogram card)
    const photoX = contentX + cardPad;
    const photoY = cardY + cardPad;

    ctx.save();
    drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 18);
    ctx.clip();

    if (card.photoImg) {
      ctx.fillStyle = palette.style === 'rose' ? '#f5e6e0' : '#f1f5f9';
      ctx.fillRect(photoX, photoY, photoW, photoH);
      drawCoverImage(ctx, card.photoImg, photoX, photoY, photoW, photoH);
    } else {
      const monoGrad = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY + photoH);
      if (sub.gender === 'female') {
        monoGrad.addColorStop(0, '#fff1f2');
        monoGrad.addColorStop(1, '#ffe4e6');
      } else {
        monoGrad.addColorStop(0, '#f0f9ff');
        monoGrad.addColorStop(1, '#e0f2fe');
      }
      ctx.fillStyle = monoGrad;
      ctx.fillRect(photoX, photoY, photoW, photoH);

      // Decorative circle + surname initial
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(photoX + photoW / 2, photoY + photoH / 2 - 14, 54, 0, Math.PI * 2);
      ctx.fill();

      const monogram = extractGuestSurname(sub) || (sub.gender === 'female' ? '女' : '男');
      ctx.font = `700 50px ${FONT_SANS}`;
      ctx.fillStyle = sub.gender === 'female' ? '#be123c' : '#0369a1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(monogram, photoX + photoW / 2, photoY + photoH / 2 - 12);

      ctx.font = `500 17px ${FONT_SANS}`;
      ctx.fillStyle = sub.gender === 'female' ? '#9f1239' : '#0c4a6e';
      ctx.fillText(
        sub.gender === 'female' ? '优质女嘉宾 · 详询看照' : '优质男嘉宾 · 详询看照',
        photoX + photoW / 2,
        photoY + photoH - 36
      );
    }

    // Top-left red-badge numbering tag (NO.01)
    const numLabel = `NO.${String(i + 1).padStart(2, '0')}`;
    ctx.font = `700 16px ${FONT_SANS}`;
    const numW = ctx.measureText(numLabel).width + 22;
    drawRoundedRect(ctx, photoX + 10, photoY + 10, numW, 28, 14);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numLabel, photoX + 10 + numW / 2, photoY + 25);

    ctx.restore();

    // Red-accent photo border frame
    ctx.strokeStyle = palette.accentBorder;
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 18);
    ctx.stroke();

    // Optional verified format badge under photo
    if (sub.idCardVerifiedFormat) {
      const verY = photoY + photoH + 10;
      drawRoundedRect(ctx, photoX + 18, verY, photoW - 36, 26, 13);
      ctx.fillStyle = '#ecfdf5';
      ctx.fill();
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      drawCheckIcon(ctx, photoX + 36, verY + 13, '#059669');
      ctx.font = `600 15px ${FONT_SANS}`;
      ctx.fillStyle = '#047857';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('实名格式核验', photoX + 48, verY + 14);
    }

    // Right Column
    const rx = photoX + photoW + 22;
    let ry = cardY + cardPad;

    // Row 1: Display Title + Gender Pill + Right-aligned Masked Phone Pill
    let rightEdge = rx + rightColW;
    if (card.maskedPhone) {
      const pLabel = `手机 ${card.maskedPhone}`;
      ctx.font = `600 17px ${FONT_SANS}`;
      const pW = ctx.measureText(pLabel).width + 24;
      const pX = rightEdge - pW;
      drawRoundedRect(ctx, pX, ry + 3, pW, 32, 16);
      ctx.fillStyle = palette.cellBg;
      ctx.fill();
      ctx.strokeStyle = palette.cellBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = palette.textSecondary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pLabel, pX + pW / 2, ry + 20);
      rightEdge = pX - 10;
    }

    const genderText = sub.gender === 'female' ? '女' : '男';
    ctx.font = `700 16px ${FONT_SANS}`;
    const gW = 34;
    const titleMaxW = Math.max(120, rightEdge - rx - gW - 10);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 30px ${FONT_SANS}`;
    ctx.fillStyle = palette.textPrimary;
    const fittedTitle = truncateSingleLine(ctx, card.item.displayTitle, titleMaxW);
    ctx.fillText(fittedTitle, rx, ry + 19);

    const titleActualW = ctx.measureText(fittedTitle).width;
    const gx = rx + titleActualW + 10;
    drawRoundedRect(ctx, gx, ry + 6, gW, 26, 13);
    ctx.fillStyle = sub.gender === 'female' ? '#ffe4e6' : '#e0f2fe';
    ctx.fill();
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillStyle = sub.gender === 'female' ? '#be123c' : '#0369a1';
    ctx.textAlign = 'center';
    ctx.fillText(genderText, gx + gW / 2, ry + 20);

    ry += 44;

    // Row 2: Stat Pills (age / height / education / marital / city)
    ctx.font = `600 18px ${FONT_SANS}`;
    let pillX = rx;
    let pillRow = 0;
    const pillH = 32;
    for (const pill of card.statPills) {
      const pw = Math.min(180, ctx.measureText(pill).width + 24);
      if (pillX + pw > rx + rightColW && pillX > rx) {
        if (pillRow >= 1) break;
        pillRow += 1;
        pillX = rx;
      }
      const py = ry + pillRow * (pillH + 8);
      drawRoundedRect(ctx, pillX, py, pw, pillH, 16);
      ctx.fillStyle = palette.tagBg;
      ctx.fill();
      ctx.strokeStyle = palette.tagBorder;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = palette.tagText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateSingleLine(ctx, pill, pw - 14), pillX + pw / 2, py + pillH / 2 + 1);
      pillX += pw + 8;
    }

    ry += (pillRow + 1) * pillH + pillRow * 8 + 12;

    // Row 3: Optional Occupation / Income / Assets line
    if (card.metaLine) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `500 18px ${FONT_SANS}`;
      ctx.fillStyle = palette.textSecondary;
      ctx.fillText(truncateSingleLine(ctx, card.metaLine, rightColW), rx, ry + 11);
      ry += 30;
    }

    // Row 4: Prominent Highlighted 「求偶标准 / 期望」 Box
    const expBoxH = Math.max(96, cardY + card.cardHeight - cardPad - ry);
    drawRoundedRect(ctx, rx, ry, rightColW, expBoxH, 14);
    ctx.fillStyle = palette.bioBg;
    ctx.fill();

    ctx.save();
    drawRoundedRect(ctx, rx, ry, rightColW, expBoxH, 14);
    ctx.clip();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(rx, ry, 5, expBoxH);
    ctx.restore();

    ctx.strokeStyle = palette.bioBorder;
    ctx.lineWidth = 1.4;
    drawRoundedRect(ctx, rx, ry, rightColW, expBoxH, 14);
    ctx.stroke();

    // Label tag inside expectation box
    ctx.font = `700 16px ${FONT_SANS}`;
    const expLabel = '求偶标准 / 期望';
    const expLabelW = ctx.measureText(expLabel).width + 20;
    drawRoundedRect(ctx, rx + 16, ry + 10, expLabelW, 24, 12);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(expLabel, rx + 16 + expLabelW / 2, ry + 23);

    // Expectation lines
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `500 19px ${FONT_SANS}`;
    ctx.fillStyle = palette.textPrimary;
    for (let li = 0; li < card.expectationLines.length; li += 1) {
      const ly = ry + 42 + li * 28;
      if (ly + 22 > ry + expBoxH - 4) break;
      ctx.fillText(card.expectationLines[li], rx + 18, ly);
    }

    cursorY += card.cardHeight + cardGap;
  }

  // =========================================================================
  // 4. Bottom Conversion Footer
  // =========================================================================
  const footerY = height - footerH - bottomPad;
  drawConversionFooter(
    ctx,
    palette,
    qrCanvas,
    qrSize,
    contentX,
    contentW,
    footerY,
    footerH,
    matchmakerName,
    contactWechat,
    '长按识别二维码联系红娘牵线',
    '资料已脱敏保护 · 仅限真实婚恋交友'
  );

  return canvas.toDataURL('image/png');
}

/**
 * Generates clean, structured WeChat-ready copy text for selected guests.
 * STRICT PRIVACY: Never includes fullName, raw phone, guest wechat, or idCard.
 */
export function buildBatchGuestCopyText(opts: {
  items: MultiGuestCatalogItem[];
  orgName: string;
  matchmakerName: string;
  contactWechat?: string;
  qrUrl: string;
  catalogTitle?: string;
  showMaskedPhone: boolean;
  showIncome: boolean;
  showAssets: boolean;
}): string {
  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const title = (opts.catalogTitle || '精选优质单身嘉宾推荐').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const contactWechat = (opts.contactWechat || '').trim();

  const blocks: string[] = [`【${orgName} · ${title}】`];

  opts.items.forEach((entry, index) => {
    const sub = entry.submission;
    const lines: string[] = [];
    const genderLabel = sub.gender === 'female' ? '女' : '男';
    lines.push(`${index + 1}. ${entry.displayTitle}（${genderLabel}）`);

    const basics: string[] = [];
    if (sub.age) basics.push(`${sub.age}岁`);
    if (sub.heightCm) basics.push(`${sub.heightCm}cm`);
    if (sub.education?.trim()) basics.push(sub.education.trim());
    if (sub.maritalStatus?.trim()) basics.push(sub.maritalStatus.trim());
    if (sub.city?.trim()) basics.push(sub.city.trim());
    if (sub.occupation?.trim()) basics.push(sub.occupation.trim());
    if (basics.length) {
      lines.push(`   基本情况：${basics.join('｜')}`);
    }

    const extras: string[] = [];
    if (opts.showIncome && sub.annualIncome?.trim()) {
      extras.push(`年收入 ${sub.annualIncome.trim()}`);
    }
    if (opts.showAssets) {
      const assets = [sub.housingStatus?.trim(), sub.carStatus?.trim()]
        .filter(Boolean)
        .join(' · ');
      if (assets) extras.push(`房车 ${assets}`);
    }
    if (extras.length) {
      lines.push(`   经济状况：${extras.join('｜')}`);
    }

    if (opts.showMaskedPhone) {
      const safePhone = sanitizeMaskedPhone(sub.phoneMasked);
      if (safePhone) {
        lines.push(`   脱敏手机：${safePhone}`);
      }
    }

    const expectation = (
      entry.expectationText !== undefined
        ? entry.expectationText
        : sub.partnerExpectation || ''
    )
      .replace(/\s+/g, ' ')
      .trim();
    lines.push(
      `   求偶标准：${expectation || '三观合拍、真诚踏实，详情联系红娘了解'}`
    );

    blocks.push(lines.join('\n'));
  });

  const footerLines: string[] = [
    `—— 专属红娘：${matchmakerName}`,
  ];
  if (contactWechat) {
    footerLines.push(`红娘微信：${contactWechat}`);
  }
  if (opts.qrUrl?.trim()) {
    footerLines.push(`登记牵线入口：${opts.qrUrl.trim()}`);
  }
  footerLines.push('（以上资料已严格脱敏保护，诚意相亲欢迎联系红娘一对一牵线）');
  blocks.push(footerLines.join('\n'));

  return blocks.join('\n\n');
}
