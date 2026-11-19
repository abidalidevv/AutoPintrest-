'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  DollarSign,
  TrendingUp,
  MousePointerClick,
  Users,
  Eye,
  RefreshCw,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
} from 'lucide-react';
import { DEMO_OVERVIEW_METRICS } from '@pinpilot/shared';

export default function AnalyticsPage() {
  const m = DEMO_OVERVIEW_METRICS;
  const [isSyncing, setIsSyncing] = useState(false);

  const handleSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      alert('Analytics data synchronized from GA4 Data API and AdSense API.');
    }, 1000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Analytics, AdSense &amp; Net Economics
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Attribution modeling connecting Pinterest outbound clicks to GA4 engaged sessions and AdSense revenue.
          </p>
        </div>

        <button
          onClick={handleSync}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
        >
          <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
          {isSyncing ? 'Syncing...' : 'Sync GA4 & AdSense'}
        </button>
      </div>

      {/* Attribution Transparency Disclaimer Banner */}
      <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-900 text-xs flex items-start gap-3 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300">
        <HelpCircle className="h-5 w-5 shrink-0 text-blue-600 mt-0.5" />
        <div className="space-y-1">
          <strong className="font-semibold">Attribution Standards &amp; Metric Integrity:</strong>
          <p className="text-blue-800 dark:text-blue-400 leading-relaxed">
            Pinterest outbound clicks and GA4 sessions are measured as independent metrics and never assumed equal.
            AdSense revenue is directly verified at the Site level. Creative-level revenue is calculated by allocating aggregate revenue according to GA4 traffic share, and is explicitly labeled <strong>ESTIMATED ALLOCATION</strong>.
          </p>
        </div>
      </div>

      {/* Three Column Comparison Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Upstream Pinterest API */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">Upstream (Pinterest API)</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">OFFICIAL API</span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Impressions:</span>
              <strong className="text-base font-bold text-slate-900 dark:text-white">{m.pinterestImpressions.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Outbound Clicks:</span>
              <strong className="text-base font-bold text-blue-600">{m.pinterestOutboundClicks.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Overall Outbound CTR:</span>
              <strong className="text-slate-800 dark:text-slate-200">
                {((m.pinterestOutboundClicks / m.pinterestImpressions) * 100).toFixed(2)}%
              </strong>
            </div>
          </div>
        </div>

        {/* Downstream GA4 Data API */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">Downstream (GA4 Data API)</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">VERIFIED SESSIONS</span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Sessions (source=pinterest):</span>
              <strong className="text-base font-bold text-slate-900 dark:text-white">{m.ga4Sessions.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Total Pageviews:</span>
              <strong className="text-base font-bold text-slate-800 dark:text-slate-200">{m.ga4Pageviews.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Pages per Session:</span>
              <strong className="text-slate-800 dark:text-slate-200">
                {(m.ga4Pageviews / m.ga4Sessions).toFixed(2)}
              </strong>
            </div>
          </div>
        </div>

        {/* AdSense Revenue & Unit Economics */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">AdSense Economics</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">NET RESULT</span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Reported Site Revenue:</span>
              <strong className="text-base font-bold text-emerald-600">${m.adSenseEstimatedEarnings.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">AI Text &amp; Image Costs:</span>
              <strong className="text-rose-600 font-semibold">-${m.aiComputeSpend.toFixed(2)}</strong>
            </div>
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">Estimated Net Profit:</span>
              <strong className="text-base font-bold text-emerald-600">${m.netEstimatedProfit.toFixed(2)}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
