# Confidential Vault Demo

[**Deployed application**](https://zama-c-vault-demo.vercel.app/)  
[**Demo video**](https://youtu.be/Vib0beFuPuI)  
[**Public Repo**](https://github.com/RoberVH/zama-cVault-demo)

> <sub><em><strong>A fair warning:</strong> MetaMask currently flags the Vercel-hosted app. I submitted a report to <a href="https://report.blockaid.io/">Blockaid</a> in the hope that it is the service behind the flag and will remove it. I suspect the flag may be related to the app using a Vercel domain rather than a purchased domain, or to the Zama SDK's ephemeral keys and lengthy EIP-712 permission requests; the cause has not been confirmed. You can review the requests and use the deployed app, or install the app and run it on localhost.</em></sub>

A Sepolia demonstration of a confidential vault deposit, built around Zama's FHE SDK. It follows mock USDC through shielding, a confidential deposit batch, settlement, share claiming, and authorized balance decryption. The Replay view shows a completed recording without requiring a wallet.

## Partner and approach

**Chosen partner: a vault curator.** This demo adapts the deposit experience for a curator who wants to explain how assets enter a confidential vault and how a depositor receives a position. It uses the Steakhouse vault deployment and its deposit batcher, presents the multi-transaction flow as explicit steps, and displays batch status, contract activity, encrypted handles, and authorized decrypted balances. Replay and downloadable recordings make an execution easier to review and demonstrate. These choices help a curator communicate both the operational sequence and the distinction between public transaction metadata and confidential values.

## Requirements

- Node.js 24.22.1 or newer and npm.
- A browser with an injected Ethereum wallet, connected to Ethereum Sepolia (chain ID 11155111), and Sepolia ETH for gas when running the live flow.
- A public Network access to an Ethereum Sepolia RPC and the services used by the Zama SDK.

## Install and run

```bash
git clone https://github.com/RoberVH/zama-cVault-demo.git
cd zama-cVault-demo
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The example configuration works with the public RPC shown in `.env.example`; replace it with another **public** Sepolia RPC if needed. Both environment variables are optional:  

The app records in a json the activity done in Live Deposit, you can Reply them at Replay and download/delete the recordings.  
The deployed App at vercel already has some examples.   
To change the included Replay examples, add or delete recording JSON files in `public/recordings/` and reload the app locally. For a hosted deployment, commit the changes and redeploy to include the revised files. See [Recordings and examples](#recordings-and-examples) for filename and privacy details.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SEPOLIA_RPC_URL` | Browser-visible Sepolia RPC URL; the app falls back to `https://ethereum-sepolia-rpc.publicnode.com` when unset. |
| `NEXT_PUBLIC_WALLET_LABELS` | Browser-visible JSON object mapping addresses to display labels; optional labels override matching contract catalog labels. |
| `CHECK_INTERVAL_BATCH` | Interval in secods the app wil wait to check the Batcher state|

Values prefixed with `NEXT_PUBLIC_` are included in browser code. Never put API secrets, private keys, or private information in them. Restart the development server after changing `.env.local`; production builds must be rebuilt with the desired values.

### Run the live deposit

1. Connect an injected wallet and switch it to Sepolia.
2. Select **Get 25 mock USDC**, then **Shield 25 USDC**. The latter may require an approval transaction followed by shielding.
3. Select **Encrypt and join**, and approve the wallet request. The app records the batch ID after confirmation.
4. Use **Check batch status** until the batch is settled. Select **Check or claim shares** to claim or identify an existing claim.
5. Select **Decrypt shares** and approve any requested permission. The decrypted amount is the wallet's total share balance, not necessarily just this deposit.

Batch settlement can take time. The app keeps recordings in the browser; keep the same browser data to resume an unfinished flow. Wallet transactions and signatures require user approval.

### Build and deploy

For a local production run:

```bash
npm run build
npm start
```

For a hosted deployment, import the GitHub repository into a Next.js-compatible Node.js host (for example, Vercel), use `npm install` as the install command and `npm run build` as the build command, and set any desired `NEXT_PUBLIC_` variables in the host's build environment. Deploy the repository after adding the example recordings you want included. The `/api/recordings` route needs a Node.js runtime and access to `public/recordings`; this project configures output-file tracing for those JSON files. Redeploy after changing bundled recordings or public environment variables. Hosting and live wallet execution have not been verified as part of this documentation update.

## Dependencies

The following are installed versions from `package-lock.json`; the lockfile is the source of truth for the complete dependency tree.

| Library | Version |
| --- | --- |
| `@zama-fhe/sdk` | 3.9.2 |
| `@zama-fhe/react-sdk` | 3.9.2 |
| `next` | 16.5.1 |
| `react` / `react-dom` | 19.3.1 |
| `wagmi` | 3.7.12 |
| `viem` | 2.58.13 |
| `@tanstack/react-query` | 5.108.7 |
| `typescript` | 7.0.2 |

## Sepolia contracts

These addresses are hard-coded in the app, not configured by environment variables.

| Contract | Address |
| --- | --- |
| Mock USDC | [`0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`](https://sepolia.etherscan.io/address/0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF) |
| Confidential USDC wrapper | [`0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639`](https://sepolia.etherscan.io/address/0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639) |
| Deposit batcher | [`0x5964855395836727Cf62E32d534B54Ccd855eB03`](https://sepolia.etherscan.io/address/0x5964855395836727Cf62E32d534B54Ccd855eB03) |
| Confidential vault share token (cbbqUSDC) | [`0x9A4Ae4951A756B4742ba3a330911af6c1502eA70`](https://sepolia.etherscan.io/address/0x9A4Ae4951A756B4742ba3a330911af6c1502eA70) |
| Steakhouse vault | [`0x8c309e5F28CA7fAdE124ac2436F8d476bd6C6f74`](https://sepolia.etherscan.io/address/0x8c309e5F28CA7fAdE124ac2436F8d476bd6C6f74) |
| ERC20 to 7984 Wrapper | [`0xBe1297C7d99D765758bE14118f3a51d300257B67`](https://sepolia.etherscan.io/address/0xBe1297C7d99D765758bE14118f3a51d300257B67) |
| FHEVMExecutor | [`0x92C920834Ec8941d2C77D188936E1f7A6f49c127`](https://sepolia.etherscan.io/address/0x92C920834Ec8941d2C77D188936E1f7A6f49c127) |
| ACL Proxy | [`0xf0ffdc93b7e186bc2f8cb3daa75d86d1930a433d`](https://sepolia.etherscan.io/address/0xf0ffdc93b7e186bc2f8cb3daa75d86d1930a433d) |
| ACL | [`0xc6f5aB2EBbc51827D932c6dc32638bd7566Dc739`](https://sepolia.etherscan.io/address/0xc6f5aB2EBbc51827D932c6dc32638bd7566Dc739) |
| Input Verifier | [`0xBBC1fFCdc7C316aAAd72E807D9b0272BE8F84DA0`](https://sepolia.etherscan.io/address/0xBBC1fFCdc7C316aAAd72E807D9b0272BE8F84DA0) |
| Metamask DelegationManager | [`0xdb9b1e94b5b69df7e401ddbede43491141047db3`](https://sepolia.etherscan.io/address/0xdb9b1e94b5b69df7e401ddbede43491141047db3) |

## Vault and tokens used

The Steakhouse vault and tokens in this flow are on Ethereum Sepolia:

| Vault or token | Address | Role |
| --- | --- | --- |
| Steakhouse vault / bbqUSDC | [`0x8c309e5F28CA7fAdE124ac2436F8d476bd6C6f74`](https://sepolia.etherscan.io/address/0x8c309e5F28CA7fAdE124ac2436F8d476bd6C6f74) | ERC-4626 vault and its share token. The app identifies the vault but does not verify its token symbol. |
| mockUSDC | [`0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF`](https://sepolia.etherscan.io/address/0x9b5Cd13b8eFbB58Dc25A05CF411D8056058aDFfF) | Test asset used for the deposit. |
| cUSDC | [`0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639`](https://sepolia.etherscan.io/address/0x7c5BF43B851c1dff1a4feE8dB225b87f2C223639) | Confidential wrapper for mockUSDC. |
| cbbqUSDC | [`0x9A4Ae4951A756B4742ba3a330911af6c1502eA70`](https://sepolia.etherscan.io/address/0x9A4Ae4951A756B4742ba3a330911af6c1502eA70) | Confidential vault share token. |

## Example execution: batch 2437

This recording is for beneficiary `0xFD3B4A4b07cC015B7f513Eff7fF0CBDbfC2BA88B` and records a deposit of 25 cUSDC.

| Step | Sepolia transaction |
| --- | --- |
| Mint 25 mock USDC | [0xe556f2eb725508b284be17897dc71b5c59dec83b4547aa94f88982a628bd32de](https://sepolia.etherscan.io/tx/0xe556f2eb725508b284be17897dc71b5c59dec83b4547aa94f88982a628bd32de) |
| Approve the wrapper | [0x2f38b2f5caabea89c90a1db2cdbf6cb0f65b7bc1a82f6878344edd2b4596651e](https://sepolia.etherscan.io/tx/0x2f38b2f5caabea89c90a1db2cdbf6cb0f65b7bc1a82f6878344edd2b4596651e) |
| Shield USDC | [0x4e8b185adac537138be5b861e8f7168e9e275d518a438fb817e97eb045e4fcd4](https://sepolia.etherscan.io/tx/0x4e8b185adac537138be5b861e8f7168e9e275d518a438fb817e97eb045e4fcd4) |
| Join batch 2437 | [0x96e3732258eb91cf8e40fb4f1d40f06f433d4d1e877d79110ff4708d6b89464b](https://sepolia.etherscan.io/tx/0x96e3732258eb91cf8e40fb4f1d40f06f433d4d1e877d79110ff4708d6b89464b) |
| Existing claim identified for the beneficiary | [0x4871d2b2c5138fc3de7de2a75dadef3e1b2dff752e0b0c0600d72752bd3a3192](https://sepolia.etherscan.io/tx/0x4871d2b2c5138fc3de7de2a75dadef3e1b2dff752e0b0c0600d72752bd3a3192) |

The recording identifies an existing claim submitted by another address. After the claim, the recorded decrypted wallet balance was 25 cbbqUSDC; decryption has no transaction hash in the recording. The balance is the wallet's total share balance, not necessarily the amount received from this deposit.



## Recordings and examples

Completed live recordings can be downloaded or deleted from **Recordings**. JSON files can also be imported there for the current browser session; completed recordings appear in **Replay**. Recordings may contain wallet addresses, transaction details, and decrypted values, so review them before sharing or publishing.

To include an example for all visitors, download a completed recording, review it, and add it to `public/recordings/` in the repository. The filename must contain only letters, numbers, underscores, and hyphens before the `.json` extension. Remove obsolete example JSON files from that directory. `/api/recordings` lists the eligible files dynamically; `index.json` is excluded and is neither read nor regenerated by this mechanism. Locally, reload the app after changes. For a deployed build, commit the intended changes and redeploy so the files are included. Only completed, valid recordings are offered in Replay.

See [APPROACH.md](APPROACH.md) for the draft reflection.
