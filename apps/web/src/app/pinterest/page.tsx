'use client';

import React, { useState, useEffect } from 'react';
import {
  Share2,
  RefreshCw,
  ExternalLink,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Layers,
  CheckCircle2,
  Trash2,
  PlusCircle,
  Radio,
  Clock,
  KeyRound,
  Rss,
  Copy,
} from 'lucide-react';
import {
  usePinterestStatus,
  usePinterestAccounts,
  useSyncPinterestBoards,
  useDisconnectPinterestAccount,
  usePinterestCallback,
} from '@/hooks';
import { LoadingState, ErrorState } from '@/components/StatusStates';
import { pinterestApi } from '@/lib/api';

export default function PinterestPage() {
  const { data: statusRes, isLoading: isStatusLoading, error: statusError, refetch } = usePinterestStatus();
  const { data: accountsRes, isLoading: isAccountsLoading, refetch: refetchAccounts } = usePinterestAccounts();
  const syncBoardsMutation = useSyncPinterestBoards();
  const disconnectMutation = useDisconnectPinterestAccount();
  const callbackMutation = usePinterestCallback();

  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeSyncingAccountId, setActiveSyncingAccountId] = useState<string | null>(null);
  const [sandboxConnectOffer, setSandboxConnectOffer] = useState<{ state: string; redirectUri: string } | null>(null);
  const [appIdInput, setAppIdInput] = useState('');
  const [appSecretInput, setAppSecretInput] = useState('');
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [directTokenInput, setDirectTokenInput] = useState('');
  const [directAuthCodeInput, setDirectAuthCodeInput] = useState('');
  const [usernameHintInput, setUsernameHintInput] = useState('');
  const [connectingDirect, setConnectingDirect] = useState(false);

  // Check URL query parameters for OAuth callback (?code=...&state=...)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const state = params.get('state');

      if (code && state) {
        callbackMutation.mutate(
          { code, state },
          {
            onSuccess: (res) => {
              setFeedbackMessage(`Successfully connected Pinterest account @${res.account.username || 'user'}!`);
              // Clear search params from URL
              window.history.replaceState({}, document.title, window.location.pathname);
              refetch();
              refetchAccounts();
            },
            onError: (err: any) => {
              setErrorMessage(`OAuth authorization failed: ${err.message || 'Token exchange error'}`);
              window.history.replaceState({}, document.title, window.location.pathname);
            },
          },
        );
      }
    }
  }, []);

  const accounts = accountsRes?.data || statusRes?.accounts || (statusRes?.account ? [statusRes.account] : []);
  const isConnected = accounts.length > 0;
  const isTrialSandbox = statusRes?.isTrialSandbox ?? true;
  const rateLimits = statusRes?.rateLimits;

  const handleSyncBoards = async (accountId?: string) => {
    try {
      if (accountId) setActiveSyncingAccountId(accountId);
      const res = await syncBoardsMutation.mutateAsync(accountId);
      setFeedbackMessage(`Synchronized ${res.boardsSynced} Pinterest board(s) successfully.`);
      refetch();
      refetchAccounts();
      setTimeout(() => setFeedbackMessage(null), 5000);
    } catch (err: any) {
      setErrorMessage(`Board sync failed: ${err?.message || 'Network error'}`);
    } finally {
      setActiveSyncingAccountId(null);
    }
  };

  const handleDisconnect = async (accountId: string, username: string) => {
    if (!confirm(`Are you sure you want to disconnect Pinterest account @${username}? Stored encrypted credentials will be purged.`)) {
      return;
    }
    try {
      await disconnectMutation.mutateAsync(accountId);
      setFeedbackMessage(`Account @${username} disconnected.`);
      refetch();
      refetchAccounts();
      setTimeout(() => setFeedbackMessage(null), 4000);
    } catch (err: any) {
      setErrorMessage(`Disconnect failed: ${err.message}`);
    }
  };

  const handleConnect = async () => {
    setErrorMessage(null);
    try {
      const res = await pinterestApi.getConnectUrl();
      if (res.isConfigured === false) {
        setSandboxConnectOffer({ state: res.state, redirectUri: res.redirectUri });
        return;
      }
      if (res.authorizationUrl) {
        window.location.href = res.authorizationUrl;
      }
    } catch (err: any) {
      setErrorMessage(`Connect initialization failed: ${err?.message || 'Unknown error'}`);
    }
  };

  const handleSandboxConnect = () => {
    if (!sandboxConnectOffer) return;
    const { state } = sandboxConnectOffer;
    setSandboxConnectOffer(null);
    callbackMutation.mutate(
      { code: `sandbox_${state.slice(0, 8)}`, state },
      {
        onSuccess: (res) => {
          setFeedbackMessage(`Connected local Pinterest Sandbox account @${res.account.username} with synced test boards!`);
          refetch();
          refetchAccounts();
        },
        onError: (err: any) => {
          setErrorMessage(`Sandbox connection failed: ${err?.message || 'Token error'}`);
        },
      },
    );
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appIdInput.trim() || !appSecretInput.trim()) return;
    setSavingCredentials(true);
    setErrorMessage(null);
    try {
      const res = await pinterestApi.saveCredentials(appIdInput.trim(), appSecretInput.trim());
      setAppIdInput('');
      setAppSecretInput('');
      setFeedbackMessage(`Pinterest App ID (${res.maskedAppId}) & Secret saved cleanly into .env!`);
      refetch();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to save Pinterest App credentials.');
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleDirectTokenConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directTokenInput.trim() && !directAuthCodeInput.trim()) {
      setErrorMessage('Paste either a Pinterest Access Token (pina_...) or an OAuth Authorization Code.');
      return;
    }
    setConnectingDirect(true);
    setErrorMessage(null);
    try {
      const res = await pinterestApi.connectToken({
        accessToken: directTokenInput.trim() || undefined,
        authCode: directAuthCodeInput.trim() || undefined,
        usernameHint: usernameHintInput.trim() || undefined,
      });
      setDirectTokenInput('');
      setDirectAuthCodeInput('');
      setUsernameHintInput('');
      setFeedbackMessage(res.message);
      refetch();
      refetchAccounts();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Direct token/code connection failed.');
    } finally {
      setConnectingDirect(false);
    }
  };

  const globalRssUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/v1/feeds/pinterest/all.xml`
      : 'http://localhost:4000/api/v1/feeds/pinterest/all.xml';

  if (isStatusLoading || isAccountsLoading) {
    return <LoadingState message="Checking Pinterest API v5 integration health from database..." />;
  }

  if (statusError) {
    return (
      <ErrorState
        message={statusError instanceof Error ? statusError.message : 'Failed to load Pinterest integration status.'}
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

      {/* Error Feedback */}
      {errorMessage && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
          <button onClick={() => setErrorMessage(null)} className="ml-auto text-xs underline">Dismiss</button>
        </div>
      )}

      {/* Missing .env Credentials Guidance + Sandbox Option */}
      {sandboxConnectOffer && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-bold text-sm">Live Pinterest App Credentials Not Configured in `.env`</p>
              <p className="mt-1">
                Set <code>PINTEREST_APP_ID</code> and <code>PINTEREST_APP_SECRET</code> in root <code>.env</code> (Redirect URI: <code>{sandboxConnectOffer.redirectUri}</code>) to authorize a real Pinterest Business account.
              </p>
            </div>
            <button onClick={() => setSandboxConnectOffer(null)} className="text-xs underline shrink-0">
              Close
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              onClick={handleSandboxConnect}
              disabled={callbackMutation.isPending}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {callbackMutation.isPending ? 'Connecting...' : 'Connect Local Sandbox Account (Test Mode)'}
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            Pinterest Accounts &amp; Board Manager
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                isConnected
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {isConnected ? `${accounts.length} Connected` : 'Setup Required'}
            </span>
          </h1>
          <p className="text-xs text-slate-500">
            Multi-account management via official Pinterest API v5. Single-use OAuth states, token auto-refresh, and board synchronization.
          </p>
        </div>

        <button
          onClick={handleConnect}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white transition shadow-sm cursor-pointer"
        >
          <Share2 className="h-4 w-4" />
          Connect New Pinterest Account
        </button>
      </div>

      {/* Access Tier Notice Banner */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs dark:border-blue-900/60 dark:bg-blue-950/30">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-blue-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="font-bold text-blue-900 dark:text-blue-300 flex items-center gap-2">
              Official Pinterest API v5 Integration Status
              <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                isTrialSandbox ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
              }`}>
                {isTrialSandbox ? 'Trial Sandbox Tier' : 'Standard Approved Tier'}
              </span>
            </h3>
            <p className="text-blue-800 dark:text-blue-400">
              {isTrialSandbox ? (
                <>
                  In <strong>Trial Sandbox</strong> access tier, Pinterest API dispatches are created in sandbox test mode and are visible only to the app developer and registered creator test accounts. Once approved by Pinterest for Standard access, created pins will be publicly visible to all Pinterest users.
                </>
              ) : (
                <>
                  <strong>Standard Approved</strong> access tier active. All scheduled pins are published publicly on Pinterest.
                </>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Developer App Credentials & Direct Token/Code Connect */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleSaveCredentials}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-red-600" />
              Pinterest Developer App ID &amp; Secret
            </h3>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                statusRes?.credentialsConfigured
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              }`}
            >
              {statusRes?.credentialsConfigured ? `Configured (${statusRes.maskedAppId})` : 'Not Set'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Save your Pinterest Business App credentials directly from UI instead of editing <code>.env</code> manually.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              placeholder="Pinterest App ID (e.g. 1502...)"
              value={appIdInput}
              onChange={(e) => setAppIdInput(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-red-500"
            />
            <input
              type="password"
              required
              placeholder="Pinterest App Secret"
              value={appSecretInput}
              onChange={(e) => setAppSecretInput(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-red-500"
            />
          </div>
          <button
            type="submit"
            disabled={savingCredentials}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer disabled:opacity-50"
          >
            {savingCredentials ? 'Saving...' : 'Save App Credentials'}
          </button>
        </form>

        <form
          onSubmit={handleDirectTokenConnect}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-3 text-xs"
        >
          <h3 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
            <Lock className="h-4 w-4 text-indigo-600" />
            Direct Access Token or Auth Code Connect
          </h3>
          <p className="text-[11px] text-slate-500">
            Have a Pinterest v5 Access Token (<code>pina_...</code>) or generated OAuth code? Connect immediately without browser redirect.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="password"
              placeholder="Access Token (pina_...)"
              value={directTokenInput}
              onChange={(e) => setDirectTokenInput(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-indigo-500"
            />
            <input
              type="text"
              placeholder="OR Auth Code (optional)"
              value={directAuthCodeInput}
              onChange={(e) => setDirectAuthCodeInput(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800 dark:bg-slate-950 outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Label / Account Name hint (optional)"
              value={usernameHintInput}
              onChange={(e) => setUsernameHintInput(e.target.value)}
              className="flex-1 min-w-[160px] rounded-lg border border-slate-200 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950 outline-none"
            />
            <button
              type="submit"
              disabled={connectingDirect}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {connectingDirect ? 'Verifying...' : 'Connect Direct Token'}
            </button>
          </div>
        </form>
      </div>

      {/* Approved Pins Public RSS Feed for Pinterest Business Auto-Publish */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
            <Rss className="h-4 w-4 text-emerald-600" />
            Pinterest Business RSS Auto-Publish Feed (No Developer Approval Wait!)
          </h3>
          <p className="text-emerald-800 dark:text-emerald-300">
            Paste this RSS URL into Pinterest Settings -&gt; Bulk Create Pins -&gt; Connect RSS feed. Pair with Cloudflare R2 Public URL in Settings for public HTTPS images.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <code className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 text-[11px] font-mono">
            {globalRssUrl}
          </code>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(globalRssUrl);
              setFeedbackMessage('Copied Public RSS Auto-Publish Feed URL!');
              setTimeout(() => setFeedbackMessage(null), 3000);
            }}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" /> Copy RSS
          </button>
        </div>
      </div>

      {/* Accounts List */}
      {!isConnected ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950/40 mx-auto">
            <Share2 className="h-6 w-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">No Pinterest Account Linked</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Authorize your Pinterest Business account using OAuth 2.0 to sync boards, schedule approved creatives, and manage automated dispatches.
          </p>
          <div className="pt-2">
            <button
              onClick={handleConnect}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-sm transition cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
              Connect with Pinterest OAuth
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-6"
            >
              {/* Account Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-full bg-red-600 text-white flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                    {acc.avatarUrl ? (
                      <img src={acc.avatarUrl} alt={acc.username} className="h-full w-full object-cover" />
                    ) : (
                      acc.username.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-base text-slate-900 dark:text-white">
                        {acc.displayName || acc.username}
                      </h3>
                      <span className="text-xs text-slate-400">@{acc.username}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        ACTIVE
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 flex items-center gap-3">
                      <span>Access Tier: <strong>{acc.accessTier}</strong></span>
                      <span>•</span>
                      <span>Published Pins: <strong>{acc.totalPinsPublished ?? 0}</strong></span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleSyncBoards(acc.id)}
                    disabled={activeSyncingAccountId === acc.id}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200 shadow-sm transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${activeSyncingAccountId === acc.id ? 'animate-spin' : ''}`} />
                    {activeSyncingAccountId === acc.id ? 'Syncing...' : 'Sync Boards'}
                  </button>

                  <button
                    onClick={() => handleDisconnect(acc.id, acc.username)}
                    disabled={disconnectMutation.isPending}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300 shadow-sm transition cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </div>
              </div>

              {/* Rate Limits & Security */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 font-medium block mb-1">API Quota:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {rateLimits?.callsRemaining ?? 1000} / {rateLimits?.quotaTotal ?? 1000} calls/hr
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block mb-1">Credentials At Rest:</span>
                  <span className="font-semibold text-emerald-600 flex items-center gap-1">
                    <Lock className="h-3.5 w-3.5" /> AES-256-GCM Encrypted
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block mb-1">Last Publish Dispatch:</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {acc.lastPublishAt ? new Date(acc.lastPublishAt).toLocaleString() : 'No dispatches yet'}
                  </span>
                </div>
              </div>

              {/* Synchronized Boards */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                    Synchronized Boards ({acc.boards?.length ?? 0})
                  </h4>
                </div>

                {!acc.boards || acc.boards.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-2">
                    No boards found for this account. Click &quot;Sync Boards&quot; to fetch boards from Pinterest API v5.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {acc.boards.map((b) => (
                      <div
                        key={b.id}
                        className="p-3 rounded-lg border border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40 space-y-1.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-slate-900 dark:text-white truncate">{b.name}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
                            {b.privacy}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-1">{b.description || 'No description'}</p>
                        <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                          <span>{b.pinCount} Pins</span>
                          <span className="font-mono">ID: {b.externalBoardId.slice(0, 8)}...</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
