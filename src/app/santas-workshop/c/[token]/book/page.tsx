import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BookPrintButton } from "@/components/santas-workshop/collage/book-print-button";
import { CONTACT_EMAIL } from "@/components/santas-workshop/copy";
import { bookAvailable, bookPages } from "@/lib/santas-workshop/book-model";
import { getCollage } from "@/lib/santas-workshop/collage-queries";
import { collagePhotoPath } from "@/lib/santas-workshop/collage-contract";
import { BOOK_COPY, COLLAGE_COPY, publicTileAlt, sceneTag } from "@/lib/santas-workshop/collage-ui";
import { Art } from "@/components/santas-workshop/art";
import { BookHolly } from "@/components/santas-workshop/collage/collage-decor";

// Same posture as the collage: read on every request, never indexed, no referrer.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: COLLAGE_COPY.title,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/*
 * The book is made to be printed, and Chrome prints with "Background graphics" OFF by default,
 * which drops every CSS background colour and image. So everything that makes a page festive is
 * a BORDER, an inline SVG or an <img>, never a background: the candy-stripe edge is a red dashed
 * border, the green-and-gold frame is solid and double borders, the string of lights round each
 * picture is a gold dotted border, the holly is inline SVG, the train an image.
 * A scene with more than four pictures continues on the next page (bookPages splits it).
 * Sizes in print are millimetres on a Letter sheet (279.4 mm tall). iPhone printing
 * adds the printer's own margins, and adds any @page margin on top of them: a 278 mm page and then
 * a 240 mm page inside 10 mm @page margins (260 mm) both spilled onto a second sheet on an iPhone
 * and HP printer (2026-12-19). So @page margin is 0 and each page needs 233 mm in all (8 mm top
 * padding + a fixed 225 mm sheet, overflow hidden), which still fits with printer margins of up
 * to about 23 mm top and bottom. That is the Safari size (iPhone, iPad and Mac, detected with
 * @supports font: -apple-system-body); other browsers honour @page margin: 0 and get a 269 mm page
 * that fills the sheet, since 233 mm left 46 mm of blank paper at the bottom in desktop Chrome.
 */
const BOOK_CSS = `
body > header, body > footer { display: none !important; }
.sw-book-page { padding: 4px; }
.sw-book-sheet { border: 9px dashed #b3122b; border-radius: 18px; padding: 4px; background: #fff; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.sw-book-inner { position: relative; border: 5px solid #0b4a2a; border-radius: 10px; padding: 28px 18px 22px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.sw-book-inner::before { content: ""; position: absolute; inset: 4px; border: 2px solid #f9b222; border-radius: 6px; pointer-events: none; }
.sw-book-holly { position: absolute; top: 10px; width: 64px; height: 42px; }
.sw-book-holly-left { left: 12px; }
.sw-book-holly-right { right: 12px; transform: scaleX(-1); }
.sw-book-tag { display: inline-block; border: 2px solid #f9b222; border-radius: 9999px; padding: 1px 12px; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: #0b4a2a; }
.sw-book-grid { display: grid; gap: 16px; margin-top: 20px; grid-template-columns: minmax(0, 1fr); }
.sw-book-figure { display: flex; justify-content: center; align-items: flex-start; break-inside: avoid; page-break-inside: avoid; }
.sw-book-lights { display: inline-block; max-width: 100%; border: 3px solid #b3122b; border-radius: 10px; padding: 3px; }
.sw-book-bulbs { display: block; border: 5px dotted #f9b222; border-radius: 6px; padding: 3px; }
.sw-book-img { display: block; width: auto; max-width: 100%; height: auto; max-height: 70vh; border-radius: 3px; }
@media (min-width: 640px) {
  .sw-book-many { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sw-book-many .sw-book-feature { grid-column: 1 / -1; }
  .sw-book-many .sw-book-img { max-height: 45vh; }
}
@media print {
  @page { size: Letter; margin: 0; }
  html, body { background: #fff !important; }
  .sw-noprint { display: none !important; }
  .sw-book-page { break-before: page; page-break-before: always; padding: 8mm 8mm 0; margin: 0 !important; box-shadow: none !important; border-radius: 0 !important; }
  .sw-book-cover { break-before: auto; page-break-before: auto; }
  .sw-book-sheet { border-width: 2.6mm; border-radius: 4mm; padding: 1.2mm; height: 225mm; overflow: hidden; box-decoration-break: slice; -webkit-box-decoration-break: slice; }
  .sw-book-inner { border-width: 1.4mm; border-radius: 2.5mm; padding: 9mm 8mm 7mm; height: 100%; min-height: 0 !important; overflow: hidden; box-decoration-break: slice; -webkit-box-decoration-break: slice; }
  .sw-book-holly { top: 3mm; width: 22mm; height: 14mm; }
  .sw-book-holly-left { left: 4mm; }
  .sw-book-holly-right { right: 4mm; }
  .sw-book-page h1, .sw-book-page h2 { break-after: avoid; page-break-after: avoid; }
  /* The pictures sit in the middle of the space under the heading, so a single wide picture is not stranded at the top. */
  .sw-book-scene .sw-book-inner { display: flex; flex-direction: column; }
  .sw-book-grid { gap: 6mm; margin-top: 6mm; flex: 1 0 auto; align-content: center; }
  .sw-book-lights { border-width: 0.7mm; padding: 0.8mm; border-radius: 2.5mm; }
  .sw-book-bulbs { border-width: 1.5mm; padding: 0.8mm; border-radius: 1.5mm; }
  .sw-book-n1 .sw-book-img { max-height: 145mm; }
  .sw-book-n2 .sw-book-img { max-height: 66mm; }
  .sw-book-many { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sw-book-many .sw-book-feature { grid-column: 1 / -1; }
  .sw-book-many .sw-book-img { max-height: 60mm; }
  .sw-book-many .sw-book-feature .sw-book-img { max-height: 68mm; }
  /* Every browser but Safari (iPhone, iPad and Mac) honours @page margin: 0, so the page can fill the sheet: 10 mm top + 259 mm. */
  @supports not (font: -apple-system-body) {
    .sw-book-page { padding-top: 10mm; }
    .sw-book-sheet { height: 259mm; }
    .sw-book-n1 .sw-book-img { max-height: 175mm; }
    .sw-book-n2 .sw-book-img { max-height: 80mm; }
    .sw-book-many .sw-book-img { max-height: 72mm; }
    .sw-book-many .sw-book-feature .sw-book-img { max-height: 82mm; }
  }
}
`;

