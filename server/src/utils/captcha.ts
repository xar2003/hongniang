import crypto from 'node:crypto';
import type { CaptchaResponse } from '../types.js';

const CAPTCHA_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const MAX_STORE_SIZE = 5000;

interface CaptchaEntry {
  code: string;
  expiresAt: number;
}

const COLORS = ['#be123c', '#1d4ed8', '#047857', '#6d28d9', '#b45309', '#334155'];

export class CaptchaService {
  private readonly store = new Map<string, CaptchaEntry>();

  private pruneExpired(now: number): void {
    for (const [id, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(id);
      }
    }
    if (this.store.size >= MAX_STORE_SIZE) {
      // Evict oldest entries (Map preserves insertion order)
      const toRemove = this.store.size - MAX_STORE_SIZE + 100;
      let removed = 0;
      for (const id of this.store.keys()) {
        this.store.delete(id);
        removed += 1;
        if (removed >= toRemove) break;
      }
    }
  }

  generate(): CaptchaResponse {
    const now = Date.now();
    this.pruneExpired(now);

    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CAPTCHA_CHARS[crypto.randomInt(0, CAPTCHA_CHARS.length)];
    }

    const captchaId = crypto.randomUUID();
    this.store.set(captchaId, {
      code,
      expiresAt: now + CAPTCHA_TTL_MS,
    });

    const svg = this.renderSvg(code);
    return { captchaId, svg };
  }

  verify(captchaId: string | undefined | null, captchaCode: string | undefined | null): boolean {
    if (!captchaId || !captchaCode) return false;
    const entry = this.store.get(captchaId);
    // Always consume single-use entry if found
    if (entry) {
      this.store.delete(captchaId);
    } else {
      return false;
    }

    if (Date.now() > entry.expiresAt) {
      return false;
    }

    const expected = entry.code.toUpperCase();
    const actual = captchaCode.trim().toUpperCase();
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected, 'utf8'), Buffer.from(actual, 'utf8'));
  }

  /**
   * Test-only helper to inspect stored code without consuming it.
   */
  getCodeForTest(captchaId: string): string | undefined {
    return this.store.get(captchaId)?.code;
  }

  private renderSvg(code: string): string {
    const width = 128;
    const height = 44;

    const lines: string[] = [];
    for (let i = 0; i < 4; i++) {
      const x1 = crypto.randomInt(0, 30);
      const y1 = crypto.randomInt(4, height - 4);
      const x2 = crypto.randomInt(width - 30, width);
      const y2 = crypto.randomInt(4, height - 4);
      const color = COLORS[crypto.randomInt(0, COLORS.length)];
      lines.push(
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-opacity="0.28" stroke-width="1.3" />`
      );
    }

    const dots: string[] = [];
    for (let i = 0; i < 18; i++) {
      const cx = crypto.randomInt(4, width - 4);
      const cy = crypto.randomInt(4, height - 4);
      const r = (crypto.randomInt(8, 18) / 10).toFixed(1);
      const color = COLORS[crypto.randomInt(0, COLORS.length)];
      dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="0.25" />`);
    }

    const chars: string[] = [];
    for (let i = 0; i < code.length; i++) {
      const ch = code[i];
      const x = 18 + i * 26 + crypto.randomInt(-3, 4);
      const y = 30 + crypto.randomInt(-3, 4);
      const rotate = crypto.randomInt(-18, 19);
      const color = COLORS[crypto.randomInt(0, COLORS.length)];
      const fontSize = crypto.randomInt(22, 27);
      chars.push(
        `<text x="${x}" y="${y}" fill="${color}" font-size="${fontSize}" font-weight="700" font-family="Verdana, Arial, sans-serif" transform="rotate(${rotate} ${x} ${y})">${ch}</text>`
      );
    }

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<rect width="${width}" height="${height}" rx="8" fill="#f8fafc" />`,
      ...lines,
      ...dots,
      ...chars,
      `</svg>`,
    ].join('');
  }
}
