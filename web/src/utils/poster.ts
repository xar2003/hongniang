import QRCode from 'qrcode';

export type PosterStyle = 'classic' | 'elegant' | 'minimal';

export interface PromoPosterOptions {
  url: string;
  orgName: string;
  matchmakerName: string;
  title: string;
  subtitle: string;
  intro: string;
  contactWechat?: string;
  themeColor: string;
  style: PosterStyle;
}

const FONT_SANS =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';

function normalizeHex(color: string | undefined, fallback = '#e11d48'): string {
  if (!color) return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHex(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustHex(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const nr = factor >= 0 ? clamp(r + (255 - r) * factor) : clamp(r * (1 + factor));
  const ng = factor >= 0 ? clamp(g + (255 - g) * factor) : clamp(g * (1 + factor));
  const nb = factor >= 0 ? clamp(b + (255 - b) * factor) : clamp(b * (1 + factor));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(nr)}${toHex(ng)}${toHex(nb)}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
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
    // Append ellipsis to last line if truncated
    let last = lines[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last}…`;
  }

  return lines;
}

let cachedLogoImg: HTMLImageElement | null | undefined;

function loadBrandLogo(): Promise<HTMLImageElement | null> {
  if (cachedLogoImg !== undefined) return Promise.resolve(cachedLogoImg);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedLogoImg = img;
      resolve(img);
    };
    img.onerror = () => {
      cachedLogoImg = null;
      resolve(null);
    };
    img.src = '/logo.png';
  });
}

async function createQrCanvas(url: string, size: number, darkColor: string, margin = 2): Promise<HTMLCanvasElement> {
  const qrCanvas = await new Promise<HTMLCanvasElement>((resolve, reject) => {
    const c = document.createElement('canvas');
    QRCode.toCanvas(
      c,
      url,
      {
        width: size,
        margin,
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

  // Overlay crisp center brand emblem (~18% width, safely within 30% ECC H threshold)
  const logoImg = await loadBrandLogo();
  if (logoImg) {
    const qCtx = qrCanvas.getContext('2d');
    if (qCtx) {
      const boxSize = Math.round(size * 0.2);
      const pad = Math.max(4, Math.round(size * 0.012));
      const bx = Math.round((size - boxSize) / 2);
      const by = Math.round((size - boxSize) / 2);
      qCtx.save();
      drawRoundedRect(qCtx, bx - pad, by - pad, boxSize + pad * 2, boxSize + pad * 2, 14);
      qCtx.fillStyle = '#ffffff';
      qCtx.fill();
      drawRoundedRect(qCtx, bx, by, boxSize, boxSize, 10);
      qCtx.clip();
      qCtx.drawImage(logoImg, bx, by, boxSize, boxSize);
      qCtx.restore();
    }
  }

  return qrCanvas;
}

function drawQrCornerBrackets(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  len = 28,
  lineWidth = 5
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Top-left
  ctx.beginPath();
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(x + size - len, y);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x + size, y + len);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(x, y + size - len);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x + len, y + size);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(x + size - len, y + size);
  ctx.lineTo(x + size, y + size);
  ctx.lineTo(x + size, y + size - len);
  ctx.stroke();

  ctx.restore();
}

/**
 * Generates a crisp 600x600 high-DPI QR code PNG Data URL with quiet margin.
 */
export async function generateQrOnlyDataUrl(url: string, themeColor?: string): Promise<string> {
  const size = 600;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建画布上下文');
  }

  const accent = normalizeHex(themeColor, '#1e293b');
  const qrDark = themeColor ? adjustHex(accent, -0.35) : '#0f172a';

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const qrCanvas = await createQrCanvas(url, 520, qrDark, 3);
  ctx.drawImage(qrCanvas, 40, 40, 520, 520);

  return canvas.toDataURL('image/png');
}

/**
 * Generates a 900x1400 high-DPI promotional matchmaking poster PNG Data URL.
 */
export async function generatePromoPosterDataUrl(opts: PromoPosterOptions): Promise<string> {
  const width = 900;
  const height = 1400;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('无法创建画布上下文');
  }

  const theme = normalizeHex(opts.themeColor, '#e11d48');
  const themeDark = adjustHex(theme, -0.28);
  const themeLight = adjustHex(theme, 0.88);
  const orgName = (opts.orgName || '非诚勿扰婚恋').trim();
  const title = (opts.title || '缘分登记表').trim();
  const subtitle = (opts.subtitle || '真实资料严格保密，专属红娘一对一为您牵线').trim();
  const matchmakerName = (opts.matchmakerName || '专属红娘').trim();
  const intro = (opts.intro || '').trim();
  const contactWechat = (opts.contactWechat || '').trim();

  if (opts.style === 'classic') {
    await renderClassicPoster(ctx, width, height, {
      url: opts.url,
      orgName,
      matchmakerName,
      title,
      subtitle,
      intro,
      contactWechat,
      theme,
      themeDark,
      themeLight,
    });
  } else if (opts.style === 'elegant') {
    await renderElegantPoster(ctx, width, height, {
      url: opts.url,
      orgName,
      matchmakerName,
      title,
      subtitle,
      intro,
      contactWechat,
      theme,
      themeDark,
      themeLight,
    });
  } else {
    await renderMinimalPoster(ctx, width, height, {
      url: opts.url,
      orgName,
      matchmakerName,
      title,
      subtitle,
      intro,
      contactWechat,
      theme,
      themeDark,
      themeLight,
    });
  }

  return canvas.toDataURL('image/png');
}

interface InternalPosterParams {
  url: string;
  orgName: string;
  matchmakerName: string;
  title: string;
  subtitle: string;
  intro: string;
  contactWechat: string;
  theme: string;
  themeDark: string;
  themeLight: string;
}

async function renderClassicPoster(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  p: InternalPosterParams
) {
  // Warm ivory base
  ctx.fillStyle = '#fdf7f5';
  ctx.fillRect(0, 0, width, height);

  // Curved gradient header backdrop
  const headerGrad = ctx.createLinearGradient(0, 0, width, 560);
  headerGrad.addColorStop(0, p.theme);
  headerGrad.addColorStop(1, p.themeDark);
  ctx.fillStyle = headerGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, 470);
  ctx.quadraticCurveTo(width / 2, 560, 0, 470);
  ctx.closePath();
  ctx.fill();

  // Soft decorative orbs in header
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.beginPath();
  ctx.arc(110, 95, 130, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(820, 320, 170, 0, Math.PI * 2);
  ctx.fill();

  // Subtle decorative gold inner frame
  ctx.strokeStyle = 'rgba(255, 232, 200, 0.45)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 34);
  ctx.stroke();

  // Org pill badge
  ctx.font = `600 28px ${FONT_SANS}`;
  const orgMetrics = ctx.measureText(p.orgName);
  const pillW = Math.min(width - 160, orgMetrics.width + 64);
  const pillX = (width - pillW) / 2;
  drawRoundedRect(ctx, pillX, 78, pillW, 56, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.orgName, width / 2, 106, pillW - 28);

  // Main title
  ctx.font = `700 62px ${FONT_SANS}`;
  const titleLines = wrapTextLines(ctx, p.title, width - 140, 2);
  let cursorY = 200;
  ctx.fillStyle = '#ffffff';
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += 76;
  }

  // Subtitle
  ctx.font = `400 28px ${FONT_SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  const subLines = wrapTextLines(ctx, p.subtitle, width - 160, 2);
  cursorY += 6;
  for (const line of subLines) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += 42;
  }

  // Floating white QR showcase card
  const cardX = 90;
  const cardY = 435;
  const cardW = width - 180;
  const cardH = 665;
  ctx.save();
  ctx.shadowColor = hexToRgba(p.themeDark, 0.14);
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = hexToRgba(p.theme, 0.16);
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.stroke();

  // QR code centered inside card
  const qrSize = 420;
  const qrX = (width - qrSize) / 2;
  const qrY = cardY + 56;
  const qrCanvas = await createQrCanvas(p.url, qrSize, '#1f2937', 2);
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);
  drawQrCornerBrackets(ctx, qrX - 14, qrY - 14, qrSize + 28, p.theme, 30, 5);

  // Matchmaker badge inside bottom of card
  const badgeY = qrY + qrSize + 44;
  const mmText = `专属红娘 · ${p.matchmakerName}`;
  ctx.font = `700 34px ${FONT_SANS}`;
  ctx.fillStyle = '#1e293b';
  ctx.textAlign = 'center';
  ctx.fillText(mmText, width / 2, badgeY);

  if (p.contactWechat) {
    ctx.font = `500 26px ${FONT_SANS}`;
    const wxText = `红娘微信：${p.contactWechat}`;
    const wxW = Math.min(cardW - 80, ctx.measureText(wxText).width + 52);
    drawRoundedRect(ctx, (width - wxW) / 2, badgeY + 34, wxW, 48, 24);
    ctx.fillStyle = p.themeLight;
    ctx.fill();
    ctx.fillStyle = p.themeDark;
    ctx.fillText(wxText, width / 2, badgeY + 58, wxW - 24);
  } else if (p.intro) {
    ctx.font = `400 24px ${FONT_SANS}`;
    ctx.fillStyle = '#64748b';
    const introLines = wrapTextLines(ctx, p.intro, cardW - 100, 2);
    let iy = badgeY + 46;
    for (const l of introLines) {
      ctx.fillText(l, width / 2, iy);
      iy += 34;
    }
  }

  // Optional short intro below card if contactWechat occupied card bottom
  if (p.contactWechat && p.intro) {
    ctx.font = `400 24px ${FONT_SANS}`;
    ctx.fillStyle = '#64748b';
    const introLines = wrapTextLines(ctx, p.intro, width - 180, 2);
    let iy = cardY + cardH + 46;
    for (const l of introLines) {
      ctx.fillText(l, width / 2, iy);
      iy += 36;
    }
  }

  // Bottom scan instruction pill
  const footerY = height - 155;
  drawRoundedRect(ctx, 90, footerY, width - 180, 74, 37);
  ctx.fillStyle = p.theme;
  ctx.fill();

  ctx.font = `600 28px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('微信 / 支付宝 / 手机相机扫码均可填写', width / 2, footerY + 37);

  ctx.font = `400 22px ${FONT_SANS}`;
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('资料加密保管 · 仅用于专属婚恋匹配服务', width / 2, height - 54);
}

async function renderElegantPoster(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  p: InternalPosterParams
) {
  // Champagne warm silk backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  bgGrad.addColorStop(0, '#fffaf7');
  bgGrad.addColorStop(0.55, '#fdf4f0');
  bgGrad.addColorStop(1, '#f8ece6');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Soft radial rose-gold aura
  const radial = ctx.createRadialGradient(width / 2, 180, 30, width / 2, 220, 480);
  radial.addColorStop(0, hexToRgba(p.theme, 0.14));
  radial.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, 680);

  // Double rose-gold hairline frames
  const goldColor = '#c89b7b';
  ctx.strokeStyle = 'rgba(200, 155, 123, 0.55)';
  ctx.lineWidth = 2.5;
  drawRoundedRect(ctx, 36, 36, width - 72, height - 72, 28);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(200, 155, 123, 0.28)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 50, 50, width - 100, height - 100, 20);
  ctx.stroke();

  // Top emblem line with orgName
  ctx.font = `600 26px ${FONT_SANS}`;
  ctx.fillStyle = '#8b5e46';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const orgW = Math.min(460, ctx.measureText(p.orgName).width);
  ctx.fillText(p.orgName, width / 2, 118, 460);

  ctx.strokeStyle = goldColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(width / 2 - orgW / 2 - 70, 118);
  ctx.lineTo(width / 2 - orgW / 2 - 20, 118);
  ctx.moveTo(width / 2 + orgW / 2 + 20, 118);
  ctx.lineTo(width / 2 + orgW / 2 + 70, 118);
  ctx.stroke();

  // Title
  ctx.font = `700 60px ${FONT_SANS}`;
  ctx.fillStyle = '#3b1d2a';
  const titleLines = wrapTextLines(ctx, p.title, width - 160, 2);
  let y = 212;
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, y);
    y += 74;
  }

  // Accent diamond divider
  ctx.fillStyle = p.theme;
  ctx.save();
  ctx.translate(width / 2, y + 6);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-6, -6, 12, 12);
  ctx.restore();

  // Subtitle
  ctx.font = `400 27px ${FONT_SANS}`;
  ctx.fillStyle = '#7c5c63';
  const subLines = wrapTextLines(ctx, p.subtitle, width - 180, 2);
  y += 50;
  for (const line of subLines) {
    ctx.fillText(line, width / 2, y);
    y += 40;
  }

  // QR Frame card
  const cardW = 540;
  const cardH = 540;
  const cardX = (width - cardW) / 2;
  const cardY = 445;

  ctx.save();
  ctx.shadowColor = 'rgba(139, 94, 70, 0.14)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(200, 155, 123, 0.45)';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.stroke();

  const qrSize = 440;
  const qrCanvas = await createQrCanvas(p.url, qrSize, '#2e1a24', 2);
  ctx.drawImage(qrCanvas, (width - qrSize) / 2, cardY + 50, qrSize, qrSize);

  // Matchmaker signature area
  const sigY = cardY + cardH + 68;
  ctx.font = `600 34px ${FONT_SANS}`;
  ctx.fillStyle = '#3b1d2a';
  ctx.fillText(`专属红娘：${p.matchmakerName}`, width / 2, sigY);

  let nextY = sigY + 48;
  if (p.contactWechat) {
    ctx.font = `500 26px ${FONT_SANS}`;
    const wxLabel = `微信联系：${p.contactWechat}`;
    const wxW = Math.min(width - 180, ctx.measureText(wxLabel).width + 56);
    drawRoundedRect(ctx, (width - wxW) / 2, nextY - 22, wxW, 48, 24);
    ctx.fillStyle = 'rgba(200, 155, 123, 0.16)';
    ctx.fill();
    ctx.fillStyle = '#7c4d35';
    ctx.fillText(wxLabel, width / 2, nextY + 2, wxW - 24);
    nextY += 56;
  }

  if (p.intro) {
    ctx.font = `400 24px ${FONT_SANS}`;
    ctx.fillStyle = '#856b70';
    const introLines = wrapTextLines(ctx, p.intro, width - 200, 2);
    for (const line of introLines) {
      ctx.fillText(line, width / 2, nextY);
      nextY += 34;
    }
  }

  // Bottom refined instruction bar
  const barY = height - 156;
  drawRoundedRect(ctx, 100, barY, width - 200, 68, 34);
  ctx.fillStyle = '#3b1d2a';
  ctx.fill();

  ctx.font = `500 26px ${FONT_SANS}`;
  ctx.fillStyle = '#fbe9e1';
  ctx.fillText('微信 / 支付宝 / 手机相机扫码均可填写', width / 2, barY + 34);

  ctx.font = `400 21px ${FONT_SANS}`;
  ctx.fillStyle = '#a08478';
  ctx.fillText('一对一实名审核 · 严守个人隐私', width / 2, height - 62);
}

async function renderMinimalPoster(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  p: InternalPosterParams
) {
  // Crisp off-white studio background
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Top solid accent bar
  ctx.fillStyle = p.theme;
  ctx.fillRect(0, 0, width, 18);

  // Main white architectural sheet
  const sheetX = 56;
  const sheetY = 66;
  const sheetW = width - 112;
  const sheetH = height - 132;
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.06)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, sheetX, sheetY, sheetW, sheetH, 32);
  ctx.stroke();

  // Org chip top-left aligned
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `600 25px ${FONT_SANS}`;
  const orgTextW = Math.min(sheetW - 140, ctx.measureText(p.orgName).width);
  drawRoundedRect(ctx, sheetX + 56, sheetY + 56, orgTextW + 44, 48, 12);
  ctx.fillStyle = hexToRgba(p.theme, 0.1);
  ctx.fill();
  ctx.fillStyle = p.theme;
  ctx.fillText(p.orgName, sheetX + 78, sheetY + 80, orgTextW);

  // Title left-aligned bold
  ctx.font = `700 58px ${FONT_SANS}`;
  ctx.fillStyle = '#0f172a';
  const titleLines = wrapTextLines(ctx, p.title, sheetW - 112, 2);
  let y = sheetY + 174;
  for (const line of titleLines) {
    ctx.fillText(line, sheetX + 56, y);
    y += 72;
  }

  // Subtitle
  ctx.font = `400 27px ${FONT_SANS}`;
  ctx.fillStyle = '#475569';
  const subLines = wrapTextLines(ctx, p.subtitle, sheetW - 112, 2);
  y += 6;
  for (const line of subLines) {
    ctx.fillText(line, sheetX + 56, y);
    y += 40;
  }

  // Divider
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sheetX + 56, 448);
  ctx.lineTo(sheetX + sheetW - 56, 448);
  ctx.stroke();

  // Centered clean QR box
  const qrBoxSize = 480;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = 492;
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 28);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const qrSize = 420;
  const qrCanvas = await createQrCanvas(p.url, qrSize, '#0f172a', 2);
  ctx.drawImage(qrCanvas, (width - qrSize) / 2, qrBoxY + 30, qrSize, qrSize);

  // Info strip for Matchmaker & WeChat
  const infoY = qrBoxY + qrBoxSize + 44;
  drawRoundedRect(ctx, sheetX + 56, infoY, sheetW - 112, p.intro ? 160 : 112, 20);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.font = `700 32px ${FONT_SANS}`;
  ctx.fillStyle = '#0f172a';
  const line1 = p.contactWechat
    ? `专属红娘：${p.matchmakerName}  |  微信：${p.contactWechat}`
    : `专属红娘：${p.matchmakerName}`;
  ctx.fillText(line1, width / 2, infoY + (p.intro ? 48 : 56), sheetW - 160);

  if (p.intro) {
    ctx.font = `400 23px ${FONT_SANS}`;
    ctx.fillStyle = '#64748b';
    const introLines = wrapTextLines(ctx, p.intro, sheetW - 180, 2);
    let iy = infoY + 96;
    for (const line of introLines) {
      ctx.fillText(line, width / 2, iy);
      iy += 32;
    }
  }

  // Bottom bar
  const footerY = sheetY + sheetH - 104;
  drawRoundedRect(ctx, sheetX + 56, footerY, sheetW - 112, 64, 16);
  ctx.fillStyle = p.theme;
  ctx.fill();

  ctx.font = `600 26px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText('微信 / 支付宝 / 手机相机扫码均可填写', width / 2, footerY + 32);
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
