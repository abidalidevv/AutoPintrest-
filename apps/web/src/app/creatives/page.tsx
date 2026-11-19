'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Images,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Eye,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import { DEMO_CREATIVES, PinCreativeDto, PinStatus } from '@pinpilot/shared';

export default function CreativesPage() {
  const [creatives, setCreatives] = useState<PinCreativeDto[]>(DEMO_CREATIVES);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  const filtered = creatives.filter((c) => {
    const matchStatus = statusFilter === 'ALL' || c.status === statusFilter;
    const matchSearch =
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.campaignName?.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Creative Asset Library
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            All rendered Pin graphics, AI-synthesized copy variations, and historical asset records.
          </p>
        </div>

        <Link
          href="/studio"
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
        >
          <Sparkles className="h-4 w-4" />
          Create New Assets
        </Link>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          {['ALL', 'NEEDS_REVIEW', 'APPROVED', 'SCHEDULED', 'PUBLISHED', 'REJECTED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition shrink-0 ${
                statusFilter === st
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search titles or campaigns..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Creative Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
        {filtered.map((c) => (
          <div
            key={c.id}
            className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col justify-between group hover:border-slate-300 transition"
          >
            <div>
              {/* 2:3 Aspect Ratio Image Frame */}
              <div className="relative aspect-[2/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                <img src={c.imageUrl} alt={c.title} className="h-full w-full object-cover group-hover:scale-105 transition duration-300" />
                <div className="absolute top-2 left-2 flex flex-col gap-1">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-black/70 text-white backdrop-blur-sm">
                    {c.templateId}
                  </span>
                </div>
                <div className="absolute top-2 right-2">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-600 text-white shadow">
                    {c.qualityScore} / 100
                  </span>
                </div>
              </div>

              {/* Card Meta */}
              <div className="p-4 space-y-1.5">
                <span className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider block">
                  {c.campaignName}
                </span>
                <h3 className="font-bold text-xs text-slate-900 dark:text-white line-clamp-2 leading-snug">
                  {c.title}
                </h3>
                <p className="text-[11px] text-slate-500 line-clamp-2">{c.description}</p>
              </div>
            </div>

            {/* Footer Status & Actions */}
            <div className="p-4 pt-0 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 mt-2">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                  c.status === 'APPROVED' || c.status === 'SCHEDULED'
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                }`}
              >
                {c.status}
              </span>

              <div className="flex items-center gap-1">
                <Link
                  href="/review"
                  className="p-1.5 rounded-md hover:bg-slate-100 text-slate-500 dark:hover:bg-slate-800"
                  title="Inspect in Review Queue"
                >
                  <Eye className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
