'use client';

import React, { useState } from 'react';
import { Target, Plus, Key, Palette, MessageSquare, AlertCircle, Trash2, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { useNiches, useCreateNiche, useDeleteNiche, useWebsites } from '@/hooks';
import { nichesApi } from '@/lib/api/niches.api';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';

export default function NichesPage() {
  const { data: nichesRes, isLoading, error, refetch } = useNiches();
  const { data: websitesRes } = useWebsites();
  const createNicheMutation = useCreateNiche();
  const deleteNicheMutation = useDeleteNiche();

  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedWebsiteId, setSelectedWebsiteId] = useState('');
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [keywordsInput, setKeywordsInput] = useState('');
  const [toneOfVoice, setToneOfVoice] = useState('Inspirational, authentic, and educational');
  const [suggestedBoardName, setSuggestedBoardName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const niches = nichesRes?.data ?? [];
  const websites = websitesRes?.data ?? [];

  const handleAiAutoFill = async () => {
    setFormError(null);
    setIsAutoFilling(true);
    try {
      const suggestion = await nichesApi.autoFill({
        websiteId: selectedWebsiteId || undefined,
        topicHint: name.trim() || undefined,
      });
      if (suggestion.name) setName(suggestion.name);
      if (suggestion.description) setDescription(suggestion.description);
      if (suggestion.targetAudience) setTargetAudience(suggestion.targetAudience);
      if (suggestion.keywords?.length) setKeywordsInput(suggestion.keywords.join(', '));
      if (suggestion.suggestedBoardName) setSuggestedBoardName(suggestion.suggestedBoardName);
    } catch (err: any) {
      setFormError(err?.message || 'AI Auto-Fill failed. You can fill all fields manually below.');
    } finally {
      setIsAutoFilling(false);
    }
  };

  const handleCreateNiche = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    try {
      const keywords = keywordsInput
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);

      await createNicheMutation.mutateAsync({
        name,
        description: description || undefined,
        targetAudience: targetAudience || undefined,
        keywords,
        toneOfVoice: toneOfVoice || undefined,
        suggestedBoardName: suggestedBoardName || undefined,
      });

      setShowAddModal(false);
      setName('');
      setDescription('');
      setTargetAudience('');
      setKeywordsInput('');
      setSuggestedBoardName('');
      setFeedbackMessage('Niche & Brand Voice created successfully.');
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create niche.');
    }
  };

  const handleDelete = async (id: string, nicheName: string) => {
    if (!confirm(`Are you sure you want to delete niche '${nicheName}'?`)) return;
    try {
      await deleteNicheMutation.mutateAsync(id);
      setFeedbackMessage(`Niche '${nicheName}' removed.`);
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Failed to delete niche: ${err?.message || 'Unknown error'}`);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching niches and brand voices from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load niches.'}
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
            Niche &amp; Brand Voice Manager
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {niches.length} Niches
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Define distinct audience personas, typography moods, seed keywords, and tone for AI copywriting.
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create Niche
        </button>
      </div>

      {/* Account Safety Warning Banner */}
      <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-900 text-xs flex items-start gap-3 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
        <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <strong className="font-semibold">Pinterest Relevance Policy Guard:</strong>
          <p className="mt-0.5 text-amber-800 dark:text-amber-400">
            Because a single Pinterest account is connected initially, PinPilot AI maps each niche to its own distinct board.
            The system warns if you attempt to route unrelated niches to the same board, protecting your account health.
          </p>
        </div>
      </div>

      {/* Niches Grid or Empty State */}
      {niches.length === 0 ? (
        <EmptyState
          title="No Niches Defined Yet"
          description="Create distinct niche personas, seed keywords, and tone guidelines for the AI studio to synthesize tailored pins."
          actionLabel="Create First Niche"
          onAction={() => setShowAddModal(true)}
          icon={Target}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {niches.map((niche) => (
            <div
              key={niche.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{niche.name}</h3>
                    <p className="text-xs text-slate-500 mt-1">{niche.description || 'No description provided.'}</p>
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                    {niche._count?.campaigns ?? 0} Campaigns
                  </span>
                </div>

                {/* Audience Persona */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-xs space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Target Audience Profile:</span>
                  <p className="text-slate-600 dark:text-slate-400">
                    {niche.targetAudience || 'Enthusiasts, practitioners, and home makers seeking quality tutorials.'}
                  </p>
                </div>

                {/* Brand Voice & Suggested Board */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1">
                      <MessageSquare className="h-3.5 w-3.5 text-blue-600" /> Brand Voice
                    </span>
                    <p className="text-slate-500 line-clamp-2">{niche.toneOfVoice || 'Direct and instructional'}</p>
                  </div>

                  <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                    <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1">
                      <Palette className="h-3.5 w-3.5 text-indigo-600" /> Target Board
                    </span>
                    <p className="text-slate-500 line-clamp-2">{niche.suggestedBoardName || 'Default Niche Board'}</p>
                  </div>
                </div>

                {/* Keyword Seeds */}
                {niche.keywords && niche.keywords.length > 0 && (
                  <div>
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-2">
                      <Key className="h-3.5 w-3.5 text-amber-500" /> Keyword Seeds for Concept Expansion
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {niche.keywords.map((seed) => (
                        <span
                          key={seed}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-medium"
                        >
                          {seed}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  onClick={() => handleDelete(niche.id, niche.name)}
                  disabled={deleteNicheMutation.isPending}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50 rounded dark:hover:bg-rose-950/30 transition cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete Niche
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Niche Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Create Audience Niche</h3>
            <p className="text-xs text-slate-500 mt-1 mb-4">
              Configure audience persona, seed keywords, and copywriting tone.
            </p>

            {formError && (
              <div className="mb-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-400">
                {formError}
              </div>
            )}

            <div className="mb-4 p-3 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" /> AI Auto-Fill from Website or Topic
                </span>
                <span className="text-[10px] text-indigo-600 dark:text-indigo-300">Manual edit always allowed</span>
              </div>
              <div className="flex gap-2">
                <select
                  value={selectedWebsiteId}
                  onChange={(e) => setSelectedWebsiteId(e.target.value)}
                  className="flex-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs dark:border-indigo-900 dark:bg-slate-950 dark:text-white outline-none"
                >
                  <option value="">Use typed Niche Name or pick Website...</option>
                  {websites.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.baseUrl})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAiAutoFill}
                  disabled={isAutoFilling}
                  className="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isAutoFilling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {isAutoFilling ? 'Filling...' : 'AI Auto-Fill'}
                </button>
              </div>
            </div>

            <form onSubmit={handleCreateNiche} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Niche Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sourdough Baking & Artisan Bread"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  placeholder="Focusing on wild yeast starters, hydration calculations, and scoring techniques."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Target Audience Profile</label>
                <input
                  type="text"
                  placeholder="Home bakers, culinary enthusiasts aged 25-55"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">Seed Keywords (comma-separated)</label>
                <input
                  type="text"
                  placeholder="sourdough recipe, artisan bread, bread scoring, dutch oven baking"
                  value={keywordsInput}
                  onChange={(e) => setKeywordsInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Brand Voice &amp; Tone</label>
                  <input
                    type="text"
                    value={toneOfVoice}
                    onChange={(e) => setToneOfVoice(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Suggested Pinterest Board</label>
                  <input
                    type="text"
                    placeholder="Sourdough & Artisan Bread Recipes"
                    value={suggestedBoardName}
                    onChange={(e) => setSuggestedBoardName(e.target.value)}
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
                  disabled={createNicheMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {createNicheMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Niche
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
