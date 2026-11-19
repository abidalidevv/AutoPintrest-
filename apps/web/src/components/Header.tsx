'use client';

import React, { useState } from 'react';
import {
  Bell,
  Search,
  PauseCircle,
  PlayCircle,
  Moon,
  Sun,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { DEMO_USER } from '@pinpilot/shared';

export function Header() {
  const [isPaused, setIsPaused] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const toggleDarkMode = () => {
    setIsDark(!isDark);
    if (!isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  return (
    <header className="flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-900">
      {/* Search Input / Command Palette Trigger */}
      <div className="flex items-center gap-4 flex-1 max-w-md">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search articles, campaigns, pins... (Ctrl + K)"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-4 py-1.5 text-sm outline-none focus:border-blue-500 focus:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 transition"
          />
        </div>
      </div>

      {/* Controls & User Profile */}
      <div className="flex items-center gap-3">
        {/* Demo Mode Badge */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-900">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>DEMO DATA</span>
        </div>

        {/* Global Pause Switch */}
        <button
          onClick={() => setIsPaused(!isPaused)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm ${
            isPaused
              ? 'bg-amber-500 hover:bg-amber-600 text-white animate-pulse'
              : 'bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 dark:bg-rose-950/30 dark:border-rose-900 dark:text-rose-400'
          }`}
          title="Pause or resume all scheduled publishing jobs immediately"
        >
          {isPaused ? (
            <>
              <PlayCircle className="h-4 w-4" />
              <span>RESUME ALL</span>
            </>
          ) : (
            <>
              <PauseCircle className="h-4 w-4" />
              <span>PAUSE ALL</span>
            </>
          )}
        </button>

        {/* Dark Mode Toggle */}
        <button
          onClick={toggleDarkMode}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="Toggle Theme"
        >
          {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Notifications */}
        <button className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
          <Bell className="h-4 w-4" />
          <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-blue-600" />
        </button>

        {/* Divider */}
        <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />

        {/* User Card */}
        <div className="flex items-center gap-3 pl-1">
          <div className="h-8 w-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
            AV
          </div>
          <div className="hidden sm:flex flex-col text-left">
            <span className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
              {DEMO_USER.fullName}
            </span>
            <span className="text-[10px] text-slate-500 font-medium">Single Owner</span>
          </div>
        </div>
      </div>
    </header>
  );
}
