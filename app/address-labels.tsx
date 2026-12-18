import { Fragment } from 'react'

// Contract labels belong here. Wallet labels are configured with NEXT_PUBLIC_WALLET_LABELS.
export const ADDRESS_LABELS: Record<string, string> = {
  '0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF': 'mockUSDC',
  '0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639': 'ERC7984 cUSDC wrapper',
  '0x5964855395836727Cf62E32d534B54Ccd855eB03': 'Deposit Batcher',
  '0x9A4Ae4951A756B4742ba3a330911af6c1502eA70': 'cbbqUSDC',
  '0x8c309e5F28CA7fAdE124ac2436F8d476bd6C6f74': 'Steakhouse Vault',
  '0x0000000000000000000000000000000000000000': 'Zero address',
  '0xBe1297C7d99D765758bE14118f3a51d300257B67': 'ERC20 to 7984 Wrapper',
  '0x92C920834Ec8941d2C77D188936E1f7A6f49c127': 'FHEVMExecutor',
  '0xf0ffdc93b7e186bc2f8cb3daa75d86d1930a433d': 'ACL Proxy',
  '0xc6f5aB2EBbc51827D932c6dc32638bd7566Dc739': 'ACL',
}

export function parseWalletLabels(value?: string): Record<string, string> {
  if (!value) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Expected a JSON object')
    return Object.fromEntries(Object.entries(parsed).filter(([address, label]) => /^0x[\da-f]{40}$/i.test(address) && typeof label === 'string' && label.trim()))
  } catch {
    console.warn('NEXT_PUBLIC_WALLET_LABELS must be a JSON object mapping addresses to labels.')
    return {}
  }
}

const walletLabels = parseWalletLabels(process.env.NEXT_PUBLIC_WALLET_LABELS)
export function addressLabel(address: string): string | undefined {
  const match = (entries: [string, string][]) => entries.find(([key]) => key.toLowerCase() === address.toLowerCase())?.[1]
  return match(Object.entries(walletLabels)) ?? match(Object.entries(ADDRESS_LABELS))
}

// Match full addresses only, not substrings of transaction hashes or encrypted handles.
export function AnnotatedText({ text }: { text: string }) {
  const parts = text.split(/(?<![\da-fA-F])((?:0x)[\da-fA-F]{40})(?![\da-fA-F])/g)
  return <>{parts.map((part, index) => {
    const label = addressLabel(part)
    return <Fragment key={index}>{part}{label && <span className="font-semibold text-blue-700"> ({label})</span>}</Fragment>
  })}</>
}
