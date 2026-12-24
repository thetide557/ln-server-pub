import request from '@/utils/request';
import { RequestMethod } from '@/store/common';

export const OAEP_WIRE_PREFIX = 'oaep:v1:';
const DEFAULT_CACHE_TTL_MS = 60 * 1000;

export interface TransitCryptoConfig {
  enabled: boolean;
  kid: string;
  server_unix: number;
  suite?: string;
  oaep_public_key_pem: string;
}

interface CachedTransitCryptoEntry {
  config: TransitCryptoConfig;
  importedKey: CryptoKey | null;
  fetchedAtMs: number;
  expiresAtMs: number;
}

export interface EncryptTransitOptions {
  forceRefresh?: boolean;
  subtle?: SubtleCrypto | null;
  configFetcher?: () => Promise<any>;
  nowMs?: () => number;
}

let cachedEntry: CachedTransitCryptoEntry | null = null;
let inflightPromise: Promise<CachedTransitCryptoEntry | null> | null = null;

export function clearTransitCryptoCache(): void {
  cachedEntry = null;
  inflightPromise = null;
}

export function __resetTransitCryptoCacheForTest(): void {
  clearTransitCryptoCache();
}

export function getBrowserSubtleCrypto(): SubtleCrypto | null {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.subtle) {
    return globalThis.crypto.subtle;
  }
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    return window.crypto.subtle;
  }
  return null;
}

export function pemToSpkiBuffer(pem: string): Uint8Array {
  const b64 = String(pem || '')
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');

  if (!b64) {
    throw new Error('Empty SPKI PEM public key');
  }

  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(b64, 'base64');
  }

  if (typeof window !== 'undefined' && typeof window.atob === 'function') {
    const binary = window.atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  throw new Error('Base64 decoder is unavailable');
}

