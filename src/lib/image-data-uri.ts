/**
 * The one check on image bytes that arrive from a browser and are later served
 * from this site's origin (profile pictures, event images, campaign uploads).
 *
 * The declared type is never trusted: an SVG is a document that can run script
 * in our origin, so the type is read from the bytes and only raster formats
 * pass. Use this when storing AND when serving, so a row stored before the
 * check cannot be served either. Receipts have their own list (they allow PDF):
 * src/lib/receipt-magic-bytes.ts.
 */

export type RasterImageType = "image/jpeg" | "image/png" | "image/webp" | "image/gif";

export const RASTER_IMAGE_EXTENSION: Record<RasterImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** The raster type the bytes really are, or null. */
export function detectRasterImageType(bytes: Uint8Array): RasterImageType | null {
  if (bytes.length < 12) return null;
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(1, 8) === "PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

const DATA_URI_PATTERN = /^data:image\/[^;,]+;base64,([\s\S]+)$/;

export interface ParsedImageDataUri {
  contentType: RasterImageType;
  buffer: Buffer;
}

/**
 * True if `value` looks like a `data:image/...` URI, the shape the image
 * cropper produces. Says nothing about whether the content is acceptable.
 */
export function isImageDataUri(value: string | null | undefined): value is string {
  return typeof value === "string" && value.startsWith("data:image/");
}

/**
 * Parse a base64 image data URI into its bytes and its REAL type. Returns null
 * when it is malformed or is not a JPEG, PNG, WebP or GIF.
 */
export function parseImageDataUri(value: string): ParsedImageDataUri | null {
  const match = DATA_URI_PATTERN.exec(value);
  if (!match) return null;
  const buffer = Buffer.from(match[1], "base64");
  const contentType = detectRasterImageType(buffer);
  return contentType ? { contentType, buffer } : null;
}
