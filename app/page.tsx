'use client'

import { useEffect, useRef, useState } from 'react'
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  parseAbi,
  erc20Abi,
  decodeEventLog,
  decodeFunctionData,
  formatUnits,
  getAddress,
  type Address,
  type EIP1193Provider,
  type Hex,
} from 'viem'
import { sepolia } from 'viem/chains'
import ShareBalance from './share-balance'
import { parseJoinAmount } from './join-amount'
import { AnnotatedText, WalletLabelsProvider } from './address-labels'
import Replay from './replay'
import Recordings from './recordings'
import { decodeEvidence, decodeSavedEvent, hasMatchingClaim } from './events'
import {
  activeJournalForTransaction,
  isJournal,
  completedRecording,
  deleteCompletedJournal,
  findUnresolvedJournal,
  isFlowCompleted,
  joinDetails,
  jsonSafe,
  makeClaimResult,
  readJournals,
  recordShareBalance,
  recordBalanceSnapshot,
  type BalanceSnapshot,
  recordingFilename,
  saveJournal,
  type Entry,
  type Journal,
} from './journal'

const rpc = process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com'
const client = createPublicClient({ chain: sepolia, transport: http(rpc) })
const USDC = '0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF' as const
const CUSDC = '0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639' as const
const BATCHER = '0x5964855395836727Cf62E32d534B54Ccd855eB03' as const
const SHARE = '0x9A4Ae4951A756B4742ba3a330911af6c1502eA70' as const
const VAULT = '0x8c309e5F28CA7fAdE124ac2436F8d476bd6C6f74' as const
const vaultAbi = parseAbi(['function totalAssets() view returns (uint256)', 'function asset() view returns (address)'])
const wrapper = parseAbi([
  'function wrap(address to, uint256 amount) returns (bytes32)',
  'function confidentialBalanceOf(address account) view returns (bytes32)',
  'function confidentialTransferAndCall(address to, bytes32 amount, bytes inputProof, bytes data) returns (bytes32)',
  'function rate() view returns (uint256)',
])
const batcher = parseAbi([
  'function batchState(uint256 batchId) view returns (uint8)',
  'function claim(uint256 batchId, address account) returns (bytes32)',
  'event Joined(uint256 indexed batchId, address indexed account, bytes32 amount)',
  'event Claimed(uint256 indexed batchId, address indexed account, bytes32 amount)',
])
const mintAbi = parseAbi(['function mint(address to, uint256 amount)'])
const states = ['Pending', 'Dispatched', 'Finalized', 'Canceled']
const configuredCheckSeconds = Number(process.env.CHECK_INTERVAL_BATCH)
const checkIntervalMs = Number.isFinite(configuredCheckSeconds) && configuredCheckSeconds > 0 && configuredCheckSeconds <= 2147483
  ? configuredCheckSeconds * 1000
  : 30_000
type Wallet = EIP1193Provider & {
  on?: (event: string, cb: (...args: any[]) => void) => void
  removeListener?: (event: string, cb: (...args: any[]) => void) => void
}
function BalanceHandle({ value, onDecrypt }: { value?: Hex | null; onDecrypt?: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const dismiss = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape) }
  }, [open])
  if (value === undefined) return <span className="font-semibold text-zinc-900">—</span>
  if (value === null) return <span className="font-semibold text-zinc-900">Unavailable</span>
  return <span ref={ref} className="relative" onContextMenu={event => { if (onDecrypt) { event.preventDefault(); setOpen(true) } }}><span tabIndex={0} title={value} aria-label={`Encrypted handle ${value}`} className="cursor-help font-semibold text-zinc-900">{value.slice(0, 6)}…{value.slice(-4)}</span>{onDecrypt && <><button type="button" aria-label="Balance decryption options" aria-expanded={open} onClick={() => setOpen(!open)} className="rounded px-1 text-zinc-600 hover:bg-zinc-200">⋯</button>{open && <span className="absolute right-0 z-10 mt-5 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg"><button type="button" onClick={() => { setOpen(false); onDecrypt() }} className="whitespace-nowrap rounded px-3 py-2 text-sm text-zinc-900 hover:bg-zinc-100">Decrypt balance</button></span>}</>}</span>
}


function CopyableOverview({ label, value, title, children }: { label: string; value?: string | null; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const dismiss = (event: MouseEvent) => { if (!ref.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape) }
  }, [open])
  async function copy() {
    if (value == null) return
    try {
      await navigator.clipboard.writeText(`${label}: ${value}`)
      setMessage('Copied')
    } catch {
      setMessage('Unable to copy. Check clipboard permission.')
    }
    setOpen(false)
  }
  return <div ref={ref} className="relative" onContextMenu={(event) => { if (value != null) { event.preventDefault(); setMessage(''); setOpen(true) } }}>
    <p title={title}>{label}: {children} <button type="button" aria-label={`Copy options for ${label}`} aria-expanded={open} disabled={value == null} onClick={() => { setMessage(''); setOpen(!open) }} className="rounded px-1 text-zinc-600 hover:bg-zinc-200 disabled:opacity-40">⋯</button></p>
    {open && <div className="absolute right-0 z-10 mt-1 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg"><button type="button" onClick={copy} className="whitespace-nowrap rounded px-3 py-2 text-left text-sm text-zinc-900 hover:bg-zinc-100">Copy title and value</button></div>}
    <span role="status" className="text-xs text-zinc-600">{message}</span>
  </div>
}

