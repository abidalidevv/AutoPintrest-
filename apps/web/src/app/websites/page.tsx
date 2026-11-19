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
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { DEMO_WEBSITES, WebsiteDto } from '@pinpilot/shared';

export default function WebsitesPage() {
  const [websites, setWebsites] = useState<WebsiteDto[]>(DEMO_WEBSITES);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportUrlModal, setShowImportUrlModal] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const handleSync = (id: string) => {
    setSyncingId(id);
    setTimeout(() => {
      setSyncingId(null);
      alert('Feed synchronization completed: 2 new articles discovered, 0 updated.');
    }, 1200);
  };

  const handleImportUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl) return;
    alert(`URL [${importUrl}] submitted to SSRF Guard and queued for extraction.`);
    setImportUrl('');
    setShowImportUrlModal(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header and Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Website Manager
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Manage your digital properties, feed discovery frequencies, and content extraction protocols.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowImportUrlModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition shadow-sm"
          >
            <ExternalLink className="h-4 w-4" />
            Import URL
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm shadow-blue-500/20"
          >
            <Plus className="h-4 w-4" />
            Add Website
          </button>
        </div>
      </div>

      {/* Website Cards Grid */}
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
                  <span>Platform:</span>
                  <strong className="text-slate-800 dark:text-slate-200">{site.platform}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Articles Ingested:</span>
                  <strong className="text-slate-800 dark:text-slate-200">{site.articlesCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span>Import Frequency:</span>
                  <strong className="text-slate-800 dark:text-slate-200">Every {site.importFrequencyMin}m</strong>
                </div>
                <div className="flex justify-between">
                  <span>Target Region:</span>
                  <strong className="text-slate-800 dark:text-slate-200">{site.targetCountry} ({site.defaultLanguage})</strong>
                </div>
              </div>

              {site.lastSyncError && (
                <div className="mt-3 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs flex items-center gap-2 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="truncate">{site.lastSyncError}</span>
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">
                Synced: {site.lastSyncAt ? new Date(site.lastSyncAt).toLocaleTimeString() : 'Never'}
              </span>
              <button
                onClick={() => handleSync(site.id)}
                disabled={syncingId === site.id}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingId === site.id ? 'animate-spin' : ''}`} />
                {syncingId === site.id ? 'Syncing...' : 'Sync Feed'}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Import Single URL Modal */}
      {showImportUrlModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Import Individual Article URL</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Extract title, body, headings, and imagery. Protected by SSRF validation guard.
            </p>

            <form onSubmit={handleImportUrl} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Article Canonical URL
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://artisanhearthbakery.com/recipes/rustic-sourdough"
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
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setShowAddModal(false);
                alert('Website registered successfully.');
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-semibold mb-1">Website Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Hearth & Craft"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Canonical Base URL</label>
                <input
                  type="url"
                  required
                  placeholder="https://example.com"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Platform Protocol</label>
                  <select className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                    <option value="WORDPRESS">WordPress REST API</option>
                    <option value="RSS_ATOM">RSS / Atom Feed</option>
                    <option value="SITEMAP">XML Sitemap</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Target Country</label>
                  <input
                    type="text"
                    defaultValue="US"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                >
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
