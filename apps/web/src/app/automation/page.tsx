'use client';

import React, { useState } from 'react';
import { Cpu, Plus, Play, Trash2, CheckCircle2, X, Loader2 } from 'lucide-react';
import {
  useAutomationRules,
  useCreateAutomationRule,
  useToggleAutomationRule,
  useRunAutomationRule,
  useDeleteAutomationRule,
  useCampaigns,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';

export default function AutomationPage() {
  const { data: rulesRes, isLoading, error, refetch } = useAutomationRules();
  const { data: campaignsRes } = useCampaigns();
  const createMutation = useCreateAutomationRule();
  const toggleMutation = useToggleAutomationRule();
  const runMutation = useRunAutomationRule();
  const deleteMutation = useDeleteAutomationRule();

  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [ruleName, setRuleName] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [ruleType, setRuleType] = useState('QUALITY_GATE_PROMOTION');
  const [minScore, setMinScore] = useState(85);
  const [formError, setFormError] = useState<string | null>(null);

  const rules = rulesRes?.data ?? [];
  const campaigns = campaignsRes?.data ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!campaignId) {
      setFormError('Please select a target campaign.');
      return;
    }
    try {
      await createMutation.mutateAsync({
        campaignId,
        name: ruleName,
        ruleType,
        configJson: { minQualityScore: Number(minScore), targetStatus: 'REVIEWED' },
        isEnabled: true,
      });
      setShowCreateModal(false);
      setRuleName('');
      setFeedbackMessage(`Automation rule '${ruleName}' created.`);
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create rule.');
    }
  };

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

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete automation rule '${name}'?`)) return;
    try {
      await deleteMutation.mutateAsync(id);
      setFeedbackMessage(`Rule '${name}' deleted.`);
      setTimeout(() => setFeedbackMessage(null), 3000);
    } catch (err: any) {
      alert(`Delete failed: ${err?.message || 'Unknown error'}`);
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
            Declarative workflow triggers: discovery &rarr; concept synthesis &rarr; quality gate &rarr; review promotion.
          </p>
        </div>

        <button
          onClick={() => {
            if (campaigns.length > 0 && !campaignId) setCampaignId(campaigns[0].id);
            setShowCreateModal(true);
          }}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create Automation Rule
        </button>
      </div>

      {/* Rules Grid or Empty State */}
      {rules.length === 0 ? (
        <EmptyState
          title="No Automation Rules Configured"
          description="Create an automation rule to automatically promote high-score Pin drafts or quarantine low-scoring generations."
          actionLabel="Create First Rule"
          onAction={() => {
            if (campaigns.length > 0 && !campaignId) setCampaignId(campaigns[0].id);
            setShowCreateModal(true);
          }}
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
                <div className="flex items-center gap-3 flex-wrap">
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{rule.name}</h3>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    TRIGGER: {rule.triggerEvent || rule.ruleType || rule.triggerType || 'QUALITY_GATE'}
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
                      Threshold &amp; Conditions:
                    </strong>
                    {JSON.stringify(rule.conditionsJson || rule.configJson || {})}
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                    <strong className="text-slate-800 dark:text-slate-200 block font-sans mb-0.5">
                      Action Strategy:
                    </strong>
                    {rule.actionsJson ? JSON.stringify(rule.actionsJson) : (rule.triggerEvent || 'QUALITY_GATE_PROMOTION')}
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
                      {rule.lastRunAt ? new Date(rule.lastRunAt).toLocaleString() : 'Updated on Run'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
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

                <button
                  onClick={() => handleDelete(rule.id, rule.name)}
                  disabled={deleteMutation.isPending}
                  className="p-2 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:border-slate-800 dark:hover:bg-slate-800 cursor-pointer"
                  title="Delete Rule"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Automation Rule Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Cpu className="h-5 w-5 text-blue-600" />
                Create Automation Rule
              </h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 text-xs border border-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Rule Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Promote High-Quality Drafts (85+)"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Target Campaign *
                </label>
                <select
                  required
                  value={campaignId}
                  onChange={(e) => setCampaignId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                >
                  <option value="">Select campaign...</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Rule Strategy
                  </label>
                  <select
                    value={ruleType}
                    onChange={(e) => setRuleType(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <option value="QUALITY_GATE_PROMOTION">Promote High Score (&ge; Min)</option>
                    <option value="LOW_QUALITY_QUARANTINE">Flag Weak Drafts (&lt; Min)</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Min Quality Score
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={99}
                    value={minScore}
                    onChange={(e) => setMinScore(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 p-2 dark:border-slate-800 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                >
                  {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
