import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';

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

// Ephemeral per-boot HMAC salt so rate-limit keys never store raw client IPs in memory
const EPHEMERAL_IP_HMAC_KEY = crypto.randomBytes(32);

function anonymizeClientKey(req: Request): string {
  const rawIp = (req.ip || req.socket.remoteAddress || 'anon').slice(0, 80);
  return crypto.createHmac('sha256', EPHEMERAL_IP_HMAC_KEY).update(rawIp).digest('hex').slice(0, 24);
}

const COMPRESSIBLE_CONTENT_TYPE_REGEX =
  /^(?:text\/|application\/(?:json|javascript|xml|manifest\+json|xhtml\+xml)|image\/svg\+xml)/i;

function createCompressionMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'HEAD') return next();
    const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
    const useBrotli = acceptEncoding.includes('br');
    const useGzip = !useBrotli && acceptEncoding.includes('gzip');
    if (!useBrotli && !useGzip) return next();

    const encoding = useBrotli ? 'br' : 'gzip';
    const origWrite = res.write.bind(res) as Response['write'];
    const origEnd = res.end.bind(res) as Response['end'];
    let compressor: zlib.BrotliCompress | zlib.Gzip | null = null;
    let decided = false;

    const shouldCompress = (): boolean => {
      if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 304) return false;
      if (res.getHeader('Content-Encoding')) return false;
      const contentType = String(res.getHeader('Content-Type') || '');
      if (!COMPRESSIBLE_CONTENT_TYPE_REGEX.test(contentType)) return false;
      const lenHeader = Number(res.getHeader('Content-Length') || 0);
      if (lenHeader > 0 && lenHeader < 1024) return false;
      return true;
    };

    const initCompressor = () => {
      decided = true;
      if (!shouldCompress()) return;
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', encoding);
      const vary = String(res.getHeader('Vary') || '');
      if (!vary.toLowerCase().includes('accept-encoding')) {
        res.setHeader('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
      }
      compressor = useBrotli
        ? zlib.createBrotliCompress({
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.createGzip({ level: 6 });

      compressor.on('data', (chunk: Buffer) => {
        origWrite(chunk);
      });
      compressor.on('end', () => {
        origEnd();
      });
      compressor.on('error', () => {
        origEnd();
      });
    };

    res.write = ((chunk: unknown, encodingArg?: unknown, cb?: unknown) => {
      if (!decided) initCompressor();
      if (compressor) {
        return compressor.write(
          chunk as Uint8Array | string,
          encodingArg as BufferEncoding,
          cb as ((error: Error | null | undefined) => void) | undefined,
        );
      }
      return origWrite(chunk as Uint8Array | string, encodingArg as BufferEncoding, cb as never);
    }) as Response['write'];

    res.end = ((chunk?: unknown, encodingArg?: unknown, cb?: unknown) => {
      if (!decided) {
        // Skip compression for tiny single-shot responses (< 1 KB)
        const byteLen =
          typeof chunk === 'string'
            ? Buffer.byteLength(chunk)
            : Buffer.isBuffer(chunk)
              ? chunk.length
              : 0;
        if (byteLen > 0 && byteLen < 1024) {
          decided = true;
          return origEnd(chunk as never, encodingArg as never, cb as never);
        }
        initCompressor();
      }
      if (compressor) {
        if (chunk !== undefined && typeof chunk !== 'function') {
          compressor.end(chunk as Uint8Array | string, encodingArg as BufferEncoding);
        } else {
          compressor.end();
        }
        return res;
      }
      return origEnd(chunk as never, encodingArg as never, cb as never);
    }) as Response['end'];

    return next();
  };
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
    const clientKey = anonymizeClientKey(req);
    const now = Date.now();
    const cutoff = now - windowMs;
    const existing = (buckets.get(clientKey) || []).filter((ts) => ts > cutoff);

    if (existing.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing[0] + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }

    existing.push(now);
    buckets.set(clientKey, existing);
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

const SAFE_HOST_REGEX = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

function isLocalHostname(hostValue: string): boolean {
  const hostOnly = hostValue.split(':')[0].toLowerCase();
  return (
    !hostOnly ||
    hostOnly === 'localhost' ||
    hostOnly === '127.0.0.1' ||
    hostOnly === '::1' ||
    hostOnly.endsWith('.local')
  );
}

function buildContentSecurityPolicy(upgradeHttps: boolean): string {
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
  if (upgradeHttps) {
    directives.push('upgrade-insecure-requests');
  }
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

  const cspHttp = buildContentSecurityPolicy(false);
  const cspHttps = buildContentSecurityPolicy(true);

  // Enforce HTTPS on public origins + apply strict security headers
  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const localHost = isLocalHostname(rawHost);

    // Redirect plain HTTP requests to HTTPS on non-local hosts (host validated against open-redirect)
    if (
      !localHost &&
      forwardedProto === 'http' &&
      SAFE_HOST_REGEX.test(rawHost) &&
      req.path !== '/api/health'
    ) {
      const safePath = req.originalUrl.startsWith('/') ? req.originalUrl : '/';
      return res.redirect(301, `https://${rawHost}${safePath}`);
    }

    const isHttpsRequest = req.secure || forwardedProto === 'https';
    // Hide origin/server fingerprint headers & enforce strict SSL + privacy headers
    res.removeHeader('X-Powered-By');
    res.removeHeader('Server');
    res.setHeader('Content-Security-Policy', isHttpsRequest || (isProd && !localHost) ? cspHttps : cspHttp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Download-Options', 'noopen');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader(
      'Referrer-Policy',
      req.path.startsWith('/api') || req.path.startsWith('/invoice')
        ? 'no-referrer'
        : 'strict-origin-when-cross-origin',
    );
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), interest-cohort=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Origin-Agent-Cluster', '?1');
    res.setHeader('X-XSS-Protection', '0');
    if (req.path.startsWith('/api') || req.path.startsWith('/invoice')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    }
    if ((isHttpsRequest || isProd) && !localHost) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    }
    return next();
  });

  // High-speed Brotli / Gzip response compression (cuts JS/CSS/JSON payloads by ~70%)
  app.use(createCompressionMiddleware());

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

  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );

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

  const POST_ALLOWED_API_PATHS = new Set(['/api/payments/validate-intent']);

  // Strict same-origin / allowlisted CORS policy + explicit HTTP method allowlist for API endpoints
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const fullApiPath = `/api${req.path}`;
    const allowsPost = POST_ALLOWED_API_PATHS.has(fullApiPath);
    const allowedMethods = allowsPost ? 'GET, POST, HEAD, OPTIONS' : 'GET, HEAD, OPTIONS';
    const origin = req.headers.origin;
    if (origin) {
      if (!isAllowedApiOrigin(origin, req)) {
        return res.status(403).json({ ok: false, error: 'Cross-origin API request blocked.' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', allowedMethods);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    const isMethodAllowed =
      req.method === 'GET' || req.method === 'HEAD' || (allowsPost && req.method === 'POST');
    if (!isMethodAllowed) {
      res.setHeader('Allow', allowedMethods);
      return res.status(405).json({ ok: false, error: 'Method not allowed on this endpoint.' });
    }
    return next();
  });

  // High-concurrency read rate limiter (600 req/min/IP supports 100+ simultaneous users on shared Wi-Fi while stopping floods)
  const apiReadLimiter = createRateLimiter(60_000, 600);
  app.use('/api', apiReadLimiter);

  const UPI_ID_REGEX = /^[a-z0-9._-]{2,64}@[a-z0-9]{2,32}$/i;
  const sanitizeUpiParamText = (raw: unknown, maxLen = 60): string =>
    String(raw ?? '')
      .replace(/[^a-zA-Z0-9\s._/-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);

  // Backend amount & UPI intent validator (builds canonical URL-encoded NPCI UPI URI + idempotency key)
  app.post('/api/payments/validate-intent', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const publicToken = typeof body.publicToken === 'string' ? body.publicToken.trim() : '';
      let upiId =
        typeof body.upiId === 'string' ? body.upiId.trim().replace(/\s+/g, '').toLowerCase() : '';
      let businessName = sanitizeUpiParamText(body.businessName, 50);
      let invoiceNumber = sanitizeUpiParamText(body.invoiceNumber, 40);
      const rawMaxCandidate = body.maxBalance ?? body.pendingBalance ?? body.maxAmount;
      const parsedMax =
        rawMaxCandidate !== undefined && rawMaxCandidate !== null && rawMaxCandidate !== ''
          ? Number(rawMaxCandidate)
          : NaN;
      let maxBalance =
        Number.isFinite(parsedMax) && parsedMax >= 0
          ? Math.round(parsedMax * 100) / 100
          : undefined;
      let upiEnabled = body.upiEnabled !== false;

      // When publicToken is provided, authoritatively validate against Firestore invoice record
      if (publicToken) {
        if (!PUBLIC_TOKEN_REGEX.test(publicToken)) {
          return res.status(400).json({ ok: false, error: 'Invalid invoice reference token.' });
        }
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          FIREBASE_PROJECT_ID,
        )}/databases/${encodeURIComponent(
          FIRESTORE_DATABASE_ID,
        )}/documents/publicInvoices/${encodeURIComponent(publicToken)}`;
        const fsResp = await fetch(fsUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8_000),
        });
        if (!fsResp.ok) {
          return res
            .status(fsResp.status === 404 ? 404 : 502)
            .json({ ok: false, error: 'Invoice could not be verified on the server.' });
        }
        const rawDoc = (await fsResp.json()) as { fields?: Record<string, Record<string, unknown>> };
        const inv = decodeFirestoreDocument(rawDoc);
        if (inv.revoked === true) {
          return res.status(410).json({ ok: false, error: 'Invoice link has been revoked.' });
        }
        const invStatus = String(inv.paymentStatus || '').toLowerCase();
        if (invStatus === 'paid' || invStatus === 'cancelled' || invStatus === 'refunded') {
          return res
            .status(409)
            .json({ ok: false, error: `Invoice is already marked ${invStatus.toUpperCase()}.` });
        }
        if (inv.upiEnabled === false) {
          upiEnabled = false;
        }
        const serverDue = Math.max(0, Math.round(Number(inv.pendingBalance ?? 0) * 100) / 100);
        maxBalance = serverDue;
        if (!upiId && typeof inv.upiId === 'string') {
          upiId = inv.upiId.trim().replace(/\s+/g, '').toLowerCase();
        }
        if (!businessName && typeof inv.businessName === 'string') {
          businessName = sanitizeUpiParamText(inv.businessName, 50);
        }
        if (!invoiceNumber && typeof inv.invoiceNumber === 'string') {
          invoiceNumber = sanitizeUpiParamText(inv.invoiceNumber, 40);
        }
      }

      if (!upiEnabled) {
        return res.status(403).json({
          ok: false,
          code: 'UPI_DISABLED',
          error: 'UPI payments are currently disabled by the business owner.',
        });
      }

      if (!upiId || !UPI_ID_REGEX.test(upiId)) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_UPI_ID',
          error: 'Valid business UPI ID is not configured.',
        });
      }

      const rawAmount = Number(body.amount);
      const normalizedAmount = Number.isFinite(rawAmount) ? Math.round(rawAmount * 100) / 100 : 0;
      if (!Number.isFinite(normalizedAmount) || normalizedAmount <= 0 || normalizedAmount > 10_000_000) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_AMOUNT',
          error: 'Payment amount must be a valid positive amount in INR.',
        });
      }

      if (typeof maxBalance === 'number' && normalizedAmount > Number((maxBalance + 0.01).toFixed(2))) {
        return res.status(400).json({
          ok: false,
          code: 'EXCEEDS_BALANCE',
          error: `Payment amount (₹${normalizedAmount.toFixed(2)}) exceeds pending balance (₹${maxBalance.toFixed(2)}).`,
        });
      }

      const safeBizName = businessName || 'Usha Cement Work';
      const safeRef = invoiceNumber ? `Invoice ${invoiceNumber}` : 'Invoice Payment';
      const formattedAmount = normalizedAmount.toFixed(2);
      const query = [
        `pa=${encodeURIComponent(upiId).replace(/%40/g, '@')}`,
        `pn=${encodeURIComponent(safeBizName)}`,
        `am=${encodeURIComponent(formattedAmount)}`,
        'cu=INR',
        `tn=${encodeURIComponent(safeRef)}`,
      ].join('&');

      const idempotencyKey = `upi_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      return res.json({
        ok: true,
        upiUri: `upi://pay?${query}`,
        amount: normalizedAmount,
        formattedAmount,
        currency: 'INR',
        invoiceReference: safeRef,
        idempotencyKey,
        verificationMode: 'manual_owner',
      });
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Unable to validate payment request right now. Please retry.',
      });
    }
  });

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

        const rawUpiId =
          typeof invoice.upiId === 'string'
            ? invoice.upiId.trim().replace(/\s+/g, '').toLowerCase()
            : '';
        const upiEnabled = invoice.upiEnabled !== false;
        const dueBal = Math.max(0, Number(invoice.pendingBalance ?? 0));
        const invPayStatus = String(invoice.paymentStatus || '').toLowerCase();
        const isPayableDue =
          upiEnabled &&
          invPayStatus !== 'paid' &&
          invPayStatus !== 'cancelled' &&
          invPayStatus !== 'refunded' &&
          dueBal > 0.01;
        const validUpiHandle = UPI_ID_REGEX.test(rawUpiId);
        // Expose business UPI ID strictly on active payable DUE invoices so customers can copy/pay; strip once paid or disabled
        invoice.upiEnabled = upiEnabled;
        invoice.upiId = isPayableDue && validUpiHandle ? rawUpiId : '';
        invoice.hasUpiPay = isPayableDue && validUpiHandle;
        invoice.isMerchantUpi =
          validUpiHandle &&
          (/^q\d{6,}@(ybl|ibl|axl)$/i.test(rawUpiId) ||
            /^paytmqr[a-z0-9]+@paytm$/i.test(rawUpiId) ||
            /^bharatpe[._-]?[a-z0-9]*@/i.test(rawUpiId) ||
            /^gpay-\d+@/i.test(rawUpiId) ||
            /@okbiz(axis|icici|hdfcbank|sbi)$/i.test(rawUpiId) ||
            /^(merchant|vyapar|ezepay|pinelabs|razorpay|cashfree|bqr|mpos|pos)[._-]/i.test(
              rawUpiId,
            ) ||
            /@(fbpe|yesg|pingpay|mairtel)$/i.test(rawUpiId));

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

  // Universal Android UPI Intent launcher for due customer invoices (supports full or partial amount, no single app hardcoded)
  app.get('/api/pay/:token', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!PUBLIC_TOKEN_REGEX.test(rawToken)) {
      return res.status(400).send('Invalid payment link.');
    }

    try {
      const cached = await fetchPublicInvoice(rawToken);
      if (cached.status !== 200 || !cached.body.ok || !cached.body.invoice) {
        return res.redirect(302, `/invoice/${encodeURIComponent(rawToken)}`);
      }

      const invoice = cached.body.invoice as Record<string, unknown>;
      const due = Math.max(0, Number(invoice.pendingBalance ?? 0));
      const status = String(invoice.paymentStatus || '').toLowerCase();
      const rawUpi =
        typeof invoice.upiId === 'string'
          ? invoice.upiId.trim().replace(/\s+/g, '').toLowerCase()
          : '';
      const validUpi = UPI_ID_REGEX.test(rawUpi);

      if (
        invoice.revoked === true ||
        invoice.upiEnabled === false ||
        status === 'paid' ||
        status === 'cancelled' ||
        status === 'refunded' ||
        due <= 0.01 ||
        !validUpi
      ) {
        return res.redirect(302, `/invoice/${encodeURIComponent(rawToken)}`);
      }

      const requestedAmt = Number(req.query.am);
      const payAmount =
        Number.isFinite(requestedAmt) && requestedAmt > 0 && requestedAmt <= due + 0.01
          ? Math.min(due, Math.round(requestedAmt * 100) / 100)
          : Math.round(due * 100) / 100;

      const safeMode = String(req.query.mode || '').toLowerCase() === 'safe';
      const targetApp = String(req.query.app || '').toLowerCase();
      const amt = payAmount.toFixed(2);
      const payeePersonName = sanitizeUpiParamText(
        invoice.upiName || invoice.businessName || 'Usha Cement Work',
        50,
      );
      const rawBillNo = String(invoice.invoiceNumber || '').trim();
      const invNote = sanitizeUpiParamText(
        rawBillNo ? `Bill ${rawBillNo}` : 'Bill Payment',
        60,
      );
      const trRef = rawBillNo.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 35);
      const query = safeMode
        ? [
            `pa=${encodeURIComponent(rawUpi)}`,
            `pn=${encodeURIComponent(payeePersonName)}`,
            'cu=INR',
          ].join('&')
        : [
            `pa=${encodeURIComponent(rawUpi)}`,
            `pn=${encodeURIComponent(payeePersonName)}`,
            `tn=${encodeURIComponent(invNote)}`,
            `am=${encodeURIComponent(amt)}`,
            ...(trRef ? [`tr=${encodeURIComponent(trRef)}`] : []),
            'cu=INR',
          ].join('&');

      const scheme = targetApp === 'phonepe' ? 'phonepe' : 'upi';
      return res.redirect(302, `${scheme}://pay?${query}`);
    } catch {
      return res.redirect(302, `/invoice/${encodeURIComponent(rawToken)}`);
    }
  });

  // Serve lightweight notification Service Worker script cleanly with no-cache headers
  app.get('/sw-notifications.js', (_req: Request, res: Response) => {
    const swFile = path.resolve(__dirname, isProd ? 'dist' : 'public', 'sw-notifications.js');
    const fallbackSw = path.resolve(__dirname, 'public', 'sw-notifications.js');
    const target = fs.existsSync(swFile) ? swFile : fallbackSw;
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Service-Worker-Allowed', '/');
    if (fs.existsSync(target)) {
      return res.sendFile(target);
    }
    return res.status(404).end();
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
        etag: true,
        lastModified: true,
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`) && /\.(?:js|css|woff2?)$/i.test(filePath)) {
            // Vite content-hashed bundles are safe for 1-year immutable browser caching
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(?:png|jpe?g|webp|svg|ico|mp4)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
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
    console.log(`Usha Cement Work hardened SSL & speed server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'Startup error');
  process.exit(1);
});
