'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  FileText,
  Palette,
  CheckCircle2,
  RefreshCw,
  Eye,
  Sliders,
  Send,
  Layers,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import {
  DEMO_ARTICLES,
  DEMO_CAMPAIGNS,
  DEMO_CREATIVES,
  ArticleDto,
} from '@pinpilot/shared';

export default function StudioPage() {
  const [selectedArticleId, setSelectedArticleId] = useState(DEMO_ARTICLES[0].id);
  const [conceptCount, setConceptCount] = useState(5);
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeTab, setActiveTab] = useState<'concepts' | 'preview'>('preview');

  const article = DEMO_ARTICLES.find((a) => a.id === selectedArticleId) || DEMO_ARTICLES[0];
  const creative = DEMO_CREATIVES[0];

  const handleGenerate = () => {
    setIsGenerating(true);
    setTimeout(() => {
      setIsGenerating(false);
      alert(`AI Studio synthesized ${conceptCount} unique concepts and rendered templates!`);
    }, 1200);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            AI Content Studio
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Synthesize 8–15 distinct Pinterest concepts, craft SEO copy, and render high-resolution 2:3 template assets.
          </p>
        </div>

        <button
          onClick={handleGenerate}
          disabled={isGenerating}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm shadow-blue-500/20"
        >
          <Sparkles className={`h-4 w-4 ${isGenerating ? 'animate-spin' : ''}`} />
          {isGenerating ? 'Synthesizing...' : `Generate ${conceptCount} Distinct Pins`}
        </button>
      </div>

      {/* Main Grid: Controls & Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Article & Pipeline Parameters (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Article Selection Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <label className="block text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              1. Source Article
            </label>
            <select
              value={selectedArticleId}
              onChange={(e) => setSelectedArticleId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-800 dark:bg-slate-950 dark:text-white"
            >
              {DEMO_ARTICLES.map((art) => (
                <option key={art.id} value={art.id}>
                  {art.title}
                </option>
              ))}
            </select>

            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-600 dark:text-slate-400 space-y-1">
              <span className="font-semibold block text-slate-800 dark:text-slate-200">Article Context:</span>
              <p className="line-clamp-2">{article.excerpt}</p>
              <div className="pt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>{article.wordCount} words</span>
                <span className="text-emerald-600 font-semibold">200 OK Verified</span>
              </div>
            </div>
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
                <span className="text-[11px] font-semibold text-slate-500 block">Active Provider</span>
                <strong className="text-slate-800 dark:text-slate-200">Google Gemini 1.5 Flash</strong>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <span className="text-[11px] font-semibold text-slate-500 block">Est. AI Cost</span>
                <strong className="text-emerald-600 font-bold">$0.0014 USD</strong>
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
                <span className="text-xs text-slate-400">Ratio 2:3 (1000×1500) • Template: {creative.templateId}</span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Gate Score: {creative.qualityScore} / 100
                </span>
              </div>
            </div>

            {/* Split Preview: Visual Image (Left) + Editable Copy (Right) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {/* Visual Card (2:3 Aspect Ratio) */}
              <div className="relative aspect-[2/3] w-full rounded-xl overflow-hidden border border-slate-200 shadow-md dark:border-slate-800 group">
                <img
                  src={creative.imageUrl}
                  alt={creative.title}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex flex-col justify-end p-5">
                  <div className="bg-white/95 backdrop-blur-sm rounded-lg p-3 shadow-lg">
                    <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider block">
                      ARTISAN HEARTH BAKERY
                    </span>
                    <h4 className="text-xs font-bold text-slate-900 line-clamp-2 mt-0.5 leading-snug">
                      {creative.title}
                    </h4>
                  </div>
                </div>
              </div>

              {/* Editable Copy Details */}
              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Pin Title (≤ 100 chars)
                  </label>
                  <input
                    type="text"
                    defaultValue={creative.title}
                    className="w-full rounded-lg border border-slate-200 p-2 font-medium text-xs dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Pin Description (≤ 500 chars)
                  </label>
                  <textarea
                    rows={4}
                    defaultValue={creative.description}
                    className="w-full rounded-lg border border-slate-200 p-2 text-xs font-normal dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Alt Text (Accessibility & SEO)
                  </label>
                  <input
                    type="text"
                    defaultValue={creative.altText || ''}
                    className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Tracked Destination URL
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={creative.destinationUrl}
                    className="w-full rounded-lg border border-slate-100 bg-slate-50 p-2 text-[11px] font-mono text-slate-500 dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>

            {/* Quality Score Insights */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-xs space-y-1.5 border border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" /> Quality Gate Reasons (Score 92/100):
              </span>
              <ul className="list-disc list-inside text-slate-500 text-[11px] space-y-0.5">
                {creative.qualityBreakdown?.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>

            {/* Action Bar */}
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => alert('Sending to Review Queue with status NEEDS_REVIEW')}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Send to Review Queue
              </button>
              <button
                onClick={() => alert('Approved and scheduled into next available slot!')}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white shadow-sm"
              >
                Approve & Schedule
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
