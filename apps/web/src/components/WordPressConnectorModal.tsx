'use client';

import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertTriangle, Copy, KeyRound, Plug, Upload, Rss, Loader2 } from 'lucide-react';
import {
  websitesApi,
  type PublishingMethod,
  type WordPressConnectorStatus,
} from '@/lib/api/websites.api';

interface Props {
  websiteId: string;
  websiteName: string;
  onClose: () => void;
  onSaved?: () => void;
}

const METHOD_OPTIONS: Array<{ value: PublishingMethod; label: string }> = [
  { value: 'PINTEREST_API', label: 'Official Pinterest API (Default)' },
  { value: 'EXISTING_RSS', label: 'Existing PinPilot RSS Feed' },
  { value: 'CSV_EXPORT', label: 'CSV Bulk Export' },
  { value: 'SANDBOX_DRY_RUN', label: 'Sandbox / Dry Run' },
  { value: 'WORDPRESS_CONNECTOR', label: 'WordPress Connector (Optional)' },
];

export function WordPressConnectorModal({ websiteId, websiteName, onClose, onSaved }: Props) {
  const [status, setStatus] = useState<WordPressConnectorStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pairingTokenOnce, setPairingTokenOnce] = useState<string | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [autoSchedule, setAutoSchedule] = useState(false);
  const [method, setMethod] = useState<PublishingMethod>('PINTEREST_API');
  const [connectorUrl, setConnectorUrl] = useState('');
  const [defaultBoard, setDefaultBoard] = useState('');

  const load = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const s = await websitesApi.getWordPressConnector(websiteId);
      setStatus(s);
      setEnabled(s.wpConnectorEnabled);
      setAutoSchedule(s.autoSchedule);
      setMethod(s.preferredPublishingMethod);
      setConnectorUrl(s.connectorUrl);
      setDefaultBoard(s.defaultBoard);
    } catch (e: any) {
      setMessage({ type: 'err', text: e?.message || 'Failed to load WordPress Connector status.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [websiteId]);

  const handleSave = async (rotateToken = false) => {
    setBusy(rotateToken ? 'token' : 'save');
    setMessage(null);
    try {
      const res = await websitesApi.configureWordPressConnector(websiteId, {
        enabled,
        autoSchedule,
        preferredPublishingMethod: method,
        connectorUrl: connectorUrl.trim() || undefined,
        defaultBoard: defaultBoard.trim() || undefined,
        rotateToken,
      });
      setStatus(res.status);
      if (res.pairingTokenOnce) {
        setPairingTokenOnce(res.pairingTokenOnce);
        setMessage({ type: 'ok', text: 'New pairing token generated & stored encrypted. Copy it once into WordPress.' });
      } else {
        setMessage({ type: 'ok', text: 'WordPress Connector settings saved.' });
      }
      onSaved?.();
    } catch (e: any) {
      setMessage({ type: 'err', text: e?.message || 'Failed to save connector settings.' });
    } finally {
      setBusy(null);
    }
  };

  const handleTestConnection = async () => {
    setBusy('test');
    setMessage(null);
    try {
      const res = await websitesApi.testWordPressConnector(websiteId);
      if (res.ok) {
        setMessage({
          type: 'ok',
          text: `Connected to plugin v${res.pluginVersion || '?'} (${res.dueCount ?? 0} live, ${res.scheduledCount ?? 0} scheduled, ${res.mediaCount ?? 0} PNGs).`,
        });
      } else {
        setMessage({ type: 'err', text: res.message || `HTTP ${res.status}` });
      }
      await load();
    } catch (e: any) {
      setMessage({ type: 'err', text: e?.message || 'Connection test failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleTestUpload = async () => {
    setBusy('upload');
    setMessage(null);
    try {
      const res = await websitesApi.testWordPressConnectorUpload(websiteId);
      setMessage({
        type: 'ok',
        text: `PNG upload verified! Permanent URL: ${res.url}`,
      });
    } catch (e: any) {
      setMessage({ type: 'err', text: e?.message || 'Image upload test failed.' });
    } finally {
      setBusy(null);
    }
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ type: 'ok', text: `${label} copied to clipboard.` });
    } catch {
      setMessage({ type: 'err', text: `Unable to copy ${label}.` });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Plug className="h-5 w-5 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                WordPress Connector (Optional) — {websiteName}
              </h2>
              <p className="text-xs text-slate-500">
                Disabled by default. Official Pinterest API, existing RSS, CSV &amp; Sandbox keep working without this plugin.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[78vh] space-y-4 overflow-y-auto p-6">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading connector status...
            </div>
          ) : (
            <>
              {message && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                    message.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300'
                  }`}
                >
                  {message.type === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span className="break-all">{message.text}</span>
                </div>
              )}

              {pairingTokenOnce && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div className="mb-1 text-xs font-semibold text-amber-900 dark:text-amber-300">
                    One-Time Pairing Token (Saved encrypted in PinPilot — paste into WP Admin → Settings → PinPilot Connector)
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 overflow-x-auto rounded bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                      {pairingTokenOnce}
                    </code>
                    <button
                      onClick={() => copy(pairingTokenOnce, 'Pairing Token')}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">Enable Connector</div>
                    <div className="text-[11px] text-slate-500">Opt-in per website</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                  />
                </label>

                <label className="flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50/60 p-3 dark:border-amber-900/60 dark:bg-amber-950/20">
                  <div>
                    <div className="text-sm font-semibold text-amber-950 dark:text-amber-200">Automatic LIVE WordPress Delivery</div>
                    <div className="text-[11px] text-amber-800 dark:text-amber-300">
                      Uploads real PNGs &amp; schedules WP RSS automatically — <strong>independent of Pinterest API dry-run mode</strong> (still stops on Pause All).
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoSchedule}
                    onChange={(e) => setAutoSchedule(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-400 text-amber-600"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Preferred Publishing Method
                  </label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PublishingMethod)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    {METHOD_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Default Board Name
                  </label>
                  <input
                    value={defaultBoard}
                    onChange={(e) => setDefaultBoard(e.target.value)}
                    placeholder="Garden Ideas"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  WordPress Connector Endpoint URL
                </label>
                <input
                  value={connectorUrl}
                  onChange={(e) => setConnectorUrl(e.target.value)}
                  placeholder="https://gardencrafted.online/wp-json/pinpilot-connector/v1"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              {status && (
                <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60 sm:grid-cols-4">
                  <div>
                    <div className="text-slate-500">Pairing</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {status.persistentPairing ? 'Encrypted & Saved' : status.hasToken ? 'Hash Only' : 'Not Paired'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">WP Delivered</div>
                    <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {status.deliveredViaWordPressConnector} ({status.scheduledOnWordPress} scheduled)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Other Channels</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {status.deliveredViaOtherChannels}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Verified</div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {status.verifiedAt ? new Date(status.verifiedAt).toLocaleDateString() : 'Not yet'}
                    </div>
                  </div>
                </div>
              )}

              {status && (
                <div className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                      <Rss className="h-3.5 w-3.5 text-orange-500" /> Website RSS Auto-Publish URL
                    </div>
                    <button
                      onClick={() => copy(status.rssFeedUrl, 'RSS Feed URL')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                    >
                      <Copy className="h-3 w-3" /> Copy RSS
                    </button>
                  </div>
                  <code className="block overflow-x-auto rounded bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    {status.rssFeedUrl}
                  </code>
                  {status.boards.length > 0 && (
                    <div className="pt-1 text-[11px] text-slate-500">
                      <div className="mb-1 font-semibold">Per-Board RSS Feeds:</div>
                      {status.boards.map((b) => (
                        <div key={b.boardSlug} className="flex items-center justify-between gap-2 py-0.5">
                          <span className="truncate">
                            <strong>{b.boardName}</strong> ({b.dueCount} live / {b.scheduledCount} sched): <code>{b.rssUrl}</code>
                          </span>
                          <button
                            onClick={() => copy(b.rssUrl, `${b.boardName} RSS`)}
                            className="shrink-0 text-emerald-600 hover:underline"
                          >
                            Copy
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleSave(true)}
                    disabled={busy !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Generate Token
                  </button>
                  <button
                    onClick={handleTestConnection}
                    disabled={busy !== null || !status?.wpConnectorEnabled}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Plug className="h-3.5 w-3.5" /> Test Connection
                  </button>
                  <button
                    onClick={handleTestUpload}
                    disabled={busy !== null || !status?.wpConnectorEnabled}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5" /> Test Image Upload
                  </button>
                </div>

                <button
                  onClick={() => handleSave(false)}
                  disabled={busy !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy === 'save' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save Settings
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
