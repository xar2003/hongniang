import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from '../config.js';
import { getSystemSettings } from '../db/settings.js';
import type { GuestDisplayMode } from '../types.js';
import { parseFormConfig } from './formConfig.js';
import { buildPublicDisplayTitle } from './soul.js';

const GUEST_SHARE_RE = /^\/g\/([A-Za-z0-9_-]{2,32})\/?$/;
const FORM_SHARE_RE = /^\/f\/([A-Za-z0-9_-]{2,32})\/?$/;

interface ShareGuestRow {
  id: number;
  guest_code: string;
  full_name: string;
  gender: 'male' | 'female';
  birth_year: number | null;
  age: number | null;
  height_cm: number | null;
  education: string;
  city: string;
  partner_expectation: string;
  guest_nickname: string;
  guest_display_mode: GuestDisplayMode;
  guest_honorific: string;
}

interface ShareFormUserRow {
  id: number;
  display_name: string;
  region: string;
  qr_code: string;
  form_config_json: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanSingleLine(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function injectMetaIntoHtml(
  baseHtml: string,
  meta: { title: string; description: string; image: string; url: string }
): string {
  const safeTitle = escapeHtml(meta.title);
  const safeDesc = escapeHtml(meta.description);
  const safeImage = escapeHtml(meta.image);
  const safeUrl = escapeHtml(meta.url);

  let html = baseHtml
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*>\s*/gi, '')
    .replace(/<meta\s+[^>]*property=["']og:(?:title|description|image|url|type)["'][^>]*>\s*/gi, '');

  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`);
  } else if (/<\/head>/i.test(html)) {
    html = html.replace(/<\/head>/i, () => `  <title>${safeTitle}</title>\n</head>`);
  }

  const metaBlock = [
    `  <meta name="description" content="${safeDesc}" />`,
    `  <meta property="og:title" content="${safeTitle}" />`,
    `  <meta property="og:description" content="${safeDesc}" />`,
    `  <meta property="og:image" content="${safeImage}" />`,
    `  <meta property="og:url" content="${safeUrl}" />`,
    `  <meta property="og:type" content="website" />`,
  ].join('\n');

  if (/<\/head>/i.test(html)) {
    return html.replace(/<\/head>/i, () => `${metaBlock}\n</head>`);
  }
  return `${metaBlock}\n${html}`;
}

/**
 * Dynamically injects strictly desensitized OpenGraph & <title> metadata for
 * public share routes (/g/:guestCode and /f/:code). Returns null for all other routes
 * so normal SPA traffic incurs zero overhead.
 */
export function renderShareHtmlWithMeta(
  db: DatabaseSync,
  config: AppConfig,
  urlPath: string,
  baseHtml: string
): string | null {
  if (!baseHtml) return null;

  const baseUrl = config.publicBaseUrl.replace(/\/+$/, '');

  // 1. Public Guest Share Card: /g/:guestCode (STRICTLY ZERO PII!)
  const guestMatch = GUEST_SHARE_RE.exec(urlPath);
  if (guestMatch) {
    const guestCode = guestMatch[1].toUpperCase();
    const row = db
      .prepare(
        `SELECT id, guest_code, full_name, gender, birth_year, age, height_cm,
                education, city, partner_expectation,
                guest_nickname, guest_display_mode, guest_honorific
         FROM submissions
         WHERE UPPER(guest_code) = ?
           AND guest_public_visible = 1
           AND is_paired = 0
           AND status != 'invalid'
         LIMIT 1`
      )
      .get(guestCode) as unknown as ShareGuestRow | undefined;

    if (!row) return null;

    const orgName = cleanSingleLine(getSystemSettings(db, config).orgName);
    const displayTitle = cleanSingleLine(buildPublicDisplayTitle(row));

    const photoRow = db
      .prepare(
        `SELECT id
         FROM submission_photos
         WHERE submission_id = ? AND photo_type = 'showcase'
         ORDER BY sort_order ASC, created_at ASC
         LIMIT 1`
      )
      .get(Number(row.id)) as { id: string } | undefined;

    const attrParts = [
      row.age !== null && row.age !== undefined ? `${Number(row.age)}岁` : '',
      cleanSingleLine(row.city),
      cleanSingleLine(row.education),
      row.height_cm !== null && row.height_cm !== undefined ? `${Number(row.height_cm)}cm` : '',
    ].filter(Boolean);

    const expectation = cleanSingleLine(row.partner_expectation);
    const attrSummary = attrParts.join(' · ');
    const rawDesc =
      attrSummary && expectation
        ? `${attrSummary}｜择偶标准：${expectation}`
        : attrSummary || (expectation ? `择偶标准：${expectation}` : `${orgName}精选认证嘉宾档案`);
    const description = rawDesc.slice(0, 120);

    const image = photoRow?.id
      ? `${baseUrl}/api/client/media/${encodeURIComponent(String(photoRow.id))}?variant=thumb`
      : `${baseUrl}/logo.png`;

    return injectMetaIntoHtml(baseHtml, {
      title: `${displayTitle} · ${orgName}精选嘉宾`,
      description,
      image,
      url: `${baseUrl}/g/${encodeURIComponent(String(row.guest_code))}`,
    });
  }

  // 2. Matchmaker / Admin Public Registration Form: /f/:code
  const formMatch = FORM_SHARE_RE.exec(urlPath);
  if (formMatch) {
    const code = formMatch[1];
    const userRow = db
      .prepare(
        `SELECT id, display_name, region, qr_code, form_config_json
         FROM users
         WHERE qr_code = ? AND is_active = 1
         LIMIT 1`
      )
      .get(code) as unknown as ShareFormUserRow | undefined;

    if (!userRow) return null;

    const orgName = cleanSingleLine(getSystemSettings(db, config).orgName);
    const displayName = cleanSingleLine(userRow.display_name) || '专属红娘';
    const region = cleanSingleLine(userRow.region);
    const formConfig = parseFormConfig(userRow.form_config_json, displayName);
    const formTitle = cleanSingleLine(formConfig.title) || '缘分信息登记';
    const subtitle = cleanSingleLine(formConfig.subtitle);

    let description: string;
    if (subtitle) {
      description =
        region && !subtitle.includes(region)
          ? `${subtitle}｜专属红娘 ${displayName}（${region}）`
          : subtitle;
    } else {
      description = `专属红娘 ${displayName}${region ? `（${region}）` : ''} 诚邀登记，实名加密保护`;
    }

    return injectMetaIntoHtml(baseHtml, {
      title: `${formTitle} · ${orgName}`,
      description: description.slice(0, 120),
      image: `${baseUrl}/logo.png`,
      url: `${baseUrl}/f/${encodeURIComponent(String(userRow.qr_code))}`,
    });
  }

  return null;
}
