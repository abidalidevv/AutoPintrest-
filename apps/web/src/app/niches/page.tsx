'use client';

import React, { useState } from 'react';
import { Target, Plus, Key, Palette, MessageSquare, AlertCircle } from 'lucide-react';
import { DEMO_NICHES, NicheDto } from '@pinpilot/shared';

export default function NichesPage() {
  const [niches] = useState<NicheDto[]>(DEMO_NICHES);
  const [showAddModal, setShowAddModal] = useState(false);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Niche & Brand Voice Manager
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Define distinct audience personas, typography moods, seed keywords, and tone for AI copywriting.
          </p>
        </div>

        <button
          onClick={() => setShowAddModal(true)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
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

      {/* Niches Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {niches.map((niche) => (
          <div
            key={niche.id}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{niche.name}</h3>
                <p className="text-xs text-slate-500 mt-1">{niche.description}</p>
              </div>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400">
                {niche.targetCountry} ({niche.language})
              </span>
            </div>

            {/* Audience Persona */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-xs space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Target Audience Profile:</span>
              <p className="text-slate-600 dark:text-slate-400">{niche.audienceProfile}</p>
            </div>

            {/* Brand Voice & Visual Style */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1">
                  <MessageSquare className="h-3.5 w-3.5 text-blue-600" /> Brand Voice
                </span>
                <p className="text-slate-500 line-clamp-2">{niche.brandVoice}</p>
              </div>

              <div className="p-3 rounded-lg border border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1">
                  <Palette className="h-3.5 w-3.5 text-indigo-600" /> Visual Aesthetic
                </span>
                <p className="text-slate-500 line-clamp-2">{niche.visualStyle}</p>
              </div>
            </div>

            {/* Keyword Seeds */}
            <div>
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-2">
                <Key className="h-3.5 w-3.5 text-amber-500" /> Keyword Seeds for Concept Expansion
              </span>
              <div className="flex flex-wrap gap-1.5">
                {niche.keywordSeeds.map((seed) => (
                  <span
                    key={seed}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-medium"
                  >
                    {seed}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
