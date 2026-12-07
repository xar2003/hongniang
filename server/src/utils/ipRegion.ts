import type { DatabaseSync } from 'node:sqlite';
import type { FastifyRequest } from 'fastify';

interface IpCacheEntry {
  region: string;
  expiresAtMs: number;
}

const MAX_CACHE_SIZE = 2000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const regionCache = new Map<string, IpCacheEntry>();

function normalizeIp(raw: string): string {
  let ip = raw.trim();
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }
  if (ip.toLowerCase().startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  return ip.trim();
}

export function extractClientIp(req: FastifyRequest): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const first = xff
      .split(',')
      .map((s) => s.trim())
      .find(Boolean);
    if (first) return normalizeIp(first);
  } else if (Array.isArray(xff)) {
    for (const entry of xff) {
      const first = String(entry)
        .split(',')
        .map((s) => s.trim())
        .find(Boolean);
      if (first) return normalizeIp(first);
    }
  }

  const xRealIp = req.headers['x-real-ip'];
  if (typeof xRealIp === 'string' && xRealIp.trim()) {
    return normalizeIp(xRealIp);
  }
  if (Array.isArray(xRealIp) && xRealIp[0] && String(xRealIp[0]).trim()) {
    return normalizeIp(String(xRealIp[0]));
  }

  return normalizeIp(req.ip || '');
}

export function isPrivateOrLocalIp(rawIp: string): boolean {
  const ip = normalizeIp(rawIp).toLowerCase();
  if (!ip || ip === 'localhost' || ip === '::1' || ip === '0:0:0:0:0:0:0:1' || ip === '::') {
    return true;
  }
  if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true;
  }
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

function cleanCnRegionPart(raw: string): string {
  return raw
    .trim()
    .replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/u, '')
    .trim();
}

function formatGeoRegion(country: string, regionName: string, city: string): string {
  const c = country.trim();
  const r = regionName.trim();
  const ci = city.trim();

  if (c && c !== '中国' && c.toLowerCase() !== 'china') {
    return c.slice(0, 32);
  }

  const cleanR = cleanCnRegionPart(r);
  const cleanC = cleanCnRegionPart(ci);

  if (cleanR && cleanC) {
    if (cleanR === cleanC || cleanC.includes(cleanR)) {
      return cleanR.slice(0, 32);
    }
    return `${cleanR}·${cleanC}`.slice(0, 32);
  }
  return (cleanC || cleanR || c).slice(0, 32);
}

function putCache(ip: string, region: string, nowMs: number): void {
  if (regionCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = regionCache.keys().next().value;
    if (oldestKey !== undefined) {
      regionCache.delete(oldestKey);
    }
  }
  regionCache.set(ip, { region, expiresAtMs: nowMs + CACHE_TTL_MS });
}

async function queryIp9(ip: string): Promise<string> {
  try {
    const res = await fetch(`https://ip9.com.cn/get?ip=${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(1200),
    });
    if (!res.ok) return '';
    const body = (await res.json()) as {
      ret?: number;
      data?: { country?: string; prov?: string; city?: string };
    };
    if (body?.ret !== 200 || !body.data) return '';
    return formatGeoRegion(
      String(body.data.country ?? ''),
      String(body.data.prov ?? ''),
      String(body.data.city ?? '')
    );
  } catch {
    return '';
  }
}

async function queryPconline(ip: string): Promise<string> {
  try {
    const res = await fetch(
      `https://whois.pconline.com.cn/ipJson.jsp?ip=${encodeURIComponent(ip)}&json=true`,
      { signal: AbortSignal.timeout(1200) }
    );
    if (!res.ok) return '';
    const buf = await res.arrayBuffer();
    const text = new TextDecoder('gbk').decode(buf).trim();
    const data = JSON.parse(text) as { pro?: string; city?: string; addr?: string; err?: string };
    if (data.err && !data.pro && !data.city) return '';
    const region = formatGeoRegion('中国', String(data.pro ?? ''), String(data.city ?? ''));
    return region || String(data.addr ?? '').split(/\s+/)[0]?.slice(0, 32) || '';
  } catch {
    return '';
  }
}

async function queryVore(ip: string): Promise<string> {
  try {
    const res = await fetch(`https://api.vore.top/api/IPdata?ip=${encodeURIComponent(ip)}`, {
      signal: AbortSignal.timeout(1200),
    });
    if (!res.ok) return '';
    const body = (await res.json()) as {
      code?: number;
      ipdata?: { info1?: string; info2?: string };
      detail?: { country?: string };
    };
    if (body?.code !== 200 || !body.ipdata) return '';
    return formatGeoRegion(
      String(body.detail?.country ?? '中国'),
      String(body.ipdata.info1 ?? ''),
      String(body.ipdata.info2 ?? '')
    );
  } catch {
    return '';
  }
}

export async function resolveIpRegion(
  ip: string,
  options?: { skipRemote?: boolean }
): Promise<string> {
  const normalized = normalizeIp(ip);
  if (isPrivateOrLocalIp(normalized)) {
    return '本地';
  }

  const nowMs = Date.now();
  const cached = regionCache.get(normalized);
  if (cached && cached.expiresAtMs > nowMs) {
    return cached.region;
  }

  if (process.env.NODE_ENV === 'test' || process.env.VITEST || options?.skipRemote) {
    return '';
  }

  const formatted =
    (await queryIp9(normalized)) ||
    (await queryPconline(normalized)) ||
    (await queryVore(normalized));

  if (formatted) {
    putCache(normalized, formatted, nowMs);
  }
  return formatted;
}

export function formatDisplayIpRegion(
  ipRegion: string | null | undefined,
  fallbackCity?: string | null
): string {
  const cleanIp = String(ipRegion ?? '').trim();
  if (cleanIp && cleanIp !== '本地') {
    return cleanIp;
  }
  const cleanCity = String(fallbackCity ?? '').trim();
  if (cleanCity) {
    return cleanCity;
  }
  return cleanIp;
}

export function extractNearbyMatchToken(raw: string | null | undefined): string {
  const s = String(raw ?? '').trim();
  if (!s || s === '本地') return '';
  const parts = s.split(/[·\s/,-]+/).filter(Boolean);
  const candidate = parts.length > 1 ? parts[parts.length - 1] : parts[0] || '';
  const cleaned = cleanCnRegionPart(candidate);
  return cleaned.length >= 2 ? cleaned : candidate;
}

export function recordSubmissionIpBestEffort(
  db: DatabaseSync,
  submissionId: number,
  ip: string
): void {
  const normalized = normalizeIp(ip).slice(0, 64);
  if (!normalized || !Number.isInteger(submissionId) || submissionId <= 0) return;

  try {
    if (isPrivateOrLocalIp(normalized)) {
      db.prepare(
        `UPDATE submissions
         SET last_ip = ?,
             ip_region = CASE WHEN COALESCE(ip_region, '') = '' THEN '本地' ELSE ip_region END
         WHERE id = ?`
      ).run(normalized, submissionId);
      return;
    }

    db.prepare(`UPDATE submissions SET last_ip = ? WHERE id = ?`).run(normalized, submissionId);
  } catch {
    return;
  }

  void resolveIpRegion(normalized)
    .then((region) => {
      if (!region) return;
      try {
        db.prepare(`UPDATE submissions SET ip_region = ? WHERE id = ?`).run(region, submissionId);
      } catch {
        // non-fatal background update
      }
    })
    .catch(() => {
      // non-fatal
    });
}
