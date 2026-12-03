'use client';

import React, { useState } from 'react';
import {
  Globe,
  Plus,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Clock,
  Trash2,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  useWebsites,
  useCreateWebsite,
  useDeleteWebsite,
  useSyncWebsite,
  useImportUrl,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';

export default function WebsitesPage() {
  const { data: websitesRes, isLoading, error, refetch } = useWebsites();
  const createWebsiteMutation = useCreateWebsite();
  const deleteWebsiteMutation = useDeleteWebsite();
  const syncWebsiteMutation = useSyncWebsite();
  const importUrlMutation = useImportUrl();

  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportUrlModal, setShowImportUrlModal] = useState(false);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);

  // Form states for Add Website
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [sitemapUrl, setSitemapUrl] = useState('');
  const [scrapeFrequencyMinutes, setScrapeFrequencyMinutes] = useState(60);
  const [trackingPrefix, setTrackingPrefix] = useState('pin');
  const [formError, setFormError] = useState<string | null>(null);

  // Form states for Import URL
  const [importUrl, setImportUrl] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [feedbackVariant, setFeedbackVariant] = useState<'info' | 'warning'>('info');

  const websites = websitesRes?.data ?? [];

  const handleCreateWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    try {
      await createWebsiteMutation.mutateAsync({
        name,
        baseUrl,
        feedUrl: feedUrl || undefined,
        sitemapUrl: sitemapUrl || undefined,
        scrapeFrequencyMinutes: Number(scrapeFrequencyMinutes),
        trackingPrefix: trackingPrefix || undefined,
        isActive: true,
      });

      setShowAddModal(false);
      setName('');
      setBaseUrl('');
      setFeedUrl('');
      setSitemapUrl('');
      setFeedbackMessage('Website registered successfully in PostgreSQL database.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to register website.');
    }
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl || !selectedSiteId) return;
    setImportError(null);

    try {
      const res = await importUrlMutation.mutateAsync({
        id: selectedSiteId,
        url: importUrl,
      });

      setShowImportUrlModal(false);
      setImportUrl('');
      setFeedbackMessage(res.message || 'Article URL queued for extraction.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      setImportError(err?.message || 'Failed to import article URL.');
    }
  };

  const handleSync = async (id: string) => {
    try {
      const res = await syncWebsiteMutation.mutateAsync(id);
      setFeedbackVariant(res.success ? 'info' : 'warning');
      setFeedbackMessage(res.message || 'Feed discovery initiated.');
      setTimeout(() => setFeedbackMessage(null), 5000);
    } catch (err: any) {
      setFeedbackVariant('warning');
      setFeedbackMessage(`Sync failed: ${err?.message || 'Network error'}`);
      setTimeout(() => setFeedbackMessage(null), 5000);
    }
  };

  const handleDelete = async (id: string, siteName: string) => {
    if (!confirm(`Are you sure you want to delete website '${siteName}'?`)) return;
    try {
      await deleteWebsiteMutation.mutateAsync(id);
      setFeedbackMessage(`Website '${siteName}' removed.`);
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Failed to delete website: ${err?.message || 'Unknown error'}`);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching connected websites from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load websites.'}
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div
          className={`flex items-center gap-2 p-3 rounded-xl border text-xs ${
            feedbackVariant === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-300'
              : 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300'
          }`}
        >
          {feedbackVariant === 'warning' ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
          )}
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Header and Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Website Manager
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {websites.length} Connected
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Manage your digital properties, feed discovery frequencies, and content extraction protocols.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {websites.length > 0 && (
            <button
              onClick={() => {
                setSelectedSiteId(websites[0].id);
                setShowImportUrlModal(true);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition shadow-sm cursor-pointer"
            >
              <ExternalLink className="h-4 w-4" />
              Import URL
            </button>
          )}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm shadow-blue-500/20 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Website
          </button>
        </div>
      </div>

      {/* Website Cards Grid or Empty State */}
      {websites.length === 0 ? (
        <EmptyState
          title="No Websites Configured"
          description="Register your first WordPress site, RSS/Atom feed, or Sitemap to begin automated content discovery."
          actionLabel="Add Your First Website"
          onAction={() => setShowAddModal(true)}
          icon={Globe}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {websites.map((site) => (
            <div
              key={site.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 dark:text-white">{site.name}</h3>
                    <a
                      href={site.baseUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-blue-600 hover:underline flex items-center gap-1 mt-0.5"
                    >
                      {site.domain}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                      site.isActive
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                    }`}
                  >
                    {site.isActive ? 'Active' : 'Paused'}
                  </span>
                </div>

                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-500">
                  <div className="flex justify-between">
                    <span>Articles Ingested:</span>
                    <strong className="text-slate-800 dark:text-slate-200">
                      {site._count?.articles ?? 0}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Campaigns:</span>
                    <strong className="text-slate-800 dark:text-slate-200">
                      {site._count?.campaigns ?? 0}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Sync Interval:</span>
                    <strong className="text-slate-800 dark:text-slate-200">
                      Every {site.scrapeFrequencyMinutes}m
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tracking Prefix:</span>
                    <strong className="text-slate-800 dark:text-slate-200">
                      {site.trackingPrefix || 'pin'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <button
                  onClick={() => handleDelete(site.id, site.name)}
                  disabled={deleteWebsiteMutation.isPending}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                  title="Delete Website"
                >
                  <Trash2 className="h-4 w-4" />
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setSelectedSiteId(site.id);
                      setShowImportUrlModal(true);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    Import URL
                  </button>
                  <button
                    onClick={() => handleSync(site.id)}
                    disabled={syncWebsiteMutation.isPending}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncWebsiteMutation.isPending ? 'animate-spin' : ''}`} />
                    Sync Feed
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Import Single URL Modal */}
      {showImportUrlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Import Individual Article URL</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Extract title, body, headings, and imagery. Protected by SSRF validation guard.
            </p>

            {importError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-400">
                {importError}
              </div>
            )}

            <form onSubmit={handleImportUrl} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Website
                </label>
                <select
                  value={selectedSiteId || ''}
                  onChange={(e) => setSelectedSiteId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                >
                  {websites.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.domain})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Article Canonical URL
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://example.com/blog/article-slug"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                />
              </div>

              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-xs flex items-center gap-2 dark:bg-blue-950/40 dark:text-blue-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>SSRF Guard will pre-resolve DNS and block private / cloud metadata IPs.</span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowImportUrlModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={importUrlMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {importUrlMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Import Article
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Website Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Register Website Property</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Configure WordPress REST, RSS/Atom feed, or Sitemap for automated content ingestion.
            </p>

            {formError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateWebsite} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Website Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Artisan Living"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Canonical Base URL</label>
                <input
                  type="url"
                  required
                  placeholder="https://artisanliving.example.com"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">RSS/Atom Feed URL (Optional)</label>
                  <input
                    type="url"
                    placeholder="https://artisanliving.example.com/feed"
                    value={feedUrl}
                    onChange={(e) => setFeedUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">XML Sitemap URL (Optional)</label>
                  <input
                    type="url"
                    placeholder="https://artisanliving.example.com/sitemap.xml"
                    value={sitemapUrl}
                    onChange={(e) => setSitemapUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Sync Frequency (Minutes)</label>
                  <input
                    type="number"
                    min={15}
                    value={scrapeFrequencyMinutes}
                    onChange={(e) => setScrapeFrequencyMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">UTM Tracking Prefix</label>
                  <input
                    type="text"
                    value={trackingPrefix}
                    onChange={(e) => setTrackingPrefix(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createWebsiteMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {createWebsiteMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Website
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
