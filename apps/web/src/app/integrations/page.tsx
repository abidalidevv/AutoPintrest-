'use client';

import React from 'react';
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
} from 'lucide-react';
import { DEMO_PINTEREST_ACCOUNT } from '@pinpilot/shared';

export default function IntegrationsPage() {
  const integrations = [
    {
      name: 'Pinterest API v5',
      type: 'Social Publishing & Analytics',
      status: 'CONNECTED',
      tier: 'TRIAL_SANDBOX',
      details: 'Connected as @hearthandnordic • Scopes: boards:read, boards:write, pins:read, pins:write',
      rateLimit: '940 / 1000 requests remaining (Resets in 40m)',
      color: 'text-red-600',
    },
    {
      name: 'Google Analytics 4 (Data API)',
      type: 'Downstream Traffic & Session Attribution',
      status: 'CONNECTED',
      tier: 'READ_ONLY',
      details: 'Property: Culinary & Living Portfolio (ID: 394812301)',
      rateLimit: 'Normal quota consumption',
      color: 'text-amber-500',
    },
    {
      name: 'Google AdSense (Management API)',
      type: 'Monetization Reporting & Revenue Sync',
      status: 'CONNECTED',
      tier: 'VERIFIED',
      details: 'Account: pub-9812401923841029 • Site channels synchronized',
      rateLimit: 'Off-peak sync scheduled at 02:00 UTC',
      color: 'text-emerald-500',
    },
    {
      name: 'Google Gemini AI',
      type: 'Semantic Analysis & Concept Synthesis',
      status: 'ACTIVE_DEFAULT',
      tier: 'PRODUCTION',
      details: 'Default Model: gemini-1.5-flash • $8.42 compute spend to date',
      rateLimit: '15 requests/min standard tier',
      color: 'text-blue-500',
    },
    {
      name: 'OpenAI API',
      type: 'Vision & Image Synthesis Fallback',
      status: 'STANDBY',
      tier: 'PAYG',
      details: 'Model: gpt-4o / DALL-E 3 • Available as secondary provider in Settings',
      rateLimit: 'Tier 1 quota',
      color: 'text-purple-500',
    },
    {
      name: 'Cloudflare R2 / S3 Storage',
      type: 'Asset CDN & Image Hosting',
      status: 'HEALTHY',
      tier: 'BUCKET_ONLINE',
      details: 'Bucket: pinpilot-assets • Fallback: Local dev storage mounted',
      rateLimit: 'Zero egress fees',
      color: 'text-orange-500',
    },
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Integration Health &amp; API Gateways
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Live diagnostic telemetry for all external APIs, OAuth token validity, and circuit breaker states.
          </p>
        </div>

        <button
          onClick={() => alert('All API connection handshakes validated successfully.')}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm"
        >
          <RefreshCw className="h-4 w-4" />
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
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400">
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
              <span className="text-emerald-600 font-semibold flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5" /> Handshake OK
              </span>
              <button
                onClick={() => alert(`Diagnostics for ${item.name}`)}
                className="text-blue-600 hover:underline font-medium"
              >
                Inspect Logs
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
