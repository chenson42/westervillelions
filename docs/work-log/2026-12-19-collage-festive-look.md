# Collage festive look — Work Log

> **Slug:** `2026-12-19-collage-festive-look`
> **Surface:** public (`/santas-workshop/c/<token>`)
> **Permission(s):** none (the page is "anyone with the link"; no gate changes)
> **Estimated complexity:** small (styling of one page and its client island; no schema, no API, no new dependency)
> **Pipeline mode:** Accelerated: Phase 2 skipped (no new directory, dependency, data path or invariant touched; see rationale below). Phases 1, 3, 5 and 6 run inline by the session that did the work, recorded here.

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst (inline) | Done | READY WITH NOTES | 2026-12-19 |
| 2 — Architectural review | architect | **Skipped** | n/a (rationale below) | 2026-12-19 |
| 3 — Technical design | tech-lead (inline) | Done | Design complete, implementer: full-stack (inline) | 2026-12-19 |
| 4 — Implementation | full-stack (inline) | Done | Gates green | 2026-12-19 |
| 5 — Verification | qa (inline) | Done | PASS | 2026-12-19 |
| 6 — Shipped vs intent | analyst (inline) | Done | SHIP IT (user approved for production, relayed by the orchestrating session) | 2026-12-19 |

Not committed, not pushed: the orchestrating session runs one combined `/pre-push` and push with the crop-slider and crew check-in work.

