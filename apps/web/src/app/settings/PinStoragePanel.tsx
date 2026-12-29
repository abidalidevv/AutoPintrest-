'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, RefreshCw } from 'lucide-react';
import { settingsApi } from '@/lib/api/settings.api';

const key = ['settings', 'pin-storage'] as const;

export function PinStoragePanel() {
  const cache = useQueryClient();
  const [choice, setChoice] = useState<string>();
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: key, queryFn: settingsApi.pinStorage, retry: false,
  });
  const save = useMutation({
    mutationFn: settingsApi.savePinStorage,
    onSuccess(result) {
      cache.setQueryData(key, result);
      setChoice(undefined);
    },
    onError() { void refetch(); },
  });
  const active = data?.options.find(o => o.drive === data.active);
  const selected = data?.options.find(o => o.drive === choice) ?? active;
  const busy = isFetching || save.isPending;

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex justify-between gap-3">
        <h2 className="flex items-center gap-2 text-base font-bold dark:text-white">
          <HardDrive className="h-5 w-5 text-blue-600" /> Pin Storage
        </h2>
        <button type="button" className="flex items-center gap-2 text-xs text-blue-600 disabled:opacity-50"
          disabled={busy} onClick={() => { save.reset(); void refetch(); }}>
          <RefreshCw className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Refresh drives
        </button>
      </div>
      {isError && <p role="alert" className="text-sm text-red-600">Could not load storage. Refresh drives to retry.</p>}
      {!data && isFetching && <p role="status" className="text-sm">Checking available drives…</p>}
      {data && <>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1 text-sm font-medium">Save new Pins on
            <select className="mt-1 block w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:bg-slate-900"
              value={selected?.drive ?? ''} disabled={busy} onChange={e => { setChoice(e.target.value); save.reset(); }}>
              {data.options.map(o => <option key={o.drive} value={o.drive} disabled={o.free === null}>
                {o.drive === 'default' ? 'Default folder' : o.drive + ':'} · {o.free === null ? 'Unavailable' : (o.free / 1024 ** 3).toFixed(1) + ' GiB free'}
              </option>)}
            </select>
          </label>
          <button type="button" className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            disabled={busy || isError || !selected || selected.free === null || selected === active}
            onClick={() => selected && save.mutate(selected.drive)}>
            {save.isPending ? 'Checking drive…' : 'Save storage location'}
          </button>
        </div>
        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
          <p>Current folder</p><code className="block break-all">{active?.folder}</code>
          {selected && selected !== active && <p className="break-all">New Pins will be saved under <code>{selected.folder}</code> after you save this location.</p>}
          <p>New batches and regenerated Pins use the saved drive. Existing images stay in place. Keep previous drives connected to view them.</p>
        </div>
        {active?.free === null && <p role="alert" className="text-sm text-red-600">Current folder unavailable. Reconnect the drive or save another location before generating Pins.</p>}
        {save.isSuccess && active?.free != null && <p role="status" className="text-sm text-emerald-600">Storage location saved.</p>}
        {save.isError && <p role="alert" className="text-sm text-red-600">{save.error.message}</p>}
      </>}
    </section>
  );
}
