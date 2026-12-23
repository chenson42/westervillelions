import { describe, it, expect } from "vitest";
import { isSafeLink, isZeffyLink } from "./link-input";

describe("isSafeLink", () => {
  it.each(["/", "/white-cane", "https://example.com/a?b=1", "http://example.com"])("accepts %s", (v) =>
    expect(isSafeLink(v)).toBe(true));
  it.each(["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", "//evil.example", "/\\evil.example", "white-cane", "", null])(
    "refuses %s", (v) => expect(isSafeLink(v)).toBe(false));
});

describe("isZeffyLink", () => {
  it.each(["https://www.zeffy.com/en-US/donation-form/x", "https://zeffy.com/embed/x"])("accepts %s", (v) =>
    expect(isZeffyLink(v)).toBe(true));
  it.each(["http://www.zeffy.com/x", "https://zeffy.com.evil.example/x", "https://notzeffy.com/x", "javascript:alert(1)//zeffy.com", undefined])(
    "refuses %s", (v) => expect(isZeffyLink(v)).toBe(false));
});
