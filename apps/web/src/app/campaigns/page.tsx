'use client';

import React, { useState } from 'react';
import { Megaphone, Plus, PauseCircle, PlayCircle, ShieldCheck, Target, Settings2 } from 'lucide-react';
import { DEMO_CAMPAIGNS, CampaignDto, ApprovalMode } from '@pinpilot/shared';

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<CampaignDto[]>(DEMO_CAMPAIGNS);

  const toggleCampaign = (id: string) => {
    setCampaigns((prev) =>
      prev.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c))
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Campaign Manager
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Configure website-to-niche routing, board mappings, daily publishing caps, and automation approval modes.
          </p>
        </div>

        <button
          onClick={() => alert('New Campaign configuration modal')}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Create Campaign
        </button>
      </div>

      {/* Campaigns List */}
      <div className="space-y-4">
        {campaigns.map((camp) => (
          <div
            key={camp.id}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6"
          >
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-3">
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{camp.name}</h3>
                <span
                  className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                    camp.approvalMode === ApprovalMode.QUALITY_GATED
                      ? 'bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-400'
                      : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-400'
                  }`}
                >
                  {camp.approvalMode.replace('_', ' ')}
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                    camp.isActive
                      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {camp.isActive ? 'Active' : 'Paused'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                <span>Website: <strong className="text-slate-800 dark:text-slate-200">{camp.websiteName}</strong></span>
                <span>•</span>
                <span>Niche: <strong className="text-slate-800 dark:text-slate-200">{camp.nicheName}</strong></span>
                <span>•</span>
                <span>Daily Cap: <strong className="text-slate-800 dark:text-slate-200">{camp.dailyPinCap} pins/day</strong></span>
                <span>•</span>
                <span>Min Quality Score: <strong className="text-slate-800 dark:text-slate-200">{camp.qualityThreshold} / 100</strong></span>
              </div>

              <div className="text-[11px] text-slate-400 font-mono">
                UTM: {camp.utmTemplate}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right mr-2 hidden sm:block">
                <span className="text-xs text-slate-400 block">Scheduled Slots</span>
                <span className="text-base font-bold text-slate-800 dark:text-slate-200">{camp.scheduledPinsCount} pins</span>
              </div>

              <button
                onClick={() => toggleCampaign(camp.id)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition ${
                  camp.isActive
                    ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                }`}
              >
                {camp.isActive ? (
                  <>
                    <PauseCircle className="h-4 w-4" /> Pause Campaign
                  </>
                ) : (
                  <>
                    <PlayCircle className="h-4 w-4" /> Resume Campaign
                  </>
                )}
              </button>

              <button
                onClick={() => alert('Campaign Settings Drawer')}
                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                title="Configure Campaign"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
