/**
 * End-to-End Encryption (E2EE) & Input Security Utilities
 * Uses Web Crypto API: AES-256-GCM authenticated encryption + PBKDF2-SHA256 key derivation.
 * Plaintext secrets and decrypted payloads never leave the user's device unencrypted.
 */

export interface E2EEEnvelopeV1 {
  format: 'ucw_e2ee_v1';
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  sha256: string;
  createdAt: string;
}

const PBKDF2_ITERATIONS = 150_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function getCrypto(): Crypto {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is unavailable in this environment.');
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    const out = new Uint8Array(new ArrayBuffer(buf.length));
    out.set(buf);
    return out;
  }
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await getCrypto().subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: KeyUsage[],
): Promise<CryptoKey> {
  const cryptoApi = getCrypto();
  const enc = new TextEncoder();
  const baseKey = await cryptoApi.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    usage,
  );
}

/**
 * Recursively removes prototype-pollution keys (__proto__, constructor, prototype).
 */
export function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      clean[k] = stripDangerousKeys(v);
    }
    return clean as T;
  }
  return input;
}

/**
 * Encrypts a UTF-8 plaintext string using AES-256-GCM with a passphrase-derived key.
 */
export async function encryptDataE2EE(
  plaintext: string,
  passphrase: string,
): Promise<E2EEEnvelopeV1> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 6) {
    throw new Error('Encryption passphrase must be at least 6 characters.');
  }

  const cryptoApi = getCrypto();
  const salt = new Uint8Array(new ArrayBuffer(SALT_BYTES));
  const iv = new Uint8Array(new ArrayBuffer(IV_BYTES));
  cryptoApi.getRandomValues(salt);
  cryptoApi.getRandomValues(iv);

  const enc = new TextEncoder();
  const rawBytes = enc.encode(plaintext);
  const plainBuf = new Uint8Array(new ArrayBuffer(rawBytes.length));
  plainBuf.set(rawBytes);

  const key = await deriveAesKey(cleanPass, salt, PBKDF2_ITERATIONS, ['encrypt']);
  const encryptedBuffer = await cryptoApi.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plainBuf,
  );

  const digest = await sha256Hex(plainBuf);

  return {
    format: 'ucw_e2ee_v1',
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
    sha256: digest,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Decrypts and integrity-verifies an AES-256-GCM E2EE envelope.
 * Throws if the passphrase is wrong or if even a single bit of ciphertext was modified.
 */
export async function decryptDataE2EE(
  envelopeOrJson: E2EEEnvelopeV1 | string,
  passphrase: string,
): Promise<string> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Decryption passphrase is required.');
  }

  let parsed: E2EEEnvelopeV1;
  if (typeof envelopeOrJson === 'string') {
    parsed = stripDangerousKeys(JSON.parse(envelopeOrJson) as E2EEEnvelopeV1);
  } else {
    parsed = stripDangerousKeys(envelopeOrJson);
  }

  if (
    !parsed ||
    parsed.format !== 'ucw_e2ee_v1' ||
    parsed.alg !== 'AES-256-GCM' ||
    parsed.kdf !== 'PBKDF2-SHA256' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.ciphertext !== 'string'
  ) {
    throw new Error('Invalid or unsupported encrypted backup format.');
  }

  const iterations = Number(parsed.iterations);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 1_000_000) {
    throw new Error('Invalid encryption parameters.');
  }

  const salt = base64ToBytes(parsed.salt);
  const iv = base64ToBytes(parsed.iv);
  const ciphertext = base64ToBytes(parsed.ciphertext);

  const key = await deriveAesKey(cleanPass, salt, iterations, ['decrypt']);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await getCrypto().subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext,
    );
  } catch {
    throw new Error('Incorrect passphrase or file has been tampered with.');
  }

  const plainBytes = new Uint8Array(new ArrayBuffer(decryptedBuffer.byteLength));
  plainBytes.set(new Uint8Array(decryptedBuffer));

  if (parsed.sha256) {
    const computedHash = await sha256Hex(plainBytes);
    if (computedHash !== parsed.sha256) {
      throw new Error('Integrity check failed: decrypted content digest mismatch.');
    }
  }

  return new TextDecoder().decode(plainBytes);
}

export function isE2EEEnvelope(value: unknown): value is E2EEEnvelopeV1 {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<string, unknown>).format === 'ucw_e2ee_v1' &&
    (value as Record<string, unknown>).alg === 'AES-256-GCM'
  );
}

/**
 * Sanitizes free-text user input by stripping control characters and HTML tag markers.
 */
export function sanitizeTextInput(value: string, maxLength = 500): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates that a URL is safe for navigation or image rendering (blocks javascript:/vbscript:/data:text/html).
 */
export function sanitizeSafeUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject malformed URLs
  }
  return '';
}
