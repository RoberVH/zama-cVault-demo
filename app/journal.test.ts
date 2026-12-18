import assert from "node:assert/strict";
import test from "node:test";
import { activeJournalForTransaction, completedRecording, deleteCompletedJournal, isFlowCompleted, joinDetails, jsonSafe, makeClaimResult, readJournals, recordBalanceSnapshot, recordShareBalance, recordingFilename, saveJournal, type Entry, type Journal } from "./journal";

test("recovery records are updated without losing other deposits", () => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  const first: Journal = { version: 1, id: "one", account: "0x0000000000000000000000000000000000000001", createdAt: "2026-01-01T00:00:00.000Z", entries: [] };
  const second = { ...first, id: "two" };
  saveJournal(first);
  saveJournal(second);
  saveJournal({ ...first, batchId: "42", batchState: 0 });
  assert.deepEqual(readJournals().map(j => [j.id, j.batchId]), [["one", "42"], ["two", undefined]]);
});

test("event arguments remain JSON serializable without losing bigint precision", () => {
  assert.deepEqual(jsonSafe({ amount: 12345678901234567890n, nested: [1n] }), { amount: "12345678901234567890", nested: ["1"] });
});

test("failed attempts are removed while unresolved transactions stay available for recovery", () => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  const account = "0x0000000000000000000000000000000000000001" as const;
  const entry = (status: Entry["status"]): Entry => ({ label: "Shield USDC", time: "2026-01-01T00:00:00.000Z", account, status });
  const journal: Journal = { version: 1, id: "one", account, createdAt: "2026-01-01T00:00:00.000Z", entries: [entry("marked-not-submitted"), entry("reverted"), entry("submitted"), entry("confirmed")] };
  saveJournal(journal);
  const recovered = readJournals()[0];
  assert.deepEqual(recovered.entries.map(item => item.status), ["submitted", "confirmed"]);
  assert.deepEqual(completedRecording(recovered).entries.map(item => item.status), ["confirmed"]);
  assert.deepEqual(JSON.parse(data.values().next().value!).at(0).entries.map((item: Entry) => item.status), ["submitted", "confirmed"]);
});

test("joins in the same batch and block have distinct recording filenames", () => {
  const account = "0x0000000000000000000000000000000000000001" as const;
  const journal: Journal = { version: 1, id: "run-one", account, createdAt: "2026-01-01T00:00:00.000Z", batchId: "42", entries: [{ label: "Join batch", time: "2026-01-01T00:00:00.000Z", account, status: "confirmed", blockNumber: "123", hash: `0x${"1".repeat(64)}` }] };
  const second: Journal = { ...journal, id: "run-two", entries: [{ ...journal.entries[0], hash: `0x${"2".repeat(64)}` }] };
  assert.equal(joinDetails(journal)?.blockNumber, joinDetails(second)?.blockNumber);
  assert.notEqual(joinDetails(journal)?.hash, joinDetails(second)?.hash);
  assert.notEqual(recordingFilename(journal), recordingFilename(second));
});

test("claim results distinguish the path taken and the actual transaction sender", () => {
  const beneficiary = "0x0000000000000000000000000000000000000001" as const;
  const common = { checkedAt: "2026-01-01T00:00:00.000Z", batchId: "42", beneficiary, contract: beneficiary, transactionHash: `0x${"1".repeat(64)}` as `0x${string}`, blockNumber: "123", events: [] };
  const sent = makeClaimResult({ ...common, outcome: "wallet_submitted", transactionSender: beneficiary });
  const existing = makeClaimResult({ ...common, outcome: "already_claimed", transactionSender: "0x0000000000000000000000000000000000000002" });
  const existingByWallet = makeClaimResult({ ...common, outcome: "already_claimed", transactionSender: beneficiary });
  assert.equal(sent.senderRole, "connected_wallet");
  assert.equal(existing.senderRole, "other_address");
  assert.equal(existingByWallet.senderRole, "connected_wallet");
  assert.notEqual(sent.outcome, existingByWallet.outcome);
});

test("recording a share balance skips repeats and preserves changes", () => {
  const journal: Journal = { version: 1, id: "one", account: "0x0000000000000000000000000000000000000001", createdAt: "2026-01-01T00:00:00.000Z", entries: [] };
  const first = recordShareBalance(journal, "0x123", "1500000000", "first");
  assert.equal(first.values?.length, 2);
  assert.equal(first.completedAt, "first");
  assert.equal(isFlowCompleted(first), true);
  assert.equal(recordShareBalance(first, "0x123", "1500000000", "repeat"), first);
  const balanceChanged = recordShareBalance(first, "0x123", "1500000001", "changed balance");
  assert.equal(balanceChanged.values?.length, 4);
  const handleChanged = recordShareBalance(balanceChanged, "0x456", "1500000001", "changed handle");
  assert.equal(handleChanged.values?.length, 6);
  assert.equal(recordShareBalance(handleChanged, "0x123", "1500000000", "returned").values?.length, 8);
});

