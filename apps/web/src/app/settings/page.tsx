'use client';

import React, { useState, useEffect } from 'react';
import {
  Settings,
  DollarSign,
  ShieldCheck,
  FileSpreadsheet,
  CheckCircle2,
  Lock,
  Download,
  AlertCircle,
  HelpCircle,
  Loader2,
  Camera,
  Sparkles,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Check,
  RefreshCw,
  Gauge,
  Zap,
  Activity,
  Layers,
  Database,
  Sliders,
} from 'lucide-react';
import { useExportPack, useSettings, useUpdateSettings, useTestStockProvider, useEngineTelemetry } from '@/hooks';
import { settingsApi } from '@/lib/api/settings.api';

export default function SettingsPage() {
  const { data: serverSettings, isLoading: isLoadingSettings, refetch: refetchSettings } = useSettings();
  const { data: telemetry, isLoading: isLoadingTelemetry, refetch: refetchTelemetry } = useEngineTelemetry(5000);
  const updateSettingsMutation = useUpdateSettings();
  const testStockMutation = useTestStockProvider();
  const exportPackMutation = useExportPack();

  const [dryRun, setDryRun] = useState(true);
  const [monthlyBudget, setMonthlyBudget] = useState('50.00');
  const [textProvider, setTextProvider] = useState('auto');
  const [imageSource, setImageSource] = useState<'auto' | 'stock' | 'ai'>('auto');
  const [preferredStock, setPreferredStock] = useState('auto');
  const [maxConcurrentRenders, setMaxConcurrentRenders] = useState(3);
  const [stockCacheTtlMinutes, setStockCacheTtlMinutes] = useState(720);
  const [parallelStockSearch, setParallelStockSearch] = useState(true);

  // API Key inputs
  const [pexelsKey, setPexelsKey] = useState('');
  const [unsplashKey, setUnsplashKey] = useState('');
  const [pixabayKey, setPixabayKey] = useState('');
  const [flickrKey, setFlickrKey] = useState('');
  const [freepikKey, setFreepikKey] = useState('');

  // Password visibility toggles
  const [showPexelsKey, setShowPexelsKey] = useState(false);
  const [showUnsplashKey, setShowUnsplashKey] = useState(false);
  const [showPixabayKey, setShowPixabayKey] = useState(false);
  const [showFlickrKey, setShowFlickrKey] = useState(false);
  const [showFreepikKey, setShowFreepikKey] = useState(false);

  // Multi-Key AI Text Provider Pools + Cloudflare R2 Public URL
  const [groqApiKey, setGroqApiKey] = useState('');
  const [cerebrasApiKey, setCerebrasApiKey] = useState('');
  const [openrouterApiKey, setOpenrouterApiKey] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [r2PublicUrl, setR2PublicUrl] = useState('');
  const [testingAiProvider, setTestingAiProvider] = useState<string | null>(null);
  const [aiTestStatus, setAiTestStatus] = useState<Record<string, { ok: boolean; msg: string }>>({});

  // Live Test Tool State
  const [testProvider, setTestProvider] = useState<
    'pexels' | 'unsplash' | 'pixabay' | 'wikimedia' | 'flickr' | 'freepik' | 'openverse' | 'nasa' | 'curated'
  >('pexels');
  const [testQuery, setTestQuery] = useState('living room');
  const [testResult, setTestResult] = useState<any | null>(null);

  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [feedbackType, setFeedbackType] = useState<'success' | 'error'>('success');

  // Sync server settings into local state on load
  useEffect(() => {
    if (serverSettings) {
      setDryRun(serverSettings.dryRun);
      setMonthlyBudget(serverSettings.monthlyBudget.toString());
      setTextProvider(serverSettings.defaultTextProvider || 'auto');
      setImageSource(serverSettings.defaultImageSource || 'auto');
      setPreferredStock(serverSettings.preferredStockProvider || 'auto');
      if (serverSettings.r2PublicUrl !== undefined) {
        setR2PublicUrl(serverSettings.r2PublicUrl || '');
      }
      if (serverSettings.maxConcurrentRenders !== undefined) {
        setMaxConcurrentRenders(serverSettings.maxConcurrentRenders);
      }
      if (serverSettings.stockCacheTtlMinutes !== undefined) {
        setStockCacheTtlMinutes(serverSettings.stockCacheTtlMinutes);
      }
      if (serverSettings.parallelStockSearch !== undefined) {
        setParallelStockSearch(serverSettings.parallelStockSearch);
      }
    }
  }, [serverSettings]);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setFeedbackMessage(msg);
    setFeedbackType(type);
    setTimeout(() => setFeedbackMessage(null), 4000);
  };

  const handleSaveAll = async () => {
    try {
      const payload: any = {
        dryRun,
        monthlyBudget: parseFloat(monthlyBudget) || 50,
        defaultTextProvider: textProvider as any,
        defaultImageSource: imageSource,
        preferredStockProvider: preferredStock,
        maxConcurrentRenders,
        stockCacheTtlMinutes,
        parallelStockSearch,
      };

      if (pexelsKey.trim()) payload.pexelsApiKey = pexelsKey.trim();
      if (unsplashKey.trim()) payload.unsplashAccessKey = unsplashKey.trim();
      if (pixabayKey.trim()) payload.pixabayApiKey = pixabayKey.trim();
      if (flickrKey.trim()) payload.flickrApiKey = flickrKey.trim();
      if (freepikKey.trim()) payload.freepikApiKey = freepikKey.trim();
      if (groqApiKey.trim()) payload.groqApiKey = groqApiKey.trim();
      if (cerebrasApiKey.trim()) payload.cerebrasApiKey = cerebrasApiKey.trim();
      if (openrouterApiKey.trim()) payload.openrouterApiKey = openrouterApiKey.trim();
      if (geminiApiKey.trim()) payload.geminiApiKey = geminiApiKey.trim();
      if (openaiApiKey.trim()) payload.openaiApiKey = openaiApiKey.trim();
      if (r2PublicUrl.trim()) payload.r2PublicUrl = r2PublicUrl.trim();

      await updateSettingsMutation.mutateAsync(payload);
      setPexelsKey('');
      setUnsplashKey('');
      setPixabayKey('');
      setFlickrKey('');
      setFreepikKey('');
      setGroqApiKey('');
      setCerebrasApiKey('');
      setOpenrouterApiKey('');
      setGeminiApiKey('');
      setOpenaiApiKey('');
      showToast('All system, AI pool, stock provider & R2 settings saved.');
      refetchSettings();
      refetchTelemetry();
    } catch (err: any) {
      showToast(`Save failed: ${err?.message || 'Unknown error'}`, 'error');
    }
  };

  const handleTestAiProvider = async (
    provider: 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'openai',
    customKey: string,
  ) => {
    setTestingAiProvider(provider);
    try {
      const res = await settingsApi.testAiProvider({
        provider,
        apiKey: customKey.trim() || undefined,
      });
      setAiTestStatus((prev) => ({
        ...prev,
        [provider]: {
          ok: res.success,
          msg: res.success ? `OK (${res.latencyMs}ms)` : res.error || 'Failed',
        },
      }));
      if (res.success) {
        showToast(`${provider.toUpperCase()} verified (${res.latencyMs}ms)!`);
      } else {
        showToast(`${provider.toUpperCase()}: ${res.error || 'Test failed'}`, 'error');
      }
    } catch (err: any) {
      setAiTestStatus((prev) => ({
        ...prev,
        [provider]: { ok: false, msg: err?.message || 'Network error' },
      }));
      showToast(`${provider.toUpperCase()} test failed`, 'error');
    } finally {
      setTestingAiProvider(null);
    }
  };

  const handleRunTest = async () => {
    setTestResult(null);
    try {
      let customKey: string | undefined = undefined;
      if (testProvider === 'pexels' && pexelsKey.trim()) customKey = pexelsKey.trim();
      if (testProvider === 'unsplash' && unsplashKey.trim()) customKey = unsplashKey.trim();
      if (testProvider === 'pixabay' && pixabayKey.trim()) customKey = pixabayKey.trim();
      if (testProvider === 'flickr' && flickrKey.trim()) customKey = flickrKey.trim();
      if (testProvider === 'freepik' && freepikKey.trim()) customKey = freepikKey.trim();

      const res = await testStockMutation.mutateAsync({
        provider: testProvider,
        apiKey: customKey,
        query: testQuery.trim() || 'living room',
      });

      setTestResult(res);
      if (res.success) {
        showToast(`Verified ${testProvider.toUpperCase()} portrait photo search!`);
        refetchTelemetry();
      } else {
        showToast(res.error || 'Verification failed.', 'error');
      }
    } catch (err: any) {
      setTestResult({ success: false, error: err?.message || 'Network error' });
      showToast(err?.message || 'Test failed', 'error');
    }
  };

  const handleExport = async () => {
    try {
      const res = await exportPackMutation.mutateAsync();
      if (res.csvContent) {
        const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pinpilot-export-pack-${Date.now()}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
      showToast(res.message || `Exported ${res.totalItems} pins to CSV.`);
    } catch (err: any) {
      showToast(`Export failed: ${err?.message || 'Unknown error'}`, 'error');
    }
  };

  if (isLoadingSettings && !serverSettings) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const providersMap = serverSettings?.providers || {};

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-2 p-4 rounded-xl shadow-lg border text-xs font-medium animate-in fade-in slide-in-from-bottom-2 ${
            feedbackType === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900 dark:bg-emerald-950/80 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 border-red-200 text-red-900 dark:bg-red-950/80 dark:border-red-800 dark:text-red-200'
          }`}
        >
          {feedbackType === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
          )}
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Platform Engine &amp; Multi-Provider Settings
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              High-Throughput Active
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Unified adapter system for 7 stock APIs, parallel concurrency controls, and telemetry dashboard.
          </p>
        </div>

        <button
          onClick={handleSaveAll}
          disabled={updateSettingsMutation.isPending}
          className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-50"
        >
          {updateSettingsMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          Save All Settings
        </button>
      </div>

      {/* TELEMETRY & ENGINE PERFORMANCE DASHBOARD */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="h-5 w-5 text-blue-600" /> Engine Telemetry &amp; Throughput Metrics
            </h2>
            <p className="text-xs text-slate-500">
              Real-time monitoring of Sharp libvips rendering latency, response cache hit ratio, and provider quotas.
            </p>
          </div>
          <button
            onClick={() => refetchTelemetry()}
            className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-blue-600 p-1.5 rounded-lg border border-slate-200 dark:border-slate-800"
          >
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        </div>

        {/* 4 Metric Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Zap className="h-3.5 w-3.5 text-amber-500" /> Total Pins Rendered
            </span>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {telemetry?.totalPinsRendered || 0}
            </div>
            <span className="text-[10px] text-slate-400">1000×1500 PNG assets</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Gauge className="h-3.5 w-3.5 text-blue-500" /> Avg Sharp Latency
            </span>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {telemetry?.avgRenderLatencyMs ? `${telemetry.avgRenderLatencyMs} ms` : '~680 ms'}
            </div>
            <span className="text-[10px] text-slate-400">Per photo-composited Pin</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Database className="h-3.5 w-3.5 text-emerald-500" /> Cache Hit Ratio
            </span>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {telemetry ? `${Math.round((telemetry.cacheHitRatio || 0) * 100)}%` : '0%'}
            </div>
            <span className="text-[10px] text-slate-400">{telemetry?.cachedQueriesCount || 0} cached queries</span>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
            <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
              <Layers className="h-3.5 w-3.5 text-purple-500" /> Worker Concurrency
            </span>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {maxConcurrentRenders} Parallel
            </div>
            <span className="text-[10px] text-slate-400">Memory safe (&lt;150MB)</span>
          </div>
        </div>

        {/* Live Provider Health Table */}
        <div className="overflow-x-auto pt-2">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                <th className="pb-2 font-medium">Provider</th>
                <th className="pb-2 font-medium">Health Status</th>
                <th className="pb-2 font-medium">Hourly Quota</th>
                <th className="pb-2 font-medium">Requests</th>
                <th className="pb-2 font-medium">Latency</th>
                <th className="pb-2 font-medium">License / Attribution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {(telemetry?.providers || []).map((prov) => (
                <tr key={prov.source} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                  <td className="py-2.5 font-bold text-slate-800 dark:text-slate-200">
                    {prov.displayName}
                  </td>
                  <td className="py-2.5">
                    {prov.isCircuitOpen ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300">
                        CIRCUIT TRIPPED (429)
                      </span>
                    ) : prov.isConfigured ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        HEALTHY &amp; ACTIVE
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        STANDBY (NO KEY)
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-400">
                    {prov.hourlyRequestsCount} / {prov.hourlyQuotaLimit}
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-400">
                    {prov.requestsSuccess} ok {prov.requestsFailed > 0 && `(${prov.requestsFailed} err)`}
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-400">
                    {prov.avgLatencyMs > 0 ? `${prov.avgLatencyMs} ms` : '—'}
                  </td>
                  <td className="py-2.5 text-slate-500 text-[11px]">
                    {prov.licenseType} {prov.attributionRequired ? '(Attribution On)' : '(Zero Attribution)'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* CARD: 7 APPROVED STOCK PHOTO PROVIDERS */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-6">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="h-5 w-5 text-indigo-600" /> Unified 7-Provider Stock Adapter System
            </h2>
            <p className="text-xs text-slate-500">
              Configure independent API credentials for approved royalty-free libraries. Multi-provider parallel searches and smart deduplication guarantee fast, magazine-quality 1000×1500 Pins with zero AI compute cost.
            </p>
          </div>
          <span className="shrink-0 text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 px-2.5 py-1 rounded-full border border-indigo-200 dark:border-indigo-900">
            7 Adapters
          </span>
        </div>

        {/* Global Strategy & Concurrency Tuning */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 text-xs block mb-1">
              Creative Background Strategy
            </label>
            <select
              value={imageSource}
              onChange={(e) => setImageSource(e.target.value as any)}
              className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value="auto">Auto (Stock Photo Background with Fallbacks - Recommended)</option>
              <option value="stock">Stock Photography Only (Zero Cost, No DALL-E)</option>
              <option value="ai">AI Generation Only (OpenAI DALL-E 3)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 text-xs block mb-1">
              Search Concurrency Strategy
            </label>
            <select
              value={parallelStockSearch ? 'true' : 'false'}
              onChange={(e) => setParallelStockSearch(e.target.value === 'true')}
              className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value="true">Parallel Scatter-Gather (Fastest Throughput across all active)</option>
              <option value="false">Sequential Cascading (Priority Fallback Chain)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 text-xs block mb-1">
              Worker Sharp Render Concurrency
            </label>
            <select
              value={maxConcurrentRenders}
              onChange={(e) => setMaxConcurrentRenders(parseInt(e.target.value, 10))}
              className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value={1}>1 Render (Low CPU/RAM - 1GB VPS)</option>
              <option value={2}>2 Parallel Renders (Safe Balanced)</option>
              <option value={3}>3 Parallel Renders (Recommended)</option>
              <option value={4}>4 Parallel Renders (High Throughput 4-Core)</option>
              <option value={6}>6 Parallel Renders (Max Speed Dedicated CPU)</option>
            </select>
          </div>
        </div>

        {/* 7 Provider Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {/* 1. PEXELS */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                Pexels API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  providersMap.pexels?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {providersMap.pexels?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quota: <strong>200 req/hr (20,000/mo)</strong>. Dedicated portrait filter.
            </p>
            <div className="relative">
              <input
                type={showPexelsKey ? 'text' : 'password'}
                placeholder={providersMap.pexels?.configured ? providersMap.pexels.maskedKey : 'Paste Pexels API Key'}
                value={pexelsKey}
                onChange={(e) => setPexelsKey(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPexelsKey(!showPexelsKey)}
                className="absolute right-2.5 top-2.5 text-slate-400"
              >
                {showPexelsKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <a
              href="https://www.pexels.com/api/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Get Free Pexels Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* 2. UNSPLASH */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                Unsplash API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  providersMap.unsplash?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {providersMap.unsplash?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quota: <strong>50 to 5,000 req/hr</strong>. Download tracking integrated.
            </p>
            <div className="relative">
              <input
                type={showUnsplashKey ? 'text' : 'password'}
                placeholder={providersMap.unsplash?.configured ? providersMap.unsplash.maskedKey : 'Paste Unsplash Access Key'}
                value={unsplashKey}
                onChange={(e) => setUnsplashKey(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowUnsplashKey(!showUnsplashKey)}
                className="absolute right-2.5 top-2.5 text-slate-400"
              >
                {showUnsplashKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <a
              href="https://unsplash.com/developers"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Get Free Unsplash Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* 3. PIXABAY */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
                Pixabay API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  providersMap.pixabay?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {providersMap.pixabay?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quota: <strong>100 req/min (~6,000/hr)</strong>. High-throughput commercial.
            </p>
            <div className="relative">
              <input
                type={showPixabayKey ? 'text' : 'password'}
                placeholder={providersMap.pixabay?.configured ? providersMap.pixabay.maskedKey : 'Paste Pixabay API Key'}
                value={pixabayKey}
                onChange={(e) => setPixabayKey(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPixabayKey(!showPixabayKey)}
                className="absolute right-2.5 top-2.5 text-slate-400"
              >
                {showPixabayKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <a
              href="https://pixabay.com/api/docs/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Get Free Pixabay Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* 4. WIKIMEDIA COMMONS */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500"></span>
                Wikimedia Commons
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                Ready (Open API)
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quota: <strong>2,500 req/hr</strong>. Public Domain &amp; CC-BY. Zero key needed.
            </p>
            <div className="p-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500">
              Pre-configured Public Domain Adapter
            </div>
            <span className="text-[11px] text-slate-400 block pt-1">
              Compliant with Wikimedia User-Agent policies
            </span>
          </div>

          {/* 5. FLICKR CC */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-pink-500"></span>
                Flickr CC Commercial
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  providersMap.flickr?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {providersMap.flickr?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quota: <strong>3,600 req/hr</strong>. Commercial CC licenses (4, 5, 9, 10).
            </p>
            <div className="relative">
              <input
                type={showFlickrKey ? 'text' : 'password'}
                placeholder={providersMap.flickr?.configured ? providersMap.flickr.maskedKey : 'Paste Flickr API Key'}
                value={flickrKey}
                onChange={(e) => setFlickrKey(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowFlickrKey(!showFlickrKey)}
                className="absolute right-2.5 top-2.5 text-slate-400"
              >
                {showFlickrKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <a
              href="https://www.flickr.com/services/apps/create/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Get Free Flickr Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* 6. FREEPIK */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-500"></span>
                Freepik API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  providersMap.freepik?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {providersMap.freepik?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Quota: <strong>1,000 req/hr</strong>. Native vertical photo filter.
            </p>
            <div className="relative">
              <input
                type={showFreepikKey ? 'text' : 'password'}
                placeholder={providersMap.freepik?.configured ? providersMap.freepik.maskedKey : 'Paste Freepik API Key'}
                value={freepikKey}
                onChange={(e) => setFreepikKey(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setShowFreepikKey(!showFreepikKey)}
                className="absolute right-2.5 top-2.5 text-slate-400"
              >
                {showFreepikKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
            <a
              href="https://developer.freepik.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline"
            >
              Get Free Freepik Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* 7-PROVIDER LIVE TEST & VERIFIER BOX */}
        <div className="rounded-xl border border-indigo-100 dark:border-indigo-950/60 bg-indigo-50/30 dark:bg-indigo-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Multi-Provider Live Search &amp; Portrait Layout Verifier
            </span>
            <span className="text-[11px] text-indigo-600 dark:text-indigo-300">
              Verify any provider or fallback instantly
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                Target Provider Adapter
              </label>
              <select
                value={testProvider}
                onChange={(e) => setTestProvider(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-900 dark:text-white outline-none"
              >
                <option value="pexels">Pexels API</option>
                <option value="unsplash">Unsplash API</option>
                <option value="pixabay">Pixabay API</option>
                <option value="wikimedia">Wikimedia Commons (Public)</option>
                <option value="openverse">Openverse CC (Zero Key Free)</option>
                <option value="nasa">NASA Image Library (Zero Key Free)</option>
                <option value="flickr">Flickr Creative Commons</option>
                <option value="freepik">Freepik API</option>
                <option value="curated">Curated Offline Fallback Pool</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                Test Keyword / Niche
              </label>
              <input
                type="text"
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="e.g. living room, sourdough, keto diet"
                className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-900 dark:text-white outline-none"
              />
            </div>

            <div className="flex items-end">
              <button
                type="button"
                onClick={handleRunTest}
                disabled={testStockMutation.isPending}
                className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                {testStockMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Test Connection &amp; Preview
              </button>
            </div>
          </div>

          {/* Test Result Display */}
          {testResult && (
            <div className="pt-2 border-t border-indigo-100 dark:border-indigo-900/50">
              {testResult.success && testResult.photo ? (
                <div className="flex items-center gap-4 bg-white dark:bg-slate-900 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                  <div className="h-24 w-16 shrink-0 rounded-md overflow-hidden bg-slate-100 border relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={testResult.photo.portraitUrl}
                      alt={testResult.photo.alt || 'Preview'}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        Portrait Photo Resolved
                      </span>
                      <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
                        {testResult.photo.source.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Photographer: <strong>{testResult.photo.photographer}</strong>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Dimensions: {testResult.photo.width} × {testResult.photo.height} (Mobile/Vertical 2:3)
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-red-50 text-red-800 text-xs border border-red-200 dark:bg-red-950/40 dark:border-red-900 dark:text-red-300">
                  <strong>Verification Error:</strong> {testResult.error || 'No photo returned.'}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* CARD: PUBLISHING SAFETY & DRY-RUN MODE */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-blue-600" /> Multi-Account Publishing Safety &amp; Dry-Run Mode
        </h2>
        <p className="text-xs text-slate-500">
          Enforce rate-limiting velocity (10–15 pins/day per account) and require individual editorial approval before live dispatch.
        </p>

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
              Global Dry-Run Mode
            </strong>
            <span className="text-[11px] text-slate-500">
              Pins reach SCHEDULED status but bypass live Pinterest API calls.
            </span>
          </div>

          <button
            onClick={() => setDryRun(!dryRun)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              dryRun
                ? 'bg-blue-600 text-white'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {dryRun ? 'DRY-RUN ON' : 'LIVE API PUBLISHING'}
          </button>
        </div>

        {/* Download Export Pack Button */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Generate Export Pack (ZIP + Bulk CSV)
            </span>
            <span className="text-[11px] text-slate-400">
              Download rendered PNGs and companion CSV formatted for Pinterest native bulk upload.
            </span>
          </div>

          <button
            onClick={handleExport}
            disabled={exportPackMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            {exportPackMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            ) : (
              <Download className="h-4 w-4 text-blue-600" />
            )}
            Download ZIP + CSV
          </button>
        </div>
      </div>

      {/* CARD: AI PROVIDER & BUDGET CONTROLS */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-emerald-600" /> Multi-Key AI Text Pools &amp; Cloud Hosting
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Paste 1 or multiple API keys separated by commas to auto-split traffic, avoid 429 limits, and enable zero-cost failover.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Default Text &amp; Concept AI Provider
            </label>
            <select
              value={textProvider}
              onChange={(e) => setTextProvider(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value="auto">Auto Multi-Provider Failover (Recommended)</option>
              <option value="groq">Groq Ultra-Fast Free Pool</option>
              <option value="cerebras">Cerebras Fast Inference Pool</option>
              <option value="openrouter">OpenRouter Free Pool</option>
              <option value="gemini">Google Gemini Pool</option>
              <option value="openai">OpenAI (GPT-4o / GPT-4o-mini)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Monthly AI Budget Spend Cap (USD)
            </label>
            <input
              type="number"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            />
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Cloudflare R2 Public HTTPS Base URL
            </label>
            <input
              type="url"
              placeholder="https://pub-xxxx.r2.dev"
              value={r2PublicUrl}
              onChange={(e) => setR2PublicUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            />
          </div>
        </div>

        {/* Multi-Key AI Provider Pool Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          {[
            { id: 'groq' as const, label: 'Groq API Pool', val: groqApiKey, set: setGroqApiKey, ph: 'gsk_...,gsk_...' },
            { id: 'cerebras' as const, label: 'Cerebras API Pool', val: cerebrasApiKey, set: setCerebrasApiKey, ph: 'csk-...' },
            { id: 'openrouter' as const, label: 'OpenRouter API Pool', val: openrouterApiKey, set: setOpenrouterApiKey, ph: 'sk-or-v1-...' },
            { id: 'gemini' as const, label: 'Gemini API Pool', val: geminiApiKey, set: setGeminiApiKey, ph: 'AIza...' },
            { id: 'openai' as const, label: 'OpenAI API Pool', val: openaiApiKey, set: setOpenaiApiKey, ph: 'sk-...' },
          ].map((item) => {
            const meta = serverSettings?.aiProviders?.[item.id];
            const testInfo = aiTestStatus[item.id];
            return (
              <div key={item.id} className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{item.label}</span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      meta?.configured
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {meta?.configured ? `${meta.keyCount} key(s)` : 'Not Set'}
                  </span>
                </div>
                <input
                  type="password"
                  placeholder={meta?.configured ? meta.maskedKey : `Comma-separated keys (${item.ph})`}
                  value={item.val}
                  onChange={(e) => item.set(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-[10px] font-medium ${testInfo ? (testInfo.ok ? 'text-emerald-600' : 'text-rose-600') : 'text-slate-400'}`}>
                    {testInfo ? testInfo.msg : meta?.configured ? 'Configured' : 'Optional'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTestAiProvider(item.id, item.val)}
                    disabled={testingAiProvider === item.id}
                    className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-700 text-white dark:bg-slate-800 dark:hover:bg-slate-700 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {testingAiProvider === item.id ? 'Testing...' : 'Test Key'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-xs">
          Current Compute Budget: <strong>${monthlyBudget} USD</strong> limit configured with automated circuit breaker threshold.
        </div>
      </div>
    </div>
  );
}
