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

// Cyber-Attack Shield Patterns
const DANGEROUS_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const BLOCKED_PROBE_REGEX =
  /^\/(?:\.env(?:\.[^/]*)?|\.git(?:\/|$)|\.aws(?:\/|$)|\.ssh(?:\/|$)|\.htaccess|\.htpasswd|wp-admin(?:\/|$)|wp-login\.php|xmlrpc\.php|phpinfo\.php|actuator(?:\/|$)|server-status(?:\/|$)|etc\/passwd|proc\/self|firestore\.rules|server\.ts)/i;
const XSS_INJECTION_REGEX = /(?:<\s*script|javascript:|vbscript:|on(?:error|load|click|mouseover)\s*=)/i;

function hasDangerousObjectKeys(obj: unknown, depth = 0): boolean {
  if (depth > 8 || obj === null || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some((item) => hasDangerousObjectKeys(item, depth + 1));
  }
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (DANGEROUS_PROTO_KEYS.has(key)) return true;
    if (hasDangerousObjectKeys((obj as Record<string, unknown>)[key], depth + 1)) return true;
  }
  return false;
}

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
      if (DANGEROUS_PROTO_KEYS.has(k)) continue;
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
    if (DANGEROUS_PROTO_KEYS.has(key)) continue;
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

function buildContentSecurityPolicy(): string {
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
    // Allow React/Vite runtime, Firebase Auth popup SDK, and Google APIs
    "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com",
  ];
  return directives.join('; ');
}

interface CachedPublicInvoice {
  status: number;
  body: Record<string, unknown>;
  expiresAt: number;
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  // Slowloris & connection-exhaustion protection tuned for 100+ concurrent users
  httpServer.keepAliveTimeout = 15_000;
  httpServer.headersTimeout = 20_000;
  httpServer.requestTimeout = 30_000;
  httpServer.maxRequestsPerSocket = 200;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const cspHeader = buildContentSecurityPolicy();