test("a completed recording is not reused for another transaction", () => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  const finished: Journal = { version: 1, id: "finished", account: "0x0000000000000000000000000000000000000001", createdAt: "start", completedAt: "end", entries: [] };
  saveJournal(finished);
  assert.equal(activeJournalForTransaction(finished), null);
  const next: Journal = { version: 1, id: "new", account: finished.account, createdAt: "later", entries: [{ label: "Mint mock USDC", time: "later", account: finished.account, status: "confirmed" }] };
  assert.equal(activeJournalForTransaction(next), next);
  saveJournal(next);
  assert.deepEqual(readJournals().find(j => j.id === "finished"), finished);
  assert.equal(readJournals().find(j => j.id === "new")?.entries[0].label, "Mint mock USDC");
});

test("previously decrypted flows are completed, while unresolved work remains resumable", () => {
  const account = "0x0000000000000000000000000000000000000001" as const;
  const legacy: Journal = { version: 1, id: "legacy", account, createdAt: "start", entries: [], values: [{ time: "decrypted", label: "Decrypted share balance in base units", value: "123" }] };
  assert.equal(isFlowCompleted(legacy), true);
  const unfinished = { ...legacy, entries: [{ label: "Claim shares", time: "pending", account, status: "submitted" as const }] };
  assert.equal(isFlowCompleted(unfinished), false);
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  saveJournal(legacy);
  assert.equal(readJournals()[0].completedAt, "decrypted");
});

test("deleting a completed recording preserves other and unfinished deposits", () => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  } });
  const base: Journal = { version: 1, id: "completed", account: "0x0000000000000000000000000000000000000001", createdAt: "start", entries: [], completedAt: "end" };
  saveJournal(base);
  saveJournal({ ...base, id: "other" });
  saveJournal({ ...base, id: "unfinished", completedAt: undefined });
  assert.throws(() => deleteCompletedJournal("unfinished"), /Only completed/);
  assert.deepEqual(deleteCompletedJournal("completed").map(j => j.id), ["unfinished", "other"]);
  assert.deepEqual(readJournals().map(j => j.id), ["unfinished", "other"]);
  assert.throws(() => deleteCompletedJournal("completed"), /no longer exists/);
});


test("balance observations record changes without duplicating unchanged values", () => {
  const journal: Journal = { version: 1, id: "balances", account: "0x0000000000000000000000000000000000000001", createdAt: "start", entries: [] };
  const first = { time: "first", mock: { value: "1000000", decimals: 6 }, cusdc: { handle: "0x123", value: "2", decimals: 6 } };
  const recorded = recordBalanceSnapshot(journal, first);
  assert.equal(recordBalanceSnapshot(recorded, { ...first, time: "later" }), recorded);
  const changed = recordBalanceSnapshot(recorded, { ...first, time: "changed", cusdc: { ...first.cusdc, value: "3" } });
  assert.deepEqual(changed.balanceHistory?.map(snapshot => snapshot.time), ["changed"]);
});

test("balance snapshots update the current step while preserving earlier steps", () => {
  const account = "0x0000000000000000000000000000000000000001" as const;
  const firstEntry: Entry = { label: "Mint", time: "2026-01-01T00:00:01Z", account, status: "confirmed" };
  const secondEntry: Entry = { label: "Shield", time: "2026-01-01T00:00:03Z", account, status: "confirmed" };
  const journal: Journal = { version: 1, id: "one", account, createdAt: "2026-01-01T00:00:00Z", entries: [firstEntry] };
  const first = recordBalanceSnapshot(journal, { time: "2026-01-01T00:00:02Z", mock: { value: "1", decimals: 6 } });
  const second = recordBalanceSnapshot({ ...first, entries: [firstEntry, secondEntry] }, { time: "2026-01-01T00:00:04Z", mock: { value: "0", decimals: 6 }, cusdc: { handle: "0x123", decimals: 6 } });
  const decrypted = recordBalanceSnapshot(second, { time: "2026-01-01T00:00:05Z", mock: { value: "0", decimals: 6 }, cusdc: { handle: "0x123", value: "1", decimals: 6 } });
  assert.equal(decrypted.balanceHistory?.length, 2);
  assert.equal(decrypted.balanceHistory?.[0].mock?.value, "1");
  assert.equal(decrypted.balanceHistory?.[1].cusdc?.value, "1");
  assert.equal(decrypted.balanceHistory?.[1].stepTime, secondEntry.time);
});
