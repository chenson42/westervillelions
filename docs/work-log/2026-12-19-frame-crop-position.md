# Frame crop position — Work Log

> **Slug:** `2026-12-19-frame-crop-position`
> **Surface:** (dashboard) admin — `/admin/santas-workshop/<id>/frames`
> **Permission(s):** existing `santas_workshop.manage` covers this
> **Estimated complexity:** small
> **Pipeline mode:** Accelerated — Phase 2 skipped (no new directory, dependency, schema, route or permission; client-only change inside the existing frame compositor, DECISION-124 holds: nothing about a frame is stored)

---

## Request (2026-12-19)

The user exported the four real-session frames (`workshop-2026`) and found the photos "off center a bit".

**Orchestrator findings:**
- **Source photos:** all four current portraits on production are 2400 x 1350, 16:9 landscape. This was a read-only production query of width and height only.
- **The crop:** the photo window is 1050 x 990 (ratio 1.061). `coverCrop()` in `src/lib/santas-workshop/frame-layout.ts` keeps a 1432-pixel-wide slice of each photo, centred horizontally. That is 60% of the width, with 484 pixels cut from each side.
- **The framing:** in all four photos the volunteer stood in the same place, aimed right of Santa and Mrs. Claus. The centred crop keeps that offset: Santa is cut at the left edge, and empty lobby fills the right.
- **The layout itself is correct:** the window sits centred in the frame (x 75 to 1125).

**The user agreed to** a crop-position control on the frames page:
- One left / centre / right slider for the whole batch, because one volunteer shot every photo from one spot.
- A per-photo nudge for any photo that still needs it.
- Nothing stored: the setting applies to that export only.

The prints are time-sensitive (pickup has happened; frames go to a photo counter).

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | analyst | Complete | READY WITH NOTES | 2026-12-19 |
| 2 — Architectural review | architect | Skipped (see header) | — | 2026-12-19 |
| 3 — Technical design | tech-lead | Skipped at the user's request for speed (designed as built, kept small) | — | 2026-12-19 |
| 4 — Implementation | full-stack-developer | Complete (not browser-verified) | — | 2026-12-19 |
| 5 — Verification | qa | Complete | PASS | 2026-12-19 |
| 6 — Shipped vs intent | analyst | Complete | SHIP WITH NOTES | 2026-12-19 |

---

## Phase 1 — Functional Refinement (analyst) — 2026-12-19

**Owner:** analyst
**Status:** complete
**Verdict:** READY WITH NOTES

### Summary
A batch-wide crop-position slider plus a per-photo nudge on `/admin/santas-workshop/<id>/frames`, with a thumbnail preview of each frame's crop window. Client-only, nothing stored (DECISION-124 holds). No blocking facts: the only production fact (portrait sizes) is already measured, and every open question below is a preference with a stated default.

### User verbs (all admin, laptop, existing `santas_workshop.manage`)
- Prepare export, then drag the batch slider and watch the thumbnails move.
- Click one thumbnail and nudge it (or reset it).
- Export frames (all), or Export only new and retaken.

### Flow
Prepare export → thumbnails of every current portrait's crop window appear (centred) → drag the batch slider → adjust single photos → Export frames → zips use exactly what the thumbnails showed.
Failure: a thumbnail whose portrait cannot be fetched or decoded shows "Could not load this photo" and the export of it fails exactly as today (existing failure list and Retry). Nothing new is sent to the server.

