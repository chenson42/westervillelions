import { Art } from "../art";
import type { ArtSlotId } from "../art-slots";
import { TrainMotif } from "../train-motif";

/**
 * Decorative picture-book art for the public collage, reusing the sign-up page's slots.
 * Every piece is empty-alt and hidden in print (`sw-noprint`), so the printable family
 * page and a printed collage are unchanged. Server components, no client JS.
 */

/** The little train on its track along the foot of the blue header. */
export function CollageHeaderTrain() {
  return (
    <div className="sw-noprint pt-2" data-testid="collage-header-train">
      <TrainMotif tone="night" />
    </div>
  );
}

/** The train on its track above the footer text. */
export function CollageFooterTrain() {
  return (
    <div className="sw-noprint mt-12" data-testid="collage-footer-train">
      <TrainMotif tone="light" />
    </div>
  );
}

/** A small picture-book icon above a state message (collapses if the file is not supplied). */
export function CollageStateArt({ id }: { id: Extract<ArtSlotId, "step-photos" | "step-pickup" | "story-art"> }) {
  return (
    <div className="sw-noprint mx-auto mb-4 w-24 empty:hidden sm:w-28" aria-hidden="true">
      <Art id={id} sizes="112px" />
    </div>
  );
}

/** A holly sprig for a chapter card's top corner, drawn like the printed frame's (decorative, print-hidden). */
export function HollySprig({ side }: { side: "left" | "right" }) {
  return (
    <HollySvg
      className={`sw-noprint pointer-events-none absolute top-2 h-7 w-11 sm:top-4 sm:h-12 sm:w-[4.5rem] ${side === "left" ? "left-2 sm:left-4" : "right-2 -scale-x-100 sm:right-4"}`}
    />
  );
}

/**
 * The storybook's holly: the same drawing, but it PRINTS. It is inline SVG (content, not a CSS
 * background), so it survives Chrome's default "Background graphics" off.
 */
export function BookHolly({ side }: { side: "left" | "right" }) {
  return <HollySvg className={`sw-book-holly ${side === "left" ? "sw-book-holly-left" : "sw-book-holly-right"}`} />;
}

function HollySvg({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 80 52" className={className}>
      <path d="M38 30 C 28 16, 14 20, 3 10 C 9 20, 5 26, 11 33 C 18 30, 24 37, 38 30 Z" fill="#2e9a55" stroke="#fbf5e6" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M38 30 C 44 14, 60 12, 77 4 C 71 15, 76 22, 69 30 C 62 27, 54 36, 38 30 Z" fill="#2e9a55" stroke="#fbf5e6" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M38 30 C 30 36, 26 42, 24 50 C 32 46, 36 46, 42 49 C 40 42, 44 36, 38 30 Z" fill="#247a44" stroke="#fbf5e6" strokeWidth="1.5" strokeLinejoin="round" />
      {[
        [34, 33],
        [44, 35],
        [39, 25],
      ].map(([cx, cy]) => (
        <g key={`${cx}-${cy}`}>
          <circle cx={cx} cy={cy} r="5.5" fill="#e0243f" stroke="#fbf5e6" strokeWidth="1.5" />
          <circle cx={cx - 1.8} cy={cy - 1.8} r="1.4" fill="#ffffff" />
        </g>
      ))}
    </svg>
  );
}
