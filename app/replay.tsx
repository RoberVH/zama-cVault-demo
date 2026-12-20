'use client'

import { useMemo, useState } from 'react'
import { formatUnits } from 'viem'
import { decodeSavedEvent } from './events'
import ShareBalance from './share-balance'
import { AnnotatedText, addressLabel, useWalletLabels } from './address-labels'
import { isFlowCompleted, joinDetails, type BalanceSnapshot, type EvidenceEvent, type Journal } from './journal'

type Frame = { id: string; time: string; title: string; kind: 'transaction' | 'value' | 'share-balance' | 'batch' | 'claim'; data: unknown; balance?: BalanceSnapshot }
const states = ['Pending', 'Dispatched', 'Finalized', 'Canceled']
const localTime = (time?: string) => (time && !Number.isNaN(Date.parse(time)) ? new Date(time).toLocaleString() : 'Unavailable')

export function completedReplayRecordings(recordings: { key: string; journal: Journal }[]) {
  return recordings.filter((item) => isFlowCompleted(item.journal))
}

export function replayFrames(journal: Journal): Frame[] {
  const frames: Frame[] = []
  journal.entries
    .filter((entry) => entry.status === 'confirmed' || entry.status === 'submitted')
    .forEach((entry, i) => frames.push({ id: `tx-${i}`, time: entry.time, title: entry.label, kind: 'transaction', data: entry }))
  const values = journal.values ?? []
  values.forEach((value, i) => {
    const next = values[i + 1]
    const previous = values[i - 1]
    if (value.label === 'Encrypted share balance handle' && next?.label === 'Decrypted share balance in base units' && next.time === value.time) {
      frames.push({ id: `value-${i}`, time: value.time, title: 'Decrypt your position', kind: 'share-balance', data: { handle: value.value, balance: next.value } })
    } else if (!(value.label === 'Decrypted share balance in base units' && previous?.label === 'Encrypted share balance handle' && previous.time === value.time)) {
      frames.push({ id: `value-${i}`, time: value.time, title: value.label, kind: 'value', data: value })
    }
  })
  ;(journal.batchHistory ?? []).forEach((item, i) =>
    frames.push({
      id: `batch-${i}`,
      time: item.time,
      title: `Batch ${states[item.state] ?? `state ${item.state}`}`,
      kind: 'batch',
      data: item,
    })
  )
  if (journal.claimResult)
    frames.push({
      id: 'claim',
      time: journal.claimResult.checkedAt,
      title: journal.claimResult.outcome === 'already_claimed' ? 'Existing share claim found' : 'Shares claimed by wallet',
      kind: 'claim',
      data: journal.claimResult,
    })
  frames.sort((a, b) => (Date.parse(a.time) || 0) - (Date.parse(b.time) || 0))
  // A claim can happen while the app is closed. A later balance read may precede
  // the user's claim check in the recording, so reveal that change at the claim step.
  const claim = journal.claimResult
  const claimBlockTime = claim?.outcome === 'already_claimed' && claim.blockTime ? Date.parse(claim.blockTime) : NaN
  const claimCheckedAt = claim ? Date.parse(claim.checkedAt) : NaN
  let priorShares: BalanceSnapshot['shares']
  let claimedShares: BalanceSnapshot['shares']
  let lastDeferredTime = -Infinity
  const observations = [...(journal.balanceHistory ?? [])].sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
  for (const snapshot of observations) {
    if (!frames.length) break
    const observedAt = Date.parse(snapshot.time)
    const deferShares = snapshot.shares && observedAt >= claimBlockTime && observedAt < claimCheckedAt
    if (deferShares) {
      claimedShares = snapshot.shares
      lastDeferredTime = observedAt
    } else if (snapshot.shares) priorShares = snapshot.shares
    const displayed = deferShares ? { ...snapshot, shares: priorShares } : snapshot
    const time = Date.parse(snapshot.stepTime ?? snapshot.time)
    let index = -1
    for (let i = 0; i < frames.length; i++) if (Date.parse(frames[i].time) <= time) index = i
    frames[Math.max(0, index)].balance = displayed
  }
  if (claimedShares && claim) {
    const index = frames.findIndex(frame => frame.kind === 'claim')
    if (index >= 0) {
      const current = replayBalance(frames, index)
      // An observation made after the deferred one takes precedence.
      if (current && (!frames[index].balance || Date.parse(frames[index].balance!.time) <= lastDeferredTime))
        frames[index].balance = { ...current, time: claim.checkedAt, shares: claimedShares }
    }
  }
  return frames
}

