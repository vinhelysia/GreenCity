import { isIP } from 'node:net';
import { loadEnv } from '../config/env';

export interface TrackerRequest {
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ip?: string;
}

function readHeader(
  headers: TrackerRequest['headers'],
  name: string,
): string | string[] | undefined {
  if (!headers) return undefined;
  const direct = headers[name];
  if (direct !== undefined) return direct;
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) return value;
  }
  return undefined;
}

function firstEdgeIp(value: string | string[] | undefined): string | null {
  if (typeof value === 'string') {
    const candidate = value.trim();
    return candidate && isIP(candidate) ? candidate : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const candidate = item.trim();
      if (!candidate) continue;
      return isIP(candidate) ? candidate : null;
    }
  }
  return null;
}

/**
 * Resolves the client IP safely behind reverse proxies/CDNs.
 *
 * When TRUST_PROXY <= 0, proxy headers are ignored and the socket peer address
 * is returned. When trusted, unspoofable single-IP edge headers take priority,
 * followed by right-to-left X-Forwarded-For extraction indexed by TRUST_PROXY.
 */
export function resolveClientIp(req: TrackerRequest): string {
  const socketIp = req.socket?.remoteAddress ?? req.ip ?? 'unknown';
  const trustProxy = loadEnv().TRUST_PROXY;
  if (trustProxy <= 0) return socketIp;

  const trueClientIp = firstEdgeIp(readHeader(req.headers, 'true-client-ip'));
  if (trueClientIp) return trueClientIp;

  const cfConnectingIp = firstEdgeIp(
    readHeader(req.headers, 'cf-connecting-ip'),
  );
  if (cfConnectingIp) return cfConnectingIp;

  const rawXff = readHeader(req.headers, 'x-forwarded-for');
  const xffString = Array.isArray(rawXff) ? rawXff.join(',') : rawXff;
  if (!xffString) return socketIp;

  const entries = xffString
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (entries.length === 0) return socketIp;

  const candidate = entries[Math.max(0, entries.length - trustProxy)];
  return candidate && isIP(candidate) ? candidate : socketIp;
}
