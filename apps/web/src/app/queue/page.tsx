'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  Play,
  XCircle,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  Sparkles,
  Pause,
  Download,
  AlertCircle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import {
  usePublishingQueue,
  usePublishNowPin,
  useCancelScheduledPin,
  usePauseAll,
  useResumeAll,
  useExternalReceipts,
} from '@/hooks';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';
import { resolveAssetUrl } from '@/lib/api-client';
import { publishingApi } from '@/lib/api/publishing.api';

export default function QueuePage() {
  const { data: queueRes, isLoading, error, refetch } = usePublishingQueue();
  const publishNowMutation = usePublishNowPin();
  const cancelMutation = useCancelScheduledPin();
  const pauseAllMutation = usePauseAll();
  const resumeAllMutation = useResumeAll();
  const { data: receiptsRes } = useExternalReceipts();
  const latestReceipt = receiptsRes?.data?.[0];

  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [runningAutopilot, setRunningAutopilot] = useState(false);

  const queue = queueRes?.data ?? [];
  const isPausedAll = queueRes?.isPausedAll ?? true;

  const handlePublishNow = async (pinId: string) => {
    setActivePinId(pinId);
    try {
      const res = await publishNowMutation.mutateAsync(pinId);
      setActionFeedback(res.status === 'DRY_RUN_READY'
        ? 'Simulation complete. No Pin was sent.'
        : res.success && res.status === 'PUBLISHED' && res.externalPinId
          ? 'Published to Pinterest. ID ' + res.externalPinId
          : res.status === 'AUTH_REQUIRED'
            ? 'Reconnect Pinterest before scheduling again.'
            : 'No publication confirmed. Status ' + res.status);
      setTimeout(() => setActionFeedback(null), 5000);
    } catch (err: any) {
      alert(`Publish dispatch failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setActivePinId(null);
    }
  };

  const handleCancel = async (pinId: string) => {
    if (!confirm('Are you sure you want to cancel this scheduled pin dispatch?')) return;
    setActivePinId(pinId);
    try {
      await cancelMutation.mutateAsync(pinId);
      setActionFeedback('Schedule cancelled. Check other bookings before editing this creative.');
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      alert(`Cancel failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setActivePinId(null);
    }
  };

  const handleTogglePause = async () => {
    try {
      if (isPausedAll) {
        await resumeAllMutation.mutateAsync();
        setActionFeedback('Publishing schedule resumed.');
      } else {
        await pauseAllMutation.mutateAsync();
        setActionFeedback('All scheduled dispatches suspended.');
      }
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      alert(`Operation failed: ${err?.message}`);
    }
  };

  const handleExportPack = async () => {
    if (!latestReceipt) return;
    try {
      const res = await publishingApi.downloadReceiptCsv(latestReceipt.batchId);
      const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pinpilot-receipt-${latestReceipt.batchId.slice(0, 8)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setActionFeedback(`Downloaded ${res.totalItems} item(s) from verified CSV receipt.`);
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      alert(`CSV receipt download failed: ${err?.message}`);
    }
  };

  const handleRunAutopilot = async () => {
    setRunningAutopilot(true);
    try {
      const res = await publishingApi.runAutopilot();
      setActionFeedback(res.message);
      refetch();
      setTimeout(() => setActionFeedback(null), 5000);
    } catch (err: any) {
      alert(`Autopilot run failed: ${err?.message}`);
    } finally {
      setRunningAutopilot(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching worker execution queue from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load publishing queue.'}
        onRetry={refetch}
      />
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Toast Feedback */}
      {actionFeedback && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 text-xs dark:bg-blue-950/40 dark:border-blue-900 dark:text-blue-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
          <span>{actionFeedback}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Publishing Queue &amp; Worker Engine
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {queue.length} In Queue
            </span>
            {isPausedAll && (
              <span className="text-xs bg-amber-100 text-amber-800 font-semibold px-2 py-0.5 rounded-full dark:bg-amber-950 dark:text-amber-300">
                GLOBAL PAUSED
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500">
            Persistent BullMQ scheduling engine backed by PostgreSQL. Idempotent dispatch, circuit breaker backoff, and real-time execution tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRunAutopilot}
            disabled={runningAutopilot}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {runningAutopilot ? 'Checking slots...' : 'Preview suggested slots'}
          </button>

          <button
            onClick={handleExportPack}
            disabled={!latestReceipt}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Download Latest CSV Receipt
          </button>

          <button
            onClick={handleTogglePause}
            disabled={!queueRes || queueRes.degraded || pauseAllMutation.isPending || resumeAllMutation.isPending}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold shadow-sm cursor-pointer transition ${
              isPausedAll
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-amber-600 hover:bg-amber-700 text-white'
            }`}
          >
            {isPausedAll ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {queueRes?.degraded ? 'Controls unavailable. Save settings first' : isPausedAll ? 'Resume All Dispatches' : 'Pause All Dispatches'}
          </button>

          <button
            onClick={() => refetch()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 shadow-sm cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Queue Table or Empty State */}
      {queue.length === 0 ? (
        <EmptyState
          title="Publishing Queue Is Empty"
          description="Approved pins will appear here waiting for their scheduled time slots to be dispatched by the worker."
          actionLabel="Review Pending Creatives"
          onAction={() => (window.location.href = '/creatives')}
          icon={Clock}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              {queue.length} Scheduled Dispatches in Queue
            </span>
            <span className="text-[11px] text-slate-400">
              Worker Engine:{' '}
              <strong className={isPausedAll ? 'text-amber-600' : 'text-emerald-600'}>
                {isPausedAll ? 'Paused' : 'Active & Listening'}
              </strong>
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/60 font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-950/40">
                  <th className="p-3.5">Pin Creative</th>
                  <th className="p-3.5">Target Board</th>
                  <th className="p-3.5">Scheduled For</th>
                  <th className="p-3.5">Idempotency Key</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {queue.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                    <td className="p-3.5 max-w-xs font-medium text-slate-800 dark:text-slate-200">
                      <div className="flex items-center gap-3">
                        {job.creative?.imageUrl ? (
                          <div className="h-12 w-8 rounded overflow-hidden bg-slate-100 shrink-0 border border-slate-200 dark:border-slate-800">
                            <img
                              src={resolveAssetUrl(job.creative.imageUrl)}
                              alt={job.creative.title}
                              className="h-full w-full object-cover"
                            />
                          </div>
                        ) : null}
                        <div className="truncate">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">
                            {job.creative?.title || 'Pin Creative'}
                          </p>
                          <a
                            href={job.creative?.destinationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-blue-600 hover:underline flex items-center gap-0.5 truncate"
                          >
                            {job.creative?.destinationUrl}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      <span className="font-medium text-slate-800 dark:text-slate-200 block">
                        {job.board?.name || 'Assigned Board'}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        @{job.account?.username || 'account'}
                      </span>
                    </td>
                    <td className="p-3.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      {job.scheduledFor ? new Date(job.scheduledFor).toLocaleString() : 'Immediate'}
                    </td>
                    <td className="p-3.5 font-mono text-[10px] text-slate-400 max-w-[140px] truncate">
                      {job.idempotencyKey || `idem_${job.id.slice(0, 8)}`}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          job.status === 'PUBLISHED'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                            : job.status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                            : job.status === 'RATE_LIMITED'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                            : job.status === 'CANCELLED'
                            ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            : 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
                        }`}
                      >
                        {job.status}
                      </span>
                      {job.lastError && (
                        <p className="text-[10px] text-rose-500 mt-1 max-w-[180px] truncate" title={job.lastError}>
                          {job.lastError}
                        </p>
                      )}
                      {job.pinterestPinUrl && (
                        <a
                          href={job.pinterestPinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] text-red-600 hover:underline flex items-center gap-0.5 mt-0.5"
                        >
                          View on Pinterest <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      {['SCHEDULED', 'RATE_LIMITED', 'RETRY_WAIT'].includes(job.status) && (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handlePublishNow(job.id)}
                            disabled={isPausedAll || activePinId === job.id}
                            className="flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium shadow-sm cursor-pointer disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" />
                            Publish Now
                          </button>
                          <button
                            onClick={() => handleCancel(job.id)}
                            disabled={activePinId === job.id}
                            className="flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-700 dark:border-slate-800 dark:hover:bg-slate-800 dark:text-slate-300 text-[11px] font-medium shadow-sm cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" />
                            Cancel
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
