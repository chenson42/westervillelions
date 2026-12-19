import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CollageGallery } from "@/components/santas-workshop/collage/collage-gallery";
import { CollageFooterTrain, CollageHeaderTrain, CollageStateArt, HollySprig } from "@/components/santas-workshop/collage/collage-decor";
import { getCollage } from "@/lib/santas-workshop/collage-queries";
import { CONTACT_EMAIL } from "@/components/santas-workshop/copy";
import { easternDateString } from "@/lib/eastern-date";
import { workshopNow } from "@/lib/santas-workshop/clock";
import { BOOK_COPY, COLLAGE_COPY, COLLAGE_REMOVAL_HREF, pendingBody, pendingHeadline, sceneTag } from "@/lib/santas-workshop/collage-ui";

// Read from the database on every request, so a hide or an unpublish is never held by a page cache.
// Images carry the one accepted 5-minute browser window (private, max-age=300) from the photo door.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: COLLAGE_COPY.title,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

// The collage is a quiet page of its own: no site menu, no footer, only the club name above.
const HIDE_SITE_CHROME = "body > header, body > footer { display: none !important; }";

export default async function CollagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await getCollage(token);
  if (!view) notFound();

  const group = view.tiles.filter((t) => t.kind === "group");
  const portraits = view.tiles.filter((t) => t.kind === "portrait");
  // Group ordinals run on through the storyline so every alt text is unique ("Group picture 4").
  const sceneStarts: number[] = [];
  let otherStart = 0;
  for (const scene of view.scenes) {
    sceneStarts.push(otherStart);
    otherStart += scene.tiles.length;
  }
  const today = easternDateString(workshopNow(process.env, new Date()));

  return (
    <div className="sw-collage-root sw-snow-bg min-h-screen">
      <style>{HIDE_SITE_CHROME}</style>
      <header className="relative overflow-hidden bg-gradient-to-br from-lions-blue to-lions-blue-dark text-white print:bg-none print:bg-white print:text-black">
        <div className="sw-snowfall sw-noprint" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-4 py-8 text-center sm:py-12">
          <p className="text-sm uppercase tracking-widest text-lions-gold">{COLLAGE_COPY.siteName}</p>
          <h1 className="sw-display mt-2 text-4xl font-bold sm:text-6xl">{COLLAGE_COPY.title}</h1>
        </div>
        <CollageHeaderTrain />
      </header>
      <div className="sw-candy-strip sw-noprint" aria-hidden="true" />

      <div className="mx-auto max-w-5xl px-3 py-8 sm:px-4 sm:py-10">
        {view.practice && (
          <p className="mb-6 rounded-lg bg-lions-gold/20 p-3 text-center text-sm font-semibold text-gray-900" role="note">
            {COLLAGE_COPY.practice}
          </p>
        )}

        {view.state === "pending" && (
          <section className="rounded-2xl bg-white p-8 text-center shadow-sm" aria-labelledby="state-heading">
            <CollageStateArt id="step-photos" />
            <h2 id="state-heading" className="sw-display text-2xl font-bold text-gray-900">
              {pendingHeadline(view.arrivesOn, today)}
            </h2>
            <p className="mt-2 text-gray-600">{pendingBody(view.arrivesOn, today)}</p>
          </section>
        )}

        {view.state === "removed" && (
          <section className="rounded-2xl bg-white p-8 text-center shadow-sm" aria-labelledby="state-heading">
            <CollageStateArt id="step-pickup" />
            <h2 id="state-heading" className="sw-display text-2xl font-bold text-gray-900">
              {COLLAGE_COPY.removed}
            </h2>
            <p className="mt-2 text-gray-600">{COLLAGE_COPY.removedBody}</p>
          </section>
        )}

        {view.state === "live" && (
          <div className="space-y-10 sm:space-y-14">
            {view.scenes.length === 0 && view.tiles.length === 0 && (
              <div className="rounded-2xl bg-gray-50 p-10 text-center text-gray-500">
                <CollageStateArt id="story-art" />
                {COLLAGE_COPY.emptyLive}
              </div>
            )}
            {(view.scenes.length > 0 || view.tiles.length > 0) && (
              <div className="sw-noprint space-y-4 text-center">
                <p className="text-lg text-gray-700">{view.scenes.length > 0 ? COLLAGE_COPY.introScenes : COLLAGE_COPY.intro}</p>
                {view.scenes.length > 0 && (
                  <Link
                    href={`/santas-workshop/c/${token}/book`}
                    className="inline-flex min-h-[44px] items-center rounded-lg bg-lions-gold px-6 py-3 font-semibold text-lions-blue-dark transition hover:bg-lions-gold-dark focus:outline-none focus:ring-2 focus:ring-lions-blue"
                  >
                    {BOOK_COPY.link} &rarr;
                  </Link>
                )}
              </div>
            )}
            {view.scenes.map((scene, i) => (
              <Chapter key={i} headingId={`scene-${i}-heading`} heading={scene.title} tag={sceneTag(i)} caption={scene.caption}>
                <CollageGallery tiles={scene.tiles} kind="group" startIndex={sceneStarts[i]} testId="collage-scene" />
              </Chapter>
            ))}
            {group.length > 0 && (
              <Chapter headingId="group-heading" heading={view.scenes.length > 0 ? COLLAGE_COPY.otherHeading : COLLAGE_COPY.groupHeading}>
                <CollageGallery tiles={group} kind="group" startIndex={otherStart} />
              </Chapter>
            )}
            {portraits.length > 0 && (
              <Chapter headingId="portrait-heading" heading={COLLAGE_COPY.portraitHeading}>
                <CollageGallery tiles={portraits} kind="portrait" />
              </Chapter>
            )}
          </div>
        )}

        <CollageFooterTrain />
        <footer className="sw-print-footer mt-6 space-y-1 border-t border-gray-200 pt-6 text-center text-sm text-gray-600">
          <p>{COLLAGE_COPY.stuffiesOnly}</p>
          <p>
            {COLLAGE_COPY.removalLead}{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-lions-blue hover:underline focus:outline-none focus:ring-2 focus:ring-lions-blue rounded">
              {CONTACT_EMAIL}
            </a>{" "}
            {COLLAGE_COPY.removalTail}{" "}
            <Link href={COLLAGE_REMOVAL_HREF} className="sw-noprint font-semibold text-lions-blue hover:underline focus:outline-none focus:ring-2 focus:ring-lions-blue rounded">
              {COLLAGE_COPY.removalLink}
            </Link>
          </p>
        </footer>
      </div>
    </div>
  );
}

/**
 * One chapter of the storyline: a candy-stripe card, green and gold like the printed frames.
 * Scene title and caption are only ever text nodes here (never an attribute); the section is
 * labelled by its heading id. A documented exception to the card rule: the outer card is
 * rounded-2xl, the inner pine panel is inset by the stripe (work-log 2026-12-19-collage-festive-look).
 */
function Chapter({
  headingId,
  heading,
  tag,
  caption = null,
  children,
}: {
  headingId: string;
  heading: string;
  tag?: string;
  caption?: string | null;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={headingId} className="sw-chapter">
      <div className="sw-chapter-inner px-3 pb-2 pt-6 sm:px-8 sm:pb-5 sm:pt-8">
        <HollySprig side="left" />
        <HollySprig side="right" />
        <div className="mb-6 text-center sm:px-20">
          {tag && <span className="sw-scene-tag">{tag}</span>}
          <h2 id={headingId} className="sw-display mt-3 text-3xl font-bold text-lions-gold sm:text-4xl">
            {heading}
          </h2>
          {caption !== null && <p className="sw-scene-caption mx-auto mt-3 max-w-2xl text-lg">{caption}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}
