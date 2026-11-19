'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  FileText,
  Search,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Calendar,
  Hash,
  ArrowRight,
  Filter,
} from 'lucide-react';
import { DEMO_ARTICLES, DEMO_WEBSITES, ArticleDto } from '@pinpilot/shared';

export default function ArticlesPage() {
  const [articles] = useState<ArticleDto[]>(DEMO_ARTICLES);
  const [search, setSearch] = useState('');
  const [selectedWebsite, setSelectedWebsite] = useState('ALL');

  const filtered = articles.filter((art) => {
    const matchSearch =
      art.title.toLowerCase().includes(search.toLowerCase()) ||
      art.categories.some((c) => c.toLowerCase().includes(search.toLowerCase()));
    const matchSite = selectedWebsite === 'ALL' || art.websiteId === selectedWebsite;
    return matchSearch && matchSite;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Article Library
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Ingested articles available for AI semantic extraction, concept planning, and Pin design.
          </p>
        </div>

        <Link
          href="/studio"
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
        >
          <Sparkles className="h-4 w-4" />
          Open AI Content Studio
        </Link>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search article titles, tags, or topics..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-9 pr-4 py-2 text-xs outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <select
          value={selectedWebsite}
          onChange={(e) => setSelectedWebsite(e.target.value)}
          className="w-full sm:w-64 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        >
          <option value="ALL">All Websites ({articles.length})</option>
          {DEMO_WEBSITES.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </div>

      {/* Articles List */}
      <div className="space-y-4">
        {filtered.map((art) => (
          <div
            key={art.id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 hover:border-slate-300 transition"
          >
            <div className="flex items-start gap-4">
              {art.featuredImage ? (
                <div className="h-20 w-24 rounded-lg overflow-hidden bg-slate-100 shrink-0 border border-slate-200 dark:border-slate-800">
                  <img src={art.featuredImage} alt={art.title} className="h-full w-full object-cover" />
                </div>
              ) : (
                <div className="h-20 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                  <FileText className="h-8 w-8 text-slate-400" />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" />
                    HEALTHY 200 OK
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {art.wordCount} words • Published {art.publishDate ? new Date(art.publishDate).toLocaleDateString() : 'N/A'}
                  </span>
                </div>

                <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">{art.title}</h3>
                <p className="text-xs text-slate-500 line-clamp-2 max-w-2xl">{art.excerpt}</p>

                <div className="flex items-center gap-2 pt-1">
                  {art.categories.map((cat) => (
                    <span
                      key={cat}
                      className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    >
                      {cat}
                    </span>
                  ))}
                  <span className="text-[10px] text-slate-400 font-mono">
                    hash: {art.contentHash.slice(0, 8)}...
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
              <span className="text-xs text-slate-500 font-medium">
                Creatives: <strong className="text-slate-800 dark:text-slate-200">{art.creativesCount || 0}</strong>
              </span>

              <Link
                href={`/studio?articleId=${art.id}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Pins
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
