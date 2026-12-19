/**
 * The club's Santa's Workshop stickers, PURE and client-safe (work-log
 * 2026-12-19-crew-checkin-old-phone). The 2026 stickers' QR holds
 * `https://westervillelions.org/t/NNNN` and the sticker shows NNNN in print, so a
 * volunteer who types the number must reach the stuffy the QR reaches.
 *
 * Two rules, both narrow on purpose (any other sticker text stays opaque, as
 * DECISION-121 has it):
 *  - a TYPED bare number ("0417", "417", " 04 17 ", "04-17", "#0417") becomes the
 *    sticker link, padded to four digits (`typedSerialToCode`);
 *  - any sticker-shaped text (that link in any case, with or without the scheme or
 *    `www.`, or a bare number) has a SERIAL, the digits without leading zeros
 *    (`stickerSerial`), and the server resolves it to the code a stuffy already
 *    holds with the same serial (`pickStoredSticker`), so a sticker bound by typing
 *    and later scanned, or the other way round, is one sticker.
 */

export const STICKER_LINK_BASE = "https://westervillelions.org/t/";
const SERIAL_PAD = 4;
const MAX_SERIAL_DIGITS = 8;

const LINK = new RegExp(`^(?:(?:https?://)?(?:www\\.)?westervillelions\\.org)?/?t/(\\d{1,${MAX_SERIAL_DIGITS}})/?$`, "i");
const TYPED_SEPARATORS = /[\s\-.]/g;
const TYPED = new RegExp(`^#?(\\d{1,${MAX_SERIAL_DIGITS}})$`);

function typedDigits(text: string): string | null {
  return TYPED.exec(text.replace(TYPED_SEPARATORS, ""))?.[1] ?? null;
}

function withoutLeadingZeros(digits: string): string {
  return digits.replace(/^0+(?=\d)/, "");
}

/** The sticker link for a typed bare number, or null when the text is not one. */
export function typedSerialToCode(text: string): string | null {
  const digits = typedDigits(text);
  return digits === null ? null : `${STICKER_LINK_BASE}${digits.padStart(SERIAL_PAD, "0")}`;
}

/** The serial of sticker-shaped text (no leading zeros), or null for any other code. */
export function stickerSerial(text: string): string | null {
  const t = text.trim();
  const digits = LINK.exec(t)?.[1] ?? typedDigits(t);
  return digits === null ? null : withoutLeadingZeros(digits);
}

/**
 * Which stored code the input means. The input itself when it is stored exactly or is
 * not sticker-shaped; else the one current code with the same serial, else the one
 * retired code with it; when none or more than one match, the input unchanged.
 */
export function pickStoredSticker(code: string, current: readonly string[], retired: readonly string[]): string {
  const serial = stickerSerial(code);
  if (serial === null || current.includes(code)) return code;
  for (const pool of [current, retired]) {
    const hits = [...new Set(pool.filter((c) => stickerSerial(c) === serial))];
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return code;
  }
  return code;
}
