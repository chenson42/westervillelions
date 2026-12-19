import { describe, expect, it } from "vitest";
import type { OutboxItem } from "./outbox-core";
import { packOutboxItem, unpackOutboxItem } from "./outbox-pack";

/** Work-log 2026-12-19-crew-checkin-old-phone: older WebKit refuses a Blob in IndexedDB, so the outbox stores bytes. */
function item(thumb: boolean): OutboxItem {
  return {
    photoId: "p1",
    kind: thumb ? "portrait" : "check_in",
    stuffyId: "s1",
    label: "Pip",
    full: new Blob([new Uint8Array([0xff, 0xd8, 1, 2, 3])], { type: "image/jpeg" }),
    thumb: thumb ? new Blob([new Uint8Array([0xff, 0xd8, 9])], { type: "image/jpeg" }) : null,
    meta: { photoId: "p1", expectedState: "tagged", takenAt: "2026-12-19T12:00:00.000Z", width: 1, height: 1 },
    createdAt: 1,
    attempts: 0,
    nextAt: 0,
    status: "pending",
    message: null,
  };
}

describe("outbox packing", () => {
  it("stores no Blob at all: only ArrayBuffers and their type", async () => {
    const packed = await packOutboxItem(item(true));
    const blobs = Object.values(packed).filter((v) => v instanceof Blob);
    expect(blobs).toHaveLength(0);
    expect(packed.full).toEqual({ bytes: expect.any(ArrayBuffer), type: "image/jpeg" });
    expect(structuredClone(packed)).toEqual(packed);
  });

  it("round-trips the bytes, the type and every other field", async () => {
    const original = item(true);
    const back = unpackOutboxItem(await packOutboxItem(original));
    expect(back.full).toBeInstanceOf(Blob);
    expect(new Uint8Array(await back.full.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 1, 2, 3]));
    expect(back.full.type).toBe("image/jpeg");
    expect(new Uint8Array(await back.thumb!.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 9]));
    expect({ ...back, full: null, thumb: null }).toEqual({ ...original, full: null, thumb: null });
  });

  it("keeps a missing thumbnail missing, and still reads items an earlier version stored as Blobs", async () => {
    expect((await packOutboxItem(item(false))).thumb).toBeNull();
    const legacy = item(true);
    const back = unpackOutboxItem(legacy);
    expect(back.full).toBe(legacy.full);
  });
});
