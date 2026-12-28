import dns from 'dns/promises';
import { URL } from 'url';

export class SSRFSecurityError extends Error {
  constructor(message: string) {
    super(`SSRF Guard Blocked Request: ${message}`);
    this.name = 'SSRFSecurityError';
  }
}

export function isPrivateIp(ip: string): boolean {
  // IPv4 Checks
  if (ip === '0.0.0.0' || ip.startsWith('127.')) return true; // Loopback
  if (ip.startsWith('10.')) return true; // Class A RFC 1918
  if (ip.startsWith('192.168.')) return true; // Class C RFC 1918
  if (ip.startsWith('169.254.')) return true; // Link-local / Cloud metadata (169.254.169.254)

  // 172.16.0.0 - 172.31.255.255 Class B RFC 1918
  const parts = ip.split('.').map(Number);
  if (parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) {
    return true;
  }

  // IPv6 Checks
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc00:') || ip.startsWith('fd00:')) {
    return true;
  }

  return false;
}

interface DnsCacheEntry {
  addresses: { address: string; family: number }[];
  expiresAt: number;
}
const dnsCache = new Map<string, DnsCacheEntry>();
const DNS_CACHE_TTL_MS = 60000; // 60 seconds TTL

export async function validateSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SSRFSecurityError(`Malformed URL: ${rawUrl}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SSRFSecurityError(`Forbidden protocol: ${parsed.protocol}. Only HTTP and HTTPS are permitted.`);
  }

  const hostname = parsed.hostname;
  if (!hostname) {
    throw new SSRFSecurityError('Missing hostname.');
  }

  // Direct IP hostname check
  if (isPrivateIp(hostname)) {
    throw new SSRFSecurityError(`Hostname is a private or loopback IP address: ${hostname}`);
  }

  // High-performance DNS pre-flight resolution with TTL caching
  const now = Date.now();
  const cached = dnsCache.get(hostname);
  let addresses: { address: string; family: number }[];

  if (cached && cached.expiresAt > now) {
    addresses = cached.addresses;
  } else {
    try {
      addresses = await dns.lookup(hostname, { all: true });
      dnsCache.set(hostname, {
        addresses,
        expiresAt: now + DNS_CACHE_TTL_MS,
      });
    } catch (err: any) {
      if (err instanceof SSRFSecurityError) throw err;
      throw new SSRFSecurityError(`DNS resolution failure for '${hostname}': ${err.message}`);
    }
  }

  for (const record of addresses) {
    if (isPrivateIp(record.address)) {
      throw new SSRFSecurityError(`Hostname '${hostname}' resolved to private address: ${record.address}`);
    }
  }

  return parsed;
}

export async function safeFetch(
  url: string,
  init?: RequestInit,
  maxRedirects = 3,
  timeoutMs = 15000
): Promise<Response> {
  let currentUrl = url;
  let redirectsRemaining = maxRedirects;

  const signal = init?.signal || AbortSignal.timeout(timeoutMs);

  while (redirectsRemaining >= 0) {
    await validateSafeUrl(currentUrl);

    const response = await fetch(currentUrl, {
      ...init,
      signal,
      redirect: 'manual', // Never let the HTTP client follow redirects blindly
    });

    if ([301, 302, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        return response;
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = nextUrl;
      redirectsRemaining--;
      continue;
    }

    return response;
  }

  throw new SSRFSecurityError(`Exceeded maximum redirect limit of ${maxRedirects} hops.`);
}

export async function safeFetchText(
  url: string,
  maxBytes = 5 * 1024 * 1024,
  timeoutMs = 15000,
): Promise<{ status: number; ok: boolean; text: string }> {
  const response = await safeFetch(url, { headers: { 'User-Agent': 'PinPilot-Fetcher/1.0' } }, 3, timeoutMs);
  if (!response.body) {
    const raw = await response.text();
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
      throw new Error(`Response exceeded ${maxBytes} byte limit.`);
    }
    return { status: response.status, ok: response.ok, text: raw };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          throw new Error(`Response exceeded ${maxBytes} byte limit.`);
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  return {
    status: response.status,
    ok: response.ok,
    text: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8'),
  };
}
