/**
 * Event image transposition helpers — Site Review Fixes Batch 3.
 * docs/work-log/2026-09-04-site-review-fixes.md
 *
 * The admin event form's cropper (`src/components/admin/image-cropper.tsx`)
 * always produces a `data:image/...;base64,...` URI client-side and hands it
 * to the server unchanged. The server is responsible for transposing that
 * data URI into bytes (stored in the `event_images` table) plus a stable,
 * versioned URL (stored in `events.image`) — the bytes themselves never sit
 * in the `events` row. These functions are the pure (no DB, no I/O) half of
 * that transposition, kept separate so they're unit-testable without a
 * database.
 */

export { isImageDataUri, parseImageDataUri, type ParsedImageDataUri } from "@/lib/image-data-uri";

/**
 * Build the versioned, same-origin URL stored in `events.image` after a
 * data: URI has been transposed into the `event_images` table. The `?v=`
 * query param is a pure cache-buster (matched by nothing server-side) —
 * bump it on every replace so browsers/CDNs holding the previous
 * `immutable`-cached response fetch the new bytes under a new URL.
 */
export function buildEventImageUrl(eventId: string, version: number | string): string {
  return `/api/public/events/${eventId}/image?v=${version}`;
}
