'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  CheckCheck,
  Sparkles,
  Loader2,
} from 'lucide-react';
import {
  useCreatives,
  useApproveCreative,
  useRejectCreative,
  useBulkActionCreatives,
} from '@/hooks';
import { LoadingState, ErrorState } from '@/components/StatusStates';
import { resolveAssetUrl } from '@/lib/api-client';

export default function ReviewQueuePage() {
  const {
    data: draftsRes,
    isLoading: isDraftsLoading,
    error: draftsError,
    refetch: refetchDrafts,
  } = useCreatives({ status: 'DRAFT' });
  const {
    data: needsReviewRes,
    isLoading: isNeedsReviewLoading,
    refetch: refetchNeedsReview,
  } = useCreatives({ status: 'NEEDS_REVIEW' });

  const isLoading = isDraftsLoading || isNeedsReviewLoading;
  const error = draftsError;
  const refetch = async () => {
    await Promise.all([refetchDrafts(), refetchNeedsReview()]);
  };

  const approveMutation = useApproveCreative();
  const rejectMutation = useRejectCreative();
  const bulkActionMutation = useBulkActionCreatives();

  const [currentIndex, setCurrentIndex] = useState(0);

  const pendingCreatives = [
    ...(draftsRes?.data ?? []),
    ...(needsReviewRes?.data ?? []).filter(
      (n) => !(draftsRes?.data ?? []).some((d) => d.id === n.id),
    ),
  ];
  const active = pendingCreatives[currentIndex] || pendingCreatives[0];

  const handleApprove = async (id: string) => {
    try {
      await approveMutation.mutateAsync(id);
      if (currentIndex >= pendingCreatives.length - 1 && currentIndex > 0) {
        setCurrentIndex(currentIndex - 1);
      }
    } catch (err: any) {
      alert(`Approval failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleReject = async (id: string) => {
    const reason = prompt('Please enter a rejection reason (optional):');
    try {
      await rejectMutation.mutateAsync({ id, reason: reason || undefined });
      if (currentIndex >= pendingCreatives.length - 1 && currentIndex > 0) {
        setCurrentIndex(currentIndex - 1);
      }
    } catch (err: any) {
      alert(`Rejection failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleApproveAll = async () => {
    if (pendingCreatives.length === 0) return;
    const ids = pendingCreatives.map((c) => c.id);
    try {
      await bulkActionMutation.mutateAsync({ ids, action: 'APPROVE' });
      setCurrentIndex(0);
    } catch (err: any) {
      alert(`Bulk approval failed: ${err?.message || 'Unknown error'}`);
    }
  };

  // Keyboard shortcut listener (A: Approve, R: Reject, Left/Right: Navigate)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!active) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'a' || e.key === 'A') {
        handleApprove(active.id);
      } else if (e.key === 'r' || e.key === 'R') {
        handleReject(active.id);
      } else if (e.key === 'ArrowRight' && currentIndex < pendingCreatives.length - 1) {
        setCurrentIndex((i) => i + 1);
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        setCurrentIndex((i) => i - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, currentIndex, pendingCreatives.length]);

  if (isLoading) {
    return <LoadingState message="Fetching pending approval queue from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load review queue.'}
        onRetry={refetch}
      />
    );
  }

  if (!active || pendingCreatives.length === 0) {
    return (
      <div className="space-y-6 max-w-4xl mx-auto">
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950/50 mx-auto">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">Review Queue Is Clean!</h2>
          <p className="mt-2 text-sm text-slate-500 max-w-md mx-auto">
            All generated creatives have been reviewed and dispatched to the publishing scheduler.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href="/studio"
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm"
            >
              <Sparkles className="h-4 w-4" />
              Generate More Pins in AI Studio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header & Bulk Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Human Quality Review Queue
            <span className="text-xs bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded-full dark:bg-amber-950 dark:text-amber-400">
              {pendingCreatives.length} Pending ({currentIndex + 1} of {pendingCreatives.length})
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Verify Pin relevance, typography legibility, and destination URL before scheduling.
          </p>
        </div>

        {/* Keyboard Shortcuts Hint & Navigation */}
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
            <span>Shortcuts:</span>
            <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 font-mono text-[10px]">A</kbd> Approve
            <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 font-mono text-[10px]">R</kbd> Reject
          </div>

          <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5">
            <button
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              disabled={currentIndex === 0}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold px-2">
              {currentIndex + 1}/{pendingCreatives.length}
            </span>
            <button
              onClick={() => setCurrentIndex((i) => Math.min(pendingCreatives.length - 1, i + 1))}
              disabled={currentIndex >= pendingCreatives.length - 1}
              className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            onClick={handleApproveAll}
            disabled={bulkActionMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white shadow-sm cursor-pointer disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            Approve All ({pendingCreatives.length})
          </button>
        </div>
      </div>

      {/* Main Review Inspection Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Left: Large 2:3 High-Res Graphic Preview (5 cols) */}
        <div className="md:col-span-5 flex flex-col items-center">
          <div className="relative aspect-[2/3] w-full max-w-sm rounded-xl overflow-hidden border border-slate-200 shadow-xl dark:border-slate-800 bg-slate-100 dark:bg-slate-800">
            {active.imageUrl ? (
              <img src={resolveAssetUrl(active.imageUrl)} alt={active.title} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full flex items-center justify-center text-xs text-slate-400 font-bold">
                2:3 PIN PREVIEW
              </div>
            )}
            <div className="absolute top-3 left-3">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/75 text-white backdrop-blur-sm">
                Concept #{active.conceptNumber || 1}
              </span>
            </div>
            <div className="absolute bottom-3 right-3">
              <span className="text-xs font-bold px-2.5 py-1 rounded bg-blue-600 text-white shadow-lg">
                Score: {active.qualityScore ?? 85} / 100
              </span>
            </div>
          </div>
          <span className="text-[11px] text-slate-400 mt-2">Exact 2:3 Pinterest format (1000×1500)</span>
        </div>

        {/* Right: Inspection, Score Breakdown & Action Controls (7 cols) */}
        <div className="md:col-span-7 space-y-5">
          {/* Status & Campaign */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 block">
                {active.campaign?.name || 'Active Campaign'}
              </span>
              <span className="text-[11px] text-slate-400">
                Source Article: {active.article?.title || 'Ingested Article'}
              </span>
            </div>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400">
              Needs Review
            </span>
          </div>

          {/* Copy Details */}
          <div className="space-y-3 text-xs">
            <div>
              <span className="font-semibold text-slate-500 block">Pin Title (≤ 100 chars):</span>
              <p className="font-bold text-sm text-slate-900 dark:text-white mt-0.5">{active.title}</p>
            </div>

            <div>
              <span className="font-semibold text-slate-500 block">Pin Description (≤ 500 chars):</span>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed mt-0.5">{active.description}</p>
            </div>

            <div>
              <span className="font-semibold text-slate-500 block">Tracked Destination URL:</span>
              <p className="font-mono text-[11px] text-slate-400 truncate mt-0.5">{active.destinationUrl}</p>
            </div>
          </div>

          {/* Automated Quality Gate Detailed Breakdown */}
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Automated Quality Gate Audit
              </span>
              <span className="font-bold text-blue-600">{active.qualityScore ?? active.qualityCheck?.totalScore ?? 85} / 100 pts</span>
            </div>

            {active.qualityCheck ? (
              <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <div>Relevance: <strong>{active.qualityCheck.relevanceScore}/15</strong></div>
                <div>Accuracy: <strong>{active.qualityCheck.accuracyScore}/15</strong></div>
                <div>Visual: <strong>{active.qualityCheck.visualScore}/15</strong></div>
                <div>Copy: <strong>{active.qualityCheck.copyScore}/15</strong></div>
                <div>Keyword: <strong>{active.qualityCheck.keywordScore}/15</strong></div>
                <div>Technical: <strong>{active.qualityCheck.technicalScore}/15</strong></div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <div>• Destination Relevance: <strong>Pending audit</strong></div>
                <div>• Technical 200 OK: <strong>Checked on publish</strong></div>
              </div>
            )}

            {(active.rejectionReason || (active.qualityCheck?.hardFails?.length ?? 0) > 0) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200 space-y-1">
                {active.rejectionReason && (
                  <p>
                    <strong>Hold &amp; Remediation:</strong> {active.rejectionReason}
                  </p>
                )}
                {(active.qualityCheck?.hardFails?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {active.qualityCheck!.hardFails.map((flag) => (
                      <span key={flag} className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-mono text-[10px] dark:bg-rose-950 dark:text-rose-300">
                        {flag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(active.qualityCheck?.reasons?.length ?? 0) > 0 && (
              <ul className="space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400 list-disc pl-4">
                {active.qualityCheck!.reasons.slice(0, 4).map((reason, idx) => (
                  <li key={idx}>{reason}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Action Decision Buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => handleReject(active.id)}
              disabled={rejectMutation.isPending}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400 transition cursor-pointer"
            >
              <XCircle className="h-4 w-4" /> Reject (R)
            </button>

            <button
              onClick={() => handleApprove(active.id)}
              disabled={approveMutation.isPending}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 transition cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" /> Approve &amp; Queue (A)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
