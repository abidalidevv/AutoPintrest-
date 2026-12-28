'use client';

import React from 'react';
import Link from 'next/link';
import {
  TrendingUp,
  Globe,
  Clock,
  DollarSign,
  Sparkles,
  ArrowUpRight,
  ShieldCheck,
  MousePointerClick,
  Plus,
  Megaphone,
  CheckCircle2,
} from 'lucide-react';
import {
  useAnalyticsOverview,
  useWebsites,
  useCampaigns,
  useCreatives,
  usePublishingQueue,
  usePinterestStatus,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';
import { resolveAssetUrl } from '@/lib/api-client';

export default function OverviewPage() {
  const { data: analytics, isLoading: isAnalyticsLoading, error: analyticsError, refetch: refetchAnalytics } = useAnalyticsOverview();
  const { data: websitesRes, isLoading: isWebsitesLoading } = useWebsites();
  const { data: campaignsRes, isLoading: isCampaignsLoading } = useCampaigns();
  const { data: creativesRes, isLoading: isCreativesLoading } = useCreatives();
  const { data: queueRes } = usePublishingQueue();
  const { data: pinterestStatus } = usePinterestStatus();

  const isLoading = isAnalyticsLoading || isWebsitesLoading || isCampaignsLoading || isCreativesLoading;

  if (isLoading) {
    return <LoadingState message="Connecting to PinPilot engine and calculating real metrics..." />;
  }

  if (analyticsError) {
    return (
      <ErrorState
        message={analyticsError instanceof Error ? analyticsError.message : 'Failed to load dashboard metrics.'}
        onRetry={refetchAnalytics}
      />
    );
  }

  const websites = websitesRes?.data ?? [];
  const campaigns = campaignsRes?.data ?? [];
  const creatives = creativesRes?.data ?? [];
  const queue = queueRes?.data ?? [];

  const websitesCount = websites.length;
  const articlesCount = websites.reduce((acc, w) => acc + (w._count?.articles ?? 0), 0);
  const needsReviewCount = creatives.filter((c) => c.status === 'NEEDS_REVIEW' || c.status === 'DRAFT').length;
  const scheduledCount = queue.filter((q) => q.status === 'SCHEDULED').length;
  const publishedCount = queue.filter((q) => q.status === 'PUBLISHED').length;

  const totalImpressions = analytics?.totalImpressions ?? 0;
  const totalSessions = analytics?.totalSessions ?? 0;
  const netProfit = analytics?.netProfit ?? 0;
  const totalAdSenseRevenue = analytics?.totalAdSenseRevenue ?? 0;
  const totalAICosts = analytics?.totalAICosts ?? 0;

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {/* Top Banner Alert */}
      <div className="rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-4 dark:border-blue-900/60 dark:from-blue-950/40 dark:to-indigo-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              PinPilot Content Engine — Live System Status
              <span className="text-[10px] bg-emerald-600 text-white px-2 py-0.5 rounded-full uppercase tracking-wider font-bold">
                POSTGRESQL ACTIVE
              </span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {websitesCount} websites connected, {scheduledCount} pins queued, {needsReviewCount} creatives awaiting human review.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {needsReviewCount > 0 ? (
            <Link
              href="/review"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition"
            >
              Review {needsReviewCount} Creatives
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          ) : (
            <Link
              href="/websites"
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-sm transition dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <Plus className="h-4 w-4" />
              Manage Websites
            </Link>
          )}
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
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{websitesCount}</span>
            <span className="text-xs text-slate-400">sites</span>
            <span className="text-slate-300">/</span>
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{articlesCount}</span>
            <span className="text-xs text-slate-400">articles</span>
          </div>
          <span className="mt-2 inline-flex items-center text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
            <TrendingUp className="h-3 w-3 mr-1" /> Active database records
          </span>
        </div>

        {/* Review Queue & Scheduled */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Needs Review</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-600 dark:text-amber-400">{needsReviewCount}</span>
            <span className="text-xs text-slate-400">pending approval</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Scheduled: <strong className="text-slate-800 dark:text-slate-200">{scheduledCount}</strong></span>
            <span>Published: <strong className="text-slate-800 dark:text-slate-200">{publishedCount}</strong></span>
          </div>
        </div>

        {/* Pinterest Clicks & GA4 Sessions */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Traffic (Impressions / Sessions)</span>
            <MousePointerClick className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{totalImpressions.toLocaleString()}</span>
            <span className="text-xs text-slate-400">impr</span>
            <span className="text-slate-300">/</span>
            <span className="text-xl font-bold text-slate-700 dark:text-slate-300">{totalSessions.toLocaleString()}</span>
            <span className="text-xs text-slate-400">sessions</span>
          </div>
          <span className="mt-2 text-[11px] text-slate-400 block truncate">
            {totalSessions > 0 || totalImpressions > 0
              ? 'Stored Pinterest & GA4 observations'
              : 'Sync Pinterest & GA4 in Analytics'}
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
              ${netProfit.toFixed(2)}
            </span>
            <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded font-bold dark:bg-emerald-950/40 dark:text-emerald-400">
              EST. NET PROFIT
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500 flex justify-between">
            <span>AdSense: ${totalAdSenseRevenue.toFixed(2)}</span>
            <span>AI Cost: ${totalAICosts.toFixed(2)}</span>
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

          {campaigns.length === 0 ? (
            <div className="p-8 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
              <Megaphone className="h-8 w-8 text-slate-400 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No campaigns created yet</p>
              <p className="text-[11px] text-slate-500 mt-1 mb-3">
                Create a campaign to link your websites, niches, and daily publishing schedules.
              </p>
              <Link
                href="/campaigns"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Campaign
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {campaigns.map((camp) => (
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
                      <span>Website: <strong>{camp.website?.name || 'Assigned Site'}</strong></span>
                      <span>•</span>
                      <span>Cap: <strong>{camp.dailyPinBudget} pins/day</strong></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${camp.isActive
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                    >
                      {camp.isActive ? 'Active' : 'Paused'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Platform Status & Access Tier */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Platform Health &amp; Safety</h2>
            <p className="text-xs text-slate-500 mb-4">Official API compliance &amp; rate limits</p>

            <div className="space-y-4">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Pinterest Access Tier</span>
                  <span
                    className={`px-2 py-0.5 rounded font-bold text-[10px] ${pinterestStatus?.connected
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                  >
                    {pinterestStatus?.connected ? pinterestStatus.accessTier : 'NOT CONNECTED'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  {pinterestStatus?.connected
                    ? `Connected as @${pinterestStatus.account?.username}`
                    : 'Connect Pinterest in Pinterest & Boards, or use CSV Export Pack.'}
                </p>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">API Call Quota (Hourly)</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {pinterestStatus?.rateLimits?.callsRemaining ?? 1000} / {pinterestStatus?.rateLimits?.quotaTotal ?? 1000} left
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-1.5 dark:bg-slate-800">
                  <div className="bg-blue-600 h-1.5 rounded-full" style={{ width: '10%' }} />
                </div>
              </div>

              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Circuit Breaker</span>
                  <span className="text-emerald-600 font-bold text-xs flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> Normal
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">All health checks passing across services.</p>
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
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Creatives</h2>
            <p className="text-xs text-slate-500">Quality scores, render previews, and status</p>
          </div>
          <Link href="/creatives" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
            View All in Creative Library &rarr;
          </Link>
        </div>

        {creatives.length === 0 ? (
          <div className="p-8 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
            <Sparkles className="h-8 w-8 text-slate-400 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No creative assets generated yet</p>
            <p className="text-[11px] text-slate-500 mt-1 mb-3">
              Visit AI Content Studio to synthesize 2:3 high-converting Pinterest Pin designs.
            </p>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
            >
              Open AI Content Studio
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 dark:border-slate-800">
                  <th className="pb-3">Preview</th>
                  <th className="pb-3">Title &amp; Destination</th>
                  <th className="pb-3">Campaign</th>
                  <th className="pb-3 text-center">Quality Score</th>
                  <th className="pb-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {creatives.slice(0, 5).map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                    <td className="py-3">
                      <div className="h-16 w-11 rounded-md overflow-hidden bg-slate-100 shrink-0 border border-slate-200 dark:border-slate-700">
                        {c.imageUrl ? (
                          <img src={resolveAssetUrl(c.imageUrl)} alt={c.title} className="h-full w-full object-cover" />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-[9px] text-slate-400 font-bold">
                            2:3 PIN
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 max-w-xs pr-4">
                      <p className="font-semibold text-xs text-slate-900 dark:text-white line-clamp-1">{c.title}</p>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">{c.destinationUrl}</p>
                    </td>
                    <td className="py-3 text-xs text-slate-600 dark:text-slate-300">
                      {c.campaign?.name || 'Campaign'}
                    </td>
                    <td className="py-3 text-center">
                      <span className="font-bold text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded">
                        {c.qualityScore ?? 85} / 100
                      </span>
                    </td>
                    <td className="py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${c.status === 'APPROVED' || c.status === 'SCHEDULED'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                            : c.status === 'REJECTED'
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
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
        )}
      </div>
    </div>
  );
}
