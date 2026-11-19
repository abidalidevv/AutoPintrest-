'use client';

import React, { useState } from 'react';
import { Cpu, Plus, Play, ShieldAlert, Sparkles, Sliders, CheckCircle2 } from 'lucide-react';
import { DEMO_AUTOMATION_RULES, AutomationRuleDto } from '@pinpilot/shared';

export default function AutomationPage() {
  const [rules, setRules] = useState<AutomationRuleDto[]>(DEMO_AUTOMATION_RULES);

  const toggleRule = (id: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isEnabled: !r.isEnabled } : r))
    );
  };

  const handleRunOnce = (name: string) => {
    alert(`Rule '${name}' executed once in dry-run verification mode.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Automation Rules &amp; Winner Loop
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Declarative workflow triggers: discovery &rarr; concept synthesis &rarr; quality gate &rarr; auto-schedule.
          </p>
        </div>

        <button
          onClick={() => alert('New Automation Rule builder')}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
        >
          <Plus className="h-4 w-4" />
          Create New Rule
        </button>
      </div>

      {/* Rules Grid */}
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
                  EVENT: {rule.triggerEvent}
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
                  <strong className="text-slate-800 dark:text-slate-200 block font-sans mb-0.5">IF (Conditions):</strong>
                  {JSON.stringify(rule.conditionsJson, null, 2)}
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 text-slate-600 dark:text-slate-400 font-mono text-[11px]">
                  <strong className="text-slate-800 dark:text-slate-200 block font-sans mb-0.5">THEN (Actions):</strong>
                  {JSON.stringify(rule.actionsJson, null, 2)}
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs text-slate-500 pt-1">
                <span>Spend Limit: <strong>${rule.maxSpendUsd?.toFixed(2)} USD</strong></span>
                <span>•</span>
                <span>Current Month Spend: <strong>${rule.currentSpendUsd.toFixed(2)} USD</strong></span>
                <span>•</span>
                <span>Execution Count: <strong>{rule.runCount} runs</strong></span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => handleRunOnce(rule.name)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"
              >
                <Play className="h-3.5 w-3.5" />
                Run Once
              </button>

              <button
                onClick={() => toggleRule(rule.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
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
    </div>
  );
}
