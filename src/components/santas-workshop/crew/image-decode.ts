/**
 * Decoding a photo file in the browser, for both the photo downscaler and "Scan from a
 * photo" (work-log 2026-12-19-crew-checkin-old-phone). Older phones lack pieces this
 * used to assume, so every step has a fallback:
 *  - HEIC goes through the existing helper first;
 *  - `createImageBitmap` (missing before Safari 15, and refusing the
 *    `imageOrientation` option in older engines) falls back to an <img>;
 *  - the <img> waits on `onload`, not `img.decode()`, which older engines lack.
 */

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

export class ImageDecodeError extends Error {
  constructor() {
    super("unreadable");
  }
}

export function isHeic(file: Blob & { name?: string }): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name ?? "");
}

async function viaBitmap(blob: Blob): Promise<DecodedImage | null> {
  if (typeof createImageBitmap !== "function") return null;
  try {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    return null;
  }
}

function viaImg(blob: Blob): Promise<DecodedImage> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        URL.revokeObjectURL(url);
        reject(new ImageDecodeError());
        return;
      }
      // Current engines apply EXIF orientation when an <img> is drawn to a canvas.
      resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageDecodeError());
    };
    img.src = url;
  });
}

/** Decodes a photo file; throws ImageDecodeError when no path can read it. */
export async function decodeImageFile(file: Blob & { name?: string }): Promise<DecodedImage> {
  let blob: Blob = file;
  if (isHeic(file)) {
    try {
      const { decodeHeicFileToJpegBlob } = await import("@/lib/heic-decode");
      blob = await decodeHeicFileToJpegBlob(file as File);
    } catch {
      // Some phones label a JPEG as HEIC, and some browsers decode HEIC natively: try the bytes as they are.
      blob = file;
    }
  }
  return (await viaBitmap(blob)) ?? viaImg(blob);
}

/** canvas.toBlob, with a toDataURL fallback for engines that lack it. Resolves null when the canvas cannot be encoded. */
export function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  if (typeof canvas.toBlob === "function") {
    return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", quality));
  }
  try {
    const url = canvas.toDataURL("image/jpeg", quality);
    const comma = url.indexOf(",");
    if (!url.startsWith("data:image/jpeg") || comma < 0) return Promise.resolve(null);
    const bin = atob(url.slice(comma + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return Promise.resolve(new Blob([bytes], { type: "image/jpeg" }));
  } catch {
    return Promise.resolve(null);
  }
}
