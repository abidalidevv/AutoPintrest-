'use client';

import { IngestPolicy } from './IngestPolicy';
import React, { useState } from 'react';
import { Megaphone, Plus, PauseCircle, PlayCircle, Trash2, CheckCircle2, Loader2, Sparkles, Layers, Copy } from 'lucide-react';
import {
  useCampaigns,
  useCreateCampaign,
  useToggleCampaign,
  useDeleteCampaign,
  useGenerateBatch,
  useCampaignBatches,
  useWebsites,
  useNiches,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';
import { UrlStatusPill } from '@/components/UrlStatusPill';
import { ApprovalMode, campaignsApi } from '@/lib/api/campaigns.api';

export default function CampaignsPage() {
  const { data: campaignsRes, isLoading, error, refetch } = useCampaigns();
  const { data: websitesRes } = useWebsites();
  const { data: nichesRes } = useNiches();

  const createCampaignMutation = useCreateCampaign();
  const toggleCampaignMutation = useToggleCampaign();
  const deleteCampaignMutation = useDeleteCampaign();
  const generateBatchMutation = useGenerateBatch();

  const [showAddModal, setShowAddModal] = useState(false);
  const [showGenerateModal, setShowGenerateModal] = useState<string | null>(null);
  const [monitorCampaignId, setMonitorCampaignId] = useState<string>('');

  // Campaign create form state
  const [name, setName] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [topicBrief, setTopicBrief] = useState('');
  const [targetKeywords, setTargetKeywords] = useState('');
  const [brandColors, setBrandColors] = useState('#2563eb, #f59e0b');
  const [websiteId, setWebsiteId] = useState('');
  const [nicheId, setNicheId] = useState('');
  const [dailyPinBudget, setDailyPinBudget] = useState(10);
  const [creativeCount, setCreativeCount] = useState(25);
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('MANUAL_REVIEW');
  const [pinIntervalHours, setPinIntervalHours] = useState(2);
  const [timeZone, setTimeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  // Generate batch modal state
  const [batchCount, setBatchCount] = useState(50);
  const [batchBrief, setBatchBrief] = useState('');
  const [batchProvider, setBatchProvider] = useState<'auto' | 'groq' | 'cerebras' | 'openrouter' | 'openai' | 'gemini'>('auto');

  const campaigns = campaignsRes?.data ?? [];
  const websites = websitesRes?.data ?? [];
  const niches = nichesRes?.data ?? [];
  const activeMonitorId = monitorCampaignId || campaigns[0]?.id || '';
  const { data: monitoredBatchesRes } = useCampaignBatches(activeMonitorId);
  const monitoredBatches = monitoredBatchesRes?.data ?? [];

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!nicheId) {
      setFormError('Please select a target niche for this campaign.');
      return;
    }

    try {
      const keywordsArray = targetKeywords
        ? targetKeywords.split(',').map((k) => k.trim()).filter(Boolean)
        : [];
      const colorsArray = brandColors
        ? brandColors.split(',').map((c) => c.trim()).filter(Boolean)
        : [];

      await createCampaignMutation.mutateAsync({
        name,
        destinationUrl: destinationUrl || undefined,
        topicBrief: topicBrief || undefined,
        targetKeywords: keywordsArray,
        brandColors: colorsArray,
        websiteId: websiteId || undefined,
        nicheId,
        dailyPinBudget: Number(dailyPinBudget),
        creativeCount: Number(creativeCount),
        approvalMode,
        pinIntervalHours: Number(pinIntervalHours),
        timeZone,
        isActive: true,
      });

      setShowAddModal(false);
      setName('');
      setDestinationUrl('');
      setTopicBrief('');
      setTargetKeywords('');
      setFeedbackMessage('Campaign created successfully. Ready for AI batch generation.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create campaign.');
    }
  };

  const handleTriggerBatch = async (campaignId: string) => {
    try {
      const result = await generateBatchMutation.mutateAsync({
        campaignId,
        data: {
          count: Number(batchCount),
          topicBrief: batchBrief || undefined,
          provider: batchProvider,
          concurrency: 3,
        },
      });

      setMonitorCampaignId(campaignId);
      setShowGenerateModal(null);
      setFeedbackMessage(`Batch ${result.batchId.slice(0, 8)} (${batchCount} Pins) queued! Live worker progress shown below.`);
      setTimeout(() => setFeedbackMessage(null), 5000);
    } catch (err: any) {
      alert(`Batch generation failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleToggle = async (id: string, currentStatus: boolean) => {
    try {
      await toggleCampaignMutation.mutateAsync({ id, isActive: currentStatus });
      setFeedbackMessage(`Campaign ${currentStatus ? 'paused' : 'resumed'}.`);
      setTimeout(() => setFeedbackMessage(null), 3000);
    } catch (err: any) {
      alert(`Failed to update campaign: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleDelete = async (id: string, campName: string) => {
    if (!confirm(`Are you sure you want to delete campaign '${campName}'?`)) return;
    try {
      await deleteCampaignMutation.mutateAsync(id);
      setFeedbackMessage(`Campaign '${campName}' deleted.`);
      setTimeout(() => setFeedbackMessage(null), 3000);
    } catch (err: any) {
      alert(`Failed to delete campaign: ${err?.message || 'Unknown error'}`);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching campaigns from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load campaigns.'}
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

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Campaigns &amp; Bulk Generation
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {campaigns.length} Active
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Create brief-driven campaigns, configure destination links, and trigger high-volume asynchronous batch generation.
          </p>
        </div>

        <button
          onClick={() => {
            if (websites.length > 0 && !websiteId) setWebsiteId(websites[0].id);
            if (niches.length > 0 && !nicheId) setNicheId(niches[0].id);
            setShowAddModal(true);
          }}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create Campaign
        </button>
      </div>

      {/* Campaigns List or Empty State */}
      {campaigns.length === 0 ? (
        <EmptyState
          title="No Campaigns Configured"
          description="Campaigns hold your destination links, niches, and topics for generating bulk Pinterest Pin inventory."
          actionLabel="Create Your First Campaign"
          onAction={() => {
            if (websites.length > 0 && !websiteId) setWebsiteId(websites[0].id);
            if (niches.length > 0 && !nicheId) setNicheId(niches[0].id);
            setShowAddModal(true);
          }}
          icon={Megaphone}
        />
      ) : (
        <div className="space-y-4">
          {campaigns.map((camp) => (
            <div
              key={camp.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6"
            >
              <div className="space-y-2 flex-1">
                <div className="flex items-center gap-3">
                  <h3 className="font-bold text-base text-slate-900 dark:text-white">{camp.name}</h3>
                  <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-400">
                    {camp.approvalMode.replace(/_/g, ' ')}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${camp.isActive
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                      }`}
                  >
                    {camp.isActive ? 'Active' : 'Paused'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                  <span>
                    Destination: <strong className="text-slate-800 dark:text-slate-200">{camp.destinationUrl || camp.website?.domain || 'Destination Link'}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Niche: <strong className="text-slate-800 dark:text-slate-200">{camp.niche?.name || 'Niche'}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Total Creatives: <strong className="text-slate-800 dark:text-slate-200">{camp._count?.creatives || 0} drafts</strong>
                  </span>
                </div>

                {camp.topicBrief && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    <strong>Topic Brief:</strong> {camp.topicBrief}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label={`Publishing method for ${camp.name}`}
                  value={camp.preferredPublishingMethod || ''}
                  onChange={async (e) => {
                    const val = e.target.value || null;
                    await campaignsApi.update(camp.id, {
                      preferredPublishingMethod: val as any,
                      wpConnectorEnabled: val === 'WORDPRESS_CONNECTOR',
                    });
                    setFeedbackMessage(`Updated publishing method for '${camp.name}' to ${val || 'Inherit from Website'}.`);
                    setTimeout(() => setFeedbackMessage(null), 3000);
                    void refetch();
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value="">Method: Inherit Site Default</option>
                  <option value="PINTEREST_API">Official Pinterest API</option>
                  <option value="EXISTING_RSS">Existing RSS Feed</option>
                  <option value="CSV_EXPORT">CSV Bulk Export</option>
                  <option value="SANDBOX_DRY_RUN">Sandbox / Dry Run</option>
                  <option value="WORDPRESS_CONNECTOR">WordPress Connector (Optional)</option>
                </select>
                <IngestPolicy key={camp.policyRevision} campaign={camp} refresh={refetch} />
                <button
                  onClick={() => {
                    setMonitorCampaignId(camp.id);
                    setFeedbackMessage(`Viewing live generation batches for '${camp.name}'.`);
                    setTimeout(() => setFeedbackMessage(null), 3000);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 cursor-pointer"
                >
                  <Layers className="h-4 w-4 text-blue-600" /> Batches
                </button>

                <button
                  onClick={() => {
                    setBatchBrief(camp.topicBrief || camp.name);
                    setBatchCount(50);
                    setShowGenerateModal(camp.id);
                  }}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white shadow-sm cursor-pointer"
                >
                  <Sparkles className="h-4 w-4" /> Generate Pins
                </button>

                <button
                  onClick={() => handleToggle(camp.id, camp.isActive)}
                  disabled={toggleCampaignMutation.isPending}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${camp.isActive
                      ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    }`}
                >
                  {camp.isActive ? (
                    <>
                      <PauseCircle className="h-4 w-4" /> Pause
                    </>
                  ) : (
                    <>
                      <PlayCircle className="h-4 w-4" /> Resume
                    </>
                  )}
                </button>

                <button
                  onClick={() => handleDelete(camp.id, camp.name)}
                  disabled={deleteCampaignMutation.isPending}
                  className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:border-slate-800 dark:hover:bg-slate-800 cursor-pointer"
                  title="Delete Campaign"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Live Generation Batch Monitor */}
      {activeMonitorId && monitoredBatches.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="h-4 w-4 text-indigo-600" />
              Recent AI Generation Batches
            </h3>
            <span className="text-[11px] text-slate-400">Auto-refreshes every 3s</span>
          </div>
          <div className="space-y-2">
            {monitoredBatches.slice(0, 5).map((batch) => (
              <div
                key={batch.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg border border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-200 line-clamp-1">
                    {batch.topicBrief}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {batch.provider.toUpperCase()} • {batch.generatedCount} / {batch.requestedCount} rendered
                    {batch.failedCount > 0 ? ` • ${batch.failedCount} failed` : ''}
                  </p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded w-fit ${batch.status === 'COMPLETED'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : batch.status === 'FAILED'
                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                        : 'bg-blue-50 text-blue-700 border border-blue-200'
                    }`}
                >
                  {batch.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generate Batch Modal */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              Launch Asynchronous AI Batch Generation
            </h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Enqueues a background generation job processed by BullMQ. Generates original 1000 × 1500 px Pinterest creative designs without blocking the interface.
            </p>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold mb-1">Batch Size (Creative Drafts)</label>
                <div className="grid grid-cols-5 gap-2">
                  {[25, 50, 100, 250, 500].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setBatchCount(count)}
                      className={`py-2 rounded-lg border text-xs font-semibold cursor-pointer ${batchCount === count
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50'
                        }`}
                    >
                      {count} Pins
                    </button>
                  ))}
                </div>
                <div className="mt-2">
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={batchCount}
                    onChange={(e) => setBatchCount(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-indigo-500"
                    placeholder="Custom count (e.g. 1000)"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">Supports large batches (1,000+ pins) with concurrency pacing.</p>
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Campaign Topic Brief / Prompt</label>
                <textarea
                  rows={3}
                  value={batchBrief}
                  onChange={(e) => setBatchBrief(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-indigo-500"
                  placeholder="e.g. 5 Common Sourdough Scoring Mistakes and How to Achieve Open Crumb"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">AI Provider Engine</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { id: 'auto' as const, name: 'Auto Failover (Recommended)' },
                    { id: 'groq' as const, name: 'Groq Pool' },
                    { id: 'cerebras' as const, name: 'Cerebras Pool' },
                    { id: 'openrouter' as const, name: 'OpenRouter Pool' },
                    { id: 'gemini' as const, name: 'Google Gemini' },
                    { id: 'openai' as const, name: 'OpenAI GPT-4o-mini' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setBatchProvider(item.id)}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold text-left cursor-pointer ${batchProvider === item.id
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                          : 'border-slate-200 dark:border-slate-800'
                        }`}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerBatch(showGenerateModal)}
                  disabled={generateBatchMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {generateBatchMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Dispatch {batchCount} Pins
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Campaign Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Create New Campaign</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Enter your destination URL, niche, and topic brief to power automated bulk creative generation.
            </p>

            {formError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-400">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateCampaign} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Campaign Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sourdough Artisan Evergreen"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="font-semibold">Destination Website URL (Outbound Target Link)</label>
                  <UrlStatusPill url={destinationUrl} />
                </div>
                <input
                  type="url"
                  placeholder="https://mybakingbrand.com/sourdough-guide"
                  value={destinationUrl}
                  onChange={(e) => setDestinationUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-400 mt-1">This URL is used as the destination link on all generated Pins. We never scrape or crawl it.</p>
              </div>

              <div>
                <label className="block font-semibold mb-1">Target Niche</label>
                <select
                  value={nicheId}
                  onChange={(e) => setNicheId(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                >
                  <option value="">Select niche...</option>
                  {niches.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">Topic or Campaign Brief</label>
                <textarea
                  rows={2}
                  placeholder="e.g. 5 Common Sourdough Scoring Mistakes and How to Achieve Open Crumb"
                  value={topicBrief}
                  onChange={(e) => setTopicBrief(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Target Keywords (Comma Separated)</label>
                <input
                  type="text"
                  placeholder="sourdough scoring, artisan bread, open crumb"
                  value={targetKeywords}
                  onChange={(e) => setTargetKeywords(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Approval Workflow</label>
                  <select
                    value={approvalMode}
                    onChange={(e) => setApprovalMode(e.target.value as ApprovalMode)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  >
                    <option value="MANUAL_REVIEW">Mode A: Manual Review (Safest)</option>
                    <option value="QUALITY_GATED">Mode B: Quality-Gated Drafts</option>
                    <option value="FULL_WORKFLOW">Mode C - Drafts with optional sandbox scheduling</option>
                  </select>
                </div>

                <div>
                <label className="block font-semibold mb-1">Daily cap across all accounts</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={dailyPinBudget}
                    onChange={(e) => setDailyPinBudget(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label>Campaign gap (hours)
                  <input type="number" required min={1} max={168} value={pinIntervalHours}
                    onChange={e => setPinIntervalHours(Number(e.target.value))}
                    className="block w-full rounded-lg border bg-transparent px-3 py-2" />
                </label>
                <label>Daily reset time zone
                  <input required value={timeZone} placeholder="Asia/Karachi" onChange={e => setTimeZone(e.target.value)}
                    className="block w-full rounded-lg border bg-transparent px-3 py-2" />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Brand Colors (Hex)</label>
                  <input
                    type="text"
                    value={brandColors}
                    onChange={(e) => setBrandColors(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                    placeholder="#2563eb, #f59e0b"
                  />
                </div>

                <div>
                  <label className="block font-semibold mb-1">Creative Batch Size</label>
                  <input
                    type="number"
                    min={5}
                    value={creativeCount}
                    onChange={(e) => setCreativeCount(Number(e.target.value))}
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
                  disabled={createCampaignMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {createCampaignMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Campaign
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

