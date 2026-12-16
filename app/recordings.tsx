'use client'

import { useState, type ChangeEvent } from 'react'
import { isJournal, isFlowCompleted, joinDetails, type Journal } from './journal'

type Props = {
  journals: Journal[]
  onDownload: (journal: Journal) => void
  onDelete: (journal: Journal) => void
  onImport: (journal: Journal) => void
  busy: boolean
  error: string
}

export default function Recordings({ journals, onDownload, onDelete, onImport, busy, error }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [importMessage, setImportMessage] = useState('')
  const [importError, setImportError] = useState('')
  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const parsed: unknown = JSON.parse(await file.text())
      if (!isJournal(parsed)) throw new Error('This file is not a supported version 1 deposit recording.')
      onImport(parsed)
      setImportError('')
      setImportMessage(isFlowCompleted(parsed)
        ? `${file.name} imported. Select it on the Replay page.`
        : `${file.name} imported, but only completed recordings appear on the Replay page.`)
    } catch (e) {
      setImportMessage('')
      setImportError(e instanceof Error ? e.message : 'Could not read this recording.')
    }
  }
  const completed = journals.filter(isFlowCompleted)
  return (
    <section>
      <div className="mb-8">
        <p className="text-xs font-semibold tracking-wide text-zinc-500">EARN / SAVED FLOWS</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Completed recordings</h1>
        <p className="mt-3 max-w-2xl text-sm text-zinc-600">
          Download or delete completed deposit recordings saved in this browser. A wallet connection is not required.
        </p>
      </div>
      <div className="mb-6 rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold">Import a recording</h2>
        <p className="mt-2 text-xs text-zinc-500">Imported recordings can be selected in Replay for this session. They are not saved to this browser.</p>
        <label className="mt-4 inline-block cursor-pointer rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold hover:bg-zinc-50 focus-within:outline-2 focus-within:outline-offset-2">Import JSON<input type="file" accept=".json,application/json" className="sr-only" onChange={importFile} /></label>
        {importMessage && <p role="status" className="mt-3 text-sm text-green-700">{importMessage}</p>}
        {importError && <p role="alert" className="mt-3 text-sm text-red-700">{importError}</p>}
      </div>
      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {completed.length === 0 ? (
        <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-sm text-zinc-500">
          No completed recordings have been saved in this browser yet.
        </div>
      ) : (
        <div className="space-y-4">
          {completed.map((journal) => {
            const join = joinDetails(journal)
            const isCollapsed = !expanded.has(journal.id)
            const title = journal.batchId ? `Batch #${journal.batchId}` : 'Deposit without batch ID'
            return (
              <article id={`data_batchs_items${journal.id}`} key={journal.id} className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm ">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <h2 className="min-w-0 flex-1 text-sm font-semibold">
                    {title}{isCollapsed && journal.completedAt ? ` - ${new Date(journal.completedAt).toLocaleString()}` : ''}
                  </h2>
                  <div className="flex items-start gap-8">
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onDownload(journal)}
                        className="rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold hover:bg-zinc-50"
                      >
                        Download JSON
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDelete(journal)}
                        className="rounded-xl bg-red-700 px-5 py-2 text-xs font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Delete JSON
                      </button>
                    </div>
                  <button
                    type="button"
                    aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${title}`}
                    aria-expanded={!isCollapsed}
                    aria-controls={`recording-details-${journal.id}`}
                    onClick={() => setExpanded((previous) => {
                      const next = new Set(previous)
                      if (next.has(journal.id)) next.delete(journal.id)
                      else next.add(journal.id)
                      return next
                    })}
                    className="shrink-0 rounded-lg p-1 text-zinc-600 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
                      <path d={isCollapsed ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'} />
                    </svg>
                  </button>
                  </div>
                </div>
                <div id={`recording-details-${journal.id}`} hidden={isCollapsed}>
                  <div className="min-w-0">
                    <p className="mt-2 break-all text-xs text-zinc-600">Account: {journal.account}</p>
                    <p className="mt-1 break-all text-xs text-zinc-500">
                      {join?.hash ? `Join: ${join.hash}` : `Run: ${journal.id}`}
                    </p>
                    {join?.blockNumber && <p className="mt-1 text-xs text-zinc-500">Join block: {join.blockNumber}</p>}
                    <p className="mt-1 text-xs text-zinc-500">
                      {journal.completedAt
                        ? `Completed: ${new Date(journal.completedAt).toLocaleString()}`
                        : `Started: ${new Date(journal.createdAt).toLocaleString()}`}
                    </p>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