export function replayBalance(frames: Frame[], position: number): BalanceSnapshot | undefined {
  for (let i = Math.min(position, frames.length - 1); i >= 0; i--) {
    if (frames[i].balance) return frames[i].balance
  }
  return undefined
}

const USDC = '0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF'
const CUSDC = '0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639'
const SHARE = '0x9A4Ae4951A756B4742ba3a330911af6c1502eA70'
function RecordedHandle({ value }: { value?: string }) {
  return value ? <span tabIndex={0} title={value} aria-label={`Encrypted handle ${value}`} className="cursor-help font-semibold text-zinc-900">{value.slice(0, 6)}…{value.slice(-4)}</span> : <span className="font-semibold text-zinc-900">Unavailable</span>
}
function amount(value?: string, decimals?: number) {
  try { return value !== undefined && decimals !== undefined ? formatUnits(BigInt(value), decimals) : 'Unavailable' } catch { return 'Unavailable' }
}
function RecordedBalances({ snapshot }: { snapshot?: BalanceSnapshot }) {
  return <section className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
    <h2 className="font-semibold">Recorded balances</h2>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="space-y-2 rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-500">
        <p title={`ERC-20 Contract: ${USDC} `}>mockUSDC: <span className="font-semibold text-zinc-900">{amount(snapshot?.mock?.value, snapshot?.mock?.decimals)}</span></p>
        <p title={`ERC-7984 Contract: ${CUSDC} `}>cUSDC (encrypted): <RecordedHandle value={snapshot?.cusdc?.handle} /></p>
        <p>Decrypted: <span className="font-semibold text-zinc-900">{amount(snapshot?.cusdc?.value, snapshot?.cusdc?.decimals)}</span></p>
      </div>
      <div className="space-y-2 rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-500">
        <p title={`ERC-7984 Contract: ${SHARE} `}>cbbqUSDC (encrypted): <RecordedHandle value={snapshot?.shares?.handle} /></p>
        <p>Decrypted: <span className="font-semibold text-zinc-900">{amount(snapshot?.shares?.value, snapshot?.shares?.decimals)}</span></p>
      </div>
    </div>
  </section>
}

