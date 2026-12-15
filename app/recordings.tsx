"use client";

import { isFlowCompleted, joinDetails, type Journal } from "./journal";

type Props = {
  journals: Journal[];
  onDownload: (journal: Journal) => void;
  onDelete: (journal: Journal) => void;
  busy: boolean;
  error: string;
};

export default function Recordings({ journals, onDownload, onDelete, busy, error }: Props) {
  const completed = journals.filter(isFlowCompleted);
  return <section>
    <div className="mb-8"><p className="text-sm font-semibold tracking-wide text-zinc-500">EARN / SAVED FLOWS</p><h1 className="mt-3 text-4xl font-semibold tracking-tight">Completed recordings</h1><p className="mt-3 max-w-2xl text-zinc-600">Download or delete completed deposit recordings saved in this browser. A wallet connection is not required.</p></div>
    {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {completed.length === 0 ? <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-zinc-500">No completed recordings have been saved in this browser yet.</div> : <div className="space-y-4">{completed.map(journal => {
      const join = joinDetails(journal);
      return <article key={journal.id} className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-5"><div className="min-w-0"><h2 className="text-lg font-semibold">{journal.batchId ? `Batch #${journal.batchId}` : "Deposit without batch ID"}</h2><p className="mt-2 break-all text-sm text-zinc-600">Account: {journal.account}</p><p className="mt-1 break-all text-xs text-zinc-500">{join?.hash ? `Join: ${join.hash}` : `Run: ${journal.id}`}</p>{join?.blockNumber && <p className="mt-1 text-xs text-zinc-500">Join block: {join.blockNumber}</p>}<p className="mt-1 text-xs text-zinc-500">{journal.completedAt ? `Completed: ${new Date(journal.completedAt).toLocaleString()}` : `Started: ${new Date(journal.createdAt).toLocaleString()}`}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => onDownload(journal)} className="rounded-xl border border-zinc-300 px-4 py-2 text-sm font-semibold hover:bg-zinc-50">Download JSON</button><button type="button" disabled={busy} onClick={() => onDelete(journal)} className="rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40">Delete JSON</button></div></div></article>;
    })}</div>}
  </section>;
}
