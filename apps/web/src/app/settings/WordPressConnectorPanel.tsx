'use client';

import React, { useState } from 'react';
import { Plug, CheckCircle2, XCircle } from 'lucide-react';
import { useWebsites } from '@/hooks';
import { WordPressConnectorModal } from '@/components/WordPressConnectorModal';

export function WordPressConnectorPanel() {
  const { data: websitesRes, refetch } = useWebsites();
  const websites = websitesRes?.data || [];
  const [activeSite, setActiveSite] = useState<{ id: string; name: string } | null>(null);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Plug className="h-5 w-5 text-emerald-600" /> WordPress Connector &amp; RSS Auto-Publishing (Optional)
          </h2>
          <p className="text-xs text-slate-500">
            Disabled by default. Official Pinterest API, existing RSS, CSV Export, Sandbox, and Pin Storage keep working without installing the WordPress plugin.
          </p>
        </div>
      </div>

      {websites.length === 0 ? (
        <p className="text-xs text-slate-500">No websites connected yet. Add a website first to optionally pair the WordPress Connector.</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
          {websites.map((site) => (
            <div key={site.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">{site.name}</div>
                <div className="text-[11px] text-slate-500">
                  {site.domain} · Method:{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {site.preferredPublishingMethod || 'PINTEREST_API'}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {site.wpConnectorEnabled ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Enabled
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <XCircle className="h-3.5 w-3.5" /> Off (Default)
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setActiveSite({ id: site.id, name: site.name })}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Configure
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeSite && (
        <WordPressConnectorModal
          websiteId={activeSite.id}
          websiteName={activeSite.name}
          onClose={() => setActiveSite(null)}
          onSaved={() => void refetch()}
        />
      )}
    </div>
  );
}
