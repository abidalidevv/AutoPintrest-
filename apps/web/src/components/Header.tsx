'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Bell,
  Search,
  PauseCircle,
  PlayCircle,
  Moon,
  Sun,
  LogOut,
  ArrowRight,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { usePublishingStatus, usePauseAll, useResumeAll, usePublishingQueue } from '@/hooks';

const QUICK_ROUTES = [
  { label: 'Overview Dashboard', href: '/', keywords: 'home dashboard kpi metrics' },
  { label: 'Website Manager', href: '/websites', keywords: 'sites rss wordpress sync import' },
  { label: 'Article Library', href: '/articles', keywords: 'posts articles analyze blog' },
  { label: 'Niche & Brand Voices', href: '/niches', keywords: 'niche audience tone keywords' },
  { label: 'Campaign Manager', href: '/campaigns', keywords: 'campaign batch budget generate' },
  { label: 'Pinterest & Boards', href: '/pinterest', keywords: 'pinterest oauth boards connect' },
  { label: 'AI Content Studio', href: '/studio', keywords: 'ai generate studio prompt pin' },
  { label: 'Creative Library', href: '/creatives', keywords: 'creatives gallery png schedule' },
  { label: 'Human Review Queue', href: '/review', keywords: 'review approve reject qa' },
  { label: 'Publishing Calendar', href: '/calendar', keywords: 'calendar schedule slots' },
  { label: 'Publishing Queue', href: '/queue', keywords: 'queue publish export csv' },
  { label: 'Automation Rules', href: '/automation', keywords: 'rules automation triggers' },
  { label: 'Analytics & Revenue', href: '/analytics', keywords: 'analytics ga4 adsense profit' },
  { label: 'Integrations & Health', href: '/integrations', keywords: 'health postgres redis integrations' },
  { label: 'Settings & Stock APIs', href: '/settings', keywords: 'settings pexels unsplash pixabay keys' },
];

