'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Share2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Layers,
  CheckCircle2,
  FileSpreadsheet,
} from 'lucide-react';
import {
  DEMO_PINTEREST_ACCOUNT,
  DEMO_BOARDS,
  BoardDto,
} from '@pinpilot/shared';

export default function PinterestPage() {
  const [account] = useState(DEMO_PINTEREST_ACCOUNT);
  const [boards, setBoards] = useState<BoardDto[]>(DEMO_BOARDS);
  const [isSyncing, setIsSyncing] = useState(false);

  const handleSyncBoards = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      alert('Boards synchronized successfully via official Pinterest API v5.');
    }, 1000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Pinterest Accounts & Board Manager
            <span className="text-xs bg-blue-100 text-blue-700 font-semibold px-2 py-0.5 rounded-full dark:bg-blue-950 dark:text-blue-400">
              DEMO
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Connected authorized accounts via official Pinterest API v5. Scopes, token health, and board mappings.
          </p>
        </div>

        <button
          onClick={handleSyncBoards}
          disabled={isSyncing}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-xs font-semibold text-white transition shadow-sm"
        >
          <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
          {isSyncing ? 'Syncing...' : 'Sync Boards from API'}
        </button>
      </div>

      {/* Access Tier Notice Banner */}
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="font-bold text-amber-900 dark:text-amber-300 flex items-center gap-2">
              Active Access Tier: TRIAL SANDBOX
              <span className="text-[10px] bg-amber-200 text-amber-900 px-2 py-0.2 rounded font-bold uppercase">
                Notice
              </span>
            </h3>
            <p className="text-amber-800 dark:text-amber-400">
              In Trial tier, created Pins are sandbox entities visible strictly to the authorized account owner. Public organic distribution requires Pinterest &quot;Standard Access&quot; approval. Use the built-in <strong>Export Pack</strong> to schedule publicly while awaiting review.
            </p>
            <div className="pt-2">
              <Link
                href="/settings"
                className="inline-flex items-center gap-1 font-bold text-amber-900 hover:underline dark:text-amber-300"
              >
                Open Standard Access Application Checklist &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Account Profile Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src={account.avatarUrl || ''}
              alt={account.displayName || ''}
              className="h-14 w-14 rounded-full object-cover border-2 border-slate-200 dark:border-slate-700"
            />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{account.displayName}</h3>
                <span className="text-xs text-slate-400">@{account.username}</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  CONNECTED
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Authorized via OAuth 2.0 • Tokens encrypted with AES-256-GCM
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">Total Boards</span>
              <strong className="text-sm text-slate-800 dark:text-slate-200">{boards.length} Boards</strong>
            </div>
          </div>
        </div>

        {/* Scopes & Rate Limit Stats */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-slate-400 font-medium block mb-1">Granted Scopes:</span>
            <div className="flex flex-wrap gap-1">
              {account.grantedScopes.map((scope) => (
                <span key={scope} className="font-mono text-[10px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-600 dark:text-slate-300">
                  {scope}
                </span>
              ))}
            </div>
          </div>

          <div>
            <span className="text-slate-400 font-medium block mb-1">Last API Handshake:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {new Date(account.lastApiCheckAt || '').toLocaleTimeString()} (HTTP 200 OK)
            </span>
          </div>

          <div>
            <span className="text-slate-400 font-medium block mb-1">Security Architecture:</span>
            <span className="font-semibold text-emerald-600 flex items-center gap-1">
              <Lock className="h-3.5 w-3.5" /> Tokens Encrypted at Rest
            </span>
          </div>
        </div>
      </div>

      {/* Boards Section */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Synchronized Boards</h2>
            <p className="text-xs text-slate-500">Boards discovered from this Pinterest account available for campaign mapping</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {boards.map((board) => (
            <div
              key={board.id}
              className="p-4 rounded-lg border border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/40 space-y-2"
            >
              <div className="flex items-start justify-between">
                <h4 className="font-bold text-xs text-slate-900 dark:text-white line-clamp-1">{board.name}</h4>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {board.privacy}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 line-clamp-2">{board.description || 'No description'}</p>
              <div className="pt-2 flex justify-between items-center text-[11px] text-slate-400 border-t border-slate-100 dark:border-slate-800">
                <span>ID: {board.externalBoardId}</span>
                <strong className="text-slate-700 dark:text-slate-300">{board.pinCount} Pins</strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
