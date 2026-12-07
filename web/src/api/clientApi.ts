import { ApiError } from '@/api/client';

const CLIENT_TOKEN_KEY = 'hn_client_token';
const REF_QR_CODE_KEY = 'hn_ref_qr_code';

export function getClientToken(): string {
  return localStorage.getItem(CLIENT_TOKEN_KEY) || '';
}

export function setClientToken(token: string): void {
  if (token) {
    localStorage.setItem(CLIENT_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(CLIENT_TOKEN_KEY);
  }
}

export function getSavedRefQrCode(): string {
  // Purge legacy persistent localStorage key so old matchmaker previews never hijack organic registration
  try {
    localStorage.removeItem(REF_QR_CODE_KEY);
  } catch {
    // ignore storage access errors
  }
  try {
    return sessionStorage.getItem(REF_QR_CODE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveRefQrCode(code: string): void {
  const cleaned = (code || '').trim();
  if (cleaned) {
    try {
      sessionStorage.setItem(REF_QR_CODE_KEY, cleaned);
    } catch {
      // ignore storage access errors
    }
  }
}

export function clearSavedRefQrCode(): void {
  try {
    localStorage.removeItem(REF_QR_CODE_KEY);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(REF_QR_CODE_KEY);
  } catch {
    // ignore
  }
}

export interface ClientRequestOptions extends RequestInit {
  query?: Record<string, string | number | boolean | undefined | null>;
}

function buildUrl(path: string, query?: ClientRequestOptions['query']): string {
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

export async function clientRequest<T>(path: string, options: ClientRequestOptions = {}): Promise<T> {
  const { query, headers: customHeaders, body, ...rest } = options;
  const token = getClientToken();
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

  if (res.status === 401 && token) {
    setClientToken('');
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
        // ignore
      }
    }
    throw new ApiError(errMsg, res.status, errCode, details);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return undefined as unknown as T;
}

export function clientGet<T>(path: string, query?: ClientRequestOptions['query']) {
  return clientRequest<T>(path, { method: 'GET', query });
}

export function clientPost<T>(path: string, payload?: unknown) {
  return clientRequest<T>(path, {
    method: 'POST',
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
}

export function clientPut<T>(path: string, payload?: unknown) {
  return clientRequest<T>(path, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}
