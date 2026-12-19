import { strict as assert } from "node:assert";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, parseAbi, type Address, type Hex } from "viem";
import { completedReplayRecordings, replayBalance, replayFrames } from "./replay";
import { decodeEvidence, decodeSavedEvent, hasMatchingClaim } from "./events";
import type { Journal } from "./journal";

const address = "0x1234567890123456789012345678901234567890" as Address;
test("delegated claim evidence must match the batcher, batch and beneficiary", () => {
  const batcher = "0x5964855395836727Cf62E32d534B54Ccd855eB03" as Address;
  const abi = parseAbi(["event Claimed(uint256 indexed batchId, address indexed account, bytes32 amount)"]);
  const topics = encodeEventTopics({ abi, eventName: "Claimed", args: { batchId: 2316n, account: address } });
  const data = encodeAbiParameters([{ type: "bytes32" }], [`0x${"ab".repeat(32)}`]);
  const logs = [{ address: batcher, topics: topics as Hex[], data }];
  assert.equal(hasMatchingClaim(logs, batcher, "2316", address), true);
  assert.equal(hasMatchingClaim(logs, batcher, "2317", address), false);
  assert.equal(hasMatchingClaim(logs, batcher, "2316", batcher), false);
  assert.equal(hasMatchingClaim(logs, address, "2316", address), false);
  assert.equal(hasMatchingClaim([{ ...logs[0], data: "0x" }], batcher, "2316", address), false);
});
test("finalized batches appear in replay only after decryption completes their flow", () => {
  const finalized: Journal = { version: 1, id: "unfinished", account: address, createdAt: "2026-01-01T00:00:00Z", batchId: "2310", batchState: 2, entries: [] };
  const complete: Journal = { ...finalized, id: "complete", completedAt: "2026-01-01T01:00:00Z" };
  assert.deepEqual(completedReplayRecordings([{ key: "local:unfinished", journal: finalized }, { key: "import:complete", journal: complete }]).map(item => item.key), ["import:complete"]);
});
test("replay groups a recorded cShare handle with its decrypted balance", () => {
  const journal: Journal = { version: 1, id: "shares", account: address, createdAt: "2026-01-01T00:00:00Z", entries: [], values: [
    { label: "Encrypted share balance handle", value: "0x123", time: "2026-01-01T01:00:00Z" },
    { label: "Decrypted share balance in base units", value: "42", time: "2026-01-01T01:00:00Z" },
  ] };
  const frames = replayFrames(journal);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].kind, "share-balance");
  assert.deepEqual(frames[0].data, { handle: "0x123", balance: "42" });
  assert.equal(replayFrames({ ...journal, values: journal.values?.slice(0, 1) })[0].kind, "value");
});
test("replay orders captured values, transactions, and observations without mixing recordings", () => {
  const journal: Journal = { version: 1, id: "a", account: address, createdAt: "2026-01-01T00:00:00Z", batchId: "42", entries: [{ label: "Join batch", account: address, status: "confirmed", time: "2026-01-01T00:00:02Z" }], values: [{ label: "Encrypted amount", value: "123", time: "2026-01-01T00:00:01Z" }], batchHistory: [{ state: 0, time: "2026-01-01T00:00:03Z" }] };
  assert.deepEqual(replayFrames(journal).map(frame => frame.title), ["Encrypted amount", "Join batch", "Batch Pending"]);
  assert.deepEqual(replayFrames({ ...journal, id: "b", entries: [], values: [] }).map(frame => frame.title), ["Batch Pending"]);
});
test("decodes saved confidential token logs and preserves unrecognized logs", () => {
  const abi = parseAbi(["event Wrap(address indexed to, uint256 roundedAmount, bytes32 encryptedWrappedAmount)"]);
  const handle = `0x${"ab".repeat(32)}` as const;
  const topics = encodeEventTopics({ abi, eventName: "Wrap", args: { to: address } });
  const data = encodeAbiParameters([{ type: "uint256" }, { type: "bytes32" }], [25n, handle]);
  const saved = { contract: address, name: "Unknown event", args: { topics, data } };
  const decoded = decodeSavedEvent(saved);
  assert.equal(decoded.name, "Wrap");
  assert.equal((decoded.args as { roundedAmount: string }).roundedAmount, "25");
  assert.equal(decodeEvidence(address, "0x", [`0x${"ff".repeat(32)}`]).name, "Unknown event");
});


test("replay attaches balance observations to existing steps", () => {
  const journal: Journal = { version: 1, id: "balances", account: address, createdAt: "2026-01-01T00:00:00Z", entries: [
    { label: "Mint", account: address, status: "confirmed", time: "2026-01-01T00:00:01Z" },
    { label: "Shield", account: address, status: "confirmed", time: "2026-01-01T00:00:03Z" },
  ], balanceHistory: [
    { time: "2026-01-01T00:00:02Z", stepTime: "2026-01-01T00:00:01Z", mock: { value: "1000000", decimals: 6 } },
    { time: "2026-01-01T00:00:04Z", stepTime: "2026-01-01T00:00:03Z", mock: { value: "0", decimals: 6 }, cusdc: { handle: "0x123", value: "1000000", decimals: 6 } },
  ] };
  const frames = replayFrames(journal);
  assert.deepEqual(frames.map(frame => frame.kind), ["transaction", "transaction"]);
  assert.equal(replayBalance(frames, 0)?.mock?.value, "1000000");
  assert.equal(replayBalance(frames, 1)?.cusdc?.value, "1000000");
  assert.equal(replayBalance(replayFrames({ ...journal, balanceHistory: undefined }), 0), undefined);
});


test("existing claim reveals an already-observed share change at the claim step", () => {
  const j: Journal = { version: 1, id: "existing-claim", account: address, createdAt: "2026-01-01T00:00:00Z", entries: [
    { label: "Join batch", account: address, status: "confirmed", time: "2026-01-01T00:00:01Z" },
  ], batchHistory: [{ state: 0, time: "2026-01-01T00:00:02Z" }, { state: 2, time: "2026-01-01T00:00:06Z" }],
  claimResult: { outcome: "already_claimed", senderRole: "other_address", checkedAt: "2026-01-01T00:00:07Z", blockTime: "2026-01-01T00:00:03Z", batchId: "1", beneficiary: address, transactionSender: address, contract: address, transactionHash: `0x${"1".repeat(64)}`, blockNumber: "1", events: [] },
  balanceHistory: [
    { time: "2026-01-01T00:00:01Z", shares: { handle: "0xold", value: "25", decimals: 6 }, mock: { value: "1", decimals: 6 } },
    { time: "2026-01-01T00:00:05Z", shares: { handle: "0xnew", value: "50", decimals: 6 }, mock: { value: "2", decimals: 6 } },
  ] };
  const frames = replayFrames(j);
  const pending = frames.findIndex(frame => frame.title === "Batch Pending");
  const finalized = frames.findIndex(frame => frame.title === "Batch Finalized");
  const claim = frames.findIndex(frame => frame.kind === "claim");
  assert.equal(replayBalance(frames, pending)?.shares?.value, "25");
  assert.equal(replayBalance(frames, finalized)?.shares?.value, "25");
  assert.equal(replayBalance(frames, finalized)?.mock?.value, "2");
  assert.equal(replayBalance(frames, claim)?.shares?.value, "50");
  assert.equal(j.balanceHistory?.[1].shares?.value, "50");
  const withoutBlockTime = replayFrames({ ...j, claimResult: { ...j.claimResult!, blockTime: undefined } });
  assert.equal(replayBalance(withoutBlockTime, finalized)?.shares?.value, "50");
});
