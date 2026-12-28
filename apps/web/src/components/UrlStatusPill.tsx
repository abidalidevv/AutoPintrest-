'use client';

import React, { useEffect, useState } from 'react';
import { websitesApi, type ProbeUrlResult } from '@/lib/api/websites.api';

interface UrlStatusPillProps {
  url: string;
}

const PROBE_CACHE_TTL_MS = 5 * 60_000;
const probeResultCache = new Map<string, { result: ProbeUrlResult; expiresAt: number }>();
const probeInFlight = new Map<string, Promise<ProbeUrlResult>>();

async function probeUrlCached(url: string, forceRefresh = false): Promise<ProbeUrlResult> {
  const now = Date.now();
  if (!forceRefresh) {
    const cached = probeResultCache.get(url);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }
  }
  const existing = probeInFlight.get(url);
  if (existing && !forceRefresh) {
    return existing;
  }
  const request = websitesApi
    .probeUrl(url)
    .then((res) => {
      if (probeResultCache.size > 500) {
        const oldest = probeResultCache.keys().next().value;
        if (oldest) probeResultCache.delete(oldest);
      }
      probeResultCache.set(url, { result: res, expiresAt: Date.now() + PROBE_CACHE_TTL_MS });
      return res;
    })
    .finally(() => {
      probeInFlight.delete(url);
    });
  probeInFlight.set(url, request);
  return request;
}

/**
 * Compact, layout-safe live URL status dot & micro pill (Green = OK, Amber = Checking/Warning, Red = Failed).
 */
export function UrlStatusPill({ url }: UrlStatusPillProps) {
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ProbeUrlResult | null>(null);
  const [nonce, setNonce] = useState(0);

  const trimmed = url.trim();

  useEffect(() => {
    if (!trimmed) {
      setResult(null);
      setChecking(false);
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setResult({ ok: false, state: 'failed', latencyMs: 0, message: 'Use http/https' });
        setChecking(false);
        return;
      }
      if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
        setResult({ ok: false, state: 'warning', latencyMs: 0, message: 'Incomplete URL' });
        setChecking(false);
        return;
      }
    } catch {
      setResult({ ok: false, state: 'warning', latencyMs: 0, message: 'Invalid URL' });
      setChecking(false);
      return;
    }

    let cancelled = false;
    const cached = nonce === 0 ? probeResultCache.get(trimmed) : undefined;
    if (cached && cached.expiresAt > Date.now()) {
      setResult(cached.result);
      setChecking(false);
      return;
    }

    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await probeUrlCached(trimmed, nonce > 0);
        if (!cancelled) setResult(res);
      } catch (err: any) {
        if (!cancelled) {
          setResult({
            ok: false,
            state: 'failed',
            latencyMs: 0,
            message: err?.message || 'Check failed',
          });
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmed, nonce]);

  if (!trimmed) return null;

  if (checking) {
    return (
      <span
        title="Checking URL reachability..."
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800 shrink-0"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
        Checking
      </span>
    );
  }

  if (!result) return null;

  const palette =
    result.state === 'ok'
      ? {
          pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
          dot: 'bg-emerald-500',
          label: 'Link OK',
        }
      : result.state === 'warning'
        ? {
            pill: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
            dot: 'bg-amber-500',
            label: result.message || 'Check',
          }
        : {
            pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
            dot: 'bg-rose-500',
            label: result.message || 'Failed',
          };

  const tooltip = result.latencyMs
    ? `${result.message} (${result.latencyMs}ms) — Click to re-check`
    : `${result.message} — Click to re-check`;

  return (
    <button
      type="button"
      onClick={() => setNonce((n) => n + 1)}
      title={tooltip}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border transition cursor-pointer shrink-0 ${palette.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${palette.dot}`} />
      <span>{palette.label}</span>
    </button>
  );
}
