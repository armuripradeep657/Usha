import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

function loadFirebaseConfig(): { projectId: string; databaseId: string } {
  let projectId = 'resounding-hall-tbvhw';
  let databaseId = 'ai-studio-bdf559cf-3388-4d17-81a4-690adff8216d';
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      if (typeof raw.projectId === 'string' && raw.projectId.trim()) {
        projectId = raw.projectId.trim();
      }
      if (typeof raw.firestoreDatabaseId === 'string' && raw.firestoreDatabaseId.trim()) {
        databaseId = raw.firestoreDatabaseId.trim();
      }
    }
  } catch {
    // Fallback to known project & database IDs if file cannot be read
  }
  return { projectId, databaseId };
}

const { projectId: FIREBASE_PROJECT_ID, databaseId: FIRESTORE_DATABASE_ID } = loadFirebaseConfig();
const PUBLIC_TOKEN_REGEX = /^[a-zA-Z0-9_-]{6,128}$/;

function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue ?? '');
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue ?? '');
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Array<Record<string, unknown>> })?.values || [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields =
      (val.mapValue as { fields?: Record<string, Record<string, unknown>> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreDocument(docJson: {
  fields?: Record<string, Record<string, unknown>>;
}): Record<string, unknown> {
  const fields = docJson.fields || {};
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = decodeFirestoreValue(value);
  }
  return result;
}

function createRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, number[]>();
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
  }, Math.max(30_000, windowMs));
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    const now = Date.now();
    const cutoff = now - windowMs;
    const existing = (buckets.get(clientIp) || []).filter((ts) => ts > cutoff);

    if (existing.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    existing.push(now);
    buckets.set(clientIp, existing);
    return next();
  };
}

function isAllowedApiOrigin(originHeader: string, req: Request): boolean {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }

  const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '')
    .toString()
    .split(',')[0]
    .trim();
  if (hostHeader && parsedOrigin.host.toLowerCase() === hostHeader.toLowerCase()) {
    return true;
  }

  const configuredUrls = [process.env.APP_URL?.trim(), process.env.SHARED_APP_URL?.trim()].filter(
    (v): v is string => Boolean(v),
  );
  for (const rawUrl of configuredUrls) {
    try {
      const parsed = new URL(rawUrl);
      if (parsedOrigin.origin === parsed.origin) return true;
      if (parsed.hostname.startsWith('ais-dev-') && parsed.hostname.endsWith('.run.app')) {
        const sharedUrl = new URL(parsed.origin);
        sharedUrl.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
        if (parsedOrigin.origin === sharedUrl.origin) return true;
      }
    } catch {
      // Ignore malformed configured URL
    }
  }

  if (!isProd) {
    const localHosts = ['localhost', '127.0.0.1'];
    if (localHosts.includes(parsedOrigin.hostname.toLowerCase())) {
      return true;
    }
  }

  return false;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers compatible with iframe preview & Google Sign-In popup
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-XSS-Protection', '0');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '512kb' }));

  // Strict same-origin / allowlisted CORS policy for API endpoints
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      if (!isAllowedApiOrigin(origin, req)) {
        return res.status(403).json({ ok: false, error: 'Cross-origin API request blocked.' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  const apiLimiter = createRateLimiter(60_000, 60);
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'slp-cement-work-billing',
      timestamp: new Date().toISOString(),
    });
  });

  // Cached probe so private ais-dev containers only rewrite links to ais-pre once the Shared App is actually live
  const publicOriginProbeCache = new Map<string, { live: boolean; checkedAt: number }>();

  app.get('/api/public-origin-status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || '')
      .toString()
      .split(',')[0]
      .trim()
      .toLowerCase();

    if (!rawHost) {
      return res.json({ isPublicReady: false, livePublicOrigin: '' });
    }

    const hostOnly = rawHost.split(':')[0];
    const isLocal =
      hostOnly === 'localhost' || hostOnly === '127.0.0.1' || hostOnly.endsWith('.local');
    const isPrivateDev = hostOnly.startsWith('ais-dev-');

    if (!isLocal && !isPrivateDev) {
      return res.json({
        isPublicReady: true,
        livePublicOrigin: `https://${rawHost}`,
      });
    }

    if (isPrivateDev) {
      const candidateOrigin = `https://${rawHost.replace(/^ais-dev-/i, 'ais-pre-')}`;
      const cached = publicOriginProbeCache.get(candidateOrigin);
      const now = Date.now();
      if (cached && now - cached.checkedAt < 20_000) {
        return res.json({
          isPublicReady: cached.live,
          livePublicOrigin: cached.live ? candidateOrigin : '',
          sharedCandidateOrigin: candidateOrigin,
        });
      }

      let live = false;
      try {
        const probeResp = await fetch(`${candidateOrigin}/api/health`, {
          method: 'GET',
          signal: AbortSignal.timeout(2500),
        });
        live = probeResp.ok;
      } catch {
        live = false;
      }

      publicOriginProbeCache.set(candidateOrigin, { live, checkedAt: now });
      return res.json({
        isPublicReady: live,
        livePublicOrigin: live ? candidateOrigin : '',
        sharedCandidateOrigin: candidateOrigin,
      });
    }

    return res.json({ isPublicReady: false, livePublicOrigin: '' });
  });

  app.get('/api/public-invoice/:token', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!PUBLIC_TOKEN_REGEX.test(rawToken)) {
      return res.status(400).json({ ok: false, error: 'Invalid invoice link token.' });
    }

    try {
      const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        FIREBASE_PROJECT_ID,
      )}/databases/${encodeURIComponent(
        FIRESTORE_DATABASE_ID,
      )}/documents/publicInvoices/${encodeURIComponent(rawToken)}`;

      const resp = await fetch(fsUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });

      if (resp.status === 404) {
        return res.status(404).json({
          ok: false,
          notFound: true,
          error: 'Invoice link not found or has expired.',
        });
      }

      if (!resp.ok) {
        return res.status(502).json({
          ok: false,
          error: `Unable to load invoice right now (HTTP ${resp.status}).`,
        });
      }

      const rawDoc = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
      const invoice = decodeFirestoreDocument(rawDoc);

      if (invoice.revoked === true) {
        return res.status(410).json({
          ok: false,
          revoked: true,
          error: 'This invoice share link was revoked by the merchant.',
        });
      }

      return res.json({ ok: true, invoice });
    } catch (err) {
      const msg =
        !isProd && err instanceof Error
          ? err.message
          : 'Unable to reach invoice server right now. Please retry.';
      return res.status(502).json({ ok: false, error: msg });
    }
  });

  if (!isProd) {
    const disableHmr = process.env.DISABLE_HMR === 'true';

    if (disableHmr) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript').send(`
// Vite client no-op shim (DISABLE_HMR=true)
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {
  close() {}
}
if (typeof customElements !== 'undefined' && !customElements.get('vite-error-overlay')) {
  customElements.define('vite-error-overlay', ErrorOverlay);
}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SLP Cement Work server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Startup error');
  process.exit(1);
});
