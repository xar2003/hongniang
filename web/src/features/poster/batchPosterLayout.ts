import {
  FONT_SANS,
  drawRoundedRect,
  truncateSingleLine,
  wrapMultilineText,
} from './canvasPrimitives';
import { drawBrandLogoBadge } from './posterChrome';
import {
  buildGuestStatPills,
  sanitizeMaskedPhone,
  type MultiGuestCatalogItem,
  type MultiGuestCatalogOptions,
  type ThemePalette,
} from './posterTypes';

export interface MeasuredCatalogCard {
  item: MultiGuestCatalogItem;
  photoImg: HTMLImageElement | null;
  guestCode: string;
  statPills: string[];
  statRowsCount: number;
  metaLine: string;
  maskedPhone: string;
  expectationLines: string[];
  cardHeight: number;
}

export const CATALOG_CARD_PAD = 22;
export const CATALOG_PHOTO_W = 216;
export const CATALOG_PHOTO_H = 264;

export function measureCatalogCards(
  safeItems: MultiGuestCatalogItem[],
  photoImgs: Array<HTMLImageElement | null>,
  opts: MultiGuestCatalogOptions,
  rightColW: number
): MeasuredCatalogCard[] {
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 16;
  measureCanvas.height = 16;
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('无法创建画布上下文');
  }

  const expTextMaxW = rightColW - 34;

  return safeItems.map((item, idx) => {
    const sub = item.submission;
    const statPills = buildGuestStatPills(sub);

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

    const guestCode = (sub.guestCode || '').trim();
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

    const titleBlockH = 42;
    const codePhoneBlockH = guestCode || maskedPhone ? 38 : 0;
    const pillsBlockH = statRowsCount * 32 + (statRowsCount - 1) * 8 + 12;
    const metaBlockH = metaLine ? 30 : 0;
    const expBoxH = 42 + Math.max(1, expectationLines.length) * 28 + 14;
    const rightTotalH = titleBlockH + codePhoneBlockH + pillsBlockH + metaBlockH + expBoxH;
    const leftTotalH = CATALOG_PHOTO_H + (sub.idCardVerifiedFormat ? 34 : 0);

    return {
      item,
      photoImg: photoImgs[idx] || null,
      guestCode,
      statPills,
      statRowsCount,
      metaLine,
      maskedPhone,
      expectationLines,
      cardHeight: Math.max(leftTotalH, rightTotalH) + CATALOG_CARD_PAD * 2,
    };
  });
}

export function drawCatalogBackdropAndHeader(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  logoImg: HTMLImageElement | null,
  orgName: string,
  catalogTitle: string,
  catalogSubtitle: string,
  guestCount: number,
  width: number,
  height: number,
  contentX: number,
  contentW: number
): void {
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

  const topY = 46;
  const logoSize = 52;
  drawBrandLogoBadge(ctx, palette, logoImg, contentX, topY, logoSize);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 26px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText(truncateSingleLine(ctx, orgName, 440), contentX + logoSize + 14, topY + 18);

  ctx.font = `500 14px ${FONT_SANS}`;
  ctx.fillStyle = palette.textMuted;
  ctx.fillText(
    'EXCLUSIVE MATCHMAKING CATALOG · 精选嘉宾合集',
    contentX + logoSize + 14,
    topY + 41
  );

  const countLabel = `本期精选 · ${guestCount} 位嘉宾`;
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

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 44px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  ctx.fillText(truncateSingleLine(ctx, catalogTitle, contentW - 20), width / 2, 152);

  ctx.font = `500 20px ${FONT_SANS}`;
  ctx.fillStyle = palette.textSecondary;
  ctx.fillText(truncateSingleLine(ctx, catalogSubtitle, contentW - 20), width / 2, 198);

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
}
