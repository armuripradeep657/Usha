import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

function loadFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (typeof raw.projectId === 'string' && raw.projectId.trim()) {
        return raw.projectId.trim();
      }
    }
  } catch {
    // Fallback to known project ID if file cannot be read
  }
  return 'resounding-hall-tbvhw';
}

const FIREBASE_PROJECT_ID = loadFirebaseProjectId();
const GOOGLE_CERT_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
  fetchedAt: number;
}

let certCache: CertCache | null = null;

async function getFirebasePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  const resp = await fetch(GOOGLE_CERT_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(6000),
  });
  if (!resp.ok) {
    if (certCache) return certCache.certs;
    throw new Error(`Failed to fetch public token certificates (${resp.status})`);
  }

  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;

  certCache = {
    certs,
    fetchedAt: now,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const json = Buffer.from(normalized + pad, 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseToken | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) return null;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string; typ?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;

  let certs = await getFirebasePublicCerts(false);
  let pem = certs[header.kid];
  if (!pem && (!certCache || Date.now() - certCache.fetchedAt > 60_000)) {
    certs = await getFirebasePublicCerts(true);
    pem = certs[header.kid];
  }
  if (!pem) return null;

  const normalizedSig = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = normalizedSig.length % 4 === 0 ? '' : '='.repeat(4 - (normalizedSig.length % 4));
  const signature = Buffer.from(normalizedSig + sigPad, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(pem, signature)) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.toLowerCase() : '',
    emailVerified: payload.email_verified === true,
  };
}

interface AuthenticatedRequest extends Request {
  firebaseUser?: VerifiedFirebaseToken;
}

async function requireVerifiedAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ ok: false, error: 'Authentication token required.' });
    }
    const token = authHeader.slice(7).trim();
    if (!token || token.length > 8192) {
      return res.status(401).json({ ok: false, error: 'Invalid authentication token.' });
    }

    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      return res.status(401).json({ ok: false, error: 'Authentication token is invalid or expired.' });
    }
    if (!verified.emailVerified) {
      return res.status(403).json({ ok: false, error: 'Verified Google account required.' });
    }

    req.firebaseUser = verified;
    return next();
  } catch {
    return res.status(401).json({ ok: false, error: 'Unable to verify authentication session.' });
  }
}

function isDisallowedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
      return true;
    }
  }
  return false;
}

function validateSafeHttpsUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || isDisallowedHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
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

  const hostHeader = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  if (hostHeader && parsedOrigin.host.toLowerCase() === hostHeader.toLowerCase()) {
    return true;
  }

  const configuredAppUrl = process.env.APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      const appOrigin = new URL(configuredAppUrl).origin;
      if (parsedOrigin.origin === appOrigin) return true;
    } catch {
      // Ignore malformed APP_URL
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

function sanitizePhone(input: unknown): string {
  if (typeof input !== 'string') return '';
  const digits = input.replace(/[^\d+]/g, '').slice(0, 20);
  if (!digits) return '';
  if (digits.startsWith('+')) return digits;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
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
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  const apiLimiter = createRateLimiter(60_000, 60);
  const messagingLimiter = createRateLimiter(60_000, 30);
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'usha-cement-work-billing',
      timestamp: new Date().toISOString(),
    });
  });

  app.post(
    '/api/messaging/whatsapp',
    messagingLimiter,
    requireVerifiedAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { to, message, billNumber } = req.body ?? {};
        const phone = sanitizePhone(to);
        const bodyText = typeof message === 'string' ? message.trim().slice(0, 1000) : '';
        const billNo = typeof billNumber === 'string' ? billNumber.trim().slice(0, 40) : '';

        if (!phone || phone.length < 8) {
          return res.status(400).json({ ok: false, error: 'Valid recipient mobile number is required.' });
        }
        if (!bodyText) {
          return res.status(400).json({ ok: false, error: 'Message text is required.' });
        }

        const waAccessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
        const waPhoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
        const waUrl = `https://wa.me/${phone.replace(/^\+/, '')}?text=${encodeURIComponent(bodyText)}`;

        if (waAccessToken && /^\d{5,30}$/.test(waPhoneNumberId)) {
          const graphEndpoint = `https://graph.facebook.com/v20.0/${waPhoneNumberId}/messages`;
          const apiResp = await fetch(graphEndpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${waAccessToken}`,
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: phone.replace(/^\+/, ''),
              type: 'text',
              text: { preview_url: true, body: bodyText },
            }),
            signal: AbortSignal.timeout(8000),
          });

          if (apiResp.ok) {
            const data = (await apiResp.json().catch(() => ({}))) as {
              messages?: Array<{ id?: string }>;
            };
            return res.json({
              ok: true,
              mode: 'cloud_api',
              billNumber: billNo,
              providerMessageId: data.messages?.[0]?.id || '',
              shareUrl: waUrl,
            });
          }
        }

        return res.json({
          ok: true,
          mode: 'share_fallback',
          billNumber: billNo,
          shareUrl: waUrl,
        });
      } catch (err) {
        const msg =
          !isProd && err instanceof Error
            ? err.message
            : 'Unable to dispatch WhatsApp notification right now.';
        return res.status(500).json({ ok: false, error: msg });
      }
    },
  );

  app.post(
    '/api/messaging/sms',
    messagingLimiter,
    requireVerifiedAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { to, message, billNumber, senderId, dltTemplateId } = req.body ?? {};
        const phone = sanitizePhone(to);
        const bodyText = typeof message === 'string' ? message.trim().slice(0, 600) : '';
        const billNo = typeof billNumber === 'string' ? billNumber.trim().slice(0, 40) : '';
        const cleanSenderId =
          typeof senderId === 'string' && /^[A-Za-z0-9]{3,12}$/.test(senderId.trim())
            ? senderId.trim()
            : (process.env.SMS_SENDER_ID || 'USHACW').trim().slice(0, 12);
        const cleanTemplateId =
          typeof dltTemplateId === 'string' ? dltTemplateId.trim().slice(0, 64) : '';

        if (!phone || phone.length < 8) {
          return res.status(400).json({ ok: false, error: 'Valid recipient mobile number is required.' });
        }
        if (!bodyText) {
          return res.status(400).json({ ok: false, error: 'SMS text is required.' });
        }

        const smsUrl = `sms:${phone}?body=${encodeURIComponent(bodyText)}`;
        const smsProviderRaw = (process.env.SMS_PROVIDER_URL || '').trim();
        const smsApiKey = (process.env.SMS_API_KEY || '').trim();
        const safeSmsProviderUrl = smsProviderRaw ? validateSafeHttpsUrl(smsProviderRaw) : null;

        if (safeSmsProviderUrl && smsApiKey) {
          const providerResp = await fetch(safeSmsProviderUrl.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${smsApiKey}`,
              'x-api-key': smsApiKey,
            },
            body: JSON.stringify({
              to: phone,
              message: bodyText,
              senderId: cleanSenderId,
              dltTemplateId: cleanTemplateId,
              billNumber: billNo,
            }),
            signal: AbortSignal.timeout(8000),
          });

          if (providerResp.ok) {
            const data = (await providerResp.json().catch(() => ({}))) as {
              messageId?: string;
              id?: string;
            };
            return res.json({
              ok: true,
              mode: 'provider_api',
              billNumber: billNo,
              providerMessageId: data.messageId || data.id || '',
              shareUrl: smsUrl,
            });
          }
        }

        return res.json({
          ok: true,
          mode: 'share_fallback',
          billNumber: billNo,
          shareUrl: smsUrl,
        });
      } catch (err) {
        const msg =
          !isProd && err instanceof Error
            ? err.message
            : 'Unable to dispatch SMS notification right now.';
        return res.status(500).json({ ok: false, error: msg });
      }
    },
  );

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
    console.log(`Usha Cement Work server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Startup error');
  process.exit(1);
});
