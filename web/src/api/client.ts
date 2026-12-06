export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const TOKEN_STORAGE_KEY = 'hn_auth_token';

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

export function setStoredToken(token: string) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export interface RequestOptions extends RequestInit {
  query?: Record<string, string | number | boolean | undefined | null>;
  skipAuthRedirect?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') {
      params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { query, skipAuthRedirect, headers: customHeaders, body, ...rest } = options;
  const token = getStoredToken();
  const headers = new Headers(customHeaders || {});

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (body && !(body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(buildUrl(path, query), {
    ...rest,
    headers,
    body,
  });

  if (res.status === 401 && !skipAuthRedirect) {
    setStoredToken('');
    if (!window.location.pathname.startsWith('/login') && !window.location.pathname.startsWith('/f/')) {
      window.location.href = '/login';
    }
  }

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let errMsg = `请求失败 (${res.status})`;
    let errCode = 'HTTP_ERROR';
    let details: unknown;
    if (contentType.includes('application/json')) {
      try {
        const data = await res.json();
        errMsg = data.error || data.message || errMsg;
        errCode = data.code || errCode;
        details = data.details;
      } catch {
        // ignore JSON parse errors
      }
    }
    throw new ApiError(errMsg, res.status, errCode, details);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return undefined as unknown as T;
}

export function apiGet<T>(path: string, query?: RequestOptions['query'], options?: RequestOptions) {
  return apiRequest<T>(path, { ...options, method: 'GET', query });
}

export function apiPost<T>(path: string, payload?: unknown, options?: RequestOptions) {
  const body = payload instanceof FormData ? payload : payload !== undefined ? JSON.stringify(payload) : undefined;
  return apiRequest<T>(path, { ...options, method: 'POST', body });
}

export function apiPut<T>(path: string, payload?: unknown, options?: RequestOptions) {
  return apiRequest<T>(path, { ...options, method: 'PUT', body: JSON.stringify(payload) });
}

export function apiPatch<T>(path: string, payload?: unknown, options?: RequestOptions) {
  return apiRequest<T>(path, { ...options, method: 'PATCH', body: JSON.stringify(payload) });
}

export function apiDelete<T>(path: string, options?: RequestOptions) {
  return apiRequest<T>(path, { ...options, method: 'DELETE' });
}

/**
 * Fetch authenticated binary file (e.g. photo or ZIP export) as a Blob.
 */
export async function apiFetchBlob(
  path: string,
  query?: RequestOptions['query']
): Promise<{ blob: Blob; filename?: string }> {
  const token = getStoredToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(buildUrl(path, query), { method: 'GET', headers });
  if (!res.ok) {
    let errMsg = `下载失败 (${res.status})`;
    let errCode = 'DOWNLOAD_ERROR';
    try {
      const data = await res.json();
      errMsg = data.error || errMsg;
      errCode = data.code || errCode;
    } catch {
      // ignore
    }
    throw new ApiError(errMsg, res.status, errCode);
  }
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  const filename = match ? decodeURIComponent(match[1]) : undefined;
  const blob = await res.blob();
  return { blob, filename };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[idx]}`;
}

export function formatDateTime(iso: string | undefined | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatMoney(yuan: number | undefined | null): string {
  const v = Number(yuan ?? 0);
  if (!Number.isFinite(v)) return '¥0.00';
  return `¥${v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
