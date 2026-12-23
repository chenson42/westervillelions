import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { detectRasterImageType, parseImageDataUri } from "./image-data-uri";

const pad = (head: number[] | string) => {
  const bytes = Buffer.from(head as never, "latin1" as never);
  return Buffer.concat([bytes, Buffer.alloc(Math.max(0, 16 - bytes.length))]);
};
const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';

describe("detectRasterImageType", () => {
  it("recognizes the four raster formats", () => {
    expect(detectRasterImageType(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectRasterImageType(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(detectRasterImageType(pad("GIF89a"))).toBe("image/gif");
    expect(detectRasterImageType(pad("RIFF0000WEBP"))).toBe("image/webp");
  });

  it("refuses SVG, HTML, PDF and short input", () => {
    for (const text of [SVG, "<!doctype html><script></script>", "%PDF-1.7 aaaaaaaa", "GIF"]) {
      expect(detectRasterImageType(Buffer.from(text))).toBeNull();
    }
  });
});

describe("parseImageDataUri", () => {
  it("refuses a script-carrying SVG, whatever type it claims", () => {
    const body = Buffer.from(SVG).toString("base64");
    expect(parseImageDataUri(`data:image/svg+xml;base64,${body}`)).toBeNull();
    expect(parseImageDataUri(`data:image/png;base64,${body}`)).toBeNull();
  });

  it("reports the type of the bytes, not the label", () => {
    const body = pad([0xff, 0xd8, 0xff, 0xe0]).toString("base64");
    expect(parseImageDataUri(`data:image/svg+xml;base64,${body}`)?.contentType).toBe("image/jpeg");
  });
});

describe("every route that stores or serves a browser-supplied image checks its bytes", () => {
  it.each([
    ["src/app/api/members/profile-picture/route.ts", "parseImageDataUri("],
    ["src/app/api/admin/members/[id]/profile-picture/route.ts", "parseImageDataUri("],
    ["src/app/api/public/members/[id]/photo/route.ts", "parseImageDataUri("],
    ["src/app/api/public/events/[id]/image/route.ts", "detectRasterImageType("],
    ["src/app/api/admin/upload/route.ts", "detectRasterImageType("],
  ])("%s", (file, call) => {
    expect(readFileSync(file, "utf8")).toContain(call);
  });
});