### Rulings (tech-lead must follow)
1. **Preview is required, not optional.** A slider cannot be judged blind. Minimum: a grid of thumbnails of the 1050 x 990 photo window only (not the whole frame), each drawn by the same code path as export. One shared crop function (extend `coverCrop` with a position argument, default 0.5 = today's output); preview and compose both call it, so the preview cannot disagree with the print. Thumbnails use a downscaled bitmap (about 400 px wide) fetched once per photo and cached; never hold 100+ full 2400 px decodes.
2. **One position value, 0 to 1, applied on whichever axis the cover-crop trims.** 0 = window at the photo's left (or top), 0.5 = centre (today), 1 = right (or bottom). A landscape photo moves horizontally, a portrait one (the 1800x2400 practice photo) vertically, a photo with no overflow ignores it (nudge disabled, "this photo already fits"). No separate vertical control. Slider end labels: "Left or top" and "Right or bottom". Direction wording is the window's, so for the real batch (Santa is cut at the left) the fix is to drag toward Left.
3. **Per-photo nudge stays in v1.** It is the same control and the same function; cost is a per-stuffy override map in component state. Overrides are absolute positions, win over the batch value, show an "Adjusted" mark, and have "Reset" per photo plus "Reset all adjustments". Moving the batch slider later does not move adjusted photos (the mark makes that visible).
4. **State is in the page only.** Clamp to [0,1], non-finite becomes 0.5. A reload returns to centre. Say so in one line ("Crop settings are not saved; they apply to this export only"). "Prepare export again" keeps the settings (keyed by stuffy id).
5. **Re-export is just a re-export.** Crop is not part of `frame_exported_photo_id`, which compares the portrait id only, so after a re-crop the frames stay "current" and "Export only new and retaken" will not include them: the admin must use **Export frames** (all). Do not add a crop stamp; do not add a column or API field. File names already differ from the first export (`-NNN-<shortid>.jpg`, S4-N6), but a second re-crop reuses that second name with new content: add one line to the finished-state text: "If you upload again, delete the earlier files at the photo counter first." (accepted, not engineered.)
6. **Partial exports inherit the current settings**, so a later "retaken" export needs the same slider value as the batch. Put the setting in each part's note (for example "crop: 20% toward left, 1 adjusted") so a mismatch is visible. Not in the CSV (no contract change).
7. **Laptop only, unchanged.** Controls live inside the existing `hidden md:block` sections. Native `<input type="range">` with a visible label and value text (keyboard works); thumbnails and buttons use existing `rounded-2xl` cards and `rounded-lg` buttons; no `window.confirm` (Reset all needs none).

### Gaps accepted / out of scope
Previewing the whole frame (title, QR, art overlay), drag-the-image-in-place, zoom, persisting a crop per session, per-photo values in the index CSV, any server or schema change.

### Adversarial pass
Nothing user-controlled leaves the browser or reaches a URL; the only input is a clamped number. Self-targeting and enumeration do not apply. The photo door stays the only byte source.

### Open questions (all preference, defaults adopted)
- Thumbnail size about 200 px wide, 4 to 6 per row. Default adopted.
- Initial batch value 0.5 (existing behaviour), not a pre-shifted guess. Default adopted.

### Outputs
- This section only; no code, no decision filed (tech-lead may log a short DECISION-124 amendment: crop is browser state, never stored).

---

## Phase 4 — Implementation (full-stack) — 2026-12-19

**Owner:** full-stack-developer
**Status:** complete (typecheck, eslint, full unit suite green; no browser check)

### Summary
`coverCrop` takes a 0..1 position; the export, a live preview grid and the sliders all use it. Client-only; no API, schema, permission or env change.

### What I did
- `coverCrop(..., position = 0.5)` plus exported `clampCropPosition` (non-finite becomes 0.5). Default output identical to before.
- `ComposeInput.cropPosition` and `RunInput.cropFor(stuffyId)` thread the value into export.
- New `frame-crop-preview.tsx`: batch slider ("Left or top" to "Right or bottom"), grid of canvas tiles drawn with `coverCrop` from `?v=thumb` bitmaps (fetched once, cached, 4 at a time, closed on unmount), per-photo slider, "Adjusted" mark, Reset, "Reset all adjustments", the not-saved note, "already fits" for no-overflow photos.
- `frames-panel.tsx`: page state for batch and overrides (kept across "Prepare export again"), each part's note carries "crop: N% toward ..., M adjusted" (snapshot at export start), finished-state line about deleting earlier files and using Export frames (all).

### Deviations from the design
- No Phase 3 design; Phase 2 skipped per header. The thumbnail URL is derived by replacing `v=full` with `v=thumb` in `photoUrl` (no contract change).
- Thumbnail aspect is assumed equal to the full image's (crop is computed on the thumb's own dimensions).

### Outputs
- Modified: `src/lib/santas-workshop/frame-layout.ts`, `frame-layout.test.ts`, `src/components/admin/santas-workshop/frame-compose.ts`, `frame-export-run.ts`, `frames-panel.tsx`. Created: `frame-crop-preview.tsx`.
- Tests added in `frame-layout.test.ts`: default unchanged, 0/1 extremes landscape and portrait, clamping and non-finite, no-overflow ignores position. Full `pnpm test`: 343 files, 5745 tests pass.

### Open questions / handoff notes
- Unverified in a browser: tile rendering, slider feel, that `?v=thumb` preserves aspect, and an actual export with a non-centre crop. QA should check on a practice session and compare a tile with the exported JPEG window.
- No unit test for the panel/preview (no component test harness for this surface); the shared maths is covered.
- Next: qa (Phase 5).


---

## Phase 5 — Verification — 2026-12-19

**Owner:** qa
**Status:** complete

### Summary
**Verdict: PASS.** Typecheck and the frame-layout unit tests are green, and a live run on a practice session in a real browser confirmed every behaviour the Phase 1 rulings require. The exported JPEG's photo window shows the same part of the photo as the on-page tile, to within 0.5 of 255 on a gradient test image.

