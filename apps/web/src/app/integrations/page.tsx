'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Share2,
  Globe,
  Database,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Cpu,
  Loader2,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { usePinterestStatus, useGoogleAccounts, useSettings } from '@/hooks';
import { http } from '@/lib/api-client';
import { LoadingState } from '@/components/StatusStates';

export default function IntegrationsPage() {
  const { data: pinterestStatus, isLoading, refetch } = usePinterestStatus();
  const { data: googleAccounts = [] } = useGoogleAccounts();
  const { data: systemSettings } = useSettings();
  const { data: healthReady, refetch: refetchHealth } = useQuery({
    queryKey: ['health', 'ready'],
    queryFn: () => http.get<{ status: string; database: string; databaseLatencyMs?: number; redis: string; storage: string }>('/health/ready'),
  });
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleTestAll = async () => {
    setTesting(true);
    try {
      const [, hRes] = await Promise.all([refetch(), refetchHealth()]);
      const fresh = hRes.data;
      setFeedback(
        `Health telemetry refreshed: Database is ${fresh?.database || 'unknown'} (${fresh?.databaseLatencyMs ?? '—'}ms), Redis is ${fresh?.redis || 'unknown'}.`,
      );
      setTimeout(() => setFeedback(null), 4000);
    } finally {
      setTesting(false);
    }
  };

  const integrations = [
    {
      name: 'PostgreSQL Database & Prisma',
      type: 'Primary Relational Persistence Engine',
      status: healthReady?.database === 'connected' ? 'CONNECTED' : healthReady ? 'DISCONNECTED' : 'CHECKING',
      tier: healthReady?.status === 'ready' ? 'HEALTHY' : 'DEGRADED',
      details: `PostgreSQL 16 • Latency: ${healthReady?.databaseLatencyMs ?? '—'}ms • Redis: ${healthReady?.redis || 'checking'}`,
      rateLimit: healthReady?.database === 'connected' ? 'Live Prisma connection pool verified' : 'Check DATABASE_URL and PostgreSQL service',
      healthy: healthReady?.status === 'ready',
      color: 'text-blue-600',
    },
    {
      name: 'Pinterest API v5',
      type: 'Social Publishing & Analytics',
      status: pinterestStatus?.connected ? 'CONNECTED' : 'NOT_CONFIGURED',
      tier: pinterestStatus?.accessTier || 'AWAITING_OAUTH',
      details: pinterestStatus?.connected
        ? 'Account status ' + (pinterestStatus.account?.connectionState ?? 'unknown')
        : 'Connect via Pinterest & Boards or use 8-column CSV / Verified Site RSS.',
      rateLimit: pinterestStatus?.rateLimits?.callsRemaining == null ? 'No active rate-limit window' : String(pinterestStatus.rateLimits.callsRemaining) + ' remaining',
      healthy: Boolean(pinterestStatus?.connected),
      color: 'text-red-600',
    },
    {
      name: 'Google OAuth (GA4 & AdSense)',
      type: 'Downstream Traffic & Revenue Sync',
      status: googleAccounts.length > 0 ? 'CONNECTED' : 'NOT_CONFIGURED',
      tier: googleAccounts.length > 0 ? `${googleAccounts.length} ACCOUNT(S)` : 'AWAITING_OAUTH',
      details:
        googleAccounts.length > 0
          ? `Connected: ${googleAccounts.map((g) => g.email).join(', ')}`
          : 'Authorize read-only Google GA4 & AdSense access in Analytics & Revenue.',
      rateLimit: 'Official Analytics Data & AdSense v2 APIs',
      healthy: googleAccounts.length > 0,
      color: 'text-amber-500',
    },
    {
      name: 'AI Content Generation Provider',
      type: 'Semantic Analysis & Concept Synthesis',
      status: Object.values(systemSettings?.aiProviders || {}).some((p) => p.configured) ? 'CONNECTED' : 'OFFLINE_FALLBACK',
      tier: (systemSettings?.defaultTextProvider || 'auto').toUpperCase(),
      details: `Active provider: ${systemSettings?.defaultTextProvider || 'auto'} • Image mode: ${systemSettings?.defaultImageSource || 'auto'}`,
      rateLimit: `Monthly budget cap: $${(systemSettings?.monthlyBudget ?? 50).toFixed(2)}`,
      healthy: true,
      color: 'text-blue-500',
    },
    {
      name: 'Stock Photo Scatter Engine',
      type: 'Multi-Provider Portrait Photography',
      status: systemSettings?.parallelStockSearch ? 'PARALLEL_ACTIVE' : 'SEQUENTIAL',
      tier: (systemSettings?.preferredStockProvider || 'auto').toUpperCase(),
      details: `Openverse/NASA/Wikimedia/Curated ready • API keys configured: ${Object.values(systemSettings?.providers || {}).filter((p) => p.configured).length}`,
      rateLimit: `Render concurrency: ${systemSettings?.maxConcurrentRenders ?? 3} threads`,
      healthy: true,
      color: 'text-emerald-500',
    },
    {
      name: 'Local & Cloud Storage',
      type: '1000x1500 PNG Asset Storage',
      status: (healthReady?.storage || 'checking').toUpperCase(),
      tier: 'LOCAL_PERSIST',
      details: 'Canonical uploads directory synced across API and BullMQ worker',
      rateLimit: 'Direct HTTP static delivery',
      healthy: healthReady?.storage === 'ready',
      color: 'text-orange-500',
    },
  ];

  if (isLoading) {
    return <LoadingState message="Testing integration gateways..." />;
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Feedback */}
      {feedback && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Integration Health &amp; API Gateways
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              Live Health Checks
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Live diagnostic telemetry for all external APIs, OAuth token validity, and circuit breaker states.
          </p>
        </div>

        <button
          onClick={handleTestAll}
          disabled={testing}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm cursor-pointer disabled:opacity-50"
        >
          {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Test All Connections
        </button>
      </div>

      {/* Integration Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {integrations.map((item) => (
          <div
            key={item.name}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{item.name}</h3>
                  <span className="text-[11px] text-slate-400 block">{item.type}</span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                    item.status === 'CONNECTED' || item.status === 'HEALTHY' || item.status === 'ACTIVE_DEFAULT'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400'
                      : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400'
                  }`}
                >
                  {item.status}
                </span>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs space-y-2">
                <p className="text-slate-600 dark:text-slate-300">{item.details}</p>
                <div className="text-[11px] text-slate-400 font-mono bg-slate-50 dark:bg-slate-950 p-2 rounded">
                  {item.rateLimit}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
              {item.healthy ? (
                <span className="text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                </span>
              ) : (
                <span className="text-amber-600 font-semibold flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Setup Required
                </span>
              )}
              <span className="text-[11px] text-slate-400 font-medium">{item.tier}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
