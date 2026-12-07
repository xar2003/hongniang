import {
  FONT_SANS,
  drawRoundedRect,
  truncateSingleLine,
} from './canvasPrimitives';
import type { ThemePalette } from './posterTypes';

export function extractMatchmakerQrCode(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, window.location.origin);
    const refParam = (parsed.searchParams.get('ref') || '').trim();
    if (refParam) return refParam;
    const match = parsed.pathname.match(/\/f\/([^/?#]+)/i);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  } catch {
    const match = trimmed.match(/\/f\/([^/?#]+)/i);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  }
  return '';
}

export function drawBrandLogoBadge(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  size = 52
): void {
  ctx.save();
  ctx.shadowColor = palette.surfaceShadow;
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, x, y, size, size, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  if (logoImg) {
    ctx.save();
    drawRoundedRect(ctx, x, y, size, size, 14);
    ctx.clip();
    ctx.drawImage(logoImg, x, y, size, size);
    ctx.restore();
  } else {
    drawRoundedRect(ctx, x, y, size, size, 14);
    ctx.fillStyle = palette.accent;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 26px ${FONT_SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('缘', x + size / 2, y + size / 2 + 1);
  }

  ctx.strokeStyle = palette.surfaceBorder;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, x, y, size, size, 14);
  ctx.stroke();
}

export function drawConversionFooter(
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

  const qrBoxSize = 200;
  const qrBoxX = contentX + 22;
  const qrBoxY = footerY + Math.round((footerH - qrBoxSize) / 2);

  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const qrOffset = Math.round((qrBoxSize - qrSize) / 2);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, qrBoxX + qrOffset, qrBoxY + qrOffset, qrSize, qrSize);
  ctx.restore();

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

  let ctaFontSize = 22;
  ctx.font = `600 ${ctaFontSize}px ${FONT_SANS}`;
  while (ctaFontSize > 17 && ctx.measureText(ctaLabel).width > rightW - 28) {
    ctaFontSize -= 1;
    ctx.font = `600 ${ctaFontSize}px ${FONT_SANS}`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(
    truncateSingleLine(ctx, ctaLabel, rightW - 24),
    rightX + rightW / 2,
    ctaY + ctaH / 2 + 1
  );

  ctx.textAlign = 'left';
  ctx.font = `400 18px ${FONT_SANS}`;
  ctx.fillStyle = palette.footerMuted;
  ctx.fillText(
    truncateSingleLine(ctx, privacyFootnote, rightW),
    rightX + 4,
    footerY + footerH - 28
  );
}
