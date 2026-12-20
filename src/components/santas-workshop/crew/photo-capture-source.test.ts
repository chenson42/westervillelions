/** Source scans: a captured photo is sent at once, with no confirm step a volunteer can miss. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const capture = readFileSync(join(__dirname, "photo-capture.tsx"), "utf8");

describe("photo capture sends on pick", () => {
  it("has no 'Use photo' button, preview or held file", () => {
    expect(capture).not.toContain("Use photo");
    expect(capture).not.toContain("useLabel");
    expect(capture).not.toMatch(/createObjectURL|<img/);
    expect(capture).not.toContain("useState");
  });
  it("both inputs hand the file to onUse from their change handler", () => {
    expect(capture.match(/onChange=\{\(e\) => picked\(e\.target\.files\?\.\[0\]\)\}/g)?.length).toBe(2);
    expect(capture).toMatch(/function picked\([^)]*\) \{[\s\S]*?if \(file\) onUse\(file\);/);
  });
  it("clears both inputs so a second shot fires change again", () => {
    expect(capture).toContain('if (input.current) input.current.value = "";');
    expect(capture).toContain('if (library.current) library.current.value = "";');
  });
});
