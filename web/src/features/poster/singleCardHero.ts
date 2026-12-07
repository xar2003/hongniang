import type { SubmissionItem } from '@/types';
import {
  FONT_SANS,
  drawCheckIcon,
  drawCoverImage,
  drawEditorialHeartMotif,
  drawRoundedRect,
  truncateSingleLine,
} from './canvasPrimitives';
import { drawBrandLogoBadge } from './posterChrome';
import {
  buildGuestStatPills,
  buildHeroMetaLine,
  type ThemePalette,
} from './posterTypes';

export function drawSingleCardBackdrop(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  width: number,
  height: number
): void {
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
}

export function drawSingleCardBrandStrip(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  logoImg: HTMLImageElement | null,
  orgName: string,
  verifiedFormat: boolean,
  contentX: number,
  contentW: number
): void {
  const brandY = 50;
  const logoSize = 52;

  drawBrandLogoBadge(ctx, palette, logoImg, contentX, brandY, logoSize);

  const orgTextX = contentX + logoSize + 14;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 27px ${FONT_SANS}`;
  ctx.fillStyle = palette.textPrimary;
  const maxOrgW = verifiedFormat ? 290 : 410;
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

  if (verifiedFormat) {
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
}

export interface HeroRenderContext {
  palette: ThemePalette;
  sub: SubmissionItem;
  displayTitle: string;
  customHeadline: string;
  guestCode: string;
  safeMaskedPhone: string;
  contentX: number;
  contentW: number;
  heroY: number;
}

export function drawPhotoHero(
  ctx: CanvasRenderingContext2D,
  photoImg: HTMLImageElement,
  h: HeroRenderContext
): number {
  const { palette, sub, contentX, contentW, heroY } = h;
  const heroH = 468;
  const heroBottomY = heroY + heroH;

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

  let codePillW = 0;
  if (h.guestCode) {
    const codeLabel = `编号 ${h.guestCode}`;
    ctx.font = `700 19px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, ${FONT_SANS}`;
    codePillW = ctx.measureText(codeLabel).width + 34;
    const codePillX = contentX + contentW - codePillW - 22;
    const codePillY = heroY + 22;

    drawRoundedRect(ctx, codePillX, codePillY, codePillW, 38, 19);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.40)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeLabel, codePillX + codePillW / 2, codePillY + 19);
  }

  if (h.customHeadline) {
    ctx.font = `600 19px ${FONT_SANS}`;
    const hlMaxW = Math.max(180, contentW - 96 - (codePillW ? codePillW + 14 : 0));
    const hlText = truncateSingleLine(ctx, h.customHeadline, hlMaxW);
    const hlW = ctx.measureText(hlText).width + 34;
    const hlX = contentX + 24;
    const hlY = heroY + 22;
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

  let metaMaxW = badgeW - 48;
  if (h.safeMaskedPhone) {
    const phoneLabel = `脱敏手机 ${h.safeMaskedPhone}`;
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

  const titleMaxW = badgeW - gPillW - 64;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 37px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(truncateSingleLine(ctx, h.displayTitle, titleMaxW), badgeX + 24, badgeY + 35);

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

  return heroBottomY;
}

export function drawTextOnlyHero(
  ctx: CanvasRenderingContext2D,
  h: HeroRenderContext
): number {
  const { palette, sub, contentX, contentW, heroY } = h;
  const heroH = 356;
  const heroBottomY = heroY + heroH;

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

  const eyebrowText = sub.gender === 'female' ? '优质女嘉宾档案' : '优质男嘉宾档案';
  ctx.font = `600 17px ${FONT_SANS}`;
  const ebW = ctx.measureText(eyebrowText).width + 30;
  drawRoundedRect(ctx, contentX + 44, heroY + 34, ebW, 34, 17);
  ctx.fillStyle = palette.accentSoft;
  ctx.fill();
  ctx.strokeStyle = palette.accentBorder;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(eyebrowText, contentX + 59, heroY + 51);

  if (h.guestCode) {
    const codeLabel = `编号 ${h.guestCode}`;
    ctx.font = `700 17px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, ${FONT_SANS}`;
    const codeW = ctx.measureText(codeLabel).width + 28;
    const codeX = contentX + 44 + ebW + 10;
    drawRoundedRect(ctx, codeX, heroY + 34, codeW, 34, 17);
    ctx.fillStyle = palette.footerStart;
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeLabel, codeX + codeW / 2, heroY + 51);
  }

  if (h.safeMaskedPhone) {
    const phoneLabel = `脱敏手机：${h.safeMaskedPhone}`;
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
    truncateSingleLine(ctx, h.displayTitle, contentW - 120),
    contentX + 44,
    heroY + 126
  );

  const subHeadline =
    h.customHeadline || '真实资料经专属红娘核验 · 隐私已脱敏保护，诚寻良缘';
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

  return heroBottomY;
}
