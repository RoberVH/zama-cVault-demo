import type { Address, Hex } from "viem";

export type EvidenceEvent = { contract: Address; name: string; args: unknown };
export type ClaimResult = {
  outcome: "wallet_submitted" | "already_claimed";
  checkedAt: string;
  batchId: string;
  beneficiary: Address;
  transactionSender: Address;
  senderRole: "connected_wallet" | "other_address";
  contract: Address;
  transactionHash: Hex;
  blockNumber: string;
  blockTime?: string;
  events: EvidenceEvent[];
};
export function makeClaimResult(input: Omit<ClaimResult, "senderRole">): ClaimResult {
  return { ...input, senderRole: input.transactionSender.toLowerCase() === input.beneficiary.toLowerCase() ? "connected_wallet" : "other_address" };
}
export type Entry = {
  label: string;
  time: string;
  submittedAt?: string;
  account: Address;
  hash?: Hex;
  status: "awaiting-wallet" | "submitted" | "confirmed" | "reverted" | "marked-not-submitted";
  contract?: Address;
  transactionTo?: Address;
  contractName?: string;
  blockNumber?: string;
  blockTime?: string;
  balance?: string;
  events?: EvidenceEvent[];
  batchId?: string;
  pendingValues?: { time: string; label: string; value: string }[];
};
export type BalanceSnapshot = {
  time: string;
  stepTime?: string;
  mock?: { value: string; decimals: number };
  cusdc?: { handle: string; value?: string; decimals: number };
  shares?: { handle: string; value?: string; decimals: number };
};
export type Journal = {
  version: 1;
  id: string;
  account: Address;
  createdAt: string;
  completedAt?: string;
  batchId?: string;
  batchState?: number;
  batchStateAt?: string;
  batchHistory?: { state: number; time: string }[];
  balanceHistory?: BalanceSnapshot[];
  operatorClaim?: { hash: Hex; blockNumber: string; time: string };
  claimResult?: ClaimResult;
  values?: { time: string; label: string; value: string }[];
  entries: Entry[];
};

