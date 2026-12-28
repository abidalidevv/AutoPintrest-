'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Calendar as CalendarIcon,
  Clock,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  CheckCircle2,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { usePublishingCalendar, useExternalReceipts } from '@/hooks';
import { publishingApi } from '@/lib/api/publishing.api';
import { LoadingState, ErrorState, EmptyState } from '@/components/StatusStates';

export default function CalendarPage() {
  const { data: calendarRes, isLoading, error, refetch } = usePublishingCalendar();
  const { data: receiptsRes } = useExternalReceipts();
  const [downloadingBatch, setDownloadingBatch] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const daysOfWeek = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const scheduledSlots = calendarRes?.scheduledSlots ?? [];
  const receipts = receiptsRes?.data ?? [];

  const handleDownloadLatestCsv = async () => {
    const latest = receipts[0];
    if (!latest) return;
    setDownloadingBatch(true);
    try {
      const res = await publishingApi.downloadReceiptCsv(latest.batchId);
      if (res.csvContent) {
        const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pinpilot-bulk-export-${latest.batchId.slice(0, 8)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
      setFeedbackMessage(`Downloaded Pinterest 8-column CSV (${res.totalItems} item(s)) from confirmed receipt.`);
      setTimeout(() => setFeedbackMessage(null), 5000);
    } catch (err: any) {
      alert(`CSV download failed: ${err?.message || 'Unknown error'}`);
    } finally {
      setDownloadingBatch(false);
    }
  };

  if (isLoading) {
    return <LoadingState message="Fetching scheduled publishing calendar from database..." />;
  }

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Failed to load publishing calendar.'}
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
            Publishing Schedule &amp; Calendar
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full dark:bg-emerald-950 dark:text-emerald-300">
              {scheduledSlots.length} Slots
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Intelligent rate-limited slot allocation. Smart 24h spacing buffer between identical destination URLs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/creatives"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white shadow-sm"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Selected CSV / RSS
          </Link>
          {receipts.length > 0 && (
            <button
              onClick={handleDownloadLatestCsv}
              disabled={downloadingBatch}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 shadow-sm cursor-pointer disabled:opacity-50"
            >
              {downloadingBatch ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              )}
              Re-download Last Receipt CSV
            </button>
          )}
        </div>
      </div>

      {/* Warm-Up Mode Alert */}
      <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/60 dark:border-blue-900/40 dark:bg-blue-950/30 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Clock className="h-4 w-4 text-blue-600 shrink-0" />
          <span className="text-slate-700 dark:text-slate-300">
            <strong>Account Warm-Up Cadence Active:</strong> Rate-limited publishing preventing spam flags.
          </span>
        </div>
        <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
          Optimal Audience Windows (18:00–22:00 Slot Focus)
        </span>
      </div>

      {/* Weekly Calendar Grid or Empty State */}
      {scheduledSlots.length === 0 ? (
        <EmptyState
          title="No Pins Currently Scheduled"
          description="Approved creatives are automatically allocated conflict-free publishing slots based on campaign budgets."
          actionLabel="Approve Creatives in Review Queue"
          onAction={() => (window.location.href = '/review')}
          icon={CalendarIcon}
        />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-bold text-sm text-slate-900 dark:text-white">Active Calendar Slots</h2>
            <div className="text-xs text-slate-400">
              Total {scheduledSlots.length} pins queued
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
            {daysOfWeek.map((day, idx) => {
              // Group slots by real scheduled day-of-week (Monday=0 ... Sunday=6)
              const daySlots = scheduledSlots.filter((slot) => {
                if (!slot.scheduledFor) return idx === 0;
                const jsDay = new Date(slot.scheduledFor).getDay(); // 0=Sun, 1=Mon..6=Sat
                const mondayIdx = (jsDay + 6) % 7;
                return mondayIdx === idx;
              });

              return (
                <div key={day} className="min-h-[380px] p-3 space-y-2 bg-slate-50/30 dark:bg-slate-950/20">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{day}</span>
                    <span className="text-[11px] font-semibold text-slate-400">{daySlots.length}</span>
                  </div>

                  {daySlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-blue-600">
                          {slot.scheduledFor ? new Date(slot.scheduledFor).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'TBD'}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                          {slot.status}
                        </span>
                      </div>

                      <p className="font-semibold text-xs text-slate-900 dark:text-white line-clamp-2">
                        {slot.title}
                      </p>

                      <span className="text-[10px] text-slate-400 block truncate">
                        Board: {slot.boardName}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
