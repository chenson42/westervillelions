/** Validation for links an administrator types and the public then follows. */

function parseHttpUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/** A path on this site ("/events") or a full http(s) address. Never `javascript:` or `//host`. */
export function isSafeLink(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const link = value.trim();
  if (/^\/(?![/\\])/.test(link)) return true;
  return parseHttpUrl(link) !== null;
}

/** An https address on zeffy.com. */
export function isZeffyLink(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const url = parseHttpUrl(value.trim());
  return url?.protocol === "https:" && (url.hostname === "zeffy.com" || url.hostname.endsWith(".zeffy.com"));
}