const key = "zama-vault-recovery-v1";
export function isFlowCompleted(journal: Journal): boolean {
  const unresolved = journal.entries.some(entry => entry.status === "awaiting-wallet" || entry.status === "submitted");
  return !unresolved && (Boolean(journal.completedAt) || Boolean(journal.values?.some(item => item.label === "Decrypted share balance in base units")));
}
export function activeJournalForTransaction(journal: Journal | null): Journal | null {
  return journal && !isFlowCompleted(journal) ? journal : null;
}
export function recordShareBalance(journal: Journal, handle: string, balance: string, time: string): Journal {
  const values = journal.values ?? [];
  const previousHandle = [...values].reverse().find(item => item.label === "Encrypted share balance handle")?.value;
  const previousBalance = [...values].reverse().find(item => item.label === "Decrypted share balance in base units")?.value;
  if (previousHandle === handle && previousBalance === balance) return journal.completedAt ? journal : { ...journal, completedAt: time };
  return { ...journal, completedAt: journal.completedAt ?? time, values: [...values, { time, label: "Encrypted share balance handle", value: handle }, { time, label: "Decrypted share balance in base units", value: balance }] };
}
export function recordBalanceSnapshot(journal: Journal, snapshot: BalanceSnapshot): Journal {
  const history = journal.balanceHistory ?? [];
  const times = [
    ...journal.entries.filter(entry => entry.status === "confirmed" || entry.status === "submitted").map(entry => entry.time),
    ...(journal.values ?? []).map(value => value.time),
    ...(journal.batchHistory ?? []).map(item => item.time),
    ...(journal.claimResult ? [journal.claimResult.checkedAt] : []),
  ].filter(time => Date.parse(time) <= Date.parse(snapshot.time)).sort((a, b) => Date.parse(a) - Date.parse(b));
  const current = { ...snapshot, stepTime: times.at(-1) };
  const previous = history.at(-1);
  if (previous?.stepTime === current.stepTime) {
    if (JSON.stringify({ ...previous, time: "" }) === JSON.stringify({ ...current, time: "" })) return journal;
    return { ...journal, balanceHistory: [...history.slice(0, -1), current] };
  }
  return { ...journal, balanceHistory: [...history, current] };
}
export function joinDetails(journal: Journal): Entry | undefined {
  return journal.entries.find(entry => entry.label === "Join batch" && (entry.status === "confirmed" || entry.status === "submitted"));
}
export function recordingFilename(journal: Journal): string {
  const join = joinDetails(journal);
  return `zama-vault-${journal.batchId ?? "pending"}-${join?.hash ?? journal.id}-${journal.id}.json`;
}
export function findUnresolvedJournal(journals: Journal[], account: Address): Journal | undefined {
  return journals.find(journal => journal.account.toLowerCase() === account.toLowerCase()
    && journal.entries.some(entry => entry.status === "awaiting-wallet" || entry.status === "submitted"));
}
export function completedRecording(journal: Journal): Journal {
  return { ...journal, entries: journal.entries.filter(entry => entry.status === "confirmed") };
}
export function readJournals(): Journal[] {
  const value = localStorage.getItem(key);
  if (!value) return [];
  const parsed: unknown = JSON.parse(value);
  if (!Array.isArray(parsed)) throw new Error("The local recovery journal is invalid.");
  const journals = parsed as Journal[];
  const cleaned = journals.map(journal => {
    const updated = { ...journal, entries: journal.entries.filter(entry => entry.status !== "reverted" && entry.status !== "marked-not-submitted") };
    const firstDecryption = updated.values?.find(item => item.label === "Decrypted share balance in base units");
    return !updated.completedAt && firstDecryption && isFlowCompleted(updated) ? { ...updated, completedAt: firstDecryption.time } : updated;
  });
  if (cleaned.some((journal, index) => journal.entries.length !== journals[index].entries.length || journal.completedAt !== journals[index].completedAt)) localStorage.setItem(key, JSON.stringify(cleaned));
  return cleaned;
}
export function saveJournal(journal: Journal): Journal[] {
  const existing = readJournals();
  const next = [journal, ...existing.filter(item => item.id !== journal.id)];
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}
export function deleteCompletedJournal(id: string): Journal[] {
  const existing = readJournals();
  const target = existing.find(journal => journal.id === id);
  if (!target) throw new Error("This recording no longer exists in this browser.");
  if (!isFlowCompleted(target)) throw new Error("Only completed recordings can be deleted here.");
  const next = existing.filter(journal => journal.id !== id);
  localStorage.setItem(key, JSON.stringify(next));
  return next;
}
export function jsonSafe(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, (_, v: unknown) => typeof v === "bigint" ? v.toString() : v));
}

export function isJournal(value: unknown): value is Journal {
  if (!value || typeof value !== "object") return false;
  const j = value as Record<string, unknown>;
  const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const events = (v: unknown) => v === undefined || Array.isArray(v) && v.every(e => object(e) && typeof e.contract === "string" && typeof e.name === "string");
  return j.version === 1 && typeof j.id === "string" && typeof j.account === "string" && typeof j.createdAt === "string"
    && Array.isArray(j.entries) && j.entries.every(e => object(e) && typeof e.time === "string" && typeof e.label === "string" && typeof e.account === "string" && typeof e.status === "string" && events(e.events))
    && (j.values === undefined || Array.isArray(j.values) && j.values.every(v => object(v) && typeof v.time === "string" && typeof v.label === "string" && typeof v.value === "string"))
    && (j.balanceHistory === undefined || Array.isArray(j.balanceHistory) && j.balanceHistory.every(v => object(v) && typeof v.time === "string" && (v.stepTime === undefined || typeof v.stepTime === "string") && [v.mock, v.cusdc, v.shares].every((entry, i) => entry === undefined || object(entry) && Number.isInteger(entry.decimals) && (entry.decimals as number) >= 0 && (entry.decimals as number) <= 255 && (i === 0 ? typeof entry.value === "string" && /^\d+$/.test(entry.value) : typeof entry.handle === "string" && (entry.value === undefined || typeof entry.value === "string" && /^\d+$/.test(entry.value))))))
    && (j.batchHistory === undefined || Array.isArray(j.batchHistory) && j.batchHistory.every(v => object(v) && typeof v.time === "string" && typeof v.state === "number"))
    && (j.claimResult === undefined || object(j.claimResult) && typeof j.claimResult.checkedAt === "string" && typeof j.claimResult.transactionHash === "string" && typeof j.claimResult.beneficiary === "string" && typeof j.claimResult.transactionSender === "string" && typeof j.claimResult.contract === "string" && events(j.claimResult.events));
}

