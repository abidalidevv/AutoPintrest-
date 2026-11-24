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
} from 'lucide-react';
import { useExportPack, useSettings, useUpdateSettings, useTestStockProvider } from '@/hooks';

export default function SettingsPage() {
  const { data: serverSettings, isLoading: isLoadingSettings, refetch } = useSettings();
  const updateSettingsMutation = useUpdateSettings();
  const testStockMutation = useTestStockProvider();
  const exportPackMutation = useExportPack();

  const [dryRun, setDryRun] = useState(true);
  const [monthlyBudget, setMonthlyBudget] = useState('50.00');
  const [textProvider, setTextProvider] = useState('gemini');
  const [imageSource, setImageSource] = useState<'auto' | 'stock' | 'ai'>('auto');
  const [preferredStock, setPreferredStock] = useState<'auto' | 'pexels' | 'unsplash' | 'pixabay'>('auto');

  // API Key inputs (kept blank initially unless user enters a new one)
  const [pexelsKey, setPexelsKey] = useState('');
  const [unsplashKey, setUnsplashKey] = useState('');
  const [pixabayKey, setPixabayKey] = useState('');

  // Password visibility toggles
  const [showPexelsKey, setShowPexelsKey] = useState(false);
  const [showUnsplashKey, setShowUnsplashKey] = useState(false);
  const [showPixabayKey, setShowPixabayKey] = useState(false);

  // Live Test Tool State
  const [testProvider, setTestProvider] = useState<'pexels' | 'unsplash' | 'pixabay' | 'curated'>('pexels');
  const [testQuery, setTestQuery] = useState('living room');
  const [testResult, setTestResult] = useState<any | null>(null);

  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [feedbackType, setFeedbackType] = useState<'success' | 'error'>('success');

  // Sync server settings into local state on load
  useEffect(() => {
    if (serverSettings) {
      setDryRun(serverSettings.dryRun);
      setMonthlyBudget(serverSettings.monthlyBudget.toString());
      setTextProvider(serverSettings.defaultTextProvider || 'gemini');
      setImageSource(serverSettings.defaultImageSource || 'auto');
      setPreferredStock(serverSettings.preferredStockProvider || 'auto');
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
      };

      if (pexelsKey.trim()) payload.pexelsApiKey = pexelsKey.trim();
      if (unsplashKey.trim()) payload.unsplashAccessKey = unsplashKey.trim();
      if (pixabayKey.trim()) payload.pixabayApiKey = pixabayKey.trim();

      await updateSettingsMutation.mutateAsync(payload);
      setPexelsKey('');
      setUnsplashKey('');
      setPixabayKey('');
      showToast('All system & stock photo settings successfully saved.');
    } catch (err: any) {
      showToast(`Save failed: ${err?.message || 'Unknown error'}`, 'error');
    }
  };

  const handleRunTest = async () => {
    setTestResult(null);
    try {
      let customKey: string | undefined = undefined;
      if (testProvider === 'pexels' && pexelsKey.trim()) customKey = pexelsKey.trim();
      if (testProvider === 'unsplash' && unsplashKey.trim()) customKey = unsplashKey.trim();
      if (testProvider === 'pixabay' && pixabayKey.trim()) customKey = pixabayKey.trim();

      const res = await testStockMutation.mutateAsync({
        provider: testProvider,
        apiKey: customKey,
        query: testQuery.trim() || 'living room',
      });

      setTestResult(res);
      if (res.success) {
        showToast(`Successfully verified ${testProvider.toUpperCase()} portrait photo search!`);
      } else {
        showToast(res.error || 'Test failed. Verify API key and search parameters.', 'error');
      }
    } catch (err: any) {
      setTestResult({ success: false, error: err?.message || 'Network error' });
      showToast(err?.message || 'Test failed', 'error');
    }
  };

  const handleExport = async () => {
    try {
      const res = await exportPackMutation.mutateAsync();
      showToast(res.message || 'Export pack generated successfully.');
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

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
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
            Platform Settings &amp; API Integrations
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              System Active
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Configure free stock photo APIs (Pexels, Unsplash, Pixabay), AI providers, dry-run safety, and budgets.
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

      {/* CARD 1: 3 Popular 100% Free Stock Photo APIs */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-6">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Camera className="h-5 w-5 text-indigo-600" /> Free Stock Photo Backgrounds (Zero AI Cost)
            </h2>
            <p className="text-xs text-slate-500">
              Connect popular free stock photo APIs. When generating Pins, the system fetches authentic mobile-layout (2:3 portrait) photos matching your topic keywords, overlays your styled headline typography and branding with Sharp, and generates magazine-quality Pins with <strong>$0.00 compute cost</strong>.
            </p>
          </div>
          <span className="shrink-0 text-[11px] font-bold bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 px-2.5 py-1 rounded-full border border-indigo-200 dark:border-indigo-900">
            100% Free Tier
          </span>
        </div>

        {/* Source Mode Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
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
              Preferred Stock Provider
            </label>
            <select
              value={preferredStock}
              onChange={(e) => setPreferredStock(e.target.value as any)}
              className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value="auto">Auto Cascade (Pexels ➔ Unsplash ➔ Pixabay ➔ Curated)</option>
              <option value="pexels">Pexels (Recommended - High Limit, Portrait Native)</option>
              <option value="unsplash">Unsplash (Editorial Quality Photography)</option>
              <option value="pixabay">Pixabay (Ultra High Speed - 6,000 req/hr)</option>
            </select>
          </div>
        </div>

        {/* The 3 Popular APIs */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {/* PEXELS CARD */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                Pexels API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  serverSettings?.pexels?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {serverSettings?.pexels?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Limit: <strong>200 req / hour</strong> (20,000 / mo). Dedicated <code>orientation=portrait</code> filter for 2:3 Pinterest layout.
            </p>

            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                API Key {serverSettings?.pexels?.maskedKey && `(${serverSettings.pexels.maskedKey})`}
              </label>
              <div className="relative">
                <input
                  type={showPexelsKey ? 'text' : 'password'}
                  placeholder={serverSettings?.pexels?.configured ? 'Leave blank to keep current' : 'Paste Pexels API Key'}
                  value={pexelsKey}
                  onChange={(e) => setPexelsKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPexelsKey(!showPexelsKey)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showPexelsKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <a
              href="https://www.pexels.com/api/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline pt-1"
            >
              Get Free Pexels Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* UNSPLASH CARD */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                Unsplash API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  serverSettings?.unsplash?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {serverSettings?.unsplash?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Limit: <strong>50 to 5,000 req / hour</strong>. Industry-leading magazine photography with portrait orientation filter.
            </p>

            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                Access Key {serverSettings?.unsplash?.maskedKey && `(${serverSettings.unsplash.maskedKey})`}
              </label>
              <div className="relative">
                <input
                  type={showUnsplashKey ? 'text' : 'password'}
                  placeholder={serverSettings?.unsplash?.configured ? 'Leave blank to keep current' : 'Paste Unsplash Access Key'}
                  value={unsplashKey}
                  onChange={(e) => setUnsplashKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowUnsplashKey(!showUnsplashKey)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showUnsplashKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <a
              href="https://unsplash.com/developers"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline pt-1"
            >
              Get Free Unsplash Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          {/* PIXABAY CARD */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500"></span>
                Pixabay API
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                  serverSettings?.pixabay?.configured
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                }`}
              >
                {serverSettings?.pixabay?.configured ? 'Configured' : 'Not Configured'}
              </span>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Limit: <strong>100 req / minute (~6,000 / hr)</strong>. Massive free photo pool with vertical orientation filtering.
            </p>

            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block">
                API Key {serverSettings?.pixabay?.maskedKey && `(${serverSettings.pixabay.maskedKey})`}
              </label>
              <div className="relative">
                <input
                  type={showPixabayKey ? 'text' : 'password'}
                  placeholder={serverSettings?.pixabay?.configured ? 'Leave blank to keep current' : 'Paste Pixabay API Key'}
                  value={pixabayKey}
                  onChange={(e) => setPixabayKey(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2 pr-8 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPixabayKey(!showPixabayKey)}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  {showPixabayKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <a
              href="https://pixabay.com/api/docs/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline pt-1"
            >
              Get Free Pixabay Key <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Interactive Stock Search Test Box */}
        <div className="rounded-xl border border-indigo-100 dark:border-indigo-950/60 bg-indigo-50/30 dark:bg-indigo-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-bold text-xs text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Live Stock Search &amp; Portrait Layout Verifier
            </span>
            <span className="text-[11px] text-indigo-600 dark:text-indigo-300">
              Test your keys or curated offline fallback immediately
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 block mb-1">
                Target Provider
              </label>
              <select
                value={testProvider}
                onChange={(e) => setTestProvider(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-900 dark:text-white outline-none"
              >
                <option value="pexels">Pexels API</option>
                <option value="unsplash">Unsplash API</option>
                <option value="pixabay">Pixabay API</option>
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
                      Dimensions: {testResult.photo.width} × {testResult.photo.height} (Mobile/Vertical Ready)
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

      {/* CARD 2: Publishing Safety & Dry-Run Mode */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-blue-600" /> Publishing Safety &amp; Dry-Run Mode
        </h2>
        <p className="text-xs text-slate-500">
          When Pinterest Standard Access is pending, Dry-Run mode lets the pipeline run, approves Pins, and marks them DRY_RUN_READY without calling live Pinterest endpoints.
        </p>

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
              Global Dry-Run Mode
            </strong>
            <span className="text-[11px] text-slate-500">
              Pins reach SCHEDULED status but bypass external publishing dispatch.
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

      {/* CARD 3: AI Provider & Budget Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <DollarSign className="h-5 w-5 text-emerald-600" /> AI Provider &amp; Cost Control
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Default Text &amp; Concept AI Provider
            </label>
            <select
              value={textProvider}
              onChange={(e) => setTextProvider(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value="gemini">Google Gemini (Recommended - 1.5 Flash)</option>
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
        </div>

        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-xs">
          Current Compute Budget: <strong>${monthlyBudget} USD</strong> limit configured with automated circuit breaker threshold.
        </div>
      </div>

      {/* CARD 4: Standard Access Application Checklist Helper */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-purple-600" /> Pinterest Standard Access Helper
        </h2>
        <p className="text-xs text-slate-500">
          Prepare your application to pass the official Pinterest Developer App review.
        </p>

        <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-[10px]">
              ✓
            </span>
            <span>Public app website and terms template configured</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-[10px]">
              ✓
            </span>
            <span>Privacy policy template with OAuth data disclosure ready</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-[10px]">
              ✓
            </span>
            <span>AES-256-GCM encrypted database token storage active</span>
          </div>
        </div>
      </div>
    </div>
  );
}
