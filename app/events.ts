import { decodeEventLog, erc20Abi, parseAbi, type Address, type Hex } from "viem";
import { jsonSafe, type EvidenceEvent } from "./journal";

// Signatures and indexed fields match the installed Zama SDK token event definitions.
const tokenEvents = parseAbi([
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
  "event Wrap(address indexed to, uint256 roundedAmount, bytes32 encryptedWrappedAmount)",
  "event UnwrapRequested(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 amount)",
  "event UnwrapFinalized(address indexed receiver, bytes32 indexed unwrapRequestId, bytes32 encryptedAmount, uint64 cleartextAmount)",
]);
const batchEvents = parseAbi([
  "event Joined(uint256 indexed batchId, address indexed account, bytes32 amount)",
  "event Claimed(uint256 indexed batchId, address indexed account, bytes32 amount)",
]);
export function hasMatchingClaim(logs: readonly { address: Address; data: Hex; topics: readonly Hex[] }[], batcher: Address, batchId: string, account: Address): boolean {
  return logs.some(log => {
    if (log.address.toLowerCase() !== batcher.toLowerCase() || !log.topics.length) return false;
    try {
      const event = decodeEventLog({ abi: batchEvents, data: log.data, topics: log.topics as [Hex, ...Hex[]] });
      return event.eventName === "Claimed" && String(event.args.batchId) === batchId && event.args.account.toLowerCase() === account.toLowerCase();
    } catch { return false; }
  });
}
export function decodeEvidence(contract: Address, data: Hex, topics: readonly Hex[]): EvidenceEvent {
  if (topics.length) for (const abi of [batchEvents, erc20Abi, tokenEvents]) {
    try {
      const decoded = decodeEventLog({ abi, data, topics: topics as [Hex, ...Hex[]] });
      return { contract, name: decoded.eventName, args: jsonSafe(decoded.args) };
    } catch { /* Try the next ABI; preserve unrecognized logs below. */ }
  }
  return { contract, name: "Unknown event", args: { topics, data } };
}
export function decodeSavedEvent(event: EvidenceEvent): EvidenceEvent {
  if (event.name !== "Unknown event" || !event.args || typeof event.args !== "object") return event;
  const args = event.args as { topics?: unknown; data?: unknown };
  if (!Array.isArray(args.topics) || !args.topics.every(topic => typeof topic === "string" && /^0x[\da-f]*$/i.test(topic)) || typeof args.data !== "string" || !/^0x[\da-f]*$/i.test(args.data)) return event;
  return decodeEvidence(event.contract, args.data as Hex, args.topics as Hex[]);
}
