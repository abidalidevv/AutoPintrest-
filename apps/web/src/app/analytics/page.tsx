'use client';

import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  DollarSign,
  TrendingUp,
  MousePointerClick,
  Users,
  Eye,
  RefreshCw,
  HelpCircle,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Link as LinkIcon,
  Layers,
  ArrowUpRight,
  BookmarkCheck,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  useAnalyticsOverview,
  useAnalyticsTimeSeries,
  useAttributionLedger,
  useTopPins,
  useTopCampaigns,
  useTemplatePerformance,
  useLearningRecommendations,
  useApprovePresetRecommendation,
  useSyncAnalytics,
  useGoogleAccounts,
  useConnectGoogle,
  useGoogleCallback,
  useGa4Properties,
  useAdSenseAccounts,
  useAssociateGa4,
  useAssociateAdSense,
  useDisconnectGoogle,
  useWebsites,
} from '@/hooks';
import { resolveAssetUrl } from '@/lib/api-client';
import { LoadingState, ErrorState } from '@/components/StatusStates';

export default function AnalyticsPage() {
  const [selectedRange, setSelectedRange] = useState<'7d' | '14d' | '30d' | 'all'>('14d');
  const [selectedWebsiteId, setSelectedWebsiteId] = useState<string>('');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [googleSandboxOffer, setGoogleSandboxOffer] = useState<{ state: string; redirectUri: string } | null>(null);

  // Calculate start & end dates based on selected range
  const now = new Date();
  const getStartDate = () => {
    const days = selectedRange === '7d' ? 7 : selectedRange === '14d' ? 14 : selectedRange === '30d' ? 30 : 90;
    return new Date(now.getTime() - days * 86400000).toISOString().split('T')[0]!;
  };
  const startDate = getStartDate();
  const endDate = now.toISOString().split('T')[0]!;

  const queryParams = {
    websiteId: selectedWebsiteId || undefined,
    startDate,
    endDate,
  };

  // Queries
  const { data: overview, isLoading: isOverviewLoading, error: overviewError, refetch: refetchOverview } = useAnalyticsOverview(queryParams);
  const { data: timeseries, isLoading: isTimeseriesLoading, refetch: refetchTimeseries } = useAnalyticsTimeSeries(queryParams);
  const { data: ledgerData, isLoading: isLedgerLoading, refetch: refetchLedger } = useAttributionLedger(queryParams);
  const { data: topPins, isLoading: isTopPinsLoading } = useTopPins(10);
  const { data: topCampaigns, isLoading: isTopCampaignsLoading } = useTopCampaigns();
  const { data: templatePerf, refetch: refetchTemplates } = useTemplatePerformance(queryParams);
  const { data: learningRecs, refetch: refetchRecommendations } = useLearningRecommendations(queryParams);
  const approvePresetMutation = useApprovePresetRecommendation();
  const { data: websitesResponse } = useWebsites();
  const websites = websitesResponse?.data ?? [];
  const { data: googleAccounts, refetch: refetchGoogleAccounts } = useGoogleAccounts();

  // Mutations
  const syncMutation = useSyncAnalytics();
  const connectGoogleMutation = useConnectGoogle();
  const googleCallbackMutation = useGoogleCallback();
  const disconnectGoogleMutation = useDisconnectGoogle();
  const associateGa4Mutation = useAssociateGa4();
  const associateAdSenseMutation = useAssociateAdSense();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('googleCode') || params.get('code');
    const state = params.get('googleState') || params.get('state');
    const err = params.get('googleError');

    if (err) {
      setFeedbackMessage(`Google OAuth cancelled or denied: ${err}`);
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }

    if (code && state) {
      googleCallbackMutation.mutate(
        { code, state },
        {
          onSuccess: () => {
            setFeedbackMessage('Successfully connected Google account for GA4 & AdSense!');
            setShowIntegrations(true);
            window.history.replaceState({}, document.title, window.location.pathname);
            refetchGoogleAccounts();
          },
          onError: (cbErr: any) => {
            setFeedbackMessage(`Google OAuth failed: ${cbErr?.message || 'Token exchange error'}`);
            window.history.replaceState({}, document.title, window.location.pathname);
          },
        },
      );
    }
  }, []);

  const primaryGoogleAccount = googleAccounts && googleAccounts.length > 0 ? googleAccounts[0] : null;
  const { data: ga4Properties } = useGa4Properties(primaryGoogleAccount?.id);
  const { data: adsenseAccounts } = useAdSenseAccounts(primaryGoogleAccount?.id);

  const isLoading = isOverviewLoading || isTimeseriesLoading || isLedgerLoading;

  const handleSync = async () => {
    try {
      const res = await syncMutation.mutateAsync({ startDate, endDate });
      setFeedbackMessage(res.message || 'Analytics synchronization initiated successfully.');
      refetchOverview();
      refetchTimeseries();
      refetchLedger();
      refetchTemplates();
      refetchRecommendations();
      setTimeout(() => setFeedbackMessage(null), 6000);
    } catch (err: any) {
      alert(`Sync failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleConnectGoogle = async () => {
    try {
      const res = await connectGoogleMutation.mutateAsync();
      if (res.isConfigured === false) {
        setGoogleSandboxOffer({ state: res.state, redirectUri: res.redirectUri });
        setShowIntegrations(true);
        return;
      }
      if (res.authorizationUrl) {
        window.location.href = res.authorizationUrl;
      }
    } catch (err: any) {
      alert(`Could not start Google authorization: ${err.message}`);
    }
  };

  const handleGoogleSandboxConnect = () => {
    if (!googleSandboxOffer) return;
    const { state } = googleSandboxOffer;
    setGoogleSandboxOffer(null);
    googleCallbackMutation.mutate(
      { code: `sandbox_${state.slice(0, 8)}`, state },
      {
        onSuccess: () => {
          setFeedbackMessage('Connected local Google Sandbox account for GA4 & AdSense simulation!');
          setShowIntegrations(true);
          refetchGoogleAccounts();
        },
        onError: (err: any) => {
          setFeedbackMessage(`Google Sandbox connection failed: ${err?.message || 'Error'}`);
        },
      },
    );
  };

  const handleDisconnectGoogle = async (accId: string) => {
    if (!confirm('Are you sure you want to disconnect this Google Account?')) return;
    try {
      await disconnectGoogleMutation.mutateAsync(accId);
      refetchGoogleAccounts();
      setFeedbackMessage('Google account disconnected.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Disconnect failed: ${err.message}`);
    }
  };

  const handleGa4Change = async (webId: string, propId: string) => {
    try {
      await associateGa4Mutation.mutateAsync({ websiteId: webId, ga4PropertyId: propId });
      setFeedbackMessage('GA4 property associated successfully.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Association failed: ${err.message}`);
    }
  };

  const handleAdSenseChange = async (webId: string, accId: string) => {
    try {
      await associateAdSenseMutation.mutateAsync({ websiteId: webId, adsenseAccountId: accId });
      setFeedbackMessage('AdSense account associated successfully.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Association failed: ${err.message}`);
    }
  };

  if (isLoading && !overview) {
    return <LoadingState message="Fetching analytics ledger, GA4 session tracking and AdSense revenue..." />;
  }

  if (overviewError) {
    return (
      <ErrorState
        message={overviewError instanceof Error ? overviewError.message : 'Failed to load analytics.'}
        onRetry={() => {
          refetchOverview();
          refetchTimeseries();
          refetchLedger();
        }}
      />
    );
  }

  const m = overview || {
    totalImpressions: 0,
    totalSaves: 0,
    totalPinClicks: 0,
    totalOutboundClicks: 0,
    totalSessions: 0,
    totalEngagedSessions: 0,
    totalPageviews: 0,
    totalAdSenseRevenue: 0,
    totalAICosts: 0,
    netProfit: 0,
    roiPercentage: 0,
  };

  const chartData = timeseries ?? [];
  const ledgerEntries = ledgerData?.entries ?? [];
  const ledgerSummary = ledgerData?.summary;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Google Sandbox Setup Offer if keys are blank */}
      {googleSandboxOffer && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold text-sm">Google OAuth Credentials Not Configured in `.env`</p>
              <p className="mt-1">
                Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in root <code>.env</code> (Redirect URI: <code>{googleSandboxOffer.redirectUri}</code>) to connect real GA4 &amp; AdSense accounts.
              </p>
            </div>
            <button onClick={() => setGoogleSandboxOffer(null)} className="text-xs underline shrink-0">
              Close
            </button>
          </div>
          <div className="pt-1">
            <button
              onClick={handleGoogleSandboxConnect}
              disabled={googleCallbackMutation.isPending}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {googleCallbackMutation.isPending ? 'Connecting...' : 'Connect Local Google Sandbox Account (Test Mode)'}
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Analytics, AdSense &amp; Profit Engine
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              Stored reports
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time reconciliation of Pinterest organic clicks, GA4 sessions, AdSense revenue &amp; AI unit economics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range Picker */}
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-xs shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {(['7d', '14d', '30d', 'all'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setSelectedRange(r)}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  selectedRange === r
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {r.toUpperCase()}
              </button>
            ))}
          </div>

          {/* Website Filter */}
          {websites && websites.length > 0 && (
            <select
              value={selectedWebsiteId}
              onChange={(e) => setSelectedWebsiteId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              <option value="">All Websites</option>
              {websites.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.domain})
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => setShowIntegrations(!showIntegrations)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 transition shadow-sm"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Google Integrations
          </button>

          <button
            onClick={handleSync}
            disabled={syncMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
            {syncMutation.isPending ? 'Syncing...' : 'Sync Provider Data'}
          </button>
        </div>
      </div>

      {/* Google Integration Management Drawer/Panel */}
      {showIntegrations && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Google Analytics 4 &amp; AdSense Management
              </h2>
              <p className="text-xs text-slate-500">
                Authorized via OAuth 2.0 with read-only scopes (analytics.readonly, adsense.readonly). Tokens encrypted at rest with AES-256-GCM.
              </p>
            </div>
            {primaryGoogleAccount ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Connected: {primaryGoogleAccount.email}
                </span>
                <button
                  onClick={() => handleDisconnectGoogle(primaryGoogleAccount.id)}
                  className="text-xs text-red-600 hover:text-red-700 font-medium px-2 py-1 rounded border border-red-200 hover:bg-red-50"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                onClick={handleConnectGoogle}
                disabled={connectGoogleMutation.isPending}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white shadow-sm"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Connect Google Account
              </button>
            )}
          </div>

          {/* Website Property Association Grid */}
          {primaryGoogleAccount && websites && websites.length > 0 && (
            <div className="space-y-3 pt-1">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Website Data Source Mappings
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {websites.map((web) => (
                  <div key={web.id} className="p-3 rounded-lg border border-slate-100 bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">{web.name}</span>
                      <span className="text-[11px] text-slate-500 font-mono">{web.domain}</span>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      <div>
                        <label className="text-[11px] text-slate-500 block mb-0.5">GA4 Property:</label>
                        <select
                          value={web.ga4PropertyId || ''}
                          onChange={(e) => handleGa4Change(web.id, e.target.value)}
                          className="w-full text-xs rounded border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="">Select GA4 Property...</option>
                          {ga4Properties?.map((p) => (
                            <option key={p.propertyId} value={p.propertyId}>
                              {p.displayName} ({p.propertyId})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] text-slate-500 block mb-0.5">AdSense Account:</label>
                        <select
                          value={web.adsenseAccountId || ''}
                          onChange={(e) => handleAdSenseChange(web.id, e.target.value)}
                          className="w-full text-xs rounded border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="">Select AdSense Account...</option>
                          {adsenseAccounts?.map((a) => (
                            <option key={a.accountId} value={a.accountId}>
                              {a.displayName}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Attribution Transparency Disclaimer Banner */}
      <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 text-blue-900 text-xs flex items-start gap-3 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-300">
        <HelpCircle className="h-5 w-5 shrink-0 text-blue-600 mt-0.5" />
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <strong className="font-semibold">Report coverage</strong>
            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-blue-200 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
              SITE TOTALS
            </span>
          </div>
          <p className="text-blue-800 dark:text-blue-400 leading-relaxed">
            Clicks and sessions come from separate reports. Earlier site reports may include simulations.
            Creative-level revenue, sessions and costs are unavailable until they can be attributed reliably. A dash means missing data.
          </p>
        </div>
      </div>

      {/* Three Column Comparison Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Upstream Pinterest API */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-red-600" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                Upstream Pinterest
              </span>
            </div>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              STORED REPORT
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Impressions:</span>
              <strong className="text-base font-bold text-slate-900 dark:text-white">
                {m.totalImpressions.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Saves / Repins:</span>
              <strong className="text-slate-800 dark:text-slate-200 font-semibold">
                {m.totalSaves.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Pin Clicks:</span>
              <strong className="text-slate-800 dark:text-slate-200 font-semibold">
                {m.totalPinClicks.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">Outbound Clicks:</span>
              <strong className="text-base font-bold text-red-600">
                {m.totalOutboundClicks.toLocaleString()}
              </strong>
            </div>
          </div>
        </div>

        {/* Downstream GA4 Data API */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <Users className="h-4 w-4 text-amber-500" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                GA4 Pinterest Traffic
              </span>
            </div>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              STORED REPORT
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Sessions (source=pinterest):</span>
              <strong className="text-base font-bold text-amber-600">
                {m.totalSessions.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Engaged Sessions:</span>
              <strong className="text-slate-800 dark:text-slate-200 font-semibold">
                {m.totalEngagedSessions.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Pageviews:</span>
              <strong className="text-slate-800 dark:text-slate-200 font-semibold">
                {m.totalPageviews.toLocaleString()}
              </strong>
            </div>
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">Click-to-Session Dropoff:</span>
              <strong className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {m.totalOutboundClicks > 0
                  ? `${(((m.totalOutboundClicks - m.totalSessions) / m.totalOutboundClicks) * 100).toFixed(1)}%`
                  : '0%'}
              </strong>
            </div>
          </div>
        </div>

        {/* AdSense Revenue & Unit Economics */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <DollarSign className="h-4 w-4 text-emerald-600" />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase">
                AdSense &amp; Economics
              </span>
            </div>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              ESTIMATED ATTRIBUTION
            </span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Reported Site AdSense:</span>
              <strong className="text-base font-bold text-emerald-600">
                ${m.totalAdSenseRevenue.toFixed(2)}
              </strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">AI Compute &amp; Vision Spend:</span>
              <strong className="text-slate-600 font-semibold dark:text-slate-400">
                ${m.totalAICosts.toFixed(2)}
              </strong>
            </div>
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-700 dark:text-slate-300">Net Estimated Profit:</span>
              <strong className={`text-base font-bold ${m.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                ${m.netProfit.toFixed(2)}
              </strong>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-500">Est. ROI:</span>
              <strong className={`text-xs font-semibold ${m.roiPercentage >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                {m.roiPercentage.toFixed(1)}%
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* Channel Provenance & Data Completeness Notice */}
      {(m.channels || m.dataCompleteness) && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-xs dark:border-slate-800 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          {m.channels && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-700 dark:text-slate-300">Channel Provenance:</span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold dark:bg-emerald-950/40 dark:text-emerald-300">
                Live API: {m.channels.livePublishedCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold dark:bg-slate-800 dark:text-slate-300">
                Dry-Run Simulated (Excluded): {m.channels.dryRunSimulatedCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold dark:bg-blue-950/40 dark:text-blue-300">
                CSV Exports: {m.channels.externalCsvCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700 font-semibold dark:bg-purple-950/40 dark:text-purple-300">
                RSS Releases: {m.channels.externalRssCount}
              </span>
            </div>
          )}
          {m.dataCompleteness?.hasMissingReports && (
            <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-medium">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Missing external reports in window ({m.dataCompleteness.pinterestReportRows} Pinterest, {m.dataCompleteness.ga4ReportRows} GA4, {m.dataCompleteness.adsenseReportRows} AdSense rows)
              </span>
            </div>
          )}
        </div>
      )}

      {/* Time Series Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-blue-600" />
              Traffic &amp; Monetization Trends
            </h2>
            <p className="text-xs text-slate-500">
              Daily correlation between Pinterest outbound clicks, GA4 sessions, and AdSense daily revenue.
            </p>
          </div>
        </div>

        <div className="h-64 w-full">
          {chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              No historical datapoints recorded for this filter.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#1e293b',
                    borderColor: '#334155',
                    color: '#fff',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="pinterestClicks"
                  name="Pinterest Outbound Clicks"
                  stroke="#ef4444"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  yAxisId="left"
                  type="monotone"
                  dataKey="ga4Sessions"
                  name="GA4 Sessions"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="adSenseRevenue"
                  name="AdSense Revenue ($)"
                  stroke="#10b981"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Attribution Ledger Section */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-blue-600" />
              Creative Attribution Ledger
            </h2>
            <p className="text-xs text-slate-500">
              Pinterest observations grouped by creative across published placements.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">
            {ledgerEntries.length} Creatives
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-100 dark:bg-slate-800/50 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Creative</th>
                <th className="px-3 py-2.5 font-semibold text-right">Pinterest Imp</th>
                <th className="px-3 py-2.5 font-semibold text-right">Outbound Clicks</th>
                <th className="px-3 py-2.5 font-semibold text-right">GA4 Sessions</th>
                <th className="px-3 py-2.5 font-semibold text-right">Session Share</th>
                <th className="px-3 py-2.5 font-semibold text-right">Allocated AdSense</th>
                <th className="px-3 py-2.5 font-semibold text-right">AI Cost</th>
                <th className="px-3 py-2.5 font-semibold text-right">Net Profit</th>
                <th className="px-3 py-2.5 font-semibold text-center">Attribution Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {ledgerEntries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    No published pin attribution entries found for this time range.
                  </td>
                </tr>
              ) : (
                ledgerEntries.map((row) => (
                  <tr key={row.creativeId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {row.imageUrl ? (
                          <img
                            src={resolveAssetUrl(row.imageUrl)}
                            alt={row.title || 'Creative'}
                            className="h-9 w-6 object-cover rounded shadow-xs shrink-0"
                          />
                        ) : (
                          <div className="h-9 w-6 bg-slate-200 dark:bg-slate-800 rounded shrink-0" />
                        )}
                        <div className="min-w-0 max-w-[200px]">
                          <div className="font-semibold text-slate-900 dark:text-white truncate">
                            {row.title || `Creative #${row.creativeId.slice(-6)}`}
                          </div>
                          {row.destinationUrl && (
                            <a
                              href={row.destinationUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-blue-600 hover:underline truncate flex items-center gap-0.5"
                            >
                              <LinkIcon className="h-2.5 w-2.5 shrink-0" />
                              <span className="truncate">{row.destinationUrl}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-slate-700 dark:text-slate-300">
                      {row.hasMetrics ? row.pinterestImpressions.toLocaleString() : '\u2014'}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-red-600">
                      {row.hasMetrics ? row.pinterestOutboundClicks.toLocaleString() : '\u2014'}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-amber-600">
                      {row.ga4Sessions?.toLocaleString() ?? '\u2014'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-slate-600 dark:text-slate-400">
                      {row.sessionShareRatio == null ? '\u2014' : (row.sessionShareRatio * 100).toFixed(1) + '%'}
                    </td>
                    <td className="px-3 py-3 text-right font-bold text-emerald-600">
                      {row.estimatedAllocatedRevenueUsd == null ? '\u2014' : '$' + row.estimatedAllocatedRevenueUsd.toFixed(2)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-500 font-mono">
                      {row.totalCostUsd == null ? '\u2014' : '$' + row.totalCostUsd.toFixed(3)}
                    </td>
                    <td className={`px-3 py-3 text-right font-bold ${row.estimatedNetProfitUsd == null ? 'text-slate-500' : row.estimatedNetProfitUsd >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {row.estimatedNetProfitUsd == null ? '\u2014' : '$' + row.estimatedNetProfitUsd.toFixed(2)}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                        {row.revenueAttributionType}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {ledgerSummary && ledgerEntries.length > 0 && (
              <tfoot className="bg-slate-50 font-semibold border-t-2 border-slate-200 dark:bg-slate-800/80 dark:border-slate-700">
                <tr>
                  <td className="px-4 py-2.5 text-slate-900 dark:text-white font-bold">Recorded totals</td>
                  <td className="px-3 py-2.5 text-right">{ledgerSummary.totalPinterestImpressions.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right text-red-600">{ledgerSummary.totalPinterestOutboundClicks.toLocaleString()}</td>
                  <td className="px-3 py-2.5 text-right text-amber-600">{ledgerSummary.totalGa4Sessions?.toLocaleString() ?? '\u2014'}</td>
                  <td className="px-3 py-2.5 text-right font-mono">&mdash;</td>
                  <td className="px-3 py-2.5 text-right text-emerald-600 font-bold">{ledgerSummary.totalEstimatedAllocatedRevenueUsd == null ? '\u2014' : '$' + ledgerSummary.totalEstimatedAllocatedRevenueUsd.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{ledgerSummary.totalOperatingCostsUsd == null ? '\u2014' : '$' + ledgerSummary.totalOperatingCostsUsd.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-right text-emerald-600 font-bold">{ledgerSummary.totalEstimatedNetProfitUsd == null ? '\u2014' : '$' + ledgerSummary.totalEstimatedNetProfitUsd.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                      UNAVAILABLE
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Template Family Breakdown & Sample-Gated Preset Learning */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 uppercase">
              <Layers className="h-4 w-4 text-indigo-600" />
              Template Performance ({templatePerf?.totalSamplePlacements ?? 0} placements)
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">
              {templatePerf?.comparableDateWindow?.startDate || 'All'} → {templatePerf?.comparableDateWindow?.endDate || 'Now'}
            </span>
          </div>
          {!templatePerf || templatePerf.templates.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No live template impressions recorded in this window yet.
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {templatePerf.templates.slice(0, 6).map((tpl) => (
                <div key={tpl.templateId} className="flex items-center justify-between p-2 rounded-lg border border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{tpl.templateId}</div>
                    <div className="text-[11px] text-slate-500">
                      {tpl.samplePlacements} placements &bull; {tpl.sampleCreatives} creatives
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-indigo-600">{(tpl.outboundCtr * 100).toFixed(2)}% CTR</div>
                    <div className="text-[11px] text-slate-500">
                      {tpl.impressions.toLocaleString()} imp &bull; {tpl.outboundClicks.toLocaleString()} clicks
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 uppercase">
              <Sparkles className="h-4 w-4 text-amber-500" />
              Sample-Gated Brand Kit Recommendations
            </h3>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {learningRecs?.status === 'RECOMMENDATIONS_READY' ? 'Owner approval pending' : 'Insufficient sample'}
            </span>
          </div>
          {!learningRecs || learningRecs.recommendations.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 space-y-1">
              <p>Withholding automated preset recommendations until sample thresholds are met.</p>
              <p className="font-mono text-[11px]">
                Min {learningRecs?.sampleSummary?.minImpressionsRequired ?? 1000} impressions &amp; {learningRecs?.sampleSummary?.minPlacementsRequired ?? 3} placements required (currently {learningRecs?.sampleSummary?.totalSamplePlacements ?? 0} placements).
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {learningRecs.recommendations.map((rec) => (
                <div key={rec.websiteId} className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white">{rec.websiteDomain}</span>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {(rec.topOutboundCtr * 100).toFixed(2)}% CTR ({rec.sampleImpressions.toLocaleString()} imp)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    Recommended presets: <span className="font-mono">{rec.recommendedLayouts.join(', ')}</span>
                  </div>
                  <button
                    type="button"
                    disabled={approvePresetMutation.isPending}
                    onClick={async () => {
                      await approvePresetMutation.mutateAsync({
                        websiteId: rec.websiteId,
                        recommendedLayouts: rec.recommendedLayouts,
                      });
                      setFeedbackMessage(`Applied owner-approved layout presets to ${rec.websiteDomain}.`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {approvePresetMutation.isPending ? 'Applying...' : 'Approve & Apply Preset'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Grid: Top Performing Pins & Top Campaigns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Performing Pins */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 uppercase">
              <BookmarkCheck className="h-4 w-4 text-red-600" />
              Top Pins by Outbound Clicks
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">Ranked by traffic</span>
          </div>

          <div className="space-y-2">
            {!topPins || topPins.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No published pins with recorded performance yet.
              </div>
            ) : (
              topPins.slice(0, 5).map((pin) => (
                <div
                  key={pin.pinId}
                  className="flex items-center justify-between p-2 rounded-lg border border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 transition text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {pin.imageUrl ? (
                      <img src={resolveAssetUrl(pin.imageUrl)} alt={pin.title} className="h-10 w-7 object-cover rounded shrink-0 shadow-2xs" />
                    ) : (
                      <div className="h-10 w-7 bg-slate-200 dark:bg-slate-800 rounded shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]">
                        {pin.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                        <span>{pin.boardName || 'Pinterest Board'}</span>
                        {pin.externalPinUrl && (
                          <a
                            href={pin.externalPinUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-red-600 hover:underline inline-flex items-center"
                          >
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-bold text-red-600">{pin.outboundClicks.toLocaleString()} clicks</div>
                    <div className="text-[11px] font-semibold text-emerald-600">
                      {pin.estimatedAttributedRevenueUsd == null ? '\u2014' : '$' + pin.estimatedAttributedRevenueUsd.toFixed(2)}{' '}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Top Campaigns */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 uppercase">
              <BarChart3 className="h-4 w-4 text-blue-600" />
              Campaign Performance Rollup
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">Rollup metrics</span>
          </div>

          <div className="space-y-2">
            {!topCampaigns || topCampaigns.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                No campaign data recorded yet.
              </div>
            ) : (
              topCampaigns.slice(0, 5).map((camp) => (
                <div
                  key={camp.campaignId}
                  className="flex items-center justify-between p-2 rounded-lg border border-slate-100 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 transition text-xs"
                >
                  <div className="min-w-0 max-w-[200px]">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {camp.name}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {camp.domain} &bull; {camp.publishedPinsCount} published pins
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      {camp.ga4Sessions?.toLocaleString() ?? '\u2014'} sessions
                    </div>
                    <div className="text-[11px] font-bold text-emerald-600">
                      {camp.estimatedAllocatedRevenueUsd == null ? '\u2014' : '$' + camp.estimatedAllocatedRevenueUsd.toFixed(2)}{' '}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