  // Strict Security Headers (compatible with iframe preview, PWA, and Firebase Auth)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Security-Policy', cspHeader);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Download-Options', 'noopen');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-XSS-Protection', '0');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }
    next();
  });

  // Cyber-Attack Shield Middleware: blocks traversal, null bytes, scanner probes, oversized URLs, & XSS probes
  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawUrl = req.originalUrl || req.url || '/';
    if (rawUrl.length > 2048) {
      return res.status(414).json({ ok: false, error: 'Request URI too long.' });
    }

    let decodedUrl = rawUrl;
    try {
      decodedUrl = decodeURIComponent(rawUrl);
    } catch {
      return res.status(400).json({ ok: false, error: 'Malformed URL encoding.' });
    }

    // Block null bytes & directory traversal attempts
    if (
      rawUrl.includes('\0') ||
      decodedUrl.includes('\0') ||
      /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(decodedUrl) ||
      /%2e%2e/i.test(rawUrl) ||
      rawUrl.includes('\\')
    ) {
      return res.status(400).json({ ok: false, error: 'Blocked invalid path sequence.' });
    }

    const pathname = decodedUrl.split('?')[0] || '/';
    if (BLOCKED_PROBE_REGEX.test(pathname)) {
      return res.status(403).json({ ok: false, error: 'Forbidden resource.' });
    }

    if (pathname.startsWith('/api') && XSS_INJECTION_REGEX.test(decodedUrl)) {
      return res.status(400).json({ ok: false, error: 'Blocked unsafe request pattern.' });
    }

    if (
      hasDangerousObjectKeys(req.query) ||
      /(?:[?&]|\[)(?:__proto__|constructor|prototype)(?:=|\[|&|$)/i.test(decodedUrl)
    ) {
      return res.status(400).json({ ok: false, error: 'Blocked invalid query parameter.' });
    }

    return next();
  });

  app.use(express.json({ limit: '256kb' }));

  // Malformed JSON & Prototype Pollution Guard on request body
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError) {
      return res.status(400).json({ ok: false, error: 'Malformed JSON payload.' });
    }
    return next(err);
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.body && hasDangerousObjectKeys(req.body)) {
      return res.status(400).json({ ok: false, error: 'Blocked unsafe payload key.' });
    }
    return next();
  });

  // Strict same-origin / allowlisted CORS policy + read-only HTTP method enforcement for API endpoints
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      if (!isAllowedApiOrigin(origin, req)) {
        return res.status(403).json({ ok: false, error: 'Cross-origin API request blocked.' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD, OPTIONS');
      return res.status(405).json({ ok: false, error: 'Method not allowed on this endpoint.' });
    }
    return next();
  });

  // High-concurrency read rate limiter (600 req/min/IP supports 100+ simultaneous users on shared Wi-Fi while stopping floods)
  const apiReadLimiter = createRateLimiter(60_000, 600);
  app.use('/api', apiReadLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'usha-cement-work-billing',
      version: '1.0.0',
      security: 'hardened',
      timestamp: new Date().toISOString(),
    });
  });

  // Explicit RFC 9116 security.txt & robots.txt routes (keeps dotfiles: 'deny' blocking /.env and /.git)
  app.get('/.well-known/security.txt', (_req: Request, res: Response) => {
    const prodPath = path.resolve(__dirname, 'dist', '.well-known', 'security.txt');
    const pubPath = path.resolve(__dirname, 'public', '.well-known', 'security.txt');
    const target = fs.existsSync(prodPath) ? prodPath : pubPath;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    return res
      .status(200)
      .send(
        'Contact: mailto:thalluriusha06@gmail.com\nExpires: 2027-12-31T23:59:59.000Z\nPreferred-Languages: en, te\n',
      );
  });

  app.get('/robots.txt', (_req: Request, res: Response) => {
    const prodPath = path.resolve(__dirname, 'dist', 'robots.txt');
    const pubPath = path.resolve(__dirname, 'public', 'robots.txt');
    const target = fs.existsSync(prodPath) ? prodPath : pubPath;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    return res.status(200).send('User-agent: *\nAllow: /\nDisallow: /api/\n');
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

  // 5-second micro-cache + in-flight request deduplication for high concurrency (100+ concurrent customer opens)
  const invoiceCache = new Map<string, CachedPublicInvoice>();
  const inflightInvoiceRequests = new Map<string, Promise<CachedPublicInvoice>>();

  async function fetchPublicInvoice(rawToken: string): Promise<CachedPublicInvoice> {
    const now = Date.now();
    const cached = invoiceCache.get(rawToken);
    if (cached && cached.expiresAt > now) {
      return cached;
    }

    const inflight = inflightInvoiceRequests.get(rawToken);
    if (inflight) {
      return inflight;
    }

    const work = (async (): Promise<CachedPublicInvoice> => {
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
          return {
            status: 404,
            body: {
              ok: false,
              notFound: true,
              error: 'Invoice link not found or has expired.',
            },
            expiresAt: Date.now() + 3_000,
          };
        }

        if (!resp.ok) {
          return {
            status: 502,
            body: {
              ok: false,
              error: `Unable to load invoice right now (HTTP ${resp.status}).`,
            },
            expiresAt: 0,
          };
        }

        const rawDoc = (await resp.json()) as { fields?: Record<string, Record<string, unknown>> };
        const invoice = decodeFirestoreDocument(rawDoc);

        if (invoice.revoked === true) {
          return {
            status: 410,
            body: {
              ok: false,
              revoked: true,
              error: 'This invoice share link was revoked by the merchant.',
            },
            expiresAt: Date.now() + 5_000,
          };
        }

        const entry: CachedPublicInvoice = {
          status: 200,
          body: { ok: true, invoice },
          expiresAt: Date.now() + 5_000,
        };
        if (invoiceCache.size > 500) {
          invoiceCache.clear();
        }
        invoiceCache.set(rawToken, entry);
        return entry;
      } catch (err) {
        const msg =
          !isProd && err instanceof Error
            ? err.message
            : 'Unable to reach invoice server right now. Please retry.';
        return {
          status: 502,
          body: { ok: false, error: msg },
          expiresAt: 0,
        };
      } finally {
        inflightInvoiceRequests.delete(rawToken);
      }
    })();

    inflightInvoiceRequests.set(rawToken, work);
    return work;
  }

  app.get('/api/public-invoice/:token', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!PUBLIC_TOKEN_REGEX.test(rawToken)) {
      return res.status(400).json({ ok: false, error: 'Invalid invoice link token.' });
    }

    const result = await fetchPublicInvoice(rawToken);
    return res.status(result.status).json(result.body);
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

    // Serve authentic Web App Manifest in dev preview as well (production uses dist/manifest.webmanifest)
    app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
      const builtManifest = path.resolve(__dirname, 'dist', 'manifest.webmanifest');
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      if (fs.existsSync(builtManifest)) {
        return res.sendFile(builtManifest);
      }
      return res.json({
        id: '/',
        name: 'Usha Cement Work',
        short_name: 'Usha Cement',
        description:
          'Cloud-synchronized POS billing, digital invoicing, thermal receipts, UPI QR payments, and customer ledger for Usha Cement Work.',
        lang: 'en-IN',
        dir: 'ltr',
        categories: ['business', 'finance', 'productivity'],
        prefer_related_applications: false,
        theme_color: '#0A2240',
        background_color: '#090909',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
    });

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
    app.use(
      express.static(distDir, {
        dotfiles: 'deny',
        maxAge: '1d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      }),
    );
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
    console.log(`Usha Cement Work hardened server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Startup error');
  process.exit(1);
});