export default function Home() {
  const [account, setAccount] = useState<Address>()
  const [chain, setChain] = useState<number>()
  const [balance, setBalance] = useState<bigint>()
  const [decimals, setDecimals] = useState(6)
  const [batch, setBatch] = useState<bigint>()
  const [batchState, setBatchState] = useState<number>()
  const [lastChecked, setLastChecked] = useState<string>()
  const [checkingBatch, setCheckingBatch] = useState(false)
  const [shares, setShares] = useState<string>()
  const [shareHandle, setShareHandle] = useState<string>()
  const [cusdcBalance, setCusdcBalance] = useState<Hex | null>()
  const [walletShareBalance, setWalletShareBalance] = useState<Hex | null>()
  const [batcherBalance, setBatcherBalance] = useState<Hex | null>()
  const [vaultBalance, setVaultBalance] = useState<string | null>()
  const [displayShares, setDisplayShares] = useState<{ handle: Hex; value: string; decimals: number }>()
  const [displayCusdc, setDisplayCusdc] = useState<{ handle: Hex; value: string; decimals: number }>()
  const [joinInput, setJoinInput] = useState('')
  const [decryptingBalance, setDecryptingBalance] = useState(false)
  const [hideUndecoded, setHideUndecoded] = useState(false)
  const [phase, setPhase] = useState('Connect a wallet to begin')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState<{ title: string; detail: string } | null>(null)
  const [unresolved, setUnresolved] = useState(false)
  const [entries, setEntries] = useState<Entry[]>([])
  const [openActivity, setOpenActivity] = useState<string | null>(null)
  const [shielded, setShielded] = useState(false)
  const [claimed, setClaimed] = useState(false)
  const [journals, setJournals] = useState<Journal[]>([])
  const [imports, setImports] = useState<{ key: string; journal: Journal }[]>([])
  const [examples, setExamples] = useState<{ key: string; journal: Journal }[]>([])
  const [examplesError, setExamplesError] = useState('')
  const [walletAvailable, setWalletAvailable] = useState<boolean>()
  const [selectedJournal, setSelectedJournal] = useState('')
  const [recoveryHash, setRecoveryHash] = useState('')
  const journalRef = useRef<Journal | null>(null)
  const walletGeneration = useRef(0)
  const busyRef = useRef(false)
  const batchCheckRef = useRef(false)
  const autoClaimAttempts = useRef(new Set<string>())
  const balanceReadSequence = useRef(0)
  const overviewRef = useRef<{ account: Address; snapshot: BalanceSnapshot } | null>(null)
  const decryptCache = useRef<{ cusdc?: { handle: Hex; value: string; decimals: number }; shares?: { handle: Hex; value: string; decimals: number } }>({})
  const [view, setView] = useState<'live' | 'replay' | 'recordings'>('live')
  const wallet = () => (window as unknown as { ethereum?: Wallet }).ethereum

  useEffect(() => {
    try {
      setJournals(readJournals())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    if (view !== 'replay') return
    let cancelled = false
    async function loadExamples() {
      try {
        const response = await fetch('/api/recordings', { cache: 'no-store' })
        if (!response.ok) throw new Error('Could not load example recordings.')
        const paths: unknown = await response.json()
        if (!Array.isArray(paths) || !paths.every((path) => typeof path === 'string' && /^[a-zA-Z0-9_-]+\.json$/.test(path)))
          throw new Error('The example recording list is invalid.')
        const results = await Promise.allSettled(
          paths.map(async (path: string) => {
            const result = await fetch(`/recordings/${path}`)
            if (!result.ok) throw new Error(`Could not load example recording: ${path}`)
            const journal: unknown = await result.json()
            if (!isJournal(journal) || !isFlowCompleted(journal))
              throw new Error(`Invalid or incomplete example recording: ${path}`)
            return { key: `example:${path}`, journal }
          })
        )
        if (!cancelled) {
          setExamples(results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])))
          const errors = results.flatMap((result) =>
            result.status === 'rejected' ? [result.reason instanceof Error ? result.reason.message : String(result.reason)] : []
          )
          setExamplesError(errors.join(' '))
        }
      } catch (e) {
        if (!cancelled) {
          setExamples([])
          setExamplesError(e instanceof Error ? e.message : String(e))
        }
      }
    }
    void loadExamples()
    return () => {
      cancelled = true
    }
  }, [view])
  useEffect(() => {
    let initial = true
    const detect = () => {
      const available = Boolean(wallet())
      setWalletAvailable(available)
      if (initial && !available) setView('replay')
      initial = false
    }
    detect()
    window.addEventListener('ethereum#initialized', detect)
    return () => window.removeEventListener('ethereum#initialized', detect)
  }, [])

  useEffect(() => {
    const provider = wallet()
    if (!provider) return
    const accountsChanged = (accounts: string[]) => {
      walletGeneration.current++
      overviewRef.current = null
      decryptCache.current = {}
      journalRef.current = null
      setSelectedJournal('')
      setUnresolved(false)
      setAccount(accounts[0] ? getAddress(accounts[0]) : undefined)
      setBatch(undefined)
      setBatchState(undefined)
      setLastChecked(undefined)
      setShares(undefined)
      setShareHandle(undefined)
      setShielded(false)
      setClaimed(false)
      setEntries([])
    }
    const chainChanged = (value: string) => {
      walletGeneration.current++
      overviewRef.current = null
      decryptCache.current = {}
      journalRef.current = null
      setSelectedJournal('')
      setUnresolved(false)
      setChain(Number(value))
      setBatch(undefined)
      setBatchState(undefined)
      setLastChecked(undefined)
      setShares(undefined)
      setShareHandle(undefined)
      setShielded(false)
      setClaimed(false)
      setEntries([])
    }
    provider
      .request({ method: 'eth_accounts' })
      .then((value) => accountsChanged(value as string[]))
      .catch(() => {})
    provider
      .request({ method: 'eth_chainId' })
      .then((value) => setChain(Number(value)))
      .catch(() => {})
    provider.on?.('accountsChanged', accountsChanged)
    provider.on?.('chainChanged', chainChanged)
    return () => {
      provider.removeListener?.('accountsChanged', accountsChanged)
      provider.removeListener?.('chainChanged', chainChanged)
    }
  }, [])

  async function refreshBalance(address: Address) {
    const [amount, precision] = await Promise.all([
      client.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [address] }),
      client.readContract({ address: USDC, abi: erc20Abi, functionName: 'decimals' }),
    ])
    setBalance(amount)
    setDecimals(precision)
  }
  async function refreshOverview(address?: Address, decrypt: ('cusdc' | 'shares')[] = []) {
    const sequence = ++balanceReadSequence.current
    const generation = walletGeneration.current
    const results = await Promise.allSettled([
      address ? client.readContract({ address: CUSDC, abi: wrapper, functionName: 'confidentialBalanceOf', args: [address] }) : Promise.resolve(undefined),
      address ? client.readContract({ address: SHARE, abi: wrapper, functionName: 'confidentialBalanceOf', args: [address] }) : Promise.resolve(undefined),
      client.readContract({ address: CUSDC, abi: wrapper, functionName: 'confidentialBalanceOf', args: [BATCHER] }),
      (async () => {
        const [total, asset] = await Promise.all([
          client.readContract({ address: VAULT, abi: vaultAbi, functionName: 'totalAssets' }),
          client.readContract({ address: VAULT, abi: vaultAbi, functionName: 'asset' }),
        ])
        const precision = await client.readContract({ address: asset, abi: erc20Abi, functionName: 'decimals' })
        return formatUnits(total, precision)
      })(),
      address ? Promise.all([
        client.readContract({ address: USDC, abi: erc20Abi, functionName: 'balanceOf', args: [address] }),
        client.readContract({ address: USDC, abi: erc20Abi, functionName: 'decimals' }),
      ]) : Promise.resolve(undefined),
      client.readContract({ address: CUSDC, abi: erc20Abi, functionName: 'decimals' }),
      client.readContract({ address: SHARE, abi: erc20Abi, functionName: 'decimals' }),
    ])
    if (sequence !== balanceReadSequence.current || generation !== walletGeneration.current) return
    setDecryptingBalance(false)
    const [cusdc, share, holdings, total, mock, cusdcDecimals, shareDecimals] = results
    const observedAt = new Date().toISOString()
    const cusdcHandle = cusdc.status === 'fulfilled' ? cusdc.value : null
    const shareHandle = share.status === 'fulfilled' ? share.value : null
    setCusdcBalance(cusdcHandle)
    setWalletShareBalance(shareHandle)
    setBatcherBalance(holdings.status === 'fulfilled' ? holdings.value : null)
    setVaultBalance(total.status === 'fulfilled' ? total.value : null)
    if (mock.status === 'fulfilled' && mock.value) { setBalance(mock.value[0]); setDecimals(mock.value[1]) }
    const snapshot: BalanceSnapshot = {
      time: observedAt,
      mock: mock.status === 'fulfilled' && mock.value ? { value: String(mock.value[0]), decimals: mock.value[1] } : undefined,
      cusdc: cusdcHandle && cusdcDecimals.status === 'fulfilled' ? { handle: cusdcHandle, decimals: cusdcDecimals.value } : undefined,
      shares: shareHandle && shareDecimals.status === 'fulfilled' ? { handle: shareHandle, decimals: shareDecimals.value } : undefined,
    }
    const valid = () => sequence === balanceReadSequence.current && generation === walletGeneration.current
    const cache = decryptCache.current
    const resolve = async (key: 'cusdc' | 'shares', token: Address) => {
      const entry = snapshot[key]
      if (!entry) { cache[key] = undefined; return }
      if (cache[key]?.handle !== entry.handle) cache[key] = undefined
      if (!cache[key] && /^0x0{64}$/i.test(entry.handle)) cache[key] = { handle: entry.handle as Hex, value: '0', decimals: entry.decimals }
      if (!cache[key] && decrypt.includes(key)) {
        const service = await sdk()
        const result = await service.decryption.decryptValues([{ encryptedValue: entry.handle as Hex, contractAddress: token }])
        if (!valid()) return
        if (result[entry.handle as Hex] === undefined) throw new Error('No decrypted balance was returned.')
        cache[key] = { handle: entry.handle as Hex, value: String(result[entry.handle as Hex]), decimals: entry.decimals }
      }
      entry.value = cache[key]?.value
    }
    setDisplayCusdc(cache.cusdc?.handle === cusdcHandle ? cache.cusdc : undefined)
    setDisplayShares(cache.shares?.handle === shareHandle ? cache.shares : undefined)
    if (address && chain === sepolia.id) {
      const needsDecrypt = [snapshot.cusdc, snapshot.shares].some((entry, i) => entry && decrypt.includes(i === 0 ? 'cusdc' : 'shares') && !/^0x0{64}$/i.test(entry.handle) && (i === 0 ? cache.cusdc : cache.shares)?.handle !== entry.handle)
      if (needsDecrypt) setDecryptingBalance(true)
      try {
        const failures: string[] = []
        for (const [key, token] of [['cusdc', CUSDC], ['shares', SHARE]] as const) {
          try { await resolve(key, token) } catch (e) { failures.push(`${key === 'cusdc' ? 'cUSDC' : 'cbbqUSDC'}: ${e instanceof Error ? e.message : String(e)}`) }
          if (!valid()) return
        }
        setDisplayCusdc(cache.cusdc)
        setDisplayShares(cache.shares)
        if (failures.length) setError(`Could not decrypt balance. ${failures.join(' ')}`)
      } finally { if (valid()) setDecryptingBalance(false) }
    }
    if (!valid() || !address) return
    overviewRef.current = { account: address, snapshot }
    const j = journalRef.current
    if (j && !isFlowCompleted(j) && j.account.toLowerCase() === address.toLowerCase()) {
      const updated = recordBalanceSnapshot(j, snapshot)
      if (updated !== j) persist(updated)
    }
  }
  useEffect(() => {
    if (account) refreshBalance(account).catch((e) => setError(String(e)))
    else setBalance(undefined)
    setCusdcBalance(undefined)
    setDisplayCusdc(undefined)
    setWalletShareBalance(undefined)
    setDisplayShares(undefined)
    setDecryptingBalance(false)
    void refreshOverview(account)
  }, [account, chain])
  useEffect(() => {
    setJoinInput(displayCusdc && displayCusdc.handle === cusdcBalance ? formatUnits(BigInt(displayCusdc.value), displayCusdc.decimals) : '')
  }, [displayCusdc?.handle, displayCusdc?.value, displayCusdc?.decimals, cusdcBalance, account, chain])
  async function checkBatch(automatic = false) {
    if (batch === undefined || batchCheckRef.current) return
    const journalId = journalRef.current?.id
    const generation = walletGeneration.current
    batchCheckRef.current = true
    if (!automatic) { setCheckingBatch(true); setError('') }
    try {
      const state = await client.readContract({ address: BATCHER, abi: batcher, functionName: 'batchState', args: [batch] })
      if (generation !== walletGeneration.current || journalRef.current?.id !== journalId) return
      setBatchState(state)
      const j = journalRef.current
      if (j && j.batchState !== state)
        persist({
          ...j,
          batchState: state,
          batchStateAt: new Date().toISOString(),
          batchHistory: [...(j.batchHistory ?? []), { state, time: new Date().toISOString() }],
        })
      setLastChecked(new Date().toISOString())
      return state
    } catch (e) {
      if (generation === walletGeneration.current && journalRef.current?.id === journalId)
        setError(e instanceof Error ? e.message : String(e))
    } finally {
      batchCheckRef.current = false
      if (!automatic) setCheckingBatch(false)
    }
  }
  async function checkOrClaim(automatic = false) {
    const journal = journalRef.current
    if (batch === undefined || !account || !journal || journal.batchId !== String(batch) || journal.account.toLowerCase() !== account.toLowerCase()) return
    const generation = walletGeneration.current
    const valid = () => generation === walletGeneration.current && journalRef.current?.id === journal.id && journalRef.current?.batchId === String(batch)
    const key = `${journal.id}:${batch}:${account.toLowerCase()}`
    const join = journal.entries.find((entry) => entry.label === 'Join batch' && entry.blockNumber)
    const logs = await client.getLogs({
      address: BATCHER,
      event: batcher.find((x) => x.type === 'event' && x.name === 'Claimed'),
      args: { batchId: batch, account },
      fromBlock: join?.blockNumber ? BigInt(join.blockNumber) : 11613188n,
      toBlock: 'latest',
    })
    if (!valid()) return
    if (!logs.length) {
      if (automatic && autoClaimAttempts.current.has(key)) return
      autoClaimAttempts.current.add(key)
      await submit('Claim shares', BATCHER, 'Deposit batcher', () =>
        signing().writeContract({ address: BATCHER, abi: batcher, functionName: 'claim', args: [batch, account] })
      )
    } else {
      const log = logs[0]
      if (!log.transactionHash || log.blockNumber === null)
        throw new Error('The existing claim could not be identified. Try checking again.')
      const [block, transaction] = await Promise.all([
        client.getBlock({ blockNumber: log.blockNumber }),
        client.getTransaction({ hash: log.transactionHash }),
      ])
      if (!valid()) return
      const current = journalRef.current!
      const claimResult = makeClaimResult({
        outcome: 'already_claimed', checkedAt: new Date().toISOString(), batchId: String(batch),
        beneficiary: current.account, transactionSender: transaction.from, contract: BATCHER,
        transactionHash: log.transactionHash, blockNumber: String(log.blockNumber),
        blockTime: new Date(Number(block.timestamp) * 1000).toISOString(),
        events: [{ contract: log.address, name: 'Claimed', args: jsonSafe(decodeEventLog({ abi: batcher, data: log.data, topics: log.topics }).args) }],
      })
      persist({ ...current, claimResult })
      await refreshOverview(current.account)
    }
    if (!valid()) return
    setClaimed(true)
    setPhase(logs.length ? 'Shares had already been claimed. Claim details were saved.' : 'Your wallet transaction claimed the shares.')
  }
  useEffect(() => {
    if (view !== 'live' || batch === undefined || !account || chain !== sepolia.id || claimed || unresolved || batchState === 3) return
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const poll = async () => {
      if (!active) return
      let state: number | undefined
      if (!busyRef.current) {
        state = await checkBatch(true)
        if (active && state === 2 && !busyRef.current) await run(() => checkOrClaim(true))
      }
      if (active && state !== 3) timer = setTimeout(poll, checkIntervalMs)
    }
    void poll()
    return () => { active = false; if (timer) clearTimeout(timer) }
  }, [view, batch, account, chain, claimed, unresolved, batchState === 3])
  const amount = 25n * 10n ** BigInt(decimals)
  const joinBalance = displayCusdc && displayCusdc.handle === cusdcBalance ? displayCusdc : undefined
  const joinAmount = joinBalance ? parseJoinAmount(joinInput, joinBalance.decimals, BigInt(joinBalance.value)) : undefined
  async function connect() {
    try {
      const p = wallet()
      if (!p) throw new Error('Install an Ethereum wallet extension to connect.')
      const accounts = (await p.request({ method: 'eth_requestAccounts' })) as string[]
      if (accounts[0]) setAccount(getAddress(accounts[0]))
      setChain(Number(await p.request({ method: 'eth_chainId' })))
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  async function switchChain() {
    try {
      await wallet()?.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xaa36a7' }] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  async function run(action: () => Promise<void>) {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setWaiting(null)
      busyRef.current = false
      setBusy(false)
    }
  }
  function signing() {
    const p = wallet()
    if (!p || !account || chain !== sepolia.id) throw new Error('Connect your wallet to Ethereum Sepolia.')
    return createWalletClient({ account, chain: sepolia, transport: custom(p) })
  }
  function persist(journal: Journal) {
    const all = saveJournal(journal)
    const previous = journalRef.current
    const newEntry = journal.entries.find((entry) => previous?.id !== journal.id || !previous.entries.some((old) => old.time === entry.time && old.label === entry.label))
    if (newEntry) setOpenActivity(`${newEntry.time}-${newEntry.label}`)
    journalRef.current = journal
    setJournals(all)
    setSelectedJournal(journal.id)
    setEntries([...journal.entries].reverse())
  }
  function currentJournal(): Journal {
    if (!account) throw new Error('Connect the wallet used for this deposit.')
    const active = activeJournalForTransaction(journalRef.current)
    if (active) {
      if (active.account.toLowerCase() !== account.toLowerCase()) throw new Error('Reconnect the wallet used for this deposit.')
      return active
    }
    if (journalRef.current) clearSelection()
    if (
      readJournals().some(
        (j) =>
          j.account.toLowerCase() === account.toLowerCase() &&
          j.entries.some((e) => e.status === 'awaiting-wallet' || e.status === 'submitted')
      )
    )
      throw new Error('Select and resolve your earlier wallet request before starting another deposit.')
    const createdAt = new Date().toISOString()
    const journal: Journal = { version: 1, id: crypto.randomUUID(), account, createdAt, entries: [] }
    return overviewRef.current?.account.toLowerCase() === account.toLowerCase()
      ? recordBalanceSnapshot(journal, { ...overviewRef.current.snapshot, time: createdAt }) : journal
  }
  function replaceEntry(journal: Journal, index: number, entry: Entry): Journal {
    return { ...journal, entries: journal.entries.map((item, i) => (i === index ? entry : item)) }
  }
  function clearSelection() {
    journalRef.current = null
    setSelectedJournal('')
    setEntries([])
    setBatch(undefined)
    setBatchState(undefined)
    setLastChecked(undefined)
    setShares(undefined)
    setShareHandle(undefined)
    setShielded(false)
    setClaimed(false)
    setUnresolved(false)
    setRecoveryHash('')
    setError('')
    setPhase(account ? 'Select a deposit or start a new one.' : 'Connect a wallet to begin')
  }
  function selectJournal(id: string, decrypt = false) {
    if (!id) {
      clearSelection()
      return
    }
    const journal = journals.find((item) => item.id === id)
    if (!journal || !account || journal.account.toLowerCase() !== account.toLowerCase()) return
    journalRef.current = journal
    setOpenActivity(null)
    setSelectedJournal(id)
    setEntries([...journal.entries].reverse())
    setBatch(journal.batchId === undefined ? undefined : BigInt(journal.batchId))
    setBatchState(journal.batchState)
    setLastChecked(journal.batchStateAt)
    setShielded(journal.entries.some((e) => e.label === 'Shield USDC' && e.status === 'confirmed'))
    setClaimed(
      Boolean(journal.claimResult || journal.operatorClaim) ||
        journal.entries.some((e) => e.label === 'Claim shares' && e.status === 'confirmed')
    )
    setShares(undefined)
    setShareHandle(undefined)
    setUnresolved(journal.entries.some((e) => e.status === 'submitted' || e.status === 'awaiting-wallet'))
    setPhase(
      journal.batchId
        ? `Resumed batch #${journal.batchId}. Check the batch status to update settlement.`
        : 'Recovery selected. Check any unresolved transaction before continuing.'
    )
    refreshBalance(journal.account).catch((e) => setError(e instanceof Error ? e.message : String(e)))
    void refreshOverview(journal.account, decrypt ? ['cusdc', 'shares'] : [])
  }
  useEffect(() => {
    if (!account || busy) return
    const pending = findUnresolvedJournal(journals, account)
    if (pending && pending.id !== journalRef.current?.id) selectJournal(pending.id)
  }, [account, chain, journals, busy, selectedJournal])
  async function reconcile(journal: Journal, index: number, hash: Hex) {
    const generation = walletGeneration.current
    const item = journal.entries[index]
    const tx = await client.getTransaction({ hash })
    if (
      tx.from.toLowerCase() !== journal.account.toLowerCase() ||
      !tx.to
    )
      throw new Error('This transaction does not match the saved wallet and contract.')
    const delegated = Boolean(item.contract && tx.to.toLowerCase() !== item.contract.toLowerCase())
    let receipt = delegated && item.label === 'Claim shares' ? await client.getTransactionReceipt({ hash }) : undefined
    if (delegated && (!receipt || receipt.status !== 'success' || journal.batchId === undefined || !hasMatchingClaim(receipt.logs, BATCHER, journal.batchId, journal.account)))
      throw new Error('This transaction does not match the saved wallet and contract.')
    if (!delegated) {
    const abi =
      item.label === 'Join batch' || item.label === 'Shield USDC'
        ? wrapper
        : item.label === 'Claim shares'
          ? batcher
          : item.label === 'Mint mock USDC'
            ? mintAbi
            : erc20Abi
    const call = decodeFunctionData({ abi, data: tx.input })
    const expected: Record<string, string> = {
      'Join batch': 'confidentialTransferAndCall',
      'Shield USDC': 'wrap',
      'Claim shares': 'claim',
      'Mint mock USDC': 'mint',
      'Approve USDC': 'approve',
    }
    if (call.functionName !== expected[item.label])
      throw new Error('This transaction calls a different function than the saved request.')
    const args = call.args as readonly unknown[]
    if (item.label === 'Join batch' && String(args[0]).toLowerCase() !== BATCHER.toLowerCase())
      throw new Error('The transaction targets a different batcher.')
    if (
      (item.label === 'Shield USDC' || item.label === 'Mint mock USDC') &&
      String(args[0]).toLowerCase() !== journal.account.toLowerCase()
    )
      throw new Error('The transaction has a different recipient.')
    if (item.label === 'Approve USDC' && String(args[0]).toLowerCase() !== CUSDC.toLowerCase())
      throw new Error('The approval has a different spender.')
    if (
      item.label === 'Claim shares' &&
      (String(args[0]) !== journal.batchId || String(args[1]).toLowerCase() !== journal.account.toLowerCase())
    )
      throw new Error('The claim is for a different batch or wallet.')
    }
    if (!item.hash) {
      journal = replaceEntry(journal, index, { ...item, hash, status: 'submitted' })
      if (generation !== walletGeneration.current) {
        saveJournal(journal)
        throw new Error('Wallet changed. Reconnect and select the deposit to continue.')
      }
      persist(journal)
    }
    receipt ??= await client.getTransactionReceipt({ hash })
    let blockTime: string | undefined
    let balanceAfter: string | undefined
    try {
      const block = await client.getBlock({ blockNumber: receipt.blockNumber })
      blockTime = new Date(Number(block.timestamp) * 1000).toISOString()
    } catch {
      /* Receipt remains useful if block details are temporarily unavailable. */
    }
    try {
      balanceAfter = String(
        await client.readContract({
          address: USDC,
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: [journal.account],
          blockNumber: receipt.blockNumber,
        })
      )
    } catch {
      /* Some RPCs cannot serve historical state. */
    }
    const events = receipt.logs.map((log) => decodeEvidence(log.address, log.data, log.topics))
    const joined = receipt.logs.flatMap((log) => {
      try {
        if (log.address.toLowerCase() !== BATCHER.toLowerCase()) return []
        const decoded = decodeEventLog({ abi: batcher, data: log.data, topics: log.topics })
        return decoded.eventName === 'Joined' && decoded.args.account.toLowerCase() === journal.account.toLowerCase()
          ? [decoded.args.batchId]
          : []
      } catch {
        return []
      }
    })
    const batchId = item.label === 'Join batch' && joined.length === 1 ? String(joined[0]) : journal.batchId
    const { pendingValues, ...recordedItem } = item
    const updated: Entry = {
      ...recordedItem,
      hash,
      status: receipt.status === 'success' ? 'confirmed' : 'reverted',
      contract: delegated ? item.contract : tx.to,
      transactionTo: delegated ? tx.to : undefined,
      blockNumber: String(receipt.blockNumber),
      blockTime,
      balance: balanceAfter,
      events,
      batchId,
    }
    const claimResult =
      receipt.status === 'success' && item.label === 'Claim shares' && batchId !== undefined
        ? makeClaimResult({
            outcome: 'wallet_submitted',
            checkedAt: new Date().toISOString(),
            batchId,
            beneficiary: journal.account,
            transactionSender: tx.from,
            contract: BATCHER,
            transactionHash: hash,
            blockNumber: String(receipt.blockNumber),
            blockTime,
            events,
          })
        : journal.claimResult
    const next =
      receipt.status === 'success'
        ? {
            ...replaceEntry(journal, index, updated),
            batchId,
            claimResult,
            values: [...(journal.values ?? []), ...(pendingValues ?? [])],
          }
        : { ...journal, entries: journal.entries.filter((_, i) => i !== index) }
    if (generation !== walletGeneration.current) {
      saveJournal(next)
      throw new Error('Wallet changed. Reconnect and select the deposit to continue.')
    }
    persist(next)
    if (receipt.status !== 'success') {
      setUnresolved(false)
      throw new Error(`${item.label} transaction reverted.`)
    }
    if (item.label === 'Join batch' && !batchId) {
      setUnresolved(true)
      throw new Error('Join confirmed but its batch could not be identified; check the transaction before proceeding.')
    }
    setUnresolved(false)
    if (item.label === 'Shield USDC') setShielded(true)
    if (item.label === 'Claim shares') setClaimed(true)
    if (batchId !== undefined) {
      setBatch(BigInt(batchId))
      setPhase(`Joined batch #${batchId}. Waiting for settlement.`)
    } else if (item.label === 'Mint mock USDC') setPhase('Mock USDC confirmed. You can shield it next.')
    else if (item.label === 'Approve USDC') setPhase('Approval confirmed. Continue with Shield USDC.')
    else if (item.label === 'Shield USDC') setPhase('Shielding confirmed. Join the batch next.')
    try {
      await refreshBalance(journal.account)
    } catch {
      setError('Transaction confirmed, but the USDC balance could not be refreshed. Check your network and try again.')
    }
    await refreshOverview(journal.account)
    return receipt
  }
  function isRejected(error: unknown): boolean {
    let cause: unknown = error
    for (let i = 0; i < 8 && cause && typeof cause === 'object'; i++) {
      const e = cause as { code?: unknown; name?: string; cause?: unknown }
      if (e.code === 4001 || e.name === 'UserRejectedRequestError') return true
      cause = e.cause
    }
    return false
  }
  async function submit(
    label: string,
    contract: Address,
    contractName: string,
    send: () => Promise<Hex>,
    pendingValues?: Entry['pendingValues']
  ) {
    let journal = currentJournal()
    const generation = walletGeneration.current
    const provider = wallet()
    if (!provider) throw new Error('Connect your wallet.')
    const actualAccounts = (await provider.request({ method: 'eth_accounts' })) as string[]
    const actualChain = Number(await provider.request({ method: 'eth_chainId' }))
    if (
      generation !== walletGeneration.current ||
      actualChain !== sepolia.id ||
      actualAccounts[0]?.toLowerCase() !== journal.account.toLowerCase()
    )
      throw new Error('Wallet or network changed. Select the deposit again before continuing.')
    if (journal.entries.some((e) => e.status === 'awaiting-wallet' || e.status === 'submitted'))
      throw new Error('Resolve the earlier wallet request before sending another transaction.')
    const index = journal.entries.length
    const entry: Entry = {
      label,
      time: new Date().toISOString(),
      account: journal.account,
      contract,
      contractName,
      status: 'awaiting-wallet',
      pendingValues,
    }
    journal = { ...journal, entries: [...journal.entries, entry] }
    persist(journal) // Save before handing control to the wallet.
    setUnresolved(true)
    let hash: Hex
    setWaiting({ title: label, detail: 'Waiting for your wallet. Please review and confirm the request.' })
    try {
      hash = await send()
    } catch (e) {
      if (isRejected(e)) {
        const rejected = { ...journal, entries: journal.entries.filter((_, i) => i !== index) }
        if (generation === walletGeneration.current) {
          persist(rejected)
          setUnresolved(false)
        } else saveJournal(rejected)
      }
      throw e
    }
    if (journalRef.current?.id === journal.id) journal = journalRef.current
    journal = replaceEntry(journal, index, { ...entry, hash, submittedAt: new Date().toISOString(), status: 'submitted' })
    if (generation !== walletGeneration.current) {
      saveJournal(journal)
      throw new Error(
        'Wallet or network changed. Reconnect the original wallet and select this deposit to reconcile the submitted transaction.'
      )
    }
    persist(journal)
    setPhase(`${label} submitted. Waiting for confirmation…`)
    setWaiting({ title: label, detail: 'Transaction submitted. Waiting for blockchain confirmation…' })
    await client.waitForTransactionReceipt({ hash })
    setWaiting(null)
    if (generation !== walletGeneration.current)
      throw new Error(
        'Wallet or network changed. Reconnect the original wallet and select this deposit to reconcile the submitted transaction.'
      )
    return reconcile(journalRef.current ?? journal, index, hash)
  }
  async function recoverTransaction() {
    const journal = journalRef.current
    if (!journal) throw new Error('Select a saved deposit first.')
    const index = journal.entries.findIndex((e) => e.status === 'submitted' || e.status === 'awaiting-wallet')
    if (index < 0) throw new Error('There is no unresolved transaction in this deposit.')
    const hash = journal.entries[index].hash || recoveryHash.trim()
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error('Enter the transaction hash from your wallet or explorer.')
    await reconcile(journal, index, hash as Hex)
    setRecoveryHash('')
  }
  async function clearUnsentRequest() {
    const journal = journalRef.current
    if (!journal) throw new Error('Select a saved deposit first.')
    const index = journal.entries.findIndex((e) => e.status === 'awaiting-wallet' || e.status === 'submitted')
    const entry = journal.entries[index]
    if (!entry || entry.hash || entry.status !== 'awaiting-wallet')
      throw new Error('This request has a transaction hash; check its receipt instead.')
    persist({ ...journal, entries: journal.entries.filter((_, i) => i !== index) })
    setUnresolved(false)
    setRecoveryHash('')
    setPhase('Interrupted request cleared. Check your balance and continue the deposit.')
    try {
      await refreshBalance(journal.account)
    } catch {
      setError('The request was cleared, but the USDC balance could not be refreshed. Check your network and try again.')
    }
  }
  function exportJournal(journal: Journal) {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(completedRecording(journal), null, 2)], { type: 'application/json' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = recordingFilename(journal)
    link.click()
    URL.revokeObjectURL(url)
  }
  function deleteRecording(journal: Journal) {
    if (
      !window.confirm(
        `Delete the recording for ${journal.batchId ? `batch #${journal.batchId}` : 'this deposit'}? This removes it from this browser. Downloaded JSON files are not affected.`
      )
    )
      return
    try {
      const remaining = deleteCompletedJournal(journal.id)
      if (journalRef.current?.id === journal.id) clearSelection()
      setJournals(remaining)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  async function sdk() {
    const [{ ZamaSDK }, { createConfig }, { web }, { sepolia: fheSepolia }] = await Promise.all([
      import('@zama-fhe/sdk'),
      import('@zama-fhe/sdk/viem'),
      import('@zama-fhe/sdk/web'),
      import('@zama-fhe/sdk/chains'),
    ])
    const fheChain = { ...fheSepolia, network: rpc, relayerUrl: `${window.location.origin}/api/relayer` }
    return new ZamaSDK(
      createConfig({ chains: [fheChain], publicClient: client, walletClient: signing(), relayers: { [fheChain.id]: web() } })
    )
  }
  const btn =
    'rounded-xl bg-[#f5d90a] px-5 py-2 text-xs font-semibold text-zinc-950 hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-40'
  return (
    <WalletLabelsProvider><main className="flex h-dvh flex-col overflow-hidden bg-[#f7f7f2] text-zinc-900">
      <header inert={decryptingBalance || undefined} className="shrink-0 border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-3">
          <div>
            <div className="text-xs font-bold tracking-[.2em] text-zinc-500 "><span className="bg-yellow-300 text-zinc-900 p-1 ">ZAMA</span></div>
            <div className="font-semibold my-1">Confidential Vaults Demo Flow</div>
          </div>
          <nav className="flex gap-6 text-sm font-medium">
            <button
              disabled={walletAvailable !== true}
              title={walletAvailable === false ? 'A browser wallet is required for Live deposit' : undefined}
              onClick={() => setView('live')}
              className={
                view === 'live'
                  ? 'text-black underline underline-offset-8'
                  : 'text-zinc-500 disabled:cursor-not-allowed disabled:opacity-50'
              }
            >
              Live deposit
            </button>
            <button
              onClick={() => setView('replay')}
              className={view === 'replay' ? 'text-black underline underline-offset-8' : 'text-zinc-500'}
            >
              Replay
            </button>
            <button
              onClick={() => setView('recordings')}
              className={view === 'recordings' ? 'text-black underline underline-offset-8' : 'text-zinc-500'}
            >
              Recordings
            </button>
          </nav>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-yellow-100 px-3 py-1 text-xs font-medium">Ethereum Sepolia</span>
            {account ? (
              <button
                className="rounded-xl border border-zinc-300 px-4 py-2 text-sm"
                onClick={() => {
                  walletGeneration.current++
                  journalRef.current = null
                  setSelectedJournal('')
                  setUnresolved(false)
                  setAccount(undefined)
                  setBatch(undefined)
                  setBatchState(undefined)
                  setLastChecked(undefined)
                  setShares(undefined)
                  setShareHandle(undefined)
                  setShielded(false)
                  setClaimed(false)
                  setEntries([])
                }}
              >
                {account.slice(0, 6)}…{account.slice(-4)} · Disconnect
              </button>
            ) : walletAvailable === false ? (
              <span className="text-xs text-zinc-500">Wallet not detected · Replay available</span>
            ) : (
              <button className={btn} onClick={connect} disabled={walletAvailable !== true}>
                Connect wallet
              </button>
            )}
          </div>
        </div>
      </header>
      {((view === 'live' && (waiting || checkingBatch)) || decryptingBalance) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/10 px-6"
          role="status"
          aria-live="polite"
        >
          <div className="flex max-w-sm flex-col items-center rounded-2xl border border-zinc-200 bg-white px-8 py-7 text-center shadow-2xl">
            <div
              aria-hidden="true"
              className="h-12 w-12 animate-spin rounded-full border-4 border-zinc-200 border-t-yellow-500 motion-reduce:animate-none"
            />
            <p className="mt-4 font-semibold text-zinc-900">{decryptingBalance ? 'Decrypting balances' : waiting?.title ?? 'Check batch status'}</p>
            <p className="mt-2 text-sm text-zinc-600">{decryptingBalance ? 'Decrypting confidential balances. Your wallet may request permission.' : waiting?.detail ?? 'Checking the batch status on the blockchain…'}</p>
          </div>
        </div>
      )}
      <div inert={decryptingBalance || undefined} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-7xl px-6 py-4">
          {view === 'replay' ? (
            <Replay journals={journals} imports={imports} examples={examples} examplesError={examplesError} />
          ) : view === 'recordings' ? (
            <Recordings
              journals={journals}
              onImport={(journal) => setImports((previous) => [...previous, { key: `import:${crypto.randomUUID()}`, journal }])}
              onDownload={exportJournal}
              onDelete={deleteRecording}
              busy={busy}
              error={error}
            />
          ) : (
            <>
              <div className="mb-3">
                <h1 className="mt-3 text-3xl font-semibold tracking-tight">Explore a confidential deposit</h1>
                <p className="mt-3 max-w-1xl text-zinc-600">
                  Follow mock USDC as it is shielded, joined to a batch, and converted into confidential vault shares.
                </p>
              </div>
              <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
                <section className="@container rounded-3xl border border-zinc-200 bg-white p-7 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-bold tracking-widest text-zinc-500">STEAKHOUSE USDC HIGH YIELD</p>
                      <h2 className="mt-2 text-2xl font-semibold">Deposit 25 mock USDC</h2>
                    </div>
                    <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium">Test assets</span>
                  </div>
                  <div className="mt-2 grid gap-3">
                    <div className="rounded-2xl bg-zinc-50 p-4">
                      <p className="text-sm text-zinc-500">Batch: <span className="font-semibold text-zinc-900">
                        {batch === undefined
                          ? '—'
                          : `#${batch} · ${batchState === undefined ? 'Not checked'  : (states[batchState] ?? 'Unknown')}`}
                      </span></p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-500 space-y-2">
                        <p title={`ERC-20 Contract: ${USDC} `}>mockUSDC: <span className="font-semibold text-zinc-900">{balance === undefined ? '—' : formatUnits(balance, decimals)}</span></p>
                        <p title={`ERC-7984 Contract: ${CUSDC} `}>cUSDC (encrypted): <BalanceHandle value={cusdcBalance} onDecrypt={account && chain === sepolia.id && !busy ? () => void refreshOverview(account, ['cusdc']) : undefined} /></p>
                        <p>Decrypted: <span className="font-semibold text-zinc-900">{displayCusdc ? formatUnits(BigInt(displayCusdc.value), displayCusdc.decimals) : decryptingBalance ? 'Decrypting…' : 'Unavailable'}</span></p>
                      </div>
                      <div className="rounded-2xl bg-zinc-50 p-4 text-sm text-zinc-500 space-y-2">
                        <p title={`ERC-7984 Contract: ${SHARE} `}>cbbqUSDC (encrypted): <BalanceHandle value={walletShareBalance} onDecrypt={account && chain === sepolia.id && !busy ? () => void refreshOverview(account, ['shares']) : undefined} /></p>
                        <p>Decrypted: <span className="font-semibold text-zinc-900">{displayShares ? formatUnits(BigInt(displayShares.value), displayShares.decimals) : decryptingBalance ? 'Decrypting…' : 'Unavailable'}</span></p>
                        <CopyableOverview label="Steakhouse vault total" title={`ERC-4626 Contract: ${VAULT} `} value={vaultBalance == null ? undefined : `${vaultBalance} mockUSDC`}><span className="font-semibold text-zinc-900">{vaultBalance === undefined ? 'Loading…' : vaultBalance === null ? 'Unavailable' : `${vaultBalance} mockUSDC`}</span></CopyableOverview>
                        <CopyableOverview label="Deposit Vault Batcher Confidential" title={`ERC-165 Batcher Contract: ${BATCHER}`} value={batcherBalance}><BalanceHandle value={batcherBalance} /></CopyableOverview>
                      </div>
                    </div>
                  </div>
                  {account && (
                    <div className="mt-5 rounded-2xl border border-zinc-400 p-4">
                      <label className="block text-sm font-semibold" htmlFor="saved-deposit">
                        Resume a saved deposit
                      </label>
                      <select
                        id="saved-deposit"
                        className="mt-2 w-full rounded-lg border border-zinc-300 bg-white p-2 text-sm"
                        value={journals.some((j) => j.id === selectedJournal && !isFlowCompleted(j)) ? selectedJournal : ''}
                        onChange={(e) => selectJournal(e.target.value, true)}
                        disabled={busy || unresolved}
                      >
                        <option value="">Select a deposit</option>
                        {journals
                          .filter((j) => j.account.toLowerCase() === account.toLowerCase() && !isFlowCompleted(j))
                          .map((j) => (
                            <option key={j.id} value={j.id}>
                              {j.batchId ? `Batch #${j.batchId}` : 'Deposit without batch ID'}
                              {joinDetails(j)?.blockNumber ? ` · Block #${joinDetails(j)!.blockNumber}` : ''}
                              {joinDetails(j)?.hash ? ` · Join ${joinDetails(j)!.hash}` : ` · Run ${j.id}`} ·{' '}
                              {new Date(j.createdAt).toLocaleString()} ·{' '}
                              {j.batchState === undefined ? 'Not yet settled' : (states[j.batchState] ?? 'Unknown')}
                            </option>
                          ))}
                      </select>
                      <p className="mt-2 text-xs text-zinc-500">
                        Recovery is saved in this browser. Select the wallet that created the deposit.
                      </p>
                      <p className="mt-2 text-xs text-zinc-500">
                        The flow and available confidential values are saved in this browser and included in the JSON download.
                      </p>
                      {selectedJournal && (
                        <button
                          className="mt-3 mr-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-40"
                          disabled={busy || unresolved}
                          onClick={clearSelection}
                        >
                          New deposit
                        </button>
                      )}
                      {selectedJournal && (
                        <button
                          className="mt-3 rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-40"
                          disabled={!selectedJournal}
                          onClick={() => {
                            if (journalRef.current) exportJournal(journalRef.current)
                          }}
                        >
                          Download JSON
                        </button>
                      )}
                      {unresolved && (
                        <div className="mt-3">
                          <p className="text-sm">
                            Unresolved request:{' '}
                            <strong>
                              {entries.find((e) => e.status === 'submitted' || e.status === 'awaiting-wallet')?.label}
                            </strong>
                            . {entries.some((e) => (e.status === 'submitted' || e.status === 'awaiting-wallet') && e.hash)
                              ? 'The transaction hash is already saved. Select Check transaction to verify it.'
                              : 'Enter its transaction hash and select Check transaction.'}
                          </p>
                          {!entries.some((e) => (e.status === 'submitted' || e.status === 'awaiting-wallet') && e.hash) && (
                          <input
                            className="mt-2 w-full rounded-lg border border-zinc-300 p-2 text-sm"
                            placeholder="Transaction hash (if needed)"
                            value={recoveryHash}
                            onChange={(e) => setRecoveryHash(e.target.value)}
                          />
                          )}
                          <button
                            className="mt-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                            disabled={busy}
                            onClick={() => run(recoverTransaction)}
                          >
                            Check transaction
                          </button>
                          {entries.some((e) => e.status === 'awaiting-wallet' && !e.hash) && (
                            <div className="mt-3">
                              <p className="text-xs text-zinc-500">
                                If this request was not sent, clear it to continue. Check your wallet activity first to avoid
                                sending it twice.
                              </p>
                              <button
                                className="mt-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm"
                                disabled={busy}
                                onClick={() => run(clearUnsentRequest)}
                              >
                                Clear request without hash
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {account && chain === undefined && <p className="mt-5 text-sm text-zinc-500">Checking wallet network…</p>}
                  {account && chain !== undefined && chain !== sepolia.id && (
                    <button className={`${btn} mt-5`} onClick={switchChain}>
                      Switch to Sepolia
                    </button>
                  )}
                  <div className="mt-7 space-y-2">
                    <div id="data_card1" className="rounded-2xl border border-zinc-400 p-3 flex flex-row items-center">
                      <h3 className="font-semibold">1. Get mock USDC</h3>
                      <button
                        className={`${btn}  ml-auto w-48`}
                        disabled={!account || chain !== sepolia.id || busy || unresolved || balance !== 0n}
                        onClick={() =>
                          run(async () => {
                            const w = signing()
                            await submit('Mint mock USDC', USDC, 'Mock USDC', () =>
                              w.writeContract({ address: USDC, abi: mintAbi, functionName: 'mint', args: [account!, amount] })
                            )
                            await refreshBalance(account!)
                            setPhase('Mock USDC is ready to shield.')
                          })
                        }
                      >
                        Get 25 mock USDC
                      </button>
                    </div>
                    <div id="data_card2" className="rounded-2xl border border-zinc-400 p-3 flex flex-row items-center">
                      <h3 className="font-semibold">2. Shield USDC</h3>
                      <button
                        className={`${btn} ml-auto w-48`}
                        disabled={
                          !account ||
                          chain !== sepolia.id ||
                          busy ||
                          unresolved ||
                          shielded ||
                          balance === undefined ||
                          balance < amount
                        }
                        onClick={() =>
                          run(async () => {
                            const w = signing()
                            const allowance = await client.readContract({
                              address: USDC,
                              abi: erc20Abi,
                              functionName: 'allowance',
                              args: [account!, CUSDC],
                            })
                            if (allowance < amount)
                              await submit('Approve USDC', USDC, 'Mock USDC', () =>
                                w.writeContract({ address: USDC, abi: erc20Abi, functionName: 'approve', args: [CUSDC, amount] })
                              )
                            await submit('Shield USDC', CUSDC, 'Confidential USDC wrapper', () =>
                              w.writeContract({ address: CUSDC, abi: wrapper, functionName: 'wrap', args: [account!, amount] })
                            )
                            setShielded(true)
                            await refreshBalance(account!)
                            setPhase('Shielding confirmed. Join the batch next.')
                          })
                        }
                      >
                        Shield 25 USDC
                      </button>
                    </div>
                    <div id="data_card3" className="rounded-2xl border border-zinc-400 p-3 grid grid-cols-1 gap-3 items-center text-center @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @xl:text-left">
                      <h3 className="font-semibold">3. Join deposit batch</h3>
                      <div className="justify-self-center">
                        <label htmlFor="join-amount" className="block text-xs text-zinc-600">Amount (cUSDC)</label>
                        <input id="join-amount" type="text" inputMode="decimal" autoComplete="off" value={joinInput}
                          onChange={(event) => { if (/^\d*(?:\.\d*)?$/.test(event.target.value)) setJoinInput(event.target.value) }}
                          disabled={!joinBalance || busy || unresolved}
                          aria-invalid={joinInput !== '' && joinAmount === undefined}
                          aria-describedby="join-amount-help"
                          className="mt-1 w-32 max-w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-center text-sm disabled:opacity-50" />
                        <p id="join-amount-help" className="mt-1 text-xs text-zinc-500">
                          {joinBalance ? `Min 1 · Max ${formatUnits(BigInt(joinBalance.value), joinBalance.decimals)}` : 'Decrypt cUSDC balance using its menu'}
                        </p>
                      </div>
                      <button
                        className={`${btn} justify-self-center @xl:justify-self-end w-48 max-w-full`}
                        disabled={
                          !account ||
                          chain !== sepolia.id ||
                          busy ||
                          unresolved ||
                          !shielded ||
                          joinAmount === undefined ||
                          entries.some(
                            (entry) =>
                              entry.label === 'Join batch' &&
                              entry.status !== 'reverted' &&
                              entry.status !== 'marked-not-submitted'
                          ) ||
                          batch !== undefined
                        }
                        onClick={() =>
                          run(async () => {
                            setWaiting({ title: 'Join batch', detail: 'Preparing your confidential deposit…' })
                            if (!joinBalance || joinAmount === undefined) throw new Error('Enter an amount between 1 and your available cUSDC balance.')
                            const currentHandle = await client.readContract({ address: CUSDC, abi: wrapper, functionName: 'confidentialBalanceOf', args: [account!] })
                            if (currentHandle !== joinBalance.handle) {
                              void refreshOverview(account!)
                              throw new Error('Your cUSDC balance changed. Decrypt the balance again and choose the amount.')
                            }
                            const service = await sdk()
                            setPhase('Encrypting deposit amount…')
                            setWaiting({ title: 'Join batch', detail: 'Encrypting your deposit amount…' })

                            const encrypted = await service.encrypt({
                              values: [{ type: 'euint64', value: joinAmount }],
                              contractAddress: CUSDC,
                              userAddress: account!,
                            })
                            
                            await submit(
                              'Join batch',
                              CUSDC,
                              'Confidential USDC wrapper',
                              () =>
                                signing().writeContract({
                                  address: CUSDC,
                                  abi: wrapper,
                                  functionName: 'confidentialTransferAndCall',
                                  args: [BATCHER, encrypted.encryptedValues[0]!, encrypted.inputProof, '0x'],
                                }),
                              [
                                {
                                  time: new Date().toISOString(),
                                  label: 'Deposit amount in confidential token base units',
                                  value: String(joinAmount),
                                },
                                {
                                  time: new Date().toISOString(),
                                  label: 'Encrypted input handle',
                                  value: encrypted.encryptedValues[0]!,
                                },
                              ]
                            )
                          })
                        }
                      >
                        Encrypt and join
                      </button>
                    </div>
                    <div id="data_card4" className="rounded-2xl border border-zinc-400 p-3 grid grid-cols-1 gap-3 items-center text-center @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] @xl:text-left">
                      <div><h3 className="font-semibold">4. Settle and claim</h3>
                      {batch !== undefined && (
                        <div className="mt-1 text-xs text-zinc-600">
                          <p>
                            Join time:{' '}
                            {entries.find((entry) => entry.label === 'Join batch')
                              ? new Date(
                                  entries.find((entry) => entry.label === 'Join batch')!.submittedAt ??
                                    entries.find((entry) => entry.label === 'Join batch')!.time
                                ).toLocaleString()
                              : 'Time unavailable'}
                          </p>
                          <p className="mt-1" aria-live="polite">
                            {lastChecked ? `Last checked: ${new Date(lastChecked).toLocaleString()}` : 'Batch status not checked yet.'}
                          </p>
                        </div>
                      )}</div>
                      {batch !== undefined ? (
                          <button
                            id="data_checkbatch"
                            className="justify-self-center rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-40"
                            disabled={checkingBatch}
                            onClick={() => void checkBatch()}
                          >
                            {checkingBatch ? 'Checking…' : 'Check batch status'}
                          </button>
                      ) : <span className="hidden @xl:block" />}
                      <button
                        className={`${btn} justify-self-center @xl:justify-self-end w-48 max-w-full`}
                        disabled={!account || busy || unresolved || batch === undefined || batchState !== 2 || claimed}
                        onClick={() => void run(() => checkOrClaim())}
                      >
                        Check or claim shares
                      </button>
                    </div>
                    <div id="data_card5" className="rounded-2xl border border-zinc-400 p-3 flex flex-row items-center">
                      <h3 className="font-semibold">5. Decrypt your position</h3>
                         <button
                        className={`${btn} ml-auto w-48`}
                        disabled={!account || busy || unresolved || !claimed}
                        onClick={() =>
                          run(async () => {
                            const handle = await client.readContract({
                              address: SHARE,
                              abi: wrapper,
                              functionName: 'confidentialBalanceOf',
                              args: [account!],
                            })
                            const service = await sdk()
                            setWaiting({
                              title: 'Decrypt shares',
                              detail: 'Waiting for decryption. Your wallet may ask you to sign a permission.',
                            })
                            const result = await service.decryption.decryptValues([
                              { encryptedValue: handle, contractAddress: SHARE },
                            ])
                            setWaiting(null)
                            setShareHandle(handle)
                            setShares(String(result[handle]))
                            const precision = overviewRef.current?.snapshot.shares?.decimals ?? 6
                            const decryptedShares = { handle, value: String(result[handle]), decimals: precision }
                            decryptCache.current.shares = decryptedShares
                            setWalletShareBalance(handle)
                            setDisplayShares(decryptedShares)
                            const journal = journalRef.current
                            if (journal) {
                              const updated = recordShareBalance(
                                journal,
                                handle,
                                String(result[handle]),
                                new Date().toISOString()
                              )
                              const previousSnapshot = overviewRef.current?.snapshot
                              const withBalance = previousSnapshot ? recordBalanceSnapshot(updated, { ...previousSnapshot, time: new Date().toISOString(), shares: decryptedShares }) : updated
                              if (withBalance !== journal) persist(withBalance)
                            }
                            setPhase('Position decrypted. This flow is complete.')
                          })
                        }
                      >
                        Decrypt shares
                      </button>
                      {shares !== undefined && shareHandle !== undefined && <ShareBalance handle={shareHandle} balance={shares} />}
                    </div>
                  </div>
                </section>
                <aside className="space-y-6">
                  <div className="rounded-3xl bg-zinc-900 p-6 text-white">
                    <p className="text-xs font-semibold tracking-widest text-zinc-400">CURRENT STATUS</p>
                    <p className="mt-3 text-lg font-medium">{phase}</p>
                    {batch !== undefined && (
                      <p className="mt-3 text-sm text-zinc-400">
                        Batch #{String(batch)} · {batchState === undefined ? 'Not checked'  : (states[batchState] ?? 'Unknown')}
                      </p>
                    )}
                    {unresolved && (
                      <p className="mt-4 text-sm text-yellow-200">
                        A submitted transaction has not been confirmed. Check its explorer link before taking further action.
                      </p>
                    )}
                    {error && (
                      <p role="alert" className="mt-4 break-words text-sm text-red-300">
                        {error}
                      </p>
                    )}
                    <label className="mt-5 flex items-center gap-2 text-sm text-white">
                      <input type="checkbox" checked={hideUndecoded} onChange={(e) => setHideUndecoded(e.target.checked)} className="h-4 w-4 accent-yellow-300" />
                      Hide Undecoded Events
                    </label>
                  </div>

                  <div className="rounded-3xl border border-zinc-200 bg-white p-6">
                    <h2 className="font-semibold">Transaction activity</h2>
                    {entries.length === 0 ? (
                      <p className="mt-4 text-sm text-zinc-500">Transactions will appear here as you progress.</p>
                    ) : (
                      <div className="mt-4">
                        {entries.map((entry) => (
                          <div key={`${entry.time}-${entry.label}`} className="border-t-2 border-zinc-300 py-3 last:border-b-2">
                            <button type="button" aria-expanded={openActivity === `${entry.time}-${entry.label}`} onClick={() => setOpenActivity((current) => current === `${entry.time}-${entry.label}` ? null : `${entry.time}-${entry.label}`)} className="flex w-full items-center justify-between gap-3 text-left text-sm font-medium">
                              <span>{entry.label}</span><span aria-hidden="true">{openActivity === `${entry.time}-${entry.label}` ? '▾' : '▸'}</span>
                            </button>
                            <p className="text-xs text-zinc-500">{new Date(entry.time).toLocaleString()}</p>
                            {openActivity === `${entry.time}-${entry.label}` && <>
                            <p className="mt-1 text-xs">
                              {entry.status} · {entry.contractName}
                            </p>
                            {entry.hash && (
                              <a
                                className="mt-1 block break-all text-xs text-blue-700 underline"
                                href={`https://eth-sepolia.blockscout.com/tx/${entry.hash}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {entry.hash}
                              </a>
                            )}
                            <details className="mt-2 text-xs text-zinc-600">
                              <summary className="cursor-pointer">Transaction evidence</summary>
                              <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all">
                                <AnnotatedText highlightEventsKey text={JSON.stringify({ ...entry, ...(entry.events ? { events: entry.events.map(decodeSavedEvent).filter((event) => !hideUndecoded || event.name !== 'Unknown event') } : {}) }, null, 2)} />
                              </pre>
                              {entry.contract && (
                                <a
                                  className="mt-2 block text-blue-700 underline"
                                  href={`https://eth-sepolia.blockscout.com/address/${entry.contract}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  View contract
                                </a>
                              )}
                              <a
                                className="mt-1 block text-blue-700 underline"
                                href={`https://eth-sepolia.blockscout.com/address/${entry.account}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                View account
                              </a>
                            </details>
                            </>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </div>
    </main></WalletLabelsProvider>
  )
}
