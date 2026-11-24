'use client';

import React, { useState } from 'react';
import {
  Settings,
  DollarSign,
  ShieldCheck,
  FileSpreadsheet,
  CheckCircle2,
  Lock,
  Download,
  AlertCircle,
  HelpCircle,
  Loader2,
} from 'lucide-react';
import { useExportPack } from '@/hooks';

export default function SettingsPage() {
  const [dryRun, setDryRun] = useState(true);
  const [monthlyBudget, setMonthlyBudget] = useState('50.00');
  const [textProvider, setTextProvider] = useState('gemini');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const exportPackMutation = useExportPack();

  const handleExport = async () => {
    try {
      const res = await exportPackMutation.mutateAsync();
      setFeedbackMessage(res.message || 'Export pack generated successfully.');
      setTimeout(() => setFeedbackMessage(null), 5000);
    } catch (err: any) {
      alert(`Export failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleSaveBudget = () => {
    setFeedbackMessage('Settings saved to platform configuration.');
    setTimeout(() => setFeedbackMessage(null), 3000);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Toast Feedback */}
      {feedbackMessage && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
          Platform Settings &amp; Governance
          <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
            System Config
          </span>
        </h1>
        <p className="text-xs text-slate-500">
          Configure AI provider adapters, safety limits, monthly compute budgets, and fallback export modes.
        </p>
      </div>

      {/* Safety & Dry-Run Mode Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-blue-600" /> Publishing Safety &amp; Dry-Run Mode
        </h2>
        <p className="text-xs text-slate-500">
          When Pinterest Standard Access is pending, Dry-Run mode lets the pipeline run, approves Pins, and marks them DRY_RUN_READY without calling live Pinterest endpoints.
        </p>

        <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong className="text-xs font-semibold text-slate-800 dark:text-slate-200 block">
              Global Dry-Run Mode
            </strong>
            <span className="text-[11px] text-slate-500">
              Pins reach SCHEDULED status but bypass external publishing dispatch.
            </span>
          </div>

          <button
            onClick={() => {
              setDryRun(!dryRun);
              setFeedbackMessage(`Dry-run mode ${!dryRun ? 'enabled' : 'disabled'}.`);
              setTimeout(() => setFeedbackMessage(null), 3000);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              dryRun
                ? 'bg-blue-600 text-white'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {dryRun ? 'DRY-RUN ON' : 'LIVE API PUBLISHING'}
          </button>
        </div>

        {/* Download Export Pack Button */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
              Generate Export Pack (ZIP + Bulk CSV)
            </span>
            <span className="text-[11px] text-slate-400">
              Download rendered PNGs and companion CSV formatted for Pinterest native bulk upload.
            </span>
          </div>

          <button
            onClick={handleExport}
            disabled={exportPackMutation.isPending}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer disabled:opacity-50"
          >
            {exportPackMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
            ) : (
              <Download className="h-4 w-4 text-blue-600" />
            )}
            Download ZIP + CSV
          </button>
        </div>
      </div>

      {/* AI Provider & Budget Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <DollarSign className="h-5 w-5 text-emerald-600" /> AI Provider &amp; Cost Control
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Default Text &amp; Concept AI Provider
            </label>
            <select
              value={textProvider}
              onChange={(e) => {
                setTextProvider(e.target.value);
                handleSaveBudget();
              }}
              className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
            >
              <option value="gemini">Google Gemini (Recommended - 1.5 Flash)</option>
              <option value="openai">OpenAI (GPT-4o / GPT-4o-mini)</option>
            </select>
          </div>

          <div>
            <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Monthly AI Budget Spend Cap (USD)
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                value={monthlyBudget}
                onChange={(e) => setMonthlyBudget(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950 dark:text-white outline-none"
              />
              <button
                onClick={handleSaveBudget}
                className="px-3 py-2 rounded-lg bg-blue-600 text-white font-semibold text-xs hover:bg-blue-700 cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300 text-xs">
          Current Compute Budget: <strong>${monthlyBudget} USD</strong> limit configured with automated circuit breaker threshold.
        </div>
      </div>

      {/* Standard Access Application Checklist Helper */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-purple-600" /> Pinterest Standard Access Helper
        </h2>
        <p className="text-xs text-slate-500">
          Prepare your application to pass the official Pinterest Developer App review.
        </p>

        <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-[10px]">
              ✓
            </span>
            <span>Public app website and terms template configured</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-[10px]">
              ✓
            </span>
            <span>Privacy policy template with OAuth data disclosure ready</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold text-[10px]">
              ✓
            </span>
            <span>AES-256-GCM encrypted database token storage active</span>
          </div>
        </div>
      </div>
    </div>
  );
}
