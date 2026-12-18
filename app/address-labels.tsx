import { Fragment } from 'react'

// Edit or add entries here. Address matching ignores letter case.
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
  '0xa13ba4501B2EdEd2D9dbEb413d39BB251C8aDfd0':'User Account',
  '0x95c694C18ef33bC9280a948E1c14F5bA07e62B83':'User Account',
  '0xdd1fd0bfdcB24ca5321d7012715980D8Ba679d9A': 'User Account',
  '0x617764a62B96f64e3e7511451d2C8CBDac6FD571': 'User Account',
  '0xc71255Ee48a24D9D2EA667adeaBeD3a6D737Ca29': 'User Account',
  '0xFD3B4A4b07cC015B7f513Eff7fF0CBDbfC2BA88B': 'User Account',
}

export function addressLabel(address: string): string | undefined {
  const match = Object.entries(ADDRESS_LABELS).find(([key]) => key.toLowerCase() === address.toLowerCase())
  return match?.[1]
}

// Match full addresses only, not substrings of transaction hashes or encrypted handles.
export function AnnotatedText({ text }: { text: string }) {
  const parts = text.split(/(?<![\da-fA-F])((?:0x)[\da-fA-F]{40})(?![\da-fA-F])/g)
  return <>{parts.map((part, index) => {
    const label = addressLabel(part)
    return <Fragment key={index}>{part}{label && <span className="font-semibold text-blue-700"> ({label})</span>}</Fragment>
  })}</>
}
