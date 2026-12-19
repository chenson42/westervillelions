"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { collagePhotoPath, type CollageTile } from "@/lib/santas-workshop/collage-contract";
import { COLLAGE_COPY, publicTileAlt } from "@/lib/santas-workshop/collage-ui";

/**
 * The public collage grid. Receives photo ids and a kind only (no names, no captions).
 * Group pictures sit in a red string of lights, in a masonry of one column on phones and
 * two from 640 px (an odd count gives the first picture the whole width); portraits are
 * tilted polaroids. Phones load the 480 px thumb only; from 768 px a group picture loads
 * the full variant, since it is drawn wider than the thumb. Thumbs lazy-load with width and
 * height so nothing jumps; a tap opens the full picture; a picture the store cannot serve
 * shows a quiet placeholder instead of a broken icon.
 */
export function CollageGallery({
  tiles,
  kind,
  startIndex = 0,
  testId,
}: {
  tiles: CollageTile[];
  kind: "group" | "portrait";
  /** Ordinal offset so alt text ("Group picture 4") stays unique across storyline sections. */
  startIndex?: number;
  testId?: string;
}) {
  const [open, setOpen] = useState<{ id: string; alt: string } | null>(null);
  const group = kind === "group";
  const featureFirst = group && tiles.length % 2 === 1;
  return (
    <>
      <ul
        className={`sw-collage-grid ${group ? "sw-masonry" : "sw-polaroids grid grid-cols-2 gap-x-5 gap-y-7 pt-2 sm:grid-cols-3 lg:grid-cols-4"}`}
        data-testid={testId ?? `collage-${kind}`}
      >
        {tiles.map((t, i) => (
          <Tile
            key={t.id}
            id={t.id}
            kind={kind}
            feature={featureFirst && i === 0}
            alt={publicTileAlt(kind, startIndex + i)}
            onOpen={() => setOpen({ id: t.id, alt: publicTileAlt(kind, startIndex + i) })}
          />
        ))}
      </ul>
      <Dialog.Root open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80" />
          <Dialog.Content className="fixed inset-0 z-50 flex items-center justify-center p-4 focus:outline-none" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">{open?.alt ?? "Photo"}</Dialog.Title>
            {open && (
              // eslint-disable-next-line @next/next/no-img-element -- served by the photo door
              <img src={collagePhotoPath(open.id, "full")} alt={open.alt} className="max-h-[85vh] max-w-full rounded-lg object-contain" />
            )}
            <Dialog.Close className="absolute right-3 top-3 min-h-[44px] rounded-lg bg-white px-4 py-2 text-sm font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-lions-gold">
              {COLLAGE_COPY.close}
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function Tile({ id, kind, alt, feature, onOpen }: { id: string; kind: "group" | "portrait"; alt: string; feature: boolean; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  const group = kind === "group";
  return (
    <li className={`sw-collage-tile${feature ? " sw-feature" : ""}`}>
      <button type="button" onClick={onOpen} disabled={broken} className={group ? "sw-lights" : "sw-polaroid"}>
        {broken ? (
          <span className="sw-photo-missing">{COLLAGE_COPY.tileMissing}</span>
        ) : group ? (
          <picture>
            <source media="(min-width: 768px)" srcSet={collagePhotoPath(id, "full")} />
            <img
              src={collagePhotoPath(id, "thumb")}
              alt={alt}
              width={480}
              height={360}
              loading="lazy"
              decoding="async"
              onError={() => setBroken(true)}
            />
          </picture>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- served by the photo door, not a static asset
          <img src={collagePhotoPath(id, "thumb")} alt={alt} width={360} height={360} loading="lazy" decoding="async" onError={() => setBroken(true)} />
        )}
      </button>
    </li>
  );
}
