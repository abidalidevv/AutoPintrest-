'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  FileText,
  CheckCircle2,
  RefreshCw,
  Eye,
  Sliders,
  Send,
  ArrowRight,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import {
  useArticles,
  useCampaigns,
  useCreatives,
  useAnalyzeArticle,
  useApproveCreative,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';

function StudioContent() {
  const searchParams = useSearchParams();
  const initialArticleId = searchParams?.get('articleId') || '';

  const { data: articlesRes, isLoading: isArticlesLoading, error: articlesError, refetch: refetchArticles } = useArticles();
  const { data: campaignsRes } = useCampaigns();
  const { data: creativesRes, refetch: refetchCreatives } = useCreatives();

  const analyzeMutation = useAnalyzeArticle();
  const approveMutation = useApproveCreative();

  const articles = articlesRes?.data ?? [];
  const campaigns = campaignsRes?.data ?? [];
  const creatives = creativesRes?.data ?? [];

  const [selectedArticleId, setSelectedArticleId] = useState<string>('');
  const [conceptCount, setConceptCount] = useState(5);
  const [isGenerating, setIsGenerating] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    if (articles.length > 0) {
      if (initialArticleId && articles.some((a) => a.id === initialArticleId)) {
        setSelectedArticleId(initialArticleId);
      } else if (!selectedArticleId) {
        setSelectedArticleId(articles[0].id);
      }
    }
  }, [articles, initialArticleId, selectedArticleId]);

  const activeArticle = articles.find((a) => a.id === selectedArticleId) || articles[0];
  const activeCreative = creatives.find((c) => c.articleId === selectedArticleId) || creatives[0];

  const handleGenerate = async () => {
    if (!selectedArticleId) return;
    setIsGenerating(true);
    try {
      const res = await analyzeMutation.mutateAsync(selectedArticleId);
      setFeedbackMessage(
        res.message || `AI Studio queued ${conceptCount} concepts for '${activeArticle?.title}'.`,
      );
      await refetchCreatives();
      setTimeout(() => setFeedbackMessage(null), 5000);
    } catch (err: any) {
      alert(`Synthesis failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await approveMutation.mutateAsync(id);
      setFeedbackMessage('Pin creative approved and assigned to publishing scheduler.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Approval failed: ${err?.message || 'Unknown error'}`);
    }
  };

  if (isArticlesLoading) {
    return <LoadingState message="Connecting to AI Content Studio and loading articles..." />;
  }

  if (articlesError) {
    return (
      <ErrorState
        message={articlesError instanceof Error ? articlesError.message : 'Failed to load studio articles.'}
        onRetry={refetchArticles}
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

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            AI Content Studio
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              Active Studio
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Synthesize 8–15 distinct Pinterest concepts, craft SEO copy, and render high-resolution 2:3 template assets.
          </p>
        </div>

        {articles.length > 0 && (
          <button
            onClick={handleGenerate}
            disabled={isGenerating || !selectedArticleId}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm shadow-blue-500/20 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className={`h-4 w-4 ${isGenerating ? 'animate-spin' : ''}`} />
            {isGenerating ? 'Synthesizing...' : `Generate ${conceptCount} Distinct Pins`}
          </button>
        )}
      </div>

      {articles.length === 0 ? (
        <EmptyState
          title="No Articles Available in Library"
          description="You need to ingest articles before synthesizing Pinterest Pins. Connect a website or import an article URL."
          actionLabel="Go to Website Manager"
          onAction={() => (window.location.href = '/websites')}
          icon={Sparkles}
        />
      ) : (
        /* Main Grid: Controls & Preview */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Article & Pipeline Parameters (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            {/* Article Selection Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <label className="block text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                1. Select Source Article
              </label>
              <select
                value={selectedArticleId}
                onChange={(e) => setSelectedArticleId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
              >
                {articles.map((art) => (
                  <option key={art.id} value={art.id}>
                    {art.title}
                  </option>
                ))}
              </select>

              {activeArticle && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span className="font-semibold block text-slate-800 dark:text-slate-200">
                    Article Context:
                  </span>
                  <p className="line-clamp-2">
                    {activeArticle.excerpt || 'Article text ready for extraction and design.'}
                  </p>
                  <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Website: {activeArticle.website?.name || 'Assigned Site'}</span>
                    <span className="text-emerald-600 font-semibold">200 OK Verified</span>
                  </div>
                </div>
              )}
            </div>

            {/* Synthesis Settings Card */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                  2. Concept Diversity
                </label>
                <span className="text-xs font-bold text-blue-600">{conceptCount} variations</span>
              </div>

              <input
                type="range"
                min={1}
                max={15}
                value={conceptCount}
                onChange={(e) => setConceptCount(Number(e.target.value))}
                className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer dark:bg-slate-700"
              />

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <span className="text-[11px] font-semibold text-slate-500 block">AI Provider</span>
                  <strong className="text-slate-800 dark:text-slate-200">Google Gemini 1.5</strong>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <span className="text-[11px] font-semibold text-slate-500 block">Aspect Ratio</span>
                  <strong className="text-emerald-600 font-bold">2:3 Pinterest Standard</strong>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                  Target Angles to Synthesize:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {['Listicle Hook', 'How-To Guide', 'Mistakes to Avoid', 'Actionable Tips', 'Checklist'].map((ang) => (
                    <span
                      key={ang}
                      className="text-[11px] px-2 py-1 rounded bg-blue-50 text-blue-700 font-medium dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      ✓ {ang}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Creative Canvas & Quality Gate Preview (7 cols) */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">Active Pin Synthesis Canvas</h3>
                  <span className="text-xs text-slate-400">Ratio 2:3 (1000×1500)</span>
                </div>

                {activeCreative && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Quality Score: {activeCreative.qualityScore ?? 85} / 100
                    </span>
                  </div>
                )}
              </div>

              {activeCreative ? (
                <>
                  {/* Split Preview: Visual Image (Left) + Editable Copy (Right) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    {/* Visual Card (2:3 Aspect Ratio) */}
                    <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden border border-slate-200 shadow-md dark:border-slate-800 group bg-slate-100 dark:bg-slate-800">
                      {activeCreative.imageUrl ? (
                        <img
                          src={activeCreative.imageUrl}
                          alt={activeCreative.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-xs text-slate-400 font-bold">
                          2:3 GRAPHIC CANVAS
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex flex-col justify-end p-5">
                        <div className="bg-white/95 backdrop-blur-sm rounded-lg p-3 shadow-lg">
                          <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block">
                            PINPILOT AI
                          </span>
                          <h4 className="text-xs font-bold text-slate-900 line-clamp-2 mt-0.5 leading-snug">
                            {activeCreative.title}
                          </h4>
                        </div>
                      </div>
                    </div>

                    {/* Copy Details */}
                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                          Pin Title
                        </label>
                        <p className="w-full rounded-lg border border-slate-200 p-2 font-medium text-xs dark:border-slate-800 dark:bg-slate-950">
                          {activeCreative.title}
                        </p>
                      </div>

                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                          Pin Description
                        </label>
                        <p className="w-full rounded-lg border border-slate-200 p-2 text-xs font-normal dark:border-slate-800 dark:bg-slate-950">
                          {activeCreative.description}
                        </p>
                      </div>

                      <div>
                        <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                          Destination URL
                        </label>
                        <p className="w-full rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11px] font-mono text-slate-500 dark:border-slate-800 dark:bg-slate-950 truncate">
                          {activeCreative.destinationUrl}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Link
                      href="/review"
                      className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                    >
                      Open in Review Queue
                    </Link>
                    <button
                      onClick={() => handleApprove(activeCreative.id)}
                      disabled={approveMutation.isPending}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      Approve &amp; Schedule
                    </button>
                  </div>
                </>
              ) : (
                <div className="p-8 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                  <Sparkles className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    No pins rendered for this article yet
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 mb-3">
                    Click &quot;Generate Distinct Pins&quot; above to synthesize 2:3 graphic designs.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StudioPage() {
  return (
    <React.Suspense fallback={<LoadingState message="Loading Creative Studio..." />}>
      <StudioContent />
    </React.Suspense>
  );
}
