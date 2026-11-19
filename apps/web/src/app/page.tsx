'use client';

import React from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  Globe,
  FileText,
  Clock,
  CheckCircle2,
  DollarSign,
  AlertCircle,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  MousePointerClick,
  Users,
} from 'lucide-react';
import {
  DEMO_OVERVIEW_METRICS,
  DEMO_CREATIVES,
  DEMO_CAMPAIGNS,
} from '@pinpilot/shared';

export default function OverviewPage() {
  const m = DEMO_OVERVIEW_METRICS;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Top Banner Alert */}
      <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-4 dark:border-blue-900/60 dark:from-blue-950/40 dark:to-indigo-950/30 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              PinPilot Content Engine — Active Operations
              <span className="text-[10px] bg-blue-600 text-white px-2 py-0.5 rounded-full uppercase tracking-wider font-bold">
                DEMO DATA
              </span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              3 websites connected, 22 pins scheduled over next 7 days, 7 creatives awaiting human review.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/review"
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition"
          >
            Review 7 Creatives
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Websites & Articles */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Websites / Articles</span>
            <Globe className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{m.websitesCount}</span>
            <span className="text-xs text-slate-400">sites</span>
            <span className="text-slate-300">/</span>
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{m.articlesCount}</span>
            <span className="text-xs text-slate-400">articles</span>
          </div>
          <span className="mt-2 inline-flex items-center text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="h-3 w-3 mr-1" /> +4 imported this week
          </span>
        </div>

        {/* Review Queue & Scheduled */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Needs Review</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">{m.needsReviewCount}</span>
            <span className="text-xs text-slate-400">pending approval</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Scheduled: <strong className="text-slate-800 dark:text-slate-200">{m.scheduledCount}</strong></span>
            <span>Published: <strong className="text-slate-800 dark:text-slate-200">{m.publishedCount}</strong></span>
          </div>
        </div>

        {/* Pinterest Clicks & GA4 Sessions */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Traffic (Clicks / GA4)</span>
            <MousePointerClick className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{m.pinterestOutboundClicks.toLocaleString()}</span>
            <span className="text-xs text-slate-400">clicks</span>
            <span className="text-slate-300">/</span>
            <span className="text-xl font-bold text-slate-700 dark:text-slate-300">{m.ga4Sessions.toLocaleString()}</span>
            <span className="text-xs text-slate-400">sessions</span>
          </div>
          <span className="mt-2 text-[11px] text-slate-400 block truncate">
            Separate metrics • Verified GA4 source=pinterest
          </span>
        </div>

        {/* Net Estimated Profit */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Net Profit</span>
            <DollarSign className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              ${m.netEstimatedProfit.toFixed(2)}
            </span>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded font-bold dark:bg-emerald-950/40 dark:text-emerald-400">
              ESTIMATED
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex justify-between">
            <span>AdSense: ${m.adSenseEstimatedEarnings.toFixed(2)}</span>
            <span>AI Cost: -${m.aiComputeSpend.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Campaign Operations Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Active Campaigns */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Active Campaigns</h2>
              <p className="text-xs text-slate-500">Autonomous and quality-gated publishing schedules</p>
            </div>
            <Link href="/campaigns" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
              Manage All &rarr;
            </Link>
          </div>

          <div className="space-y-3">
            {DEMO_CAMPAIGNS.map((camp) => (
              <div
                key={camp.id}
                className="flex items-center justify-between p-4 rounded-lg border border-slate-100 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/40"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white">{camp.name}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                      {camp.approvalMode}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                    <span>Website: <strong>{camp.websiteName}</strong></span>
                    <span>•</span>
                    <span>Cap: <strong>{camp.dailyPinCap} pins/day</strong></span>
                    <span>•</span>
                    <span>Min Score: <strong>{camp.qualityThreshold}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                    Active
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Platform Status & Access Tier */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Platform Health & Safety</h2>
            <p className="text-xs text-slate-500 mb-4">Official API compliance & rate limits</p>

            <div className="space-y-4">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Pinterest Access Tier</span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-bold text-[10px]">
                    TRIAL SANDBOX
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Pins created visible to developer account. Dry-Run & Export Pack active.
                </p>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">API Call Quota (Hourly)</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">940 / 1000 left</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5 dark:bg-slate-800">
                  <div className="bg-blue-600 h-1.5 rounded-full" style={{ width: '6%' }} />
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Circuit Breaker</span>
                  <span className="text-emerald-600 font-bold text-xs flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> Normal
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">Zero 429s or auth errors recorded in last 24h.</p>
              </div>
            </div>
          </div>

          <Link
            href="/integrations"
            className="mt-4 text-center block w-full py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 transition"
          >
            View Full Integration Telemetry
          </Link>
        </div>
      </div>

      {/* Top Performing Creatives Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Top Creatives</h2>
            <p className="text-xs text-slate-500">Quality scores, clickthrough metrics, and status</p>
          </div>
          <Link href="/creatives" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
            View All in Creative Library &rarr;
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800">
                <th className="pb-3">Preview</th>
                <th className="pb-3">Title & Destination</th>
                <th className="pb-3">Campaign</th>
                <th className="pb-3">Template</th>
                <th className="pb-3 text-center">Quality Score</th>
                <th className="pb-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {DEMO_CREATIVES.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                  <td className="py-3">
                    <div className="h-16 w-11 rounded-md overflow-hidden bg-slate-100 shrink-0 border border-slate-200 dark:border-slate-700">
                      <img src={c.imageUrl} alt={c.title} className="h-full w-full object-cover" />
                    </div>
                  </td>
                  <td className="py-3 max-w-xs pr-4">
                    <p className="font-semibold text-xs text-slate-900 dark:text-white line-clamp-1">{c.title}</p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{c.destinationUrl}</p>
                  </td>
                  <td className="py-3 text-xs text-slate-600 dark:text-slate-300">{c.campaignName}</td>
                  <td className="py-3 text-xs text-slate-500">{c.templateId}</td>
                  <td className="py-3 text-center">
                    <span className="font-bold text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded">
                      {c.qualityScore} / 100
                    </span>
                  </td>
                  <td className="py-3">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                        c.status === 'APPROVED' || c.status === 'SCHEDULED'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
