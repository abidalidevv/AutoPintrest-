'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Globe,
  FileText,
  Target,
  Megaphone,
  Share2,
  Sparkles,
  Images,
  CheckCircle2,
  Calendar,
  Clock,
  Cpu,
  BarChart3,
  Activity,
  Settings,
  ChevronLeft,
  ChevronRight,
  Layers,
} from 'lucide-react';

import { useQuery } from '@tanstack/react-query';
import { creativesApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

const NAV_ITEMS = [
  { name: 'Overview', href: '/', icon: LayoutDashboard },
  { name: 'Websites', href: '/websites', icon: Globe },
  { name: 'Articles', href: '/articles', icon: FileText },
  { name: 'Niches', href: '/niches', icon: Target },
  { name: 'Campaigns', href: '/campaigns', icon: Megaphone },
  { name: 'Pinterest & Boards', href: '/pinterest', icon: Share2 },
  { name: 'AI Content Studio', href: '/studio', icon: Sparkles },
  { name: 'Creative Library', href: '/creatives', icon: Images },
  { name: 'Review Queue', href: '/review', icon: CheckCircle2, showReviewBadge: true },
  { name: 'Publishing Calendar', href: '/calendar', icon: Calendar },
  { name: 'Publishing Queue', href: '/queue', icon: Clock },
  { name: 'Automation Rules', href: '/automation', icon: Cpu },
  { name: 'Analytics & Revenue', href: '/analytics', icon: BarChart3 },
  { name: 'Integrations & Health', href: '/integrations', icon: Activity },
  { name: 'Settings', href: '/settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { isAuthenticated } = useAuth();

  const { data: pendingCreatives } = useQuery({
    queryKey: ['creatives', 'pending-count'],
    queryFn: async () => {
      const [drafts, needsReview] = await Promise.all([
        creativesApi.list({ status: 'DRAFT', limit: 1 }),
        creativesApi.list({ status: 'NEEDS_REVIEW', limit: 1 }),
      ]);
      return { total: (drafts.total ?? 0) + (needsReview.total ?? 0) };
    },
    enabled: isAuthenticated,
    staleTime: 30000,
  });

  const pendingCount = pendingCreatives?.total ?? 0;

  return (
    <aside
      className={`relative flex flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 transition-all duration-300 ${
        collapsed ? 'w-20' : 'w-64'
      }`}
    >
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
        <Link href="/" className="flex items-center gap-3 overflow-hidden">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-md shadow-blue-500/20">
            <Layers className="h-6 w-6" />
          </div>
          {!collapsed && (
            <div className="flex flex-col">
              <span className="font-bold text-slate-900 dark:text-white tracking-tight text-lg leading-tight">
                PinPilot<span className="text-blue-600"> AI</span>
              </span>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                Content Engine
              </span>
            </div>
          )}
        </Link>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 transition"
          title={collapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {collapsed ? <ChevronRight className="h-5 w-5" /> : <ChevronLeft className="h-5 w-5" />}
        </button>
      </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
              }`}
              title={collapsed ? item.name : undefined}
            >
              <Icon className={`h-5 w-5 shrink-0 ${isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
              {!collapsed && <span className="truncate">{item.name}</span>}
              {!collapsed && item.showReviewBadge && pendingCount > 0 && (
                <span className="ml-auto flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-[11px] font-bold text-white">
                  {pendingCount}
                </span>
              )}
            </Link>
          );
        })}

        {/* Phase 2 Facebook Notice */}
        <div className="pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
          <div
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <div className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-700" />
            {!collapsed && (
              <span className="truncate">
                Facebook Pages <span className="ml-1 text-[10px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-500 font-semibold">Phase 2</span>
              </span>
            )}
          </div>
        </div>
      </nav>

      {/* Operational Mode Badge */}
      {!collapsed && (
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Approval Mode:</span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-900">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Manual Review (Mode A)
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