**Scope added after the first screenshot (user, via the orchestrating session, same day):** (a) the printed storybook `/santas-workshop/c/<token>/book` made into a real picture book (large pictures, festive frame, prints well with Chrome's default "Background graphics" off, one scene per Letter page); (b) the spacing of the storybook's Save as PDF button. Routed as absorbed: no schema, no API, no new page, no permission; the book still reads only `getCollage()`.

---

# Phase 1 — Functional Refinement

**Request (chair, after the 2026 event):** the published collage "feels a little bland". Bigger pictures for sure; maybe festive tiles like the printed frames (candy-stripe border, green and gold, a lights ring), a masonry or polaroid layout, or a scene-by-scene storyline feel.

**What the live page was (read 2026-12-19, public link, no admin access):** 8 scenes, one picture each; every picture a 480 px thumb inside a 4:3 box with `object-contain`, one third of the page width on desktop, so 16:9 photos were small and letterboxed in grey.

**User verbs:** a family (anonymous, on a phone from the frame's QR) scrolls the day, taps a picture to see it bigger, downloads the storybook. Nothing else changes.

**Must not change:** the one visibility rule (`getCollage()` → `decidePhotoAccess({ kind: 'public' })`, no page filter), the DTO (photo id, kind, scene title and caption), ordinal alt text, scene order then Other/Group pictures then portraits, zero-scene markup (`Group pictures`, `collage-group`, no scene markup), noindex / no-referrer / force-dynamic, `private, max-age=300` images, the storybook, the family page (it shares `sw-collage-root`), print.

**Notes:** (1) the brand is blue and gold; the frames' red appears only as the candy stripe and the lights ring, exactly as on the printed frame. (2) Phone page weight: full variants are up to 1920 px / 1 MB (group) and 2400 px / 1.5 MB (portrait), so phones must not load them in the grid.

VERDICT: READY WITH NOTES.

# Phase 2 — Skipped

No new directory, module, dependency, server code, query, route, header or permission. One CSS file (page-scoped), the page, its client island, one copy module. The visibility path is untouched (no import added to the page). Skipped on that basis.

# Phase 3 — Technical Design

**Rulings that differ from Phase 1/2:** none.

- **Header:** existing blue gradient, centred larger title, the existing `sw-snowfall` layer (moves only under `prefers-reduced-motion: no-preference`), the train, then a thin candy stripe.
- **Intro:** fixed copy "The whole day, scene by scene. Tap any picture to see it bigger." (or "Tap any picture to see it bigger." with no scenes); the storybook link becomes a gold button (`rounded-lg`), still only when live with scenes.
- **Chapter card per section** (each scene, Other/Group pictures, Stuffy portraits): candy-stripe edge, pine panel with a gold inner line and faint snow, holly sprigs (inline SVG, `aria-hidden`, print-hidden) in the top corners, a gold "Scene N" tag (ordinal only, outside the `h2`, so the heading's accessible name stays the title), title in gold display type, caption in cream. Scene title and caption stay text nodes only.
- **Group pictures:** each in a "string of lights" (red ring with gold bulbs; `background-repeat: space` puts the first and last bulb of each side on the ring at any size; a masked twinkle layer only when motion is allowed). Masonry with CSS columns: one column on phones, two from 640 px; an odd count gives the first picture `column-span: all`. Natural aspect ratio (no crop), height capped at 78vh with tall pictures matted in pine.
- **Image weight:** `<picture>` with `<source media="(min-width: 768px)" srcset=full>`, `<img src=thumb>`. Phones load the 480 px thumb only (as before); tablets and desktops, where a picture is drawn 420–880 px wide, load the full variant (lazy). The lightbox already loaded full on tap.
- **Portraits:** tilted polaroids (white card, gold tape, square `object-cover` crop like the frame's near-square window), thumb only at every width; 2/3/4 columns.
- **Print:** every festive layer is reset in `@media print`; the existing 3-column print grid still applies (`columns` does not affect the grid it forces).
- **Card rule exception (documented here):** the chapter's outer card is `rounded-2xl`; the inner pine panel, the lights ring and the polaroid use smaller radii because they are inset frames, not cards. The red is the printed frame's `#b3122b` as a CSS custom property, not a theme token (`lions-red` stays unused).
- **Unit tests to write:** chapter cards and scene tags (tag outside the `h2`), holly SVG decorative and print-hidden, phones-thumb-only `<source>` for groups and no full variant for portraits, odd-count feature tile, print resets present and the twinkle inside the reduced-motion guard.

## Storybook addendum (design)

- **Print-safe festive frame:** everything essential is a border, inline SVG or `<img>`, never a CSS background, because Chrome prints with background graphics off by default. Candy-stripe edge = red `dashed` border; green frame = solid border; gold line = a bordered `::before`; the lights round each picture = a red solid border plus a gold `dotted` border ("bulbs"); holly = inline SVG (`BookHolly`, a printing twin of the collage's print-hidden `HollySprig`, same drawing); train on the cover = the existing art image. Frames use `box-decoration-break: clone` so a scene that runs onto a second sheet keeps its frame.
- **Layout by picture count:** 1 = one picture as wide as the page (up to 180 mm tall); 2 = stacked (84 mm each); 3+ = two across (78 mm), an odd first picture spans both (88 mm). Pictures are centred in the space under the heading and keep their own shape (no crop, no letterbox box).
- **Letter arithmetic:** 6 mm page padding → 266 mm sheet; 2.6 mm border + 1.2 mm padding → 258.4 mm; the inner frame is held to 257 mm. The first version used 261 mm, so every page overflowed and Chrome moved each scene's pictures to a second sheet (12 pages for 7). A unit test now pins the arithmetic.
- **Save as PDF panel:** back link (44 px tap height), practice note, then a white `rounded-2xl` panel with the primary button (`rounded-lg`, 44 px) centred and the three hints centred beneath it at a consistent 8 px rhythm; same at 390 px and 1280 px.
- Unchanged: `getCollage()` only, no db / photo-access / photo-store import, group pictures only, no names, ordinal alt text, redirect to the collage with no scene picture, headers, one `[data-testid="book-scene"]` list per scene, scene headings as the only `h2` text.

# Phase 4 — Implementation

Files changed:
- `src/app/santas-workshop/santas-workshop.css`: new "Collage festive look" block (new class names only, so the family page is unchanged).
- `src/app/santas-workshop/c/[token]/page.tsx`: header, intro, `Chapter` component.
- `src/components/santas-workshop/collage/collage-gallery.tsx`: masonry/polaroid lists, `<picture>` for group tiles.
- `src/components/santas-workshop/collage/collage-decor.tsx`: `HollySprig`.
- `src/lib/santas-workshop/collage-ui.ts`: `COLLAGE_COPY.intro`, `introScenes`, `sceneTag()`.
- `src/components/santas-workshop/collage/collage-page-source.test.ts`: caption selector updated (`text-gray-700` → `sw-scene-caption`); four new tests.
- `src/app/santas-workshop/c/[token]/book/page.tsx`: storybook print design and Save as PDF panel.
- `src/components/santas-workshop/collage/collage-decor.tsx`: also `BookHolly` (shared drawing with `HollySprig`).
- `src/components/santas-workshop/collage/book-page-source.test.ts`: three new tests (no CSS backgrounds in the book's dressing, Letter arithmetic, layout by count and printing holly).

**Deviations from the design:** none in scope. One bug found and fixed during verification: the first version sized the lights ring `fit-content` with `img { width: auto }`, so an unloaded lazy picture had zero size and Chrome never loaded it (scene 2 stayed blank). Now the ring and picture are always 100% wide and tall pictures are matted (`object-fit: contain`), which reserves the box before load.

Not touched: the frames export files and the crew app (other sessions' uncommitted work), the storybook, the family page, any query or header.

# Phase 5 — Verification

Tree state: shared working tree with the frames-export and crew sessions' uncommitted changes present (not part of this diff).

- `pnpm exec tsc --noEmit`: clean.
- `pnpm exec eslint` on the changed files: clean.
- Vitest, Santa's Workshop folders: 95 files / 1441 tests pass (before the new tests); collage folder 25/25 after them.
- Playwright against the shared dev server (`PLAYWRIGHT_BASE_URL=http://localhost:3105`; Next 16 allows one `next dev` per checkout, so the crew session's server was used, not restarted): `santas-workshop-collage`, `-scenes`, `-storybook`, `-family` 50/50 before the lazy-load fix; `collage` + `scenes` 30/30 after it. One run in between had a single failure right after the pending-state test that did not reproduce on the re-run; recorded as a flake from the shared server and database (another session was running e2e at the same time), not investigated further.
- Browser, practice session seeded in the dev database (a scratch Playwright spec in the session's scratchpad using the e2e helpers; sample "photos" cut from the page's own illustrations, no family data; 5 scenes with 1/3/2/1/4 pictures, 2 unscened, 7 consented portraits; reviewed and published through the admin UI):
  - 1280 px: chapters, lights rings, odd-count feature tile, masonry, polaroids, lightbox opens the full picture and closes on Escape. Every picture loads the full variant.
  - 390 px (DPR 2, mobile): one column, every picture loads the thumb only (20/20 thumbs, 0 full); text fits; no sideways scroll (also covered by the 360 px e2e).
  - Print media: festive layers removed, 3-column grid, headings and captions in black.
- Production was only read through its public link (no database access, no writes).

- Storybook, after the addendum: Letter PDF of the practice session with `printBackground: false` is 7 pages (cover, 5 scenes of 1/3/2/1/4 pictures, closing), each scene on its own sheet; the e2e 8-picture scene prints to 6 pages with the frame repeated on the continued sheet. Screen view checked at 1280 px and 390 px (no sideways scroll).
- Final run: Vitest over the Santa's Workshop folders 1492/1492; `tsc --noEmit` clean; eslint clean on the changed files; Playwright `santas-workshop-storybook`, `-collage`, `-scenes`, `-family` 50/50 against the shared dev server.
- Screenshots (outside the repo, in the session group's shared notes folder): `collage-festive-desktop.png`, `collage-festive-phone.png`, `collage-festive-side-by-side.png`, `storybook-print-page.png`, `storybook-print-all-pages.png`, `storybook-sample.pdf`, `storybook-screen-desktop.png`, `storybook-screen-phone.png`.

VERDICT: PASS.

**Cleanup owed:** the dev-database practice session `practice-collage-look-*` (and its local-store files under `.santas-workshop-store/`) stays for the chair to look at; remove it with the e2e helper `cleanupSession(slug, since)` or Reset/Delete in the admin when done.

# Phase 6 — Shipped vs Intent

SHIP IT: the user approved the collage redesign for production after the screenshot (relayed by the orchestrating session), and asked for the storybook in the same release. Checklist against Phase 1: bigger pictures (yes: full width on phones, 880 px feature / 420 px pairs on desktop instead of ~300 px letterboxed thumbs); frame-matched tiles (candy stripe, green and gold, lights ring, holly); storyline feel (numbered scene chapters); polaroid portraits; page weight on phones unchanged per picture (thumb only).
Storybook: pictures fill the page width, two or more are arranged by count, festive frame matching the collage and the printed frames, prints with background graphics off, one scene per Letter page; Save as PDF spacing fixed.

**Residual (accepted):** a scene with more than six pictures continues on a second sheet whose frame is only as tall as its pictures (the frame repeats, the sheet is not filled). Real 2026 scenes have one picture each.

## Follow-up fix (2026-12-19): every storybook page printed as two on an iPhone

- **Reported:** printing the storybook from an iPhone (AirPrint, US Letter) gave 20 pages; page 2 was only the bottom border of the cover.
- **Root cause:** each print page was sized to the full Letter sheet (6 mm padding + 266 mm sheet = 278 mm) on the assumption of `@page { margin: 0 }`. iPhone printing ignores that and adds the printer's own margins, so every page spilled its bottom edge onto a second sheet.
- **Fix:** `@page` margin 10 mm, each page a fixed 240 mm sheet with `overflow: hidden` (fits inside any printer's margins), picture max-heights reduced to fit, and `bookPages()` splits a scene with more than four pictures onto continuation pages (same title, caption on the first only), since a fixed-height page can no longer grow.
- **Tests:** new `src/lib/santas-workshop/book-model.test.ts` (chunking); the sheet-arithmetic test in `book-page-source.test.ts` now pins the fixed height, the @page margin and 30 mm of slack for a phone's margins.
- **Verified:** Chromium print-to-PDF of the dev practice book: 7 sections, 7 pages, each 240 mm. Not verified on a real iPhone print (needs the deploy).
- **Phases:** bug-fix variant, 2/3/5/6 skipped for speed at the user's request (shortcuts approved earlier today).

## Follow-up fix 2 (2026-12-19, v1.106.2): still one sheet over on an iPhone

- **Reported:** after v1.106.1 the iPhone print preview still showed each scene page's bottom border on its own sheet (10 pages for 5 sections).
- **Root cause:** an iPhone adds the printer's margins and adds the @page margin on top of them, so 10 mm + 240 mm + 10 mm (260 mm) still exceeded the usable height.
- **Fix:** `@page { margin: 0 }`, 8 mm top padding and a fixed 225 mm sheet (233 mm total), picture max-heights reduced (145 / 66 / 60 / 68 mm). The source test pins page top + sheet <= 235 mm and a zero @page margin.
- **Verified:** Chromium PDF of the dev practice book is 7 pages for 7 sections, both normally and with 22 mm top/bottom and 6 mm side margins forced (standing in for a phone and printer); storybook e2e 12/12; unit tests, typecheck, lint and build pass. Not yet confirmed on the real iPhone.
