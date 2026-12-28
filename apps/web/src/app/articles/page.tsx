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
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useArticles, useWebsites, useAnalyzeArticle } from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';
import { decodeDisplayText } from '@/lib/text-utils';

export default function ArticlesPage() {
  const [selectedWebsite, setSelectedWebsite] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const { data: websitesRes } = useWebsites();
  const {
    data: articlesRes,
    isLoading,
    error,
    refetch,
  } = useArticles({
    websiteId: selectedWebsite === 'ALL' ? undefined : selectedWebsite,
    search: search.trim() || undefined,
    limit: pageSize,
    offset: page * pageSize,
  });

  const analyzeMutation = useAnalyzeArticle();

  const articles = articlesRes?.data ?? [];
  const totalArticles = articlesRes?.total ?? articles.length;
  const websites = websitesRes?.data ?? [];
  const filtered = articles;

  const handleAnalyze = async (id: string, title: string) => {
    try {
      const res = await analyzeMutation.mutateAsync(id);
      setFeedbackMessage(res.message || `Semantic analysis started for '${title}'.`);
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Analysis failed: ${err?.message || 'Unknown error'}`);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching ingested articles from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load articles.'}
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Article Library
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {articles.length} Ingested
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
          {websites.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
      </div>

      {/* Articles List or Empty State */}
      {articles.length === 0 ? (
        <EmptyState
          title="No Articles Ingested Yet"
          description="Sync a website's feed or import a single article URL in the Website Manager to start ingesting content."
          actionLabel="Go to Website Manager"
          onAction={() => (window.location.href = '/websites')}
          icon={FileText}
        />
      ) : filtered.length === 0 ? (
        <div className="p-8 text-center rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">No articles match your search query '{search}'.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((art) => (
            <div
              key={art.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 hover:border-slate-300 transition"
            >
              <div className="flex items-start gap-4">
                {(art.featuredImage || art.featuredImageUrl) ? (
                  <div className="h-20 w-24 rounded-lg overflow-hidden bg-slate-100 shrink-0 border border-slate-200 dark:border-slate-800">
                    <img src={art.featuredImage || art.featuredImageUrl || ''} alt={art.title} className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <div className="h-20 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <FileText className="h-8 w-8 text-slate-400" />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      {art.healthStatus || art.status || 'INGESTED'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {art.website?.name || 'Website'} • {(art.publishDate || art.publishedAt) ? new Date((art.publishDate || art.publishedAt)!).toLocaleDateString() : 'Recent'}
                    </span>
                    {(art.analysesCount ?? art._count?.analyses ?? 0) > 0 && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                        {art.analysesCount ?? art._count?.analyses} Analysis
                      </span>
                    )}
                    {(art.canonicalUrl || art.url) && (
                      <a
                        href={art.canonicalUrl || art.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-blue-600 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Source
                      </a>
                    )}
                  </div>

                  <h3 className="font-bold text-sm text-slate-900 dark:text-white line-clamp-1">{decodeDisplayText(art.title)}</h3>
                  <p className="text-xs text-slate-500 line-clamp-2 max-w-2xl">{decodeDisplayText(art.excerpt) || 'Article text extracted and ready for concept synthesis.'}</p>

                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    {art.categories && art.categories.map((cat) => (
                      <span
                        key={cat}
                        className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      >
                        {cat}
                      </span>
                    ))}
                    {(art.contentHash || art.rawHtmlHash) && (
                      <span className="text-[10px] text-slate-400 font-mono">
                        hash: {(art.contentHash || art.rawHtmlHash || '').slice(0, 8)}...
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-end md:self-center">
                <button
                  onClick={() => handleAnalyze(art.id, art.title)}
                  disabled={analyzeMutation.isPending}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  Analyze
                </button>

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
      )}

      {totalArticles > pageSize && (
        <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
          <span>
            Showing {page * pageSize + 1}–{Math.min((page + 1) * pageSize, totalArticles)} of {totalArticles} articles
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={(page + 1) * pageSize >= totalArticles}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