### What I did
- `pnpm exec tsc --noEmit`: PASS. `frame-layout.test.ts`: 43 of 43 pass.
- Started `pnpm dev -p 3077` (my own server, since stopped; ports 3000 and 3001 untouched). Ran a temporary Playwright spec (deleted afterwards) against it. It signed in as the e2e admin, seeded a practice session through the existing helpers with two landscape (1600x900) and one portrait-orientation (900x1200) gradient photos (red encodes x, blue encodes y), and drove `/admin/santas-workshop/<id>/frames`. No mail or group sync was triggered.
- Batch slider: from centre to full left, every landscape tile's mean red moved 127 to 75.6 (the maths predicts 76), and the portrait-orientation tile moved vertically (blue 127 to 90) with its x unchanged. Label read "crop: 100% toward left or top".
- Per-photo slider: set to full right on one tile showed "Adjusted" and "1 adjusted"; a later batch change did not move it; "Reset" returned it to the batch value and removed the mark; two adjustments then "Reset all adjustments" cleared both marks and disabled the button.
- Export with batch full left plus one photo adjusted to full right. The exported JPEG window (inset sample, practice band excluded) against the tile at export time: 75.97 vs 75.62, 178.90 vs 178.73, and 80.45 vs 80.39 on the vertical axis. Zip has 3 JPEGs, each 1200x1800. The part note read "3 frames, crop: 100% toward left or top, 1 adjusted". The finished-state line about deleting earlier files and using Export frames (all) was visible.
- Reload returned the batch to 50 with no adjustments. Centre export: landscape x mean 127.4, portrait y mean 117.8, matching the expected centred crop. This is the same output as before the change, since `coverCrop` defaults to 0.5 (unit-tested).
- Browser console: no errors or page errors across the whole run.
- Cleanup: temp spec removed, my server stopped, session rows deleted by the helper (0 left in the dev DB), five empty local photo-store folders removed.

### Outputs
- Modified in this phase: this work-log only. No product code touched.
- Not run: `pnpm build:only`, full e2e suite, coverage (accelerated pipeline, focused check requested). The implementer reported the full unit suite green (5745 tests).

### Feature-Gate Audit
No protected routes touched. The change is client-side only, inside the existing `santas_workshop.manage` page; no route, action or permission changed.

### Open questions / handoff notes
- There is no committed e2e coverage for the crop controls; the temporary spec was throwaway. If the club wants a regression guard, a short spec that seeds a gradient portrait and compares tile to export would do (the pattern above works).
- A real 2400x1350 production-sized photo was not used (practice data only); tile and export share one `coverCrop`, so size should not matter.
- Next: analyst (Phase 6).

---

## Phase 6 — Shipped vs Intent — 2026-12-19

**Owner:** analyst
**Status:** complete
**Verdict:** SHIP WITH NOTES

### Summary
The shipped crop control does what Phase 1 promised. QA's live run showed the exported JPEG window matching the on-page tile to within 0.5 of 255, and default output is unchanged (position 0.5). Two small drifts and one residual are noted below; none blocks the print run.

### What's working
- One shared `coverCrop(..., position)` drives tile, export and default, so the preview cannot disagree with the print (ruling 1).
- One 0 to 1 position on whichever axis trims; "Left or top" and "Right or bottom" labels; "This photo already fits" for no-overflow photos (ruling 2).
- Per-photo override wins over the batch, "Adjusted" mark, per-photo Reset, "Reset all adjustments"; state survives "Prepare export again" and resets on reload; clamp and non-finite handled (rulings 3, 4).
- Part notes carry "crop: N% toward ..., M adjusted"; finished-state line tells the admin to delete earlier files and use "Export frames" (all) (rulings 5, 6).
- No server, schema, permission or route change; controls sit inside the `hidden md:block` card (ruling 7); tiles `rounded-2xl`, buttons `rounded-lg`, no native dialogs.

### Intent-vs-shipped diff
- Thumbnails about 400 px wide, 4 to 6 per row. Shipped 200 px canvases from `?v=thumb` bitmaps, 4 to 6 per row. Verdict: acceptable drift.
- Per-photo slider with visible label and value text. Shipped aria-label only, no visible value. Verdict: acceptable drift (the tile itself shows the result).
- Re-export does not need a crop stamp. Shipped none; guidance text only. Verdict: matches.
- Thumb aspect assumed equal to full image; not confirmed for a 2400x1350 production photo (QA used 1600x900 and 900x1200). Verdict: acceptable, check on first real load.

### Edge cases
- Empty state (no portraits): pass, controls hidden, existing empty message.
- Failure microcopy ("Could not load this photo", existing export failure list): pass.
- Permission gate: not applicable (existing `santas_workshop.manage` page, unchanged).
- Mobile: pass (laptop-only notice, controls inside the hidden md:block card).

### Follow-ups
1. Before printing, eyeball the four real tiles and confirm Santa is no longer cut off at the left, then use "Export frames" (all) and delete earlier files at the photo counter.
2. Optional: short committed e2e spec for the crop controls (QA's throwaway pattern). Backlog candidate, not urgent.
3. Optional: add visible value text to the per-photo slider.
4. Tech-lead may log a short DECISION-124 amendment (crop is browser state, never stored). Orchestrator owns commit; nothing committed here.