/** Layout by picture count: one picture fills the page, two stack, three or more go two across (an odd first picture spans both). */
function gridClass(n: number): string {
  if (n === 1) return "sw-book-n1";
  if (n === 2) return "sw-book-n2";
  return "sw-book-many";
}

export default async function BookPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await getCollage(token);
  if (!view) notFound();
  const pages = bookAvailable(view) ? bookPages(view.scenes) : [];
  if (pages.length === 0) redirect(`/santas-workshop/c/${token}`);

  return (
    <div className="min-h-screen bg-gray-100 py-6 sm:py-10 print:bg-white print:py-0">
      <style>{BOOK_CSS}</style>
      <div className="sw-noprint mx-auto mb-8 max-w-3xl px-4">
        <Link
          href={`/santas-workshop/c/${token}`}
          className="inline-flex min-h-[44px] items-center text-lions-blue hover:underline focus:outline-none focus:ring-2 focus:ring-lions-blue rounded"
        >
          &larr; {BOOK_COPY.back}
        </Link>
        {view.practice && (
          <p className="mt-3 rounded-lg bg-lions-gold/20 p-3 text-center text-sm font-semibold text-gray-900" role="note">
            {COLLAGE_COPY.practice}
          </p>
        )}
        <div className="mt-4 rounded-2xl bg-white p-6 text-center shadow-sm sm:p-8">
          <BookPrintButton />
          <div className="mx-auto mt-5 max-w-md space-y-2 text-sm text-gray-600">
            <p>{BOOK_COPY.desktopHint}</p>
            <p>{BOOK_COPY.iphoneHint}</p>
            <p>{BOOK_COPY.loadsAll}</p>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-3xl space-y-8 px-4 print:max-w-none print:space-y-0 print:px-0">
        <section className="sw-book-page sw-book-cover" aria-labelledby="book-title">
          <div className="sw-book-sheet">
            <div className="sw-book-inner flex min-h-[28rem] flex-col items-center justify-center text-center">
              <BookHolly side="left" />
              <BookHolly side="right" />
              <p className="text-sm uppercase tracking-widest text-lions-blue print:text-base">{COLLAGE_COPY.siteName}</p>
              <h1 id="book-title" className="sw-display mt-3 text-4xl font-bold text-[#0b4a2a] sm:text-5xl print:text-6xl">
                {COLLAGE_COPY.title}
              </h1>
              <p className="mt-4 text-lg text-gray-700 print:text-xl">{BOOK_COPY.coverLine}</p>
              <Art id="train" className="mt-10 w-64 sm:w-80 print:w-[120mm]" sizes="480px" />
            </div>
          </div>
        </section>

        {pages.map((page, i) => (
          <section key={i} className="sw-book-page sw-book-scene" aria-labelledby={`book-scene-${i}-heading`}>
            <div className="sw-book-sheet">
              <div className="sw-book-inner">
                <BookHolly side="left" />
                <BookHolly side="right" />
                <div className="text-center">
                  <span className="sw-book-tag">{sceneTag(i)}</span>
                  <h2 id={`book-scene-${i}-heading`} className="sw-display mt-2 text-3xl font-bold text-[#0b4a2a] print:text-4xl">
                    {page.title}
                  </h2>
                  {page.caption !== null && <p className="mx-auto mt-2 max-w-xl text-gray-700 print:text-lg">{page.caption}</p>}
                </div>
                <ul className={`sw-book-grid ${gridClass(page.photoIds.length)}`} data-testid="book-scene">
                  {page.photoIds.map((id, j) => (
                    <li key={id} className={`sw-book-figure${page.photoIds.length % 2 === 1 && page.photoIds.length > 1 && j === 0 ? " sw-book-feature" : ""}`}>
                      <span className="sw-book-lights">
                        <span className="sw-book-bulbs">
                          {/* eslint-disable-next-line @next/next/no-img-element -- served by the photo door */}
                          <img src={collagePhotoPath(id, "full")} alt={publicTileAlt("group", page.startIndex + j)} loading="eager" className="sw-book-img" />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        ))}

        <section className="sw-book-page sw-book-end">
          <div className="sw-book-sheet">
            <div className="sw-book-inner flex min-h-[18rem] flex-col items-center justify-center text-center text-sm text-gray-700 print:text-base">
              <BookHolly side="left" />
              <BookHolly side="right" />
              <p className="sw-display text-2xl font-bold text-[#0b4a2a] print:text-3xl">{BOOK_COPY.closing}</p>
              <p className="mt-4">{COLLAGE_COPY.stuffiesOnly}</p>
              <p className="mt-2 max-w-md">
                {COLLAGE_COPY.removalLead} {CONTACT_EMAIL} {COLLAGE_COPY.removalTail}
              </p>
              <p className="mt-2">{BOOK_COPY.savedCopy}</p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
