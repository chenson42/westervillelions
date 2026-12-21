import { describe, it, expect } from "vitest";
import {
  EMPTY_QUEUE,
  queueReducer,
  nextToUpload,
  readyKeysInOrder,
  submitState,
  TOO_BIG_MESSAGE,
  type QueueState,
} from "./reimbursement-receipt-queue-logic";

const f = (n: number, size = 1000) => ({ localId: `l${n}`, name: `r${n}.jpg`, size });
const add = (s: QueueState, ...ns: number[]) =>
  queueReducer(s, { type: "add", files: ns.map((n) => f(n)) });

describe("receipt queue reducer", () => {
  it("add queues files in order", () => {
    const s = add(EMPTY_QUEUE, 1, 2, 3);
    expect(s.entries.map((e) => e.localId)).toEqual(["l1", "l2", "l3"]);
    expect(s.entries.every((e) => e.status === "queued")).toBe(true);
    expect(s.overflow).toBe(0);
  });

  it("past 20 it adds only up to 20 and reports the overflow", () => {
    const s = queueReducer(EMPTY_QUEUE, {
      type: "add",
      files: Array.from({ length: 25 }, (_, i) => f(i)),
    });
    expect(s.entries).toHaveLength(20);
    expect(s.overflow).toBe(5);
  });

  it("an over-10-MB file is born error and not retryable", () => {
    const s = queueReducer(EMPTY_QUEUE, {
      type: "add",
      files: [{ localId: "big", name: "big.pdf", size: 11 * 1024 * 1024 }],
    });
    expect(s.entries[0]).toMatchObject({ status: "error", retryable: false, error: TOO_BIG_MESSAGE });
    expect(queueReducer(s, { type: "retry", localId: "big" }).entries[0].status).toBe("error");
  });

  it("nextToUpload returns the first queued entry only when nothing is in flight", () => {
    let s = add(EMPTY_QUEUE, 1, 2);
    expect(nextToUpload(s)?.localId).toBe("l1");
    s = queueReducer(s, { type: "start", localId: "l1" });
    expect(nextToUpload(s)).toBeNull();
    s = queueReducer(s, { type: "uploading", localId: "l1" });
    expect(nextToUpload(s)).toBeNull();
    s = queueReducer(s, { type: "uploaded", localId: "l1", key: "k1" });
    expect(nextToUpload(s)?.localId).toBe("l2");
  });

  it("uploaded stores the key; failed keeps the entry and its position; retry requeues it", () => {
    let s = add(EMPTY_QUEUE, 1, 2);
    s = queueReducer(s, { type: "failed", localId: "l1", message: "nope", retryable: true });
    expect(s.entries.map((e) => e.localId)).toEqual(["l1", "l2"]);
    expect(s.entries[0]).toMatchObject({ status: "error", error: "nope" });
    s = queueReducer(s, { type: "retry", localId: "l1" });
    expect(s.entries[0]).toMatchObject({ status: "queued", error: undefined });
    s = queueReducer(s, { type: "uploaded", localId: "l1", key: "k1" });
    expect(s.entries[0].key).toBe("k1");
  });

  it("remove drops the entry and removing a failed one unblocks submit", () => {
    let s = add(EMPTY_QUEUE, 1, 2);
    s = queueReducer(s, { type: "uploaded", localId: "l1", key: "k1" });
    s = queueReducer(s, { type: "failed", localId: "l2", message: "x", retryable: true });
    expect(submitState(s).canSubmit).toBe(false);
    s = queueReducer(s, { type: "remove", localId: "l2" });
    expect(s.entries).toHaveLength(1);
    expect(submitState(s).canSubmit).toBe(true);
  });

  it("submitState is false at zero ready and while any entry is not ready", () => {
    expect(submitState(EMPTY_QUEUE).canSubmit).toBe(false);
    expect(submitState(EMPTY_QUEUE).reason).toBe("Attach at least one receipt.");
    let s = add(EMPTY_QUEUE, 1, 2);
    s = queueReducer(s, { type: "uploaded", localId: "l1", key: "k1" });
    expect(submitState(s).canSubmit).toBe(false);
    s = queueReducer(s, { type: "uploaded", localId: "l2", key: "k2" });
    expect(submitState(s)).toEqual({ canSubmit: true, reason: null });
  });

  it("readyKeysInOrder follows attach order, not completion order", () => {
    let s = add(EMPTY_QUEUE, 1, 2, 3);
    s = queueReducer(s, { type: "uploaded", localId: "l3", key: "k3" });
    s = queueReducer(s, { type: "uploaded", localId: "l1", key: "k1" });
    s = queueReducer(s, { type: "uploaded", localId: "l2", key: "k2" });
    expect(readyKeysInOrder(s)).toEqual(["k1", "k2", "k3"]);
  });

  it("reset empties the queue", () => {
    expect(queueReducer(add(EMPTY_QUEUE, 1), { type: "reset" })).toEqual(EMPTY_QUEUE);
  });
});
