'use client';

import React, { useState } from 'react';
import {
  Clock,
  Play,
  RotateCcw,
  XCircle,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
} from 'lucide-react';
import { DEMO_SCHEDULED_PINS, ScheduledPinDto, PinStatus } from '@pinpilot/shared';

export default function QueuePage() {
  const [queue, setQueue] = useState<ScheduledPinDto[]>(DEMO_SCHEDULED_PINS);

  const handlePublishNow = (id: string) => {
    alert(`Pin job [${id}] dispatched immediately through background worker.`);
  };

  const handleCancel = (id: string) => {
    setQueue((prev) => prev.filter((p) => p.id !== id));
    alert(`Pin job [${id}] cancelled.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Publishing Queue &amp; Worker Logs
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Persistent BullMQ execution queue backed by PostgreSQL. Idempotent dispatch and transient retry tracking.
          </p>
        </div>

        <button
          onClick={() => alert('Worker queue reconciled with database records.')}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 shadow-sm"
        >
          <RefreshCw className="h-4 w-4" />
          Reconcile Queue
        </button>
      </div>

      {/* Queue Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
            {queue.length} Scheduled Jobs in Queue
          </span>
          <span className="text-[11px] text-slate-400">
            Worker Status: <strong className="text-emerald-600">Active &amp; Listening</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/40">
                <th className="p-3.5">Target Publish Time</th>
                <th className="p-3.5">Pin Title</th>
                <th className="p-3.5">Target Board</th>
                <th className="p-3.5">Idempotency Key</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {queue.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                  <td className="p-3.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {new Date(job.scheduledFor).toLocaleString()}
                  </td>
                  <td className="p-3.5 max-w-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {job.creative?.title}
                  </td>
                  <td className="p-3.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {job.boardName}
                  </td>
                  <td className="p-3.5 font-mono text-[10px] text-slate-400">
                    idem_{job.id.slice(0, 10)}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                        job.status === PinStatus.SCHEDULED
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                          : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
                      }`}
                    >
                      {job.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        onClick={() => handlePublishNow(job.id)}
                        className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px] dark:bg-blue-950 dark:text-blue-400"
                        title="Bypass schedule and publish now"
                      >
                        Publish Now
                      </button>
                      <button
                        onClick={() => handleCancel(job.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 transition"
                        title="Cancel job"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
