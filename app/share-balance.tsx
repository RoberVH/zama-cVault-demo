import { formatUnits } from 'viem'

type Props = { handle: string; balance: string }

export default function ShareBalance({ handle, balance }: Props) {
  const normalized = /^\d+$/.test(balance) ? formatUnits(BigInt(balance), 6) : 'Unavailable'
  return (
    <div className="mt-4 space-y-3 rounded-xl bg-zinc-50 p-4 text-sm">
      <div>
        <p className="font-medium text-zinc-600">Encrypted cShare balance handle</p>
        <p tabIndex={0} title={handle} aria-label={`Encrypted handle ${handle}`} className="mt-1 cursor-help font-mono text-xs">{handle.slice(0, 6)}…{handle.slice(-4)}</p>
      </div>
      <div>
        <p className="font-medium text-zinc-600">Decrypted cShare balance</p>
        <p className="mt-1 break-all font-mono text-sm font-semibold">{normalized}</p>
      </div>
      <p className="text-xs text-zinc-500">Wallet balance at decryption time; it may include shares from other deposits.</p>
    </div>
  )
}
