'use client';

import React, { useState } from 'react';
import { X, Loader2, CheckCircle2, AlertTriangle, Send, Eye } from 'lucide-react';
import { websitesApi } from '@/lib/api/websites.api';

interface Props {
  websiteId: string;
  campaignId?: string;
  creativeIds: string[];
  onClose: () => void;
  onDelivered?: () => void;
}

function defaultStartLocal(): string {
  const d = new Date(Date.now() + 10 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function WordPressDeliveryModal({ websiteId, campaignId, creativeIds, onClose, onDelivered }: Props) {
  const [boardName, setBoardName] = useState('');
  const [startLocal, setStartLocal] = useState(defaultStartLocal);
  const [intervalMinutes, setIntervalMinutes] = useState(120);
  const [busy, setBusy] = useState<'preview' | 'push' | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [preview, setPreview] = useState<any | null>(null);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buildPayload = (dryRun: boolean) => ({
    creativeIds,
    campaignId,
    boardName: boardName.trim() || undefined,
    releaseAt: startLocal ? new Date(startLocal).toISOString() : undefined,
    intervalMinutes: Math.max(0, Number(intervalMinutes) || 0),
    dryRun,
  });

  const runPreview = async () => {
    setBusy('preview');
    setError(null);
    setResult(null);
    try {
      const res = await websitesApi.pushWordPressConnector(websiteId, buildPayload(true));
      setPreview(res);
    } catch (e: any) {
      setError(e?.message || 'Unable to preview WordPress Connector delivery.');
    } finally {
      setBusy(null);
    }
  };

  const runRealDelivery = async () => {
    setBusy('push');
    setError(null);
    try {
      const res = await websitesApi.pushWordPressConnector(websiteId, buildPayload(false));
      setResult(res);
      onDelivered?.();
    } catch (e: any) {
      setError(e?.message || 'Real WordPress delivery failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              WordPress Connector Delivery ({creativeIds.length} creative{creativeIds.length === 1 ? '' : 's'})
            </h2>
            <p className="text-[11px] text-slate-500">
              Preview duplicates first, then confirm real PNG upload &amp; scheduled RSS delivery.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">Board Name</label>
              <input
                value={boardName}
                onChange={(e) => setBoardName(e.target.value)}
                placeholder="Default website board"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">Interval (minutes)</label>
              <input
                type="number"
                min={0}
                max={10080}
                value={intervalMinutes}
                onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
              First Release Date &amp; Time (local → converted to UTC)
            </label>
            <input
              type="datetime-local"
              value={startLocal}
              onChange={(e) => setStartLocal(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            <strong>Important — REAL WordPress Delivery:</strong> Confirming below uploads real PNGs and schedules WordPress RSS releases even if <code>PINTEREST_DRY_RUN=true</code>. Emergency Pause All stops new deliveries from PinPilot AI, but previously transferred releases already stored on your WordPress site must be cancelled or suspended separately in WordPress Admin.
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-all">{error}</span>
            </div>
          )}

          {preview && !result && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
              <div className="font-semibold">
                Dry-Run Preview: Would Push {preview.wouldPushCount ?? 0} | Blocked (Duplicates/Mismatch): {preview.blockedCount ?? 0}
              </div>
              <div className="mt-1 truncate text-[11px]">Board RSS: <code>{preview.boardRssFeedUrl}</code></div>
            </div>
          )}

          {result && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <div className="font-semibold">
                  Confirmed by WordPress: {result.pushedCount} delivered · {result.failedCount ?? 0} failed (retryable) · {result.blockedCount} blocked
                </div>
                <div className="mt-0.5 truncate text-[11px]">RSS Feed: <code>{result.boardRssFeedUrl}</code></div>
              </div>
            </div>
          )}

          <label className="flex items-start gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600"
            />
            <span className="text-[11px] text-slate-700 dark:text-slate-300">
              I confirm uploading real PNG files to my WordPress Media Library and scheduling these releases in my WordPress RSS feed.
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={runPreview}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-2 font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
            >
              {busy === 'preview' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
              Preview (Dry-Run)
            </button>
            <button
              type="button"
              onClick={runRealDelivery}
              disabled={busy !== null || !confirmed}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {busy === 'push' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              Confirm Real Delivery
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
