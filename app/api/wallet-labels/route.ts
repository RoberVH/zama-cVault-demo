import { parseWalletLabels } from '../../wallet-labels'

export const dynamic = 'force-dynamic'

export function GET() {
  return Response.json(parseWalletLabels(process.env.WALLET_LABELS), {
    headers: { 'Cache-Control': 'no-store' },
  })
}