export function Header() {
  const router = useRouter();
  const { user, logout, isAuthenticated } = useAuth();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const { data: pauseStatus } = usePublishingStatus(isAuthenticated);
  const { data: queueRes } = usePublishingQueue();
  const pauseAllMutation = usePauseAll();
  const resumeAllMutation = useResumeAll();

  const isPaused = pauseStatus?.isPausedAll ?? queueRes?.isPausedAll ?? false;
  const isTogglingPause = pauseAllMutation.isPending || resumeAllMutation.isPending;

  const [isDark, setIsDark] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchResults, setShowSearchResults] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setShowSearchResults(true);
      } else if (e.key === 'Escape') {
        setShowSearchResults(false);
        setShowNotifications(false);
        setShowUserMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredRoutes = searchQuery.trim()
    ? QUICK_ROUTES.filter((r) =>
        `${r.label} ${r.keywords}`.toLowerCase().includes(searchQuery.trim().toLowerCase()),
      )
    : QUICK_ROUTES.slice(0, 6);

  const toggleDarkMode = () => {
    setIsDark(!isDark);
    if (!isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const handleTogglePause = async () => {
    try {
      if (isPaused) {
        await resumeAllMutation.mutateAsync();
      } else {
        await pauseAllMutation.mutateAsync();
      }
    } catch (err) {
      console.error('Failed to toggle publishing state', err);
    }
  };

  const queuedItems = queueRes?.data ?? [];
  const failedCount = queuedItems.filter((p) => p.status === 'FAILED').length;
  const scheduledCount = queuedItems.filter((p) => p.status === 'SCHEDULED').length;

  const initials = user?.fullName
    ? user.fullName
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : user?.email
    ? user.email.slice(0, 2).toUpperCase()
    : 'PP';

  return (
    <header className="flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white px-6 dark:border-slate-800 dark:bg-slate-900">
      {/* Search Input / Command Palette Trigger */}
      <div className="flex items-center gap-4 flex-1 max-w-md relative">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => setShowSearchResults(true)}
            onBlur={() => setTimeout(() => setShowSearchResults(false), 180)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowSearchResults(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredRoutes.length > 0) {
                router.push(filteredRoutes[0].href);
                setShowSearchResults(false);
                setSearchQuery('');
              }
            }}
            placeholder="Quick jump to pages & tools... (Ctrl + K)"
            className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-4 py-1.5 text-sm outline-none focus:border-blue-500 focus:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 transition"
          />
        </div>

        {showSearchResults && (
          <div className="absolute left-0 top-11 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900 z-50 space-y-1">
            <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Quick Navigation
            </p>
            {filteredRoutes.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500">No matching views found.</p>
            ) : (
              filteredRoutes.map((route) => (
                <button
                  key={route.href}
                  type="button"
                  onMouseDown={() => {
                    router.push(route.href);
                    setShowSearchResults(false);
                    setSearchQuery('');
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <span>{route.label}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Controls & User Profile */}
      <div className="flex items-center gap-3">
        {/* System Status Badge */}
        <div
          className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-semibold ${
            isPaused
              ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-900'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              isPaused ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
            }`}
          />
          <span>{isPaused ? 'PAUSED' : 'LIVE ENGINE'}</span>
        </div>

        {/* Global Pause Switch */}
        <button
          onClick={handleTogglePause}
          disabled={isTogglingPause}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-60 ${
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
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          title="Toggle Theme"
        >
          {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>

        {/* Notifications Popover */}
        <div className="relative">
          <button
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowUserMenu(false);
            }}
            className="relative rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            title="System Alerts"
          >
            <Bell className="h-4 w-4" />
            {(failedCount > 0 || isPaused || scheduledCount > 0) && (
              <span
                className={`absolute top-1.5 right-1.5 h-2 w-2 rounded-full ${
                  failedCount > 0 ? 'bg-rose-600' : isPaused ? 'bg-amber-500' : 'bg-blue-600'
                }`}
              />
            )}
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-slate-900 z-50 space-y-2">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <p className="text-xs font-bold text-slate-900 dark:text-white">System Alerts</p>
                <span className="text-[10px] text-slate-400">Live Status</span>
              </div>

              <div className="space-y-2 text-xs">
                {isPaused && (
                  <div className="p-2 rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
                    Global publishing pause is active. Click RESUME ALL to allow queue dispatch.
                  </div>
                )}
                {failedCount > 0 && (
                  <Link
                    href="/queue"
                    onClick={() => setShowNotifications(false)}
                    className="block p-2 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-300"
                  >
                    {failedCount} pin(s) failed dispatch. Inspect Publishing Queue.
                  </Link>
                )}
                <Link
                  href="/queue"
                  onClick={() => setShowNotifications(false)}
                  className="flex items-center gap-2 p-2 rounded-lg bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300"
                >
                  <Clock className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                  <span>{scheduledCount} scheduled pin(s) in publishing queue</span>
                </Link>
                {!isPaused && failedCount === 0 && (
                  <div className="flex items-center gap-2 p-2 text-emerald-600 text-[11px]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>All background workers &amp; databases nominal.</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="h-6 w-px bg-slate-200 dark:bg-slate-800" />

        {/* User Card & Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowUserMenu(!showUserMenu);
              setShowNotifications(false);
            }}
            className="flex items-center gap-3 pl-1 text-left rounded-lg p-1 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition cursor-pointer"
          >
            <div className="h-8 w-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
              {initials}
            </div>
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                {user?.fullName || user?.email || 'Owner'}
              </span>
              <span className="text-[10px] text-slate-500 font-medium">
                {user?.role || 'Admin'}
              </span>
            </div>
          </button>

          {showUserMenu && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-800 dark:bg-slate-900 z-50">
              <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-1">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {user?.fullName || 'System Owner'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">{user?.email}</p>
              </div>

              <button
                onClick={() => {
                  setShowUserMenu(false);
                  logout();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
