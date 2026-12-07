import {
  FONT_SANS,
  createQrCanvas,
  drawCheckIcon,
  drawCoverImage,
  drawRoundedRect,
  loadBrandLogo,
  loadImage,
  truncateSingleLine,
} from './canvasPrimitives';
import { drawConversionFooter } from './posterChrome';
import {
  CATALOG_CARD_PAD,
  CATALOG_PHOTO_H,
  CATALOG_PHOTO_W,
  drawCatalogBackdropAndHeader,
  measureCatalogCards,
  type MeasuredCatalogCard,
} from './batchPosterLayout';
import {
  MAX_CATALOG_CANVAS_HEIGHT,
  extractGuestSurname,
  getGuestCardPalette,
  type MultiGuestCatalogOptions,
  type ThemePalette,
} from './posterTypes';

function drawCatalogGuestCard(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  card: MeasuredCatalogCard,
  index: number,
  contentX: number,
  contentW: number,
  cardY: number,
  rightColW: number
): void {
  const sub = card.item.submission;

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
  const photoX = contentX + CATALOG_CARD_PAD;
  const photoY = cardY + CATALOG_CARD_PAD;

  ctx.save();
  drawRoundedRect(ctx, photoX, photoY, CATALOG_PHOTO_W, CATALOG_PHOTO_H, 18);
  ctx.clip();

  if (card.photoImg) {
    ctx.fillStyle = palette.style === 'rose' ? '#f5e6e0' : '#f1f5f9';
    ctx.fillRect(photoX, photoY, CATALOG_PHOTO_W, CATALOG_PHOTO_H);
    drawCoverImage(ctx, card.photoImg, photoX, photoY, CATALOG_PHOTO_W, CATALOG_PHOTO_H);
  } else {
    const monoGrad = ctx.createLinearGradient(
      photoX,
      photoY,
      photoX + CATALOG_PHOTO_W,
      photoY + CATALOG_PHOTO_H
    );
    if (sub.gender === 'female') {
      monoGrad.addColorStop(0, '#fff1f2');
      monoGrad.addColorStop(1, '#ffe4e6');
    } else {
      monoGrad.addColorStop(0, '#f0f9ff');
      monoGrad.addColorStop(1, '#e0f2fe');
    }
    ctx.fillStyle = monoGrad;
    ctx.fillRect(photoX, photoY, CATALOG_PHOTO_W, CATALOG_PHOTO_H);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(photoX + CATALOG_PHOTO_W / 2, photoY + CATALOG_PHOTO_H / 2 - 14, 54, 0, Math.PI * 2);
    ctx.fill();

    const monogram = extractGuestSurname(sub) || (sub.gender === 'female' ? '女' : '男');
    ctx.font = `700 50px ${FONT_SANS}`;
    ctx.fillStyle = sub.gender === 'female' ? '#be123c' : '#0369a1';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(monogram, photoX + CATALOG_PHOTO_W / 2, photoY + CATALOG_PHOTO_H / 2 - 12);

    ctx.font = `500 17px ${FONT_SANS}`;
    ctx.fillStyle = sub.gender === 'female' ? '#9f1239' : '#0c4a6e';
    ctx.fillText(
      sub.gender === 'female' ? '优质女嘉宾 · 详询看照' : '优质男嘉宾 · 详询看照',
      photoX + CATALOG_PHOTO_W / 2,
      photoY + CATALOG_PHOTO_H - 36
    );
  }

  const numLabel = `NO.${String(index + 1).padStart(2, '0')}`;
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

  ctx.strokeStyle = palette.accentBorder;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, photoX, photoY, CATALOG_PHOTO_W, CATALOG_PHOTO_H, 18);
  ctx.stroke();

  if (sub.idCardVerifiedFormat) {
    const verY = photoY + CATALOG_PHOTO_H + 10;
    drawRoundedRect(ctx, photoX + 18, verY, CATALOG_PHOTO_W - 36, 26, 13);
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
  const rx = photoX + CATALOG_PHOTO_W + 22;
  let ry = cardY + CATALOG_CARD_PAD;

  const genderText = sub.gender === 'female' ? '女' : '男';
  const gW = 34;
  const titleMaxW = Math.max(160, rightColW - gW - 14);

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

  ry += 42;

  if (card.guestCode || card.maskedPhone) {
    let badgeX = rx;
    if (card.guestCode) {
      const codeLabel = `编号 ${card.guestCode}`;
      ctx.font = `700 16px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, ${FONT_SANS}`;
      const cW = ctx.measureText(codeLabel).width + 24;
      drawRoundedRect(ctx, badgeX, ry, cW, 28, 14);
      ctx.fillStyle = palette.footerStart;
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(codeLabel, badgeX + cW / 2, ry + 14);
      badgeX += cW + 10;
    }

    if (card.maskedPhone) {
      const pLabel = `脱敏手机 ${card.maskedPhone}`;
      ctx.font = `600 16px ${FONT_SANS}`;
      const pW = ctx.measureText(pLabel).width + 22;
      if (badgeX + pW <= rx + rightColW) {
        drawRoundedRect(ctx, badgeX, ry, pW, 28, 14);
        ctx.fillStyle = palette.cellBg;
        ctx.fill();
        ctx.strokeStyle = palette.cellBorder;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = palette.textSecondary;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pLabel, badgeX + pW / 2, ry + 14);
      }
    }
    ry += 38;
  }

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

  if (card.metaLine) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(truncateSingleLine(ctx, card.metaLine, rightColW), rx, ry + 11);
    ry += 30;
  }

  // Highlighted 「求偶标准 / 期望」 Box
  const expBoxH = Math.max(96, cardY + card.cardHeight - CATALOG_CARD_PAD - ry);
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

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `500 19px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  for (let li = 0; li < card.expectationLines.length; li += 1) {
    const ly = ry + 42 + li * 28;
    if (ly + 22 > ry + expBoxH - 4) break;
    ctx.fillText(card.expectationLines[li], rx + 18, ly);
  }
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
  const rightColW = contentW - CATALOG_CARD_PAD * 2 - CATALOG_PHOTO_W - 22; // 530
  const palette = getGuestCardPalette(opts.style);

  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const contactWechat = (opts.contactWechat || '').trim();
  const catalogTitle = (opts.catalogTitle || '精选优质单身嘉宾推荐').trim();
  const catalogSubtitle = (
    opts.catalogSubtitle ||
    '真实资料红娘严选 · 隐私严格脱敏 · 扫码联系专属红娘一对一牵线'
  ).trim();

  const [logoImg, ...photoImgs] = await Promise.all([
    loadBrandLogo(),
    ...safeItems.map((it) =>
      it.photoBlobUrl ? loadImage(it.photoBlobUrl) : Promise.resolve(null)
    ),
  ]);

  const qrSize = 184;
  const qrUrlSafe = (opts.qrUrl || window.location.origin).trim();
  const qrCanvas = await createQrCanvas(qrUrlSafe, qrSize, palette.qrDark, {
    margin: 1,
    adaptiveEcc: true,
    logoImg,
  });

  const measuredCards = measureCatalogCards(safeItems, photoImgs, opts, rightColW);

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

  drawCatalogBackdropAndHeader(
    ctx,
    palette,
    logoImg,
    orgName,
    catalogTitle,
    catalogSubtitle,
    measuredCards.length,
    width,
    height,
    contentX,
    contentW
  );

  let cursorY = headerH;
  const maxContentBottom = height - footerH - bottomPad - 20;
  for (let i = 0; i < measuredCards.length; i += 1) {
    const card = measuredCards[i];
    if (cursorY + card.cardHeight > maxContentBottom) break;
    drawCatalogGuestCard(ctx, palette, card, i, contentX, contentW, cursorY, rightColW);
    cursorY += card.cardHeight + cardGap;
  }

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
