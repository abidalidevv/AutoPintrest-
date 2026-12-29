'use client';

import { useRef, useState } from 'react';
import { usePinterestAccounts } from '@/hooks';
import type { Campaign } from '@/lib/api/campaigns.api';
import { http } from '@/lib/api-client';

type Estimate = {
  estimatedArticles: number;
  estimatedJobs: number;
  estimatedDiskBytes: number;
  estimatedCreatives: number;
  paidCostUsd: number;
};

export function IngestPolicy({ campaign, refresh }: { campaign: Campaign; refresh: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [estimate, setEstimate] = useState<Estimate>();
  const [enabled, setEnabled] = useState(campaign.autoGenerateOnIngest);
  const [historical, setHistorical] = useState(campaign.backfillMode === 'HISTORICAL');
  const url = '/campaigns/' + campaign.id;
  const field =
    'block w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 mt-1 dark:border-slate-700';

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="rounded-lg border px-3 py-2 text-xs font-semibold hover:border-indigo-500"
      >
        {campaign.autoGenerateOnIngest ? 'Auto drafts on' : 'Auto drafts'}
      </button>
      <dialog
        ref={dialog}
        aria-label="Automatic drafts"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        className="m-auto w-[min(94vw,30rem)] max-h-[90vh] rounded-xl bg-white p-6 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:bg-slate-900 dark:text-white"
      >
        <form
          className="space-y-4 text-sm"
          onChange={() => {
            setEstimate(undefined);
            setError('');
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy) return;
            const form = new FormData(e.currentTarget);
            const body = {
              autoGenerateOnIngest: enabled,
              backfillMode: historical ? 'HISTORICAL' : 'NEW_ONLY',
              ingestStartDate: form.get('start') || null,
              eligibleCategories: String(form.get('categories'))
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              ingestTargetCount: Number(form.get('target')),
              ingestChunkSize: Number(form.get('chunk')),
            };
            setBusy(true);
            setError('');
            try {
              if (enabled && historical && !estimate) {
                setEstimate(await http.post<Estimate>(url + '/estimate-backfill', body));
              } else {
                await http.patch(url, body);
                refresh();
                dialog.current?.close();
                setEstimate(undefined);
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not save draft settings.');
            } finally {
              setBusy(false);
            }
          }}
        >
          <h2 className="text-lg font-bold">{campaign.name}</h2>
          <p>
            Use offline text generation when an article is added or edited. Drafts stay in review until approved.
          </p>
          <fieldset disabled={busy} className="space-y-3">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Generate
              drafts on sync
            </label>
            <label className="block">
              Articles to include
              <select
                className={field}
                value={historical ? 'all' : 'new'}
                onChange={(e) => setHistorical(e.target.value === 'all')}
              >
                <option value="new">New and updated articles only</option>
                <option value="all">Include existing articles</option>
              </select>
            </label>
            <label className="block">
              Published on or after (UTC)
              <input
                name="start"
                type="date"
                className={field}
                defaultValue={campaign.ingestStartDate?.slice(0, 10)}
              />
            </label>
            <label className="block">
              Categories, separated by commas
              <input
                name="categories"
                className={field}
                defaultValue={campaign.eligibleCategories.join(', ')}
                placeholder="All categories"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Drafts per article
                <input
                  className={field}
                  required
                  name="target"
                  type="number"
                  min={1}
                  max={100}
                  defaultValue={campaign.ingestTargetCount}
                />
              </label>
              <label>
                Drafts per job
                <input
                  className={field}
                  required
                  name="chunk"
                  type="number"
                  min={1}
                  max={200}
                  defaultValue={campaign.ingestChunkSize}
                />
              </label>
            </div>
            {estimate && (
              <p role="status" className="rounded-lg bg-indigo-50 p-3 text-indigo-950">
                {estimate.estimatedArticles} existing articles could create up to {estimate.estimatedJobs} jobs and{' '}
                {estimate.estimatedCreatives} drafts. Allow about{' '}
                {Math.ceil(estimate.estimatedDiskBytes / 1048576)} MiB for images at 1 MiB each. Estimated text
                cost USD {estimate.paidCostUsd}. Article caps still apply.
              </p>
            )}
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
            <div className="flex items-center justify-end gap-4 pt-2">
              <button
                type="button"
                onClick={() => {
                  dialog.current?.close();
                  setEstimate(undefined);
                }}
              >
                Close
              </button>
              <button className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white" type="submit">
                {busy
                  ? 'Working…'
                  : enabled && historical
                    ? estimate
                      ? 'Confirm and save'
                      : 'Estimate backfill'
                    : 'Save settings'}
              </button>
            </div>
          </fieldset>
        </form>
        {(campaign.simulationId ||
          (campaign.approvalMode === 'FULL_WORKFLOW' && campaign.autoGenerateOnIngest)) && (
          <SandboxOptions campaign={campaign} refresh={refresh} />
        )}
      </dialog>
    </>
  );
}

function SandboxOptions({ campaign, refresh }: { campaign: Campaign; refresh: () => void }) {
  const { data } = usePinterestAccounts();
  const [boardId, setBoardId] = useState(campaign.simulationBoardId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const boards = (data?.data ?? [])
    .filter((a) => a.connectionState === 'SIMULATED' && a.accessTier === 'TRIAL_SANDBOX')
    .flatMap((a) =>
      (a.boards ?? [])
        .filter((b) => b.isSyncActive && b.privacy === 'PUBLIC')
        .map((b) => ({
          id: b.id,
          accountId: a.id,
          label: (a.username || a.displayName || a.id) + ' / ' + b.name,
        })),
    );
  const selected = boards.find((b) => b.id === boardId);
  const active = Boolean(campaign.simulationId);
  return (
    <section className="mt-5 border-t pt-4 space-y-3 text-sm">
      <h3 className="font-semibold">Mode C sandbox</h3>
      <p>
        Simulate scheduling for new eligible drafts from this campaign. No live publishing. Stopping cancels
        pending simulations.
      </p>
      {active && (
        <p role="status">
          Current board · {selected?.label ?? 'Check sandbox connection'}
          <br />
          {campaign.simulationResult?.split('_').join(' ').toLowerCase()}
        </p>
      )}
      {!active &&
        (boards.length ? (
          <label className="block">
            Local sandbox account and board
            <select
              value={boardId}
              onChange={(e) => setBoardId(e.target.value)}
              className="block mt-1 w-full border bg-transparent rounded p-2"
            >
              <option value="">Select a board</option>
              {boards.map((b) => (
                <option value={b.id} key={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>Connect a local sandbox account and sync its public boards in Pinterest first.</p>
        ))}
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      <button
        type="button"
        className="rounded-lg border px-3 py-2 font-semibold disabled:opacity-40"
        disabled={saving || (!active && !selected)}
        onClick={async () => {
          setSaving(true);
          setError('');
          try {
            await http.post('/publishing/sandbox-route', {
              campaignId: campaign.id,
              websiteId: campaign.websiteId,
              enabled: !active,
              ...(!active && selected ? { accountId: selected.accountId, boardId: selected.id } : {}),
            });
            await refresh();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not change sandbox route.');
          } finally {
            setSaving(false);
          }
        }}
      >
        {active ? 'Stop simulation' : 'Confirm board and start simulation'}
      </button>
    </section>
  );
}
