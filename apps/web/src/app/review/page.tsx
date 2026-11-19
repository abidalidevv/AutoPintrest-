'use client';

import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  Edit3,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  ChevronRight,
  Sliders,
  CheckCheck,
} from 'lucide-react';
import { DEMO_CREATIVES, PinCreativeDto, PinStatus } from '@pinpilot/shared';

export default function ReviewQueuePage() {
  const [creatives, setCreatives] = useState<PinCreativeDto[]>(DEMO_CREATIVES);
  const [currentIndex, setCurrentIndex] = useState(0);

  const active = creatives[currentIndex] || creatives[0];

  const handleApprove = (id: string) => {
    setCreatives((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: PinStatus.APPROVED } : c))
    );
    if (currentIndex < creatives.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const handleReject = (id: string) => {
    setCreatives((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: PinStatus.REJECTED } : c))
    );
    if (currentIndex < creatives.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  // Keyboard shortcut listener (A: Approve, R: Reject)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!active) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'a' || e.key === 'A') {
        handleApprove(active.id);
      } else if (e.key === 'r' || e.key === 'R') {
        handleReject(active.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, currentIndex]);

  if (!active || creatives.length === 0) {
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
            <button
              onClick={() => setCreatives(DEMO_CREATIVES)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white shadow-sm"
            >
              Reset Demo Queue
            </button>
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
              {creatives.filter((c) => c.status === PinStatus.NEEDS_REVIEW).length} Pending Review
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Verify Pin relevance, typography legibility, and destination URL before scheduling.
          </p>
        </div>

        {/* Keyboard Shortcuts Hint & Bulk Approve */}
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-500 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-lg">
            <span>Shortcuts:</span>
            <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 font-mono text-[10px]">A</kbd> Approve
            <kbd className="px-1.5 py-0.5 bg-white dark:bg-slate-700 rounded border border-slate-300 dark:border-slate-600 font-mono text-[10px]">R</kbd> Reject
          </div>

          <button
            onClick={() => {
              setCreatives((prev) => prev.map((c) => ({ ...c, status: PinStatus.APPROVED })));
              alert('All pending creatives approved for scheduling!');
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white shadow-sm"
          >
            <CheckCheck className="h-4 w-4" />
            Approve All
          </button>
        </div>
      </div>

      {/* Main Review Inspection Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 grid grid-cols-1 md:grid-cols-12 gap-8">
        {/* Left: Large 2:3 High-Res Graphic Preview (5 cols) */}
        <div className="md:col-span-5 flex flex-col items-center">
          <div className="relative aspect-[2/3] w-full max-w-sm rounded-xl overflow-hidden border border-slate-200 shadow-xl dark:border-slate-800">
            <img src={active.imageUrl} alt={active.title} className="h-full w-full object-cover" />
            <div className="absolute top-3 left-3">
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/75 text-white backdrop-blur-sm">
                {active.templateId}
              </span>
            </div>
            <div className="absolute bottom-3 right-3">
              <span className="text-xs font-bold px-2.5 py-1 rounded bg-blue-600 text-white shadow-lg">
                Score: {active.qualityScore} / 100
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
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 block">{active.campaignName}</span>
              <span className="text-[11px] text-slate-400">Source: {active.articleTitle}</span>
            </div>
            <span
              className={`text-xs font-bold px-2.5 py-0.5 rounded ${
                active.status === PinStatus.APPROVED
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
              }`}
            >
              Status: {active.status}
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
              <span className="font-semibold text-slate-500 block">Alt Text (Accessibility):</span>
              <p className="text-slate-500 italic mt-0.5">{active.altText}</p>
            </div>

            <div>
              <span className="font-semibold text-slate-500 block">Tracked Destination:</span>
              <p className="font-mono text-[11px] text-slate-400 truncate mt-0.5">{active.destinationUrl}</p>
            </div>
          </div>

          {/* Automated Quality Gate Detailed Breakdown */}
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Quality Gate Audit Breakdown
              </span>
              <span className="font-bold text-blue-600">{active.qualityScore} / 100 pts</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
              <div>• Destination Relevance: <strong>24 / 25</strong></div>
              <div>• Content Accuracy: <strong>19 / 20</strong></div>
              <div>• Visual Legibility: <strong>14 / 15</strong></div>
              <div>• Keyword Positioning: <strong>10 / 10</strong></div>
              <div>• Originality (Zero Duplicate): <strong>6 / 10</strong></div>
              <div>• Technical 200 OK: <strong>5 / 5</strong></div>
            </div>

            <div className="pt-1 text-[11px] text-slate-500 border-t border-slate-200/60 dark:border-slate-800">
              <strong>Evaluation Notes:</strong> {active.qualityBreakdown?.reasons[0]}
            </div>
          </div>

          {/* Action Decision Buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleReject(active.id)}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-400 transition"
              >
                <XCircle className="h-4 w-4" /> Reject (R)
              </button>
              <button
                onClick={() => alert('Inline Copy & Template Editor Drawer')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300"
              >
                <Edit3 className="h-4 w-4" /> Edit Copy (E)
              </button>
            </div>

            <button
              onClick={() => handleApprove(active.id)}
              className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md shadow-emerald-500/20 transition"
            >
              <CheckCircle2 className="h-4 w-4" /> Approve &amp; Queue (A)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
