'use client';

import React, { useState } from 'react';
import { Cpu, Plus, Play, ShieldAlert, Sparkles, Sliders, CheckCircle2, Loader2 } from 'lucide-react';
import {
  useAutomationRules,
  useToggleAutomationRule,
  useRunAutomationRule,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';

export default function AutomationPage() {
  const { data: rulesRes, isLoading, error, refetch } = useAutomationRules();
  const toggleMutation = useToggleAutomationRule();
  const runMutation = useRunAutomationRule();
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const rules = rulesRes?.data ?? [];

  const handleToggle = async (id: string) => {
    try {
      const res = await toggleMutation.mutateAsync(id);
      setFeedbackMessage(
        `Rule '${res.rule.name}' is now ${res.rule.isEnabled ? 'Enabled' : 'Disabled'}.`,
      );
      setTimeout(() => setFeedbackMessage(null), 3000);
    } catch (err: any) {
      alert(`Toggle failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleRunOnce = async (id: string, name: string) => {
    try {
      const res = await runMutation.mutateAsync(id);
      setFeedbackMessage(res.message || `Rule '${name}' executed.`);
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      alert(`Execution failed: ${err?.message || 'Unknown error'}`);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching automation rules from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load automation rules.'}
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
            Automation Rules &amp; Winner Loop
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {rules.length} Configured
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Declarative workflow triggers: discovery &rarr; concept synthesis &rarr; quality gate &rarr; auto-schedule.
          </p>
        </div>
      </div>

      {/* Rules Grid or Empty State */}
      {rules.length === 0 ? (
        <EmptyState
          title="No Automation Rules Configured"
          description="Automation rules automatically trigger concept generation and scheduling when new articles are ingested or high CTR winner pins are detected."
          actionLabel="View Active Campaigns"
          onAction={() => (window.location.href = '/campaigns')}
          icon={Cpu}
        />
      ) : (
        <div className="space-y-4">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
            >
              <div className="space-y-2 flex-1">
                <div className="flex items-center gap-3">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{rule.name}</h3>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    TRIGGER: {rule.triggerType}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      rule.isEnabled
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {rule.isEnabled ? 'ENABLED' : 'DISABLED'}
                  </span>
                </div>

                {/* Conditions & Actions Preview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                    <strong className="text-slate-800 dark:text-slate-200 block font-sans mb-0.5">
                      Conditions:
                    </strong>
                    {JSON.stringify(rule.conditionsJson, null, 2)}
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                    <strong className="text-slate-800 dark:text-slate-200 block font-sans mb-0.5">
                      Action Type:
                    </strong>
                    {rule.actionType}
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-500 pt-1">
                  <span>
                    Campaign: <strong>{rule.campaign?.name || 'Linked Campaign'}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Execution Count: <strong>{rule.runCount} runs</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Last Triggered:{' '}
                    <strong>
                      {rule.lastRunAt ? new Date(rule.lastRunAt).toLocaleString() : 'Never'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={() => handleRunOnce(rule.id, rule.name)}
                  disabled={runMutation.isPending}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  Run Once
                </button>

                <button
                  onClick={() => handleToggle(rule.id)}
                  disabled={toggleMutation.isPending}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    rule.isEnabled
                      ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {rule.isEnabled ? 'Disable' : 'Enable Rule'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
