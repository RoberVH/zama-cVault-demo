export function parseWalletLabels(value?: string): Record<string, string> {
  if (!value) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Expected a JSON object')
    return Object.fromEntries(Object.entries(parsed).filter(([address, label]) => /^0x[\da-f]{40}$/i.test(address) && typeof label === 'string' && label.trim()))
  } catch {
    console.warn('WALLET_LABELS must be a JSON object mapping addresses to labels.')
    return {}
  }
}

