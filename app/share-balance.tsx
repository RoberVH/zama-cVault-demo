type Props = { handle: string; balance: string }

export default function ShareBalance({ handle, balance }: Props) {
  return (
    <div className="mt-4 space-y-3 rounded-xl bg-zinc-50 p-4 text-sm">
      <div>
        <p className="font-medium text-zinc-600">Encrypted cShare balance handle</p>
        <p className="mt-1 break-all font-mono text-xs">{handle}</p>
      </div>
      <div>
        <p className="font-medium text-zinc-600">Decrypted cShare balance (base units)</p>
        <p className="mt-1 break-all font-mono text-sm font-semibold">{balance}</p>
      </div>
      <p className="text-xs text-zinc-500">Wallet balance at decryption time; it may include shares from other deposits.</p>
    </div>
  )
}