function Explorer({ value, type = 'address' }: { value: string; type?: 'address' | 'tx' }) {
  const labels = useWalletLabels()
  return (
    <a
      href={`https://eth-sepolia.blockscout.com/${type}/${encodeURIComponent(value)}`}
      target="_blank"
      rel="noreferrer"
      className="break-all text-blue-700 underline decoration-blue-300 underline-offset-2"
    >
      {value} ↗{type === 'address' && addressLabel(value, labels) && <span className="ml-1 font-semibold">({addressLabel(value, labels)})</span>}
    </a>
  )
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium text-zinc-500">{label}</dt>
      <dd className="mt-1 break-all text-sm text-zinc-800">{children}</dd>
    </div>
  )
}
function Events({ events, id, open, toggle, hideUndecoded }: { events?: EvidenceEvent[]; id: string; open: boolean; toggle: () => void; hideUndecoded: boolean }) {
  if (!events?.length) return null
  const visibleEvents = events.map(decodeSavedEvent).filter((event) => !hideUndecoded || event.name !== 'Unknown event')
  return (
    <div className="mt-5 rounded-xl border border-zinc-200">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
        className="flex w-full items-center justify-between gap-3 p-4 text-left text-sm font-semibold hover:bg-zinc-50"
      >
        <span><span className="font-bold text-purple-700">Events</span> from this transaction ({visibleEvents.length})</span>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div id={id} className="space-y-4 border-t border-zinc-200 p-4">
          {visibleEvents.length === 0 && <p className="text-sm text-zinc-500">No events to display.</p>}
          {visibleEvents.map((event, i) => {
            return (
              <div key={i}>
                <p className="text-sm font-semibold">{event.name}</p>
                <p className="mt-1 text-xs">
                  <Explorer value={event.contract} />
                </p>
                {event.name === 'Unknown event' && (
                  <p className="mt-1 text-xs text-zinc-500">ABI unavailable: raw topics and data are shown.</p>
                )}
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-zinc-50 p-3 text-xs">
                  <AnnotatedText text={JSON.stringify(event.args, null, 2)} />
                </pre>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function Replay({
  journals,
  imports,
  examples,
  examplesError,
}: {
  journals: Journal[]
  imports: { key: string; journal: Journal }[]
  examples: { key: string; journal: Journal }[]
  examplesError: string
}) {
  const [selected, setSelected] = useState('')
  const [position, setPosition] = useState(0)
  const [opened, setOpened] = useState<Set<string>>(new Set())
  const [openFrame, setOpenFrame] = useState<string | null>(null)
  const [hideUndecoded, setHideUndecoded] = useState(false)
  const recordings = useMemo(
    () =>
      completedReplayRecordings([
        ...examples,
        ...journals.map((journal) => ({ key: `local:${journal.id}`, journal })),
        ...imports,
      ]),
    [journals, imports, examples]
  )
  const journal = recordings.find((item) => item.key === selected)?.journal
  const frames = useMemo(() => (journal ? replayFrames(journal) : []), [journal])
  const current = Math.min(position, Math.max(0, frames.length - 1))
  function select(key: string) {
    setSelected(key)
    setPosition(0)
    setOpened(new Set())
    const selectedJournal = recordings.find((item) => item.key === key)?.journal
    setOpenFrame(selectedJournal ? replayFrames(selectedJournal)[0]?.id ?? null : null)
  }
  function goToStep(index: number) {
    const next = Math.max(0, Math.min(index, frames.length - 1))
    setPosition(next)
    setOpenFrame(frames[next]?.id ?? null)
  }
  function toggle(id: string) {
    setOpened((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  return (
    <section>
      <div className="mb-8">
        <p className="text-sm font-semibold tracking-wide text-zinc-500">EARN / TRANSACTION EVIDENCE</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Replay a deposit</h1>
        <p className="mt-3 max-w-2xl text-zinc-600">
          Move through the recorded flow and explore the evidence captured at each stage. No wallet connection is needed.
        </p>
      </div>
      <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1 basis-80">
            <label htmlFor="replay-select" className="text-sm font-semibold">
              Saved deposit
            </label>
            <select
              id="replay-select"
              className="mt-2 w-full rounded-xl border border-zinc-300 bg-white p-3 text-sm"
              value={journal ? selected : ''}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Select a recording</option>
              {recordings.map(({ key, journal: j }) => {
                const join = joinDetails(j)
                return (
                  <option key={key} value={key}>
                    {j.batchId ? `Batch #${j.batchId}` : 'Deposit without batch'} ·{' '}
                    {localTime(join?.submittedAt ?? join?.time ?? j.createdAt)} ·{' '}
                    {isFlowCompleted(j)
                      ? 'Completed'
                      : j.batchState === undefined
                        ? 'In progress'
                        : (states[j.batchState] ?? 'Unknown')}{' '}
                    · {join?.blockNumber ? `Block ${join.blockNumber}` : 'No join block'} · {join?.hash ?? j.id}
                    {key.startsWith('import:') ? ' · Imported' : key.startsWith('example:') ? ' · Example' : ''}
                  </option>
                )
              })}
            </select>
          </div>
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          Only completed recordings are shown. Examples are included with the app; imported JSON is available for this session.
        </p>
        {examplesError && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {examplesError}
          </p>
        )}
      </div>
      {journal && (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[300px_1fr]">
          <aside className="rounded-3xl border border-zinc-200 bg-white p-6">
            <h2 className="font-semibold">Flow steps</h2>
            <p className="mt-1 text-xs text-zinc-500">Select a step or use the player controls.</p>
            <ol className="mt-5 space-y-2">
              {frames.map((frame, i) => (
                <li key={frame.id}>
                  <button
                    type="button"
                    onClick={() => goToStep(i)}
                    aria-current={i === current ? 'step' : undefined}
                    className={`flex w-full items-start gap-3 rounded-xl p-3 text-left text-sm ${i === current ? 'bg-yellow-100 font-semibold' : i < current ? 'bg-zinc-50 text-zinc-700' : 'text-zinc-500 hover:bg-zinc-50'}`}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-current text-xs">
                      {i + 1}
                    </span>
                    <span>{frame.title}</span>
                  </button>
                </li>
              ))}
            </ol>
            {!frames.length && <p className="mt-4 text-sm text-zinc-500">This recording has no captured steps yet.</p>}
          </aside>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-zinc-900 p-5 text-white">
              <div>
                <p className="text-xs font-semibold tracking-widest text-zinc-400">PLAYBACK</p>
                <p className="mt-1 text-sm">{frames.length ? `Step ${current + 1} of ${frames.length}` : 'No steps available'}</p>
              </div>
              <label className="flex items-center gap-2 text-sm text-white">
                <input type="checkbox" checked={hideUndecoded} onChange={(e) => setHideUndecoded(e.target.checked)} className="h-4 w-4 accent-yellow-300" />
                Hide Undecoded Events
              </label>
              <div className="flex gap-2">
                <button
                  onClick={() => goToStep(current - 1)}
                  disabled={!frames.length || current === 0}
                  className="rounded-xl border border-zinc-600 px-4 py-2 text-sm disabled:opacity-40"
                >
                  ← Back
                </button>
                <button
                  onClick={() => goToStep(current + 1)}
                  disabled={!frames.length || current === frames.length - 1}
                  className="rounded-xl bg-yellow-300 px-4 py-2 text-sm font-semibold text-zinc-950 disabled:opacity-40"
                >
                  Next →
                </button>
              </div>
            </div>
            <RecordedBalances snapshot={replayBalance(frames, current)} />
            {frames.slice(0, current + 1).reverse().map((frame, index) => {
              const i = current - index
              const entry = frame.kind === 'transaction' ? (frame.data as Journal['entries'][number]) : undefined
              const value = frame.kind === 'value' ? (frame.data as NonNullable<Journal['values']>[number]) : undefined
              const shareBalance = frame.kind === 'share-balance' ? (frame.data as { handle: string; balance: string }) : undefined
              const claim = frame.kind === 'claim' ? (frame.data as NonNullable<Journal['claimResult']>) : undefined
              const state = frame.kind === 'batch' ? (frame.data as NonNullable<Journal['batchHistory']>[number]) : undefined
              const claimEvents =
                claim && !journal.entries.some((e) => e.hash === claim.transactionHash) ? claim.events : undefined
              return (
                <article
                  key={frame.id}
                  className={`rounded-3xl border bg-white p-6 shadow-sm ${i === current ? 'border-yellow-400' : 'border-zinc-200'}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold tracking-widest text-zinc-500">
                        STEP {i + 1} · {frame.kind.toUpperCase()}
                      </p>
                      <h3 className="mt-2 text-lg font-semibold">{frame.title}</h3>
                    </div>
                    <div className="flex items-start gap-4">
                      <time className="text-right text-xs text-zinc-500">{localTime(frame.time)}</time>
                      <button type="button" aria-label={`${openFrame === frame.id ? 'Collapse' : 'Expand'} ${frame.title}`} aria-expanded={openFrame === frame.id} onClick={() => setOpenFrame((previous) => previous === frame.id ? null : frame.id)} className="rounded p-1 text-zinc-600 hover:bg-zinc-100">
                        <span aria-hidden="true">{openFrame === frame.id ? '▾' : '▸'}</span>
                      </button>
                    </div>
                  </div>
                  {openFrame === frame.id && <>
                  {entry && (
                    <>
                      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                        <Field label="Started">{localTime(entry.time)}</Field>
                        <Field label="Status">{entry.status}</Field>
                        <Field label="Account">
                          <Explorer value={entry.account} />
                        </Field>
                        {entry.contract && (
                          <Field label={entry.contractName ?? 'Contract'}>
                            <Explorer value={entry.contract} />
                          </Field>
                        )}
                        {entry.transactionTo && (
                          <Field label="Transaction recipient">
                            <Explorer value={entry.transactionTo} />
                          </Field>
                        )}
                        {entry.hash && (
                          <Field label="Transaction hash">
                            <Explorer value={entry.hash} type="tx" />
                          </Field>
                        )}
                        {entry.submittedAt && <Field label="Submitted">{localTime(entry.submittedAt)}</Field>}
                        {entry.blockNumber && <Field label="Block number">{entry.blockNumber}</Field>}
                        {entry.blockTime && <Field label="Block time">{localTime(entry.blockTime)}</Field>}
                        {entry.balance !== undefined && <Field label="Mock USDC balance (base units)">{entry.balance}</Field>}
                        {entry.batchId !== undefined && <Field label="Batch ID">{entry.batchId}</Field>}
                      </dl>
                      <Events
                        events={entry.events}
                        id={`events-${frame.id}`}
                        open={opened.has(frame.id)}
                        toggle={() => toggle(frame.id)}
                        hideUndecoded={hideUndecoded}
                      />
                    </>
                  )}
                  {value && <p className="mt-4 break-all rounded-xl bg-zinc-50 p-4 font-mono text-sm">{value.value}</p>}
                  {shareBalance && <ShareBalance handle={shareBalance.handle} balance={shareBalance.balance} />}
                  {state && (
                    <p className="mt-4 text-sm text-zinc-600">
                      Observed batch state: {states[state.state] ?? `Unknown (${state.state})`}
                    </p>
                  )}
                  {claim && (
                    <>
                      <p className="mt-4 text-sm text-zinc-600">
                        {claim.outcome === 'already_claimed'
                          ? 'A claim transaction had already delivered the shares before this check.'
                          : 'The connected wallet submitted the claim transaction.'}
                      </p>
                      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                        <Field label="Beneficiary">
                          <Explorer value={claim.beneficiary} />
                        </Field>
                        <Field label="Transaction sender">
                          <Explorer value={claim.transactionSender} /> (
                          {claim.senderRole === 'connected_wallet' ? 'connected wallet' : 'other address'})
                        </Field>
                        <Field label="Batch ID">{claim.batchId}</Field>
                        <Field label="Batcher">
                          <Explorer value={claim.contract} />
                        </Field>
                        <Field label="Transaction hash">
                          <Explorer value={claim.transactionHash} type="tx" />
                        </Field>
                        <Field label="Block number">{claim.blockNumber}</Field>
                        {claim.blockTime && <Field label="Block time">{localTime(claim.blockTime)}</Field>}
                      </dl>
                      <Events
                        events={claimEvents}
                        id={`events-${frame.id}`}
                        open={opened.has(frame.id)}
                        toggle={() => toggle(frame.id)}
                        hideUndecoded={hideUndecoded}
                      />
                    </>
                  )}
                  </>}
                </article>
              )
            })}
          </div>
        </div>
      )}
    </section>
  )
}
