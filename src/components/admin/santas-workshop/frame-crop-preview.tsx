"use client";

import { useEffect, useRef, useState } from "react";
import type { FrameItem } from "@/lib/santas-workshop/admin-contract";
import { PHOTO_WINDOW, clampCropPosition, coverCrop } from "@/lib/santas-workshop/frame-layout";
import { BTN_SECONDARY } from "./styles";

const THUMB_W = 200;
const THUMB_H = Math.round((THUMB_W * PHOTO_WINDOW.h) / PHOTO_WINDOW.w);

/** The thumbnail variant of the portrait the export fetches (same photo door, smaller bytes). */
const thumbUrl = (photoUrl: string) => photoUrl.replace("v=full", "v=thumb");

/** "20% toward left or top" / "centred" / "60% toward right or bottom", for the labels and each part's note. */
export function cropSummary(position: number, adjusted: number): string {
  const p = clampCropPosition(position);
  const off = Math.round(Math.abs(p - 0.5) * 200);
  const base = off === 0 ? "centred" : `${off}% toward ${p < 0.5 ? "left or top" : "right or bottom"}`;
  return `crop: ${base}${adjusted > 0 ? `, ${adjusted} adjusted` : ""}`;
}

type Loaded = ImageBitmap | "error";

function Tile({ item, bitmap, position, adjusted, onChange, onReset }: { item: FrameItem; bitmap: Loaded | undefined; position: number; adjusted: boolean; onChange: (v: number) => void; onReset: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fits = bitmap && bitmap !== "error" ? coverCrop(bitmap.width, bitmap.height, PHOTO_WINDOW.w, PHOTO_WINDOW.h, 0.5).w >= bitmap.width - 0.5 && coverCrop(bitmap.width, bitmap.height, PHOTO_WINDOW.w, PHOTO_WINDOW.h, 0.5).h >= bitmap.height - 0.5 : false;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !bitmap || bitmap === "error") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Same function as the export, so the preview cannot disagree with the print.
    const c = coverCrop(bitmap.width, bitmap.height, PHOTO_WINDOW.w, PHOTO_WINDOW.h, position);
    ctx.drawImage(bitmap, c.x, c.y, c.w, c.h, 0, 0, THUMB_W, THUMB_H);
  }, [bitmap, position]);

  return (
    <li className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-gray-100" data-testid="crop-tile">
      <div className="relative">
        {bitmap === "error" ? (
          <div className="flex items-center justify-center rounded-lg bg-gray-50 text-center text-xs text-gray-500" style={{ width: "100%", aspectRatio: `${THUMB_W} / ${THUMB_H}` }}>Could not load this photo</div>
        ) : (
          <canvas ref={ref} width={THUMB_W} height={THUMB_H} className="w-full rounded-lg bg-gray-100" aria-label={`Photo window for ${item.name}`} />
        )}
        {adjusted && <span className="absolute left-1 top-1 rounded bg-lions-gold px-1.5 py-0.5 text-xs font-semibold text-gray-900">Adjusted</span>}
      </div>
      <p className="mt-2 truncate text-sm font-medium text-gray-900">{item.name}</p>
      {fits ? (
        <p className="text-xs text-gray-500">This photo already fits.</p>
      ) : (
        <>
          <input type="range" min={0} max={100} value={Math.round(position * 100)} onChange={(e) => onChange(Number(e.target.value) / 100)} className="mt-1 w-full" aria-label={`Crop position for ${item.name}`} disabled={bitmap === "error"} />
          {adjusted && (
            <button type="button" onClick={onReset} className="text-xs font-semibold text-lions-blue hover:underline focus:outline-none focus:ring-2 focus:ring-lions-blue rounded">
              Reset
            </button>
          )}
        </>
      )}
    </li>
  );
}

export function FrameCropPreview({ items, batch, overrides, onBatch, onOverride, onResetOne, onResetAll }: { items: FrameItem[]; batch: number; overrides: Record<string, number>; onBatch: (v: number) => void; onOverride: (id: string, v: number) => void; onResetOne: (id: string) => void; onResetAll: () => void }) {
  const cache = useRef<Map<string, Loaded>>(new Map());
  const [, bump] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const todo = items.filter((i) => !cache.current.has(i.stuffyId));
    let next = 0;
    async function worker() {
      while (!cancelled) {
        const item = todo[next];
        next += 1;
        if (!item) return;
        try {
          const res = await fetch(thumbUrl(item.photoUrl), { credentials: "include" });
          if (!res.ok) throw new Error("fetch");
          cache.current.set(item.stuffyId, await createImageBitmap(await res.blob()));
        } catch {
          cache.current.set(item.stuffyId, "error");
        }
        if (!cancelled) bump((n) => n + 1);
      }
    }
    for (let k = 0; k < 4; k += 1) void worker();
    return () => {
      cancelled = true;
    };
  }, [items]);

  useEffect(() => {
    const map = cache.current;
    return () => {
      for (const v of map.values()) if (v !== "error") v.close();
      map.clear();
    };
  }, []);

  const adjustedCount = Object.keys(overrides).length;

  return (
    <div className="mt-6 border-t border-gray-100 pt-4" data-testid="crop-controls">
      <h3 className="font-semibold text-gray-900">Crop position</h3>
      <p className="mt-1 text-sm text-gray-600">Slide the photo window in each frame. The pictures below are exactly what will be printed in the photo window.</p>
      <div className="mt-3 max-w-xl">
        <label htmlFor="crop-batch" className="text-sm font-medium text-gray-800">
          All photos: {cropSummary(batch, 0)}
        </label>
        <input id="crop-batch" type="range" min={0} max={100} value={Math.round(batch * 100)} onChange={(e) => onBatch(Number(e.target.value) / 100)} className="mt-1 w-full" />
        <div className="flex justify-between text-xs text-gray-500">
          <span>Left or top</span>
          <span>Right or bottom</span>
        </div>
      </div>
      <p className="mt-2 text-sm text-gray-600">Crop settings are not saved; they apply to this export only. Reloading the page returns every photo to the centre.</p>
      <div className="mt-2 flex items-center gap-3">
        <button type="button" className={BTN_SECONDARY} onClick={onResetAll} disabled={adjustedCount === 0}>
          Reset all adjustments
        </button>
        {adjustedCount > 0 && <span className="text-sm text-gray-600">{adjustedCount} adjusted</span>}
      </div>
      <ul className="mt-4 grid grid-cols-4 gap-3 lg:grid-cols-5 xl:grid-cols-6">
        {items.map((i) => (
          <Tile
            key={i.stuffyId}
            item={i}
            bitmap={cache.current.get(i.stuffyId)}
            position={overrides[i.stuffyId] ?? batch}
            adjusted={i.stuffyId in overrides}
            onChange={(v) => onOverride(i.stuffyId, v)}
            onReset={() => onResetOne(i.stuffyId)}
          />
        ))}
      </ul>
    </div>
  );
}
