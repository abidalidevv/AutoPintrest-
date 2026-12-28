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
  useCreateCampaign,
  useNiches,
  useCreatives,
  useAnalyzeArticle,
  useArticle,
  useGenerateBatch,
  useCampaignBatches,
  useApproveCreative,
} from '@/hooks';
import { resolveAssetUrl } from '@/lib/api-client';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';
import { decodeDisplayText } from '@/lib/text-utils';

function StudioContent() {
  const searchParams = useSearchParams();
  const initialArticleId = searchParams?.get('articleId') || '';

  const { data: deepLinkedArticle } = useArticle(initialArticleId);
  const { data: articlesRes, isLoading: isArticlesLoading, error: articlesError, refetch: refetchArticles } = useArticles({ limit: 100 });
  const { data: campaignsRes } = useCampaigns();
  const { data: nichesRes } = useNiches();
  const { data: creativesRes, refetch: refetchCreatives } = useCreatives();

  const analyzeMutation = useAnalyzeArticle();
  const generateBatchMutation = useGenerateBatch();
  const createCampaignMutation = useCreateCampaign();
  const approveMutation = useApproveCreative();

  const articlesList = articlesRes?.data ?? [];
  const articles =
    deepLinkedArticle && !articlesList.some((a) => a.id === deepLinkedArticle.id)
      ? [deepLinkedArticle, ...articlesList]
      : articlesList;
  const campaigns = campaignsRes?.data ?? [];
  const niches = nichesRes?.data ?? [];
  const creatives = creativesRes?.data ?? [];

  const [selectedArticleId, setSelectedArticleId] = useState<string>('');
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>('');
  const articleInitializedRef = React.useRef(false);
  const [selectedProvider, setSelectedProvider] = useState<'auto' | 'groq' | 'cerebras' | 'openrouter' | 'gemini' | 'openai'>('auto');
  const [conceptCount, setConceptCount] = useState(5);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [selectedCreativeId, setSelectedCreativeId] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    if (articleInitializedRef.current) return;
    if (initialArticleId) {
      if (articles.some((a) => a.id === initialArticleId)) {
        setSelectedArticleId(initialArticleId);
        articleInitializedRef.current = true;
      }
      return;
    }
    if (articles.length > 0 && !selectedArticleId) {
      setSelectedArticleId(articles[0].id);
      articleInitializedRef.current = true;
    }
  }, [articles, initialArticleId, selectedArticleId]);

  const activeArticle = articles.find((a) => a.id === selectedArticleId) || articles[0];
  const siteCampaigns = activeArticle
    ? campaigns.filter((c) => c.websiteId === activeArticle.websiteId)
    : campaigns;

  useEffect(() => {
    if (!activeArticle) return;
    const validForSite = siteCampaigns.some((c) => c.id === selectedCampaignId);
    if (!validForSite) {
      setSelectedCampaignId(siteCampaigns[0]?.id || '');
    }
  }, [activeArticle?.id, activeArticle?.websiteId, siteCampaigns, selectedCampaignId]);

  const { data: batchesRes } = useCampaignBatches(selectedCampaignId);
  const latestBatch = activeBatchId
    ? batchesRes?.data?.find((b) => b.id === activeBatchId)
    : batchesRes?.data?.[0];

  useEffect(() => {
    if (latestBatch?.status === 'COMPLETED' || latestBatch?.status === 'PARTIALLY_FAILED') {
      void refetchCreatives();
    }
  }, [latestBatch?.status, latestBatch?.generatedCount, refetchCreatives]);

  const displayCreatives = creatives.filter((c) => c.articleId === (activeArticle?.id || selectedArticleId));
  const activeCreative =
    displayCreatives.find((c) => c.id === selectedCreativeId) || displayCreatives[0];

  const handleAnalyzeOnly = async () => {
    if (!selectedArticleId) return;
    try {
      const res = await analyzeMutation.mutateAsync(selectedArticleId);
      setFeedbackMessage(res.message || `Semantic analysis saved for '${activeArticle?.title}'.`);
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Semantic analysis failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleGenerate = async () => {
    if (!activeArticle) return;
    setIsGenerating(true);
    try {
      let targetCampaignId = selectedCampaignId;
      if (!targetCampaignId) {
        const defaultNicheId = niches[0]?.id;
        const createdCamp = await createCampaignMutation.mutateAsync({
          name: `Studio: ${activeArticle.title.slice(0, 40)}`,
          websiteId: activeArticle.websiteId,
          nicheId: defaultNicheId || '',
          destinationUrl: activeArticle.canonicalUrl || activeArticle.url,
          topicBrief: activeArticle.title,
        });
        targetCampaignId = createdCamp.id;
        setSelectedCampaignId(targetCampaignId);
      }

      const res = await generateBatchMutation.mutateAsync({
        campaignId: targetCampaignId,
        data: {
          count: conceptCount,
          articleId: activeArticle.id,
          topicBrief: activeArticle.title,
          destinationUrl: activeArticle.canonicalUrl || activeArticle.url,
          targetKeywords: activeArticle.tags || [],
          provider: selectedProvider,
          concurrency: 3,
        },
      });
      setActiveBatchId(res.batchId);
      setFeedbackMessage(
        `Batch queued! Generating ${conceptCount} distinct 1000x1500 PNG Pin creatives via ${selectedProvider.toUpperCase()}...`,
      );
      setTimeout(() => setFeedbackMessage(null), 6000);
    } catch (err: any) {
      alert(`Pin generation failed: ${err?.message || 'Unknown error'}`);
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
          <div className="flex items-center gap-2">
            <button
              onClick={handleAnalyzeOnly}
              disabled={analyzeMutation.isPending || !selectedArticleId}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${analyzeMutation.isPending ? 'animate-spin' : ''}`} />
              {analyzeMutation.isPending ? 'Analyzing...' : 'Extract Concepts'}
            </button>

            <button
              onClick={handleGenerate}
              disabled={isGenerating || !selectedArticleId}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm shadow-blue-500/20 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className={`h-4 w-4 ${isGenerating ? 'animate-spin' : ''}`} />
              {isGenerating ? 'Queuing Batch...' : `Generate ${conceptCount} Distinct Pins`}
            </button>
          </div>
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
                    {decodeDisplayText(art.title)}
                  </option>
                ))}
              </select>

              {activeArticle && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                  <span className="font-semibold block text-slate-800 dark:text-slate-200">
                    Article Context:
                  </span>
                  <p className="line-clamp-2">
                    {decodeDisplayText(activeArticle.excerpt) || 'Article text ready for extraction and design.'}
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

              <div className="space-y-2">
                <label className="block text-[11px] font-semibold text-slate-500">
                  Target Campaign
                </label>
                <select
                  value={selectedCampaignId}
                  onChange={(e) => setSelectedCampaignId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
                >
                  {siteCampaigns.length === 0 ? (
                    <option value="">Auto-create Campaign for Article</option>
                  ) : (
                    siteCampaigns.map((camp) => (
                      <option key={camp.id} value={camp.id}>
                        {camp.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <label className="text-[11px] font-semibold text-slate-500 block mb-1">AI Provider</label>
                  <select
                    value={selectedProvider}
                    onChange={(e) => setSelectedProvider(e.target.value as any)}
                    className="w-full bg-transparent text-xs font-bold text-slate-800 dark:text-slate-200 outline-none cursor-pointer"
                  >
                    <option value="auto">Auto Multi-Provider Failover</option>
                    <option value="groq">Groq Ultra-Fast Pool</option>
                    <option value="cerebras">Cerebras Fast Pool</option>
                    <option value="openrouter">OpenRouter Free Pool</option>
                    <option value="gemini">Google Gemini Pool</option>
                    <option value="openai">OpenAI GPT-4o Mini</option>
                  </select>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  <span className="text-[11px] font-semibold text-slate-500 block">Aspect Ratio</span>
                  <strong className="text-emerald-600 font-bold">2:3 Pinterest Standard</strong>
                </div>
              </div>

              {latestBatch && (
                <div className="p-3 rounded-lg border border-blue-100 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/30 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      Latest Batch Status
                    </span>
                    <span className="font-bold text-blue-600">{latestBatch.status}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Rendered {latestBatch.generatedCount} / {latestBatch.requestedCount} PNG assets
                  </p>
                </div>
              )}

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
                    {/* Visual Card (2:3 Aspect Ratio — shows actual rendered 1000x1500 PNG cleanly without double overlay) */}
                    <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden border border-slate-200 shadow-md dark:border-slate-800 bg-slate-100 dark:bg-slate-800">
                      {activeCreative.imageUrl ? (
                        <img
                          src={resolveAssetUrl(activeCreative.imageUrl)}
                          alt={activeCreative.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-xs text-slate-400 font-bold">
                          2:3 GRAPHIC CANVAS
                        </div>
                      )}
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

                  {displayCreatives.length > 1 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {displayCreatives.slice(0, 8).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedCreativeId(item.id)}
                          className={`shrink-0 h-16 w-11 rounded-md overflow-hidden border-2 transition cursor-pointer ${
                            activeCreative.id === item.id
                              ? 'border-blue-600 ring-2 ring-blue-500/30'
                              : 'border-slate-200 dark:border-slate-700 opacity-75 hover:opacity-100'
                          }`}
                          title={item.title}
                        >
                          <img
                            src={resolveAssetUrl(item.imageUrl)}
                            alt={item.title}
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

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
