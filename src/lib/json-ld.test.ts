import { describe, it, expect } from "vitest";
import { execFileSync } from "child_process";
import { serializeJsonLd } from "./json-ld";

describe("serializeJsonLd", () => {
  it("cannot close the script tag, and parses back to the same data", () => {
    const data = { name: "</script><script>alert(1)</script>", n: 1 };
    const out = serializeJsonLd(data);
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual(data);
  });

  it("is used for every ld+json tag", () => {
    const files = execFileSync("grep", ["-rl", "--include=*.tsx", "application/ld+json", "src"], { encoding: "utf8" })
      .trim()
      .split("\n");
    expect(files.length).toBeGreaterThan(5);
    const raw = execFileSync("sh", ["-c", "grep -rn --include=*.tsx '__html: JSON.stringify' src || true"], { encoding: "utf8" });
    expect(raw).toBe("");
  });
});