export function utf8ToArrayBuffer(input: string): Uint8Array {
  if (typeof Buffer !== 'undefined' && typeof Buffer.from === 'function') {
    return Buffer.from(input, 'utf8');
  }
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  throw new Error('UTF-8 encoder is unavailable');
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let base64 = '';
  if (typeof window !== 'undefined' && typeof window.btoa === 'function') {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    base64 = window.btoa(binary);
  } else {
    base64 = Buffer.from(bytes).toString('base64');
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function importRsaOaepPublicKey(
  pem: string,
  subtleInput?: SubtleCrypto | null,
): Promise<CryptoKey> {
  const subtle = subtleInput !== undefined ? subtleInput : getBrowserSubtleCrypto();
  if (!subtle) {
    throw new Error('WebCrypto SubtleCrypto is unavailable');
  }
  const spkiBuffer = pemToSpkiBuffer(pem);
  return subtle.importKey(
    'spki',
    spkiBuffer,
    {
      name: 'RSA-OAEP',
      hash: 'SHA-256',
    },
    false,
    ['encrypt'],
  );
}

function defaultFetchCryptoConfig(): Promise<any> {
  return request('/api/takin/auth/crypto-config', {
    method: RequestMethod.Get,
    silence: true,
  });
}

function normalizeCryptoConfigResponse(raw: any): TransitCryptoConfig | null {
  const payload = raw?.dat ?? raw?.data ?? raw;
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  return {
    enabled: Boolean(payload.enabled),
    kid: typeof payload.kid === 'string' && payload.kid.trim() ? payload.kid.trim() : 'oaep-v1',
    server_unix:
      typeof payload.server_unix === 'number' && Number.isFinite(payload.server_unix) && payload.server_unix > 0
        ? Math.floor(payload.server_unix)
        : Math.floor(Date.now() / 1000),
    suite: typeof payload.suite === 'string' ? payload.suite : 'RSA-OAEP-SHA256',
    oaep_public_key_pem: typeof payload.oaep_public_key_pem === 'string' ? payload.oaep_public_key_pem.trim() : '',
  };
}

async function resolveCryptoConfigEntry(
  subtle: SubtleCrypto,
  options?: EncryptTransitOptions,
): Promise<CachedTransitCryptoEntry | null> {
  const getNow = options?.nowMs || Date.now;
  const now = getNow();
  const useCustomFetcher = typeof options?.configFetcher === 'function';

  if (!options?.forceRefresh && !useCustomFetcher && cachedEntry && now < cachedEntry.expiresAtMs) {
    return cachedEntry;
  }

  if (!options?.forceRefresh && !useCustomFetcher && inflightPromise) {
    return inflightPromise;
  }

  const fetcher = options?.configFetcher || defaultFetchCryptoConfig;

  const loadPromise = (async (): Promise<CachedTransitCryptoEntry | null> => {
    try {
      const raw = await fetcher();
      const fetchedAtMs = getNow();
      const normalized = normalizeCryptoConfigResponse(raw);
      if (!normalized) {
        if (!useCustomFetcher) {
          cachedEntry = null;
        }
        return null;
      }

      let importedKey: CryptoKey | null = null;
      if (normalized.enabled && normalized.oaep_public_key_pem) {
        importedKey = await importRsaOaepPublicKey(normalized.oaep_public_key_pem, subtle);
      }

      const entry: CachedTransitCryptoEntry = {
        config: normalized,
        importedKey,
        fetchedAtMs,
        expiresAtMs: fetchedAtMs + DEFAULT_CACHE_TTL_MS,
      };
      if (!useCustomFetcher) {
        cachedEntry = entry;
      }
      return entry;
    } catch (_err) {
      if (!useCustomFetcher) {
        cachedEntry = null;
      }
      return null;
    } finally {
      if (!useCustomFetcher) {
        inflightPromise = null;
      }
    }
  })();

  if (!useCustomFetcher) {
    inflightPromise = loadPromise;
  }
  return loadPromise;
}

/**
 * 使用浏览器原生 WebCrypto RSA-OAEP-SHA256 对登录/改密口令载荷进行传输层信封封装：
 * 输出格式：`oaep:v1:${kid}:${base64url(RSA-OAEP-SHA256(JSON({ p, ts })))}`
 *
 * 安全降级规则：
 * 1. 已带 `oaep:v1:` 前缀的载荷直接幂等放行，防止 UI 层与 Service 层重复加密；
 * 2. 内网非 HTTPS 且非 localhost 导致浏览器禁用 `window.crypto.subtle`，或后端 `enabled === false`、配置拉取异常时，
 *    自动安全回退原值，确保内网 HTTP 运维通道不被锁死。
 */
export async function encryptTransitPassword(
  plainPassword: string,
  options?: EncryptTransitOptions,
): Promise<string> {
  if (!plainPassword || typeof plainPassword !== 'string') {
    return plainPassword;
  }
  if (plainPassword.startsWith(OAEP_WIRE_PREFIX)) {
    return plainPassword;
  }

  const subtle = options?.subtle !== undefined ? options.subtle : getBrowserSubtleCrypto();
  if (!subtle) {
    return plainPassword;
  }

  const getNow = options?.nowMs || Date.now;
  let entry = await resolveCryptoConfigEntry(subtle, options);
  if (!entry || !entry.config.enabled || !entry.config.oaep_public_key_pem || !entry.importedKey) {
    return plainPassword;
  }

  const encryptOnce = async (target: CachedTransitCryptoEntry): Promise<string> => {
    const elapsedSec = Math.max(0, Math.floor((getNow() - target.fetchedAtMs) / 1000));
    const effectiveTs = target.config.server_unix + elapsedSec;
    const payloadJson = JSON.stringify({
      p: plainPassword,
      ts: effectiveTs,
    });
    const cipherBuf = await subtle.encrypt(
      { name: 'RSA-OAEP' },
      target.importedKey as CryptoKey,
      utf8ToArrayBuffer(payloadJson),
    );
    const b64url = arrayBufferToBase64Url(cipherBuf);
    return `${OAEP_WIRE_PREFIX}${target.config.kid}:${b64url}`;
  };

  try {
    return await encryptOnce(entry);
  } catch (_err) {
    // 若进程内缓存密钥失效或异常，清缓存并自动刷新重试一次
    clearTransitCryptoCache();
    entry = await resolveCryptoConfigEntry(subtle, { ...options, forceRefresh: true });
    if (!entry || !entry.config.enabled || !entry.importedKey) {
      return plainPassword;
    }
    try {
      return await encryptOnce(entry);
    } catch (_retryErr) {
      clearTransitCryptoCache();
      return plainPassword;
    }
  }
}
