/**
 * Browser half of photo downscaling: decode (image-decode.ts: HEIC, and fallbacks for
 * older phones), draw to a canvas at the planned size, encode JPEG down the quality ladder.
 * The planning is photo-downscale.ts (pure, tested); the limits are
 * photo-limits.ts (shared with the server's validator).
 */

import type { PhotoKind } from "@/lib/santas-workshop/photo-limits";
import { canvasToJpeg, decodeImageFile, type DecodedImage } from "./image-decode";
import { nextEncodeStep, planFor, qualityFor, startEncode, targetDimensions } from "./photo-downscale";

export interface DownscaledPhoto {
  full: Blob;
  width: number;
  height: number;
  thumb: Blob | null;
  thumbWidth: number;
  thumbHeight: number;
}

export class PhotoPrepareError extends Error {
  constructor(public readonly kind: "unreadable" | "too_big") {
    super(kind);
  }
}

async function decode(file: File): Promise<DecodedImage> {
  try {
    return await decodeImageFile(file);
  } catch {
    throw new PhotoPrepareError("unreadable");
  }
}

async function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const b = await canvasToJpeg(canvas, quality);
  if (!b) throw new PhotoPrepareError("unreadable");
  return b;
}

async function encode(
  decoded: DecodedImage,
  limit: { maxLongEdge: number; maxBytes: number },
): Promise<{ blob: Blob; width: number; height: number }> {
  let state = startEncode(limit.maxLongEdge);
  const canvas = document.createElement("canvas");
  for (;;) {
    const size = targetDimensions(decoded.width, decoded.height, state.longEdge);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoPrepareError("unreadable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.drawImage(decoded.source, 0, 0, size.width, size.height);
    const blob = await toBlob(canvas, qualityFor(state));
    const step = nextEncodeStep(state, blob.size, limit.maxBytes);
    if (step.kind === "fits") return { blob, width: size.width, height: size.height };
    if (step.kind === "give_up") throw new PhotoPrepareError("too_big");
    state = step.next;
  }
}

export async function downscalePhoto(file: File, kind: PhotoKind): Promise<DownscaledPhoto> {
  const plan = planFor(kind);
  const decoded = await decode(file);
  try {
    const full = await encode(decoded, plan.full);
    if (!plan.thumb) return { full: full.blob, width: full.width, height: full.height, thumb: null, thumbWidth: 0, thumbHeight: 0 };
    const thumb = await encode(decoded, plan.thumb);
    return { full: full.blob, width: full.width, height: full.height, thumb: thumb.blob, thumbWidth: thumb.width, thumbHeight: thumb.height };
  } finally {
    decoded.close();
  }
}
