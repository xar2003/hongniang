import {
  FONT_SANS,
  createQrCanvas,
  drawRoundedRect,
  loadBrandLogo,
  loadImage,
  truncateSingleLine,
  wrapMultilineText,
} from './canvasPrimitives';
import { drawConversionFooter } from './posterChrome';
import {
  buildGuestSpecs,
  buildMaskedGuestTitle,
  getGuestCardPalette,
  sanitizeMaskedPhone,
  type GuestCardPosterOptions,
  type ThemePalette,
} from './posterTypes';
import {
  drawPhotoHero,
  drawSingleCardBackdrop,
  drawSingleCardBrandStrip,
  drawTextOnlyHero,
} from './singleCardHero';

function drawProfileHighlightsAndBio(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  opts: GuestCardPosterOptions,
  hasPhoto: boolean,
  bioText: string,
  contentX: number,
  contentW: number,
  startY: number,
  sectionEndY: number
): void {
  const sub = opts.submission;
  let cursorY = startY;

  const specs = buildGuestSpecs(sub, opts.showIncome, opts.showAssets);
  const rowCount = Math.ceil(specs.length / 2);
  const colGap = 14;
  const colW = (contentW - colGap) / 2;
  const rowH = hasPhoto ? (rowCount >= 4 ? 48 : 54) : 56;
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

  // Personality tags (guestTags)
  const guestTags = (sub.guestTags || []).map((t) => t.trim()).filter(Boolean);
  if (guestTags.length > 0) {
    const tagH = 34;
    const tagGap = 10;
    const maxTagRows = hasPhoto ? 1 : 2;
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
            ctx.fillText(
              moreLabel,
              tx + mw / 2,
              cursorY + tagRow * (tagH + 8) + tagH / 2 + 1
            );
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
    ctx.fillStyle = palette.accent;
    ctx.fillRect(contentX, cursorY, 7, bioH);
    ctx.restore();

    ctx.strokeStyle = palette.bioBorder;
    ctx.lineWidth = 1.8;
    drawRoundedRect(ctx, contentX, cursorY, contentW, bioH, 22);
    ctx.stroke();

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

  const palette = getGuestCardPalette(opts.style);
  const sub = opts.submission;

  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const contactWechat = (opts.contactWechat || '').trim();
  const displayTitle =
    (opts.customTitle || '').trim() ||
    buildMaskedGuestTitle(sub, { honorific: opts.honorific });
  const customHeadline = (opts.customHeadline || '').trim();
  const guestCode = (sub.guestCode || '').trim();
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

  const qrSize = 184;
  const qrUrlSafe = (opts.qrUrl || window.location.origin).trim();
  const qrCtaText =
    (opts.qrCtaText || '').trim() || '微信长按识别 / 扫码登记联系红娘牵线';
  const qrCanvas = await createQrCanvas(qrUrlSafe, qrSize, palette.qrDark, {
    margin: 1,
    adaptiveEcc: true,
    logoImg,
  });

  const contentX = 48;
  const contentW = width - contentX * 2; // 804
  const footerY = 1122;
  const footerH = 234;

  drawSingleCardBackdrop(ctx, palette, width, height);
  drawSingleCardBrandStrip(
    ctx,
    palette,
    logoImg,
    orgName,
    Boolean(sub.idCardVerifiedFormat),
    contentX,
    contentW
  );

  const heroCtx = {
    palette,
    sub,
    displayTitle,
    customHeadline,
    guestCode,
    safeMaskedPhone,
    contentX,
    contentW,
    heroY: 124,
  };
  const heroBottomY = photoImg
    ? drawPhotoHero(ctx, photoImg, heroCtx)
    : drawTextOnlyHero(ctx, heroCtx);

  drawProfileHighlightsAndBio(
    ctx,
    palette,
    opts,
    Boolean(photoImg),
    bioText,
    contentX,
    contentW,
    heroBottomY + 20,
    footerY - 22
  );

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
    qrCtaText,
    '信息已脱敏 · 仅限真实婚恋交友'
  );

  return canvas.toDataURL('image/png');
}
