import { parseUnits } from 'viem'

/** Parse a user-entered cUSDC amount without rounding or floating-point arithmetic. */
export function parseJoinAmount(input: string, decimals: number, maximum: bigint): bigint | undefined {
  if (!/^\d+(?:\.\d+)?$/.test(input) || (input.split('.')[1]?.length ?? 0) > decimals) return undefined
  try {
    const value = parseUnits(input, decimals)
    return value >= 10n ** BigInt(decimals) && value <= maximum && value <= (1n << 64n) - 1n ? value : undefined
  } catch { return undefined }
}
