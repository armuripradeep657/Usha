import type { AppLang } from './i18n';

const LEGACY_STORAGE_KEY_PUBLIC_URL = 'ucw_public_app_url';
const LIVE_PUBLIC_URL_STORAGE_KEY = 'ucw_live_public_url';

let memoryPublicUrlOverride = '';

/**
 * Returns true if the given origin is a private AI Studio dev container (`ais-dev-*.run.app`)
 * or localhost, which external customers cannot open without getting a 403/connection error.
 */
export function isPrivateDevPreviewOrigin(rawOrigin?: string): boolean {
  const origin = (
    rawOrigin || (typeof window !== 'undefined' ? window.location.origin : '')
  ).trim();
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return (
      host.startsWith('ais-dev-') ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
}

/**
 * Normalizes an origin string to `https://host` (or `http://host` for local).
 */
export function normalizeToPublicOrigin(rawOrigin: string): string {
  const trimmed = (rawOrigin || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function setPublicAppOriginOverride(rawUrl: string): void {
  const normalized = normalizeToPublicOrigin(rawUrl);
  const safe = normalized && !isPrivateDevPreviewOrigin(normalized) ? normalized : '';
  memoryPublicUrlOverride = safe;
  if (typeof window !== 'undefined') {
    try {
      if (safe) {
        window.localStorage.setItem(LIVE_PUBLIC_URL_STORAGE_KEY, safe);
      } else {
        window.localStorage.removeItem(LIVE_PUBLIC_URL_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }
}

export function getConfiguredPublicAppUrl(): string {
  if (memoryPublicUrlOverride) return memoryPublicUrlOverride;

  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(LIVE_PUBLIC_URL_STORAGE_KEY) || '';
      const normalized = normalizeToPublicOrigin(saved);
      if (normalized && !isPrivateDevPreviewOrigin(normalized)) {
        memoryPublicUrlOverride = normalized;
        return normalized;
      }
    } catch {
      // Ignore storage access errors
    }
  }

  const envUrl =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_PUBLIC_APP_URL || '';
  const normalizedEnv = normalizeToPublicOrigin(envUrl);
  if (normalizedEnv && !isPrivateDevPreviewOrigin(normalizedEnv)) {
    return normalizedEnv;
  }
  return '';
}

let verifiedLiveSharedOrigin = '';
let probePromise: Promise<string> | null = null;
const originListeners = new Set<() => void>();

function notifyOriginListeners(): void {
  originListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribePublicOriginChange(listener: () => void): () => void {
  originListeners.add(listener);
  return () => {
    originListeners.delete(listener);
  };
}

/**
 * Probes `/api/public-origin-status` once (cached) when running inside an `ais-dev-*`
 * container to check if the corresponding `ais-pre-*` Shared App URL is actually live (HTTP 200).
 * Never rewrites to an unpublished 404 `ais-pre-*` URL.
 */
export function probeVerifiedPublicOrigin(force = false): Promise<string> {
  if (typeof window === 'undefined') return Promise.resolve('');
  const configured = getConfiguredPublicAppUrl();
  if (configured) return Promise.resolve(configured);

  const currentOrigin = normalizeToPublicOrigin(window.location.origin);
  if (currentOrigin && !isPrivateDevPreviewOrigin(currentOrigin)) {
    return Promise.resolve(currentOrigin);
  }

  if (!force && probePromise) return probePromise;

  probePromise = fetch('/api/public-origin-status', {
    method: 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  })
    .then(async (resp) => {
      if (!resp.ok) return '';
      const data = (await resp.json()) as {
        isPublicReady?: boolean;
        livePublicOrigin?: string;
      };
      const live =
        data.isPublicReady && data.livePublicOrigin
          ? normalizeToPublicOrigin(data.livePublicOrigin)
          : '';
      if (live && !isPrivateDevPreviewOrigin(live)) {
        if (verifiedLiveSharedOrigin !== live) {
          verifiedLiveSharedOrigin = live;
          notifyOriginListeners();
        }
        return live;
      }
      if (verifiedLiveSharedOrigin) {
        verifiedLiveSharedOrigin = '';
        notifyOriginListeners();
      }
      return '';
    })
    .catch(() => '')
    .finally(() => {
      probePromise = null;
    });

  return probePromise;
}

export const DEFAULT_LIVE_PUBLIC_APP_URL =
  'https://usha-cement-work-1021771818043.asia-southeast1.run.app';

/**
 * Resolves the best public app origin for customer bill links:
 * 1. If the owner configured a custom public live URL in Settings, use it.
 * 2. If the app is already running on a public live domain (not `ais-dev-*` / localhost),
 *    use `window.location.origin` directly.
 * 3. If running on AI Studio private dev (`ais-dev-*`) AND the server probe confirmed
 *    that `ais-pre-*` is live (HTTP 200), use that verified public shared URL.
 * 4. Otherwise use the live deployed Cloud Run URL (`DEFAULT_LIVE_PUBLIC_APP_URL`) so
 *    customers can always open shared links directly without 403/404 errors.
 */
export function getPublicAppOrigin(): string {
  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(LEGACY_STORAGE_KEY_PUBLIC_URL)) {
        window.localStorage.removeItem(LEGACY_STORAGE_KEY_PUBLIC_URL);
      }
    } catch {
      // Ignore storage access errors
    }

    const configured = getConfiguredPublicAppUrl();
    if (configured) return configured;

    const currentOrigin = normalizeToPublicOrigin(window.location.origin);
    if (currentOrigin && !isPrivateDevPreviewOrigin(currentOrigin)) {
      return currentOrigin;
    }

    if (verifiedLiveSharedOrigin) {
      return verifiedLiveSharedOrigin;
    }

    if (DEFAULT_LIVE_PUBLIC_APP_URL) {
      return DEFAULT_LIVE_PUBLIC_APP_URL;
    }

    if (currentOrigin) {
      return currentOrigin;
    }
  }

  return getConfiguredPublicAppUrl() || DEFAULT_LIVE_PUBLIC_APP_URL;
}

export function isCustomerLinkPrivateDev(): boolean {
  return isPrivateDevPreviewOrigin(getPublicAppOrigin());
}

export function buildCustomerInvoiceUrl(token: string, lang?: AppLang): string {
  const origin = getPublicAppOrigin();
  const safeToken = encodeURIComponent((token || '').trim());
  const langParam = lang === 'te' ? '&lang=te' : '';
  return `${origin}/?invoice=${safeToken}${langParam}`;
}

export function isUsingPreviewRewrite(): boolean {
  return Boolean(verifiedLiveSharedOrigin);
}
