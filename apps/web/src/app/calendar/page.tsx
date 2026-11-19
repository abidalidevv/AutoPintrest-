'use client';

import React, { useState } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  ChevronLeft,
  ChevronRight,
  Share2,
  FileSpreadsheet,
  AlertCircle,
} from 'lucide-react';
import { DEMO_SCHEDULED_PINS } from '@pinpilot/shared';

export default function CalendarPage() {
  const [scheduledPins] = useState(DEMO_SCHEDULED_PINS);

  const daysOfWeek = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Publishing Schedule &amp; Calendar
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Intelligent rate-limited slot allocation. Smart 24h spacing buffer between identical destination URLs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => alert('Exporting ZIP + CSV Pack for Pinterest native bulk scheduler')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 shadow-sm"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            Export Bulk CSV &amp; ZIP
          </button>
        </div>
      </div>

      {/* Warm-Up Mode Alert */}
      <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/60 dark:border-blue-900/40 dark:bg-blue-950/30 text-xs flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Clock className="h-4 w-4 text-blue-600" />
          <span className="text-slate-700 dark:text-slate-300">
            <strong>Account Warm-Up Cadence Active:</strong> Currently capped at <strong>6 Pins/day</strong> for Week 2 (Ramping up to 10/day).
          </span>
        </div>
        <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
          Target Audience Timezone: US Eastern (18:00–22:00 Slot Focus)
        </span>
      </div>

      {/* Weekly Calendar Grid */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="font-bold text-sm text-slate-900 dark:text-white">November 2026 — Publishing Schedule</h2>
          <div className="flex items-center gap-1">
            <button className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold px-2">Week 3</span>
            <button className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-7 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800">
          {daysOfWeek.map((day, idx) => (
            <div key={day} className="min-h-[380px] p-3 space-y-2 bg-slate-50/30 dark:bg-slate-950/20">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">{day}</span>
                <span className="text-[11px] font-semibold text-slate-400">{16 + idx}</span>
              </div>

              {/* Slot Cards for that day */}
              {scheduledPins.slice(0, 2).map((pin, i) => (
                <div
                  key={`${pin.id}_${i}`}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-blue-600">
                      {new Date(pin.scheduledFor).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.2 rounded ${
                        pin.status === 'SCHEDULED'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {pin.status}
                    </span>
                  </div>

                  <p className="font-semibold text-xs text-slate-900 dark:text-white line-clamp-2">
                    {pin.creative?.title}
                  </p>

                  <span className="text-[10px] text-slate-400 block truncate">
                    Board: {pin.boardName}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
