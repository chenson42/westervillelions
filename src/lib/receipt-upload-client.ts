/**
 * Client-only receipt preparation and upload (DECISION-132, R9).
 *
 * The one home of the browser-side decisions for turning a picked file into an
 * uploaded receipt key: image/HEIC detection, resize, the HEIC WASM fallback and
 * the upload error wording. `ReceiptFileInput` (admin) and the member receipts
 * queue both consume it. Never import this from a Server Component.
 *
 * The server's magic-byte check and size cap stay authoritative; nothing here
 * is a trust boundary.
 */

import { computeResizeDimensions, RECEIPT_IMAGE_JPEG_QUALITY } from "@/lib/image-resize";
import {
  classifyHeicDecodeFailure,
  decodeHeicFileToJpegBlob,
  getHeicDecodeFailureMessage,
} from "@/lib/heic-decode";

/** Same cap the upload routes enforce. */
export const RECEIPT_MAX_FILE_BYTES = 10 * 1024 * 1024;

export const RECEIPT_TOO_LARGE_MESSAGE =
  "That file is too large to upload. Photos are shrunk automatically; for a PDF, use a smaller scan.";
export const RECEIPT_NETWORK_MESSAGE =
  "Could not reach the server. Check your connection and try again.";
export const RECEIPT_UPLOAD_FAILED_MESSAGE = "Failed to upload receipt.";

export function isImageFile(file: { type: string; name: string }): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|heic|heif)$/i.test(file.name);
}

/**
 * HEIC/HEIF detection. Browsers that cannot decode HEIC often report an empty
 * MIME type, so both the type and the extension are checked. A HEIC decode
 * failure must never fall back to raw bytes: the server only accepts
 * PDF/JPEG/PNG (docs/work-log/2026-07-21-receipt-heic-support.md).
 */
export function isHeicFile(file: { type: string; name: string }): boolean {
  return (
    file.type === "image/heic" ||
    file.type === "image/heif" ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

export class ReceiptPrepareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReceiptPrepareError";
  }
}

export interface PreparedReceipt {
  blob: Blob;
  displayName: string;
}

export interface PrepareDeps {
  resize: (file: File) => Promise<{ blob: Blob; name: string }>;
  decodeHeic: (file: File) => Promise<Blob>;
}

/**
 * Longest edge 1600 px, JPEG quality 0.82 (src/lib/image-resize.ts holds the
 * math). `createImageBitmap` decodes HEIC natively only on Safari.
 */
async function resizeImage(file: File): Promise<{ blob: Blob; name: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = computeResizeDimensions(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser.");
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", RECEIPT_IMAGE_JPEG_QUALITY),
    );
    if (!blob) throw new Error("Could not process the image.");

    const baseName = file.name.replace(/\.[^./\\]+$/, "") || "receipt";
    return { blob, name: `${baseName}.jpg` };
  } finally {
    bitmap.close();
  }
}

const defaultDeps: PrepareDeps = {
  resize: resizeImage,
  decodeHeic: decodeHeicFileToJpegBlob,
};

/**
 * Shrinks or converts a picked file ready for upload. PDFs pass through. A
 * non-HEIC decode failure falls back to the original file; a HEIC failure is
 * retried through the WASM decoder and otherwise throws
 * `ReceiptPrepareError` (never raw HEIC bytes).
 */
export async function prepareReceiptFile(
  file: File,
  deps: PrepareDeps = defaultDeps,
): Promise<PreparedReceipt> {
  const originalName = file.name || "receipt";
  if (!isImageFile(file)) return { blob: file, displayName: originalName };

  try {
    const resized = await deps.resize(file);
    return { blob: resized.blob, displayName: resized.name };
  } catch {
    if (!isHeicFile(file)) return { blob: file, displayName: originalName };
    try {
      const jpegBlob = await deps.decodeHeic(file);
      const jpegAsFile = new File([jpegBlob], file.name, { type: "image/jpeg" });
      const resized = await deps.resize(jpegAsFile);
      return { blob: resized.blob, displayName: resized.name };
    } catch (wasmErr) {
      throw new ReceiptPrepareError(
        getHeicDecodeFailureMessage(classifyHeicDecodeFailure(wasmErr)),
      );
    }
  }
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { name?: string }).name === "AbortError"
  );
}

/**
 * POSTs one file to a receipt upload route and returns the opaque key. Error
 * wording is plain English; an aborted call rethrows the AbortError untouched
 * so callers can ignore it.
 */
export async function uploadReceipt(
  uploadUrl: string,
  blob: Blob,
  displayName: string,
  signal?: AbortSignal,
): Promise<{ key: string }> {
  const formData = new FormData();
  formData.append("file", blob, displayName);

  let res: Response;
  try {
    res = await fetch(uploadUrl, { method: "POST", body: formData, signal });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new Error(RECEIPT_NETWORK_MESSAGE);
  }

  if (!res.ok) {
    // The hosting platform answers an oversized body with a non-JSON 413.
    const data = await res.json().catch(() => null);
    if (res.status === 413 && !(data && typeof data.error === "string")) {
      throw new Error(RECEIPT_TOO_LARGE_MESSAGE);
    }
    if (data && typeof data.error === "string" && data.error) throw new Error(data.error);
    throw new Error(RECEIPT_UPLOAD_FAILED_MESSAGE);
  }

  const data = await res.json().catch(() => null);
  if (!data || typeof data.key !== "string") throw new Error(RECEIPT_UPLOAD_FAILED_MESSAGE);
  return { key: data.key };
}
