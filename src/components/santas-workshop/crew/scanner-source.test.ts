import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Work-log 2026-12-19-crew-checkin-old-phone: typing the sticker number is offered first, above
 * the camera, with a numeric keyboard; and no crew photo path relies on createImageBitmap
 * alone (older phones lack it) or stores a Blob in IndexedDB (older WebKit refuses one).
 */
const DIR = __dirname;
const read = (f: string) => readFileSync(join(DIR, f), "utf8");

describe("crew scanner and photo paths on older phones", () => {
  it("renders the sticker-number field before the camera", () => {
    const src = read("scanner.tsx");
    const ret = src.slice(src.lastIndexOf("  return ("));
    expect(ret.indexOf("Sticker number")).toBeGreaterThan(-1);
    expect(ret.indexOf("Sticker number")).toBeLessThan(ret.indexOf("<video"));
    expect(ret).toContain('inputMode="numeric"');
  });

  it("only image-decode.ts calls createImageBitmap, and it has an <img> fallback", () => {
    const users = ["qr-decoder.ts", "photo-downscale-browser.ts", "scanner.tsx", "photo-capture.tsx"].filter((f) => read(f).includes("createImageBitmap("));
    expect(users).toEqual([]);
    const decode = read("image-decode.ts");
    expect(decode).toContain('typeof createImageBitmap !== "function"');
    expect(decode).toContain("img.onload");
  });

  it("the IndexedDB outbox writes packed items, never the raw item with its Blobs", () => {
    const idb = read("outbox-idb.ts");
    expect(idb).toContain("packOutboxItem(item)");
    expect(idb).not.toMatch(/s\.put\(item\)/);
  });
});
