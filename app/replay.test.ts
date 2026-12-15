import { strict as assert } from "node:assert";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics, parseAbi, type Address } from "viem";
import { replayFrames } from "./replay";
import { decodeEvidence, decodeSavedEvent } from "./events";
import type { Journal } from "./journal";

const address = "0x1234567890123456789012345678901234567890" as Address;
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
