import { describe, expect, it } from "vitest";
import { STICKER_LINK_BASE, pickStoredSticker, stickerSerial, typedSerialToCode } from "./sticker-code";

/** Work-log 2026-12-19-crew-checkin-old-phone: a typed sticker number must reach the stuffy its QR reaches. */
const link = (n: string) => `${STICKER_LINK_BASE}${n}`;

describe("typedSerialToCode", () => {
  it.each([
    ["0417", link("0417")],
    ["417", link("0417")],
    [" 04 17 ", link("0417")],
    ["04-17", link("0417")],
    ["04.17", link("0417")],
    ["#0417", link("0417")],
    ["12345", link("12345")],
  ])("%j becomes the sticker link", (typed, expected) => {
    expect(typedSerialToCode(typed)).toBe(expected);
  });

  it.each(["", "abc", "E2E-X-0001", "04a17", "123456789", "https://westervillelions.org/t/0417", "+417", "4 1 7 x"])("%j is not a bare number", (typed) => {
    expect(typedSerialToCode(typed)).toBeNull();
  });
});

describe("stickerSerial", () => {
  it.each([
    [link("0417"), "417"],
    ["HTTPS://WESTERVILLELIONS.ORG/T/0417", "417"],
    ["http://www.westervillelions.org/t/0417/", "417"],
    ["westervillelions.org/t/0417", "417"],
    ["/t/0417", "417"],
    ["t/417", "417"],
    ["0417", "417"],
    ["0000", "0"],
  ])("%j has serial %j", (text, serial) => {
    expect(stickerSerial(text)).toBe(serial);
  });

  it.each(["https://vendor.example.invalid/t/0417", "https://westervillelions.org/t/0417?x=1", "https://westervillelions.org/s/0417", "E2E-X-0001", "Ab-12"])("%j is not a club sticker", (text) => {
    expect(stickerSerial(text)).toBeNull();
  });
});

describe("pickStoredSticker", () => {
  it("returns the exact code when it is stored", () => {
    expect(pickStoredSticker(link("0417"), [link("0417")], [])).toBe(link("0417"));
  });

  it("resolves a typed number to the code a stuffy holds, whatever its case or padding", () => {
    expect(pickStoredSticker(link("0417"), ["HTTPS://WESTERVILLELIONS.ORG/T/417"], [])).toBe("HTTPS://WESTERVILLELIONS.ORG/T/417");
  });

  it("resolves a scanned link to a code that was bound by typing", () => {
    expect(pickStoredSticker("https://westervillelions.org/t/417", [link("0417")], [])).toBe(link("0417"));
  });

  it("prefers a current code over a retired one, and uses a retired one when nothing holds it", () => {
    expect(pickStoredSticker("417", [link("0417")], ["westervillelions.org/t/417"])).toBe(link("0417"));
    expect(pickStoredSticker(link("0417"), [], ["westervillelions.org/t/417"])).toBe("westervillelions.org/t/417");
  });

  it("leaves the input alone when nothing or more than one code matches, or it is not sticker-shaped", () => {
    expect(pickStoredSticker(link("0418"), [link("0417")], [])).toBe(link("0418"));
    expect(pickStoredSticker(link("0417"), ["westervillelions.org/t/417", "t/0417"], [])).toBe(link("0417"));
    expect(pickStoredSticker("E2E-X-0417", [link("0417")], [])).toBe("E2E-X-0417");
  });
});
