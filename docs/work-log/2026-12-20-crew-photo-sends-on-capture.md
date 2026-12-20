# Crew photos send as soon as they are taken

- **Slug:** crew-photo-sends-on-capture
- **Started:** 2026-12-20
- **Type:** bug fix (bug-fix variant)
- **Status:** Phase 4 complete, verified locally; not committed or pushed

## Root cause

`PhotoCapture` showed a preview after the camera returned and queued nothing until the
volunteer tapped "Use photo". At the 2026 workshop the photographer took two group photos
("Stuffy meets Santa and Mrs. Claus" and the closing "Thank you" at IHOP), never tapped the
button, and left the panel. The photos existed only in the browser's file input and were
lost; neither is on the phone or in the store. The storybook skips scenes with no picture,
so the gap is invisible to families, but the photos cannot be recovered.

## Reproduction

Crew app, Group photo, take a photo, see the preview, tap "Back to the list" without
"Use photo": nothing is queued and the photo is gone.

## Fix

`PhotoCapture` hands the file to the parent's `onUse` from the inputs' change handler.
No preview, no "Use photo", no "Retake". Applies to check-in, portrait and group photos.
Safety nets that remain: group photos are reviewed by an admin before the collage shows
them; a portrait retake still asks "Replace the portrait?" (the confirm now opens straight
after the shot). A poor check-in photo is now sent rather than retaken; it is an internal
record only and never public. The scene pill ("For: <scene>") moves above the buttons, so it is seen before the
shot rather than after.

## Phases

- Phase 1/2/3 skipped: a bug fix inside one client component, no schema, API, permission
  or invariant touched; root cause above.
- Phase 4: `photo-capture.tsx` rewritten; new `photo-capture-source.test.ts`; nine
  "Use photo" clicks removed from the crew-flow, old-phone and scenes e2e specs (the
  offline test now goes offline before the shot).
- Phase 5 (inline): tsc clean; lint 0 errors (2 earlier warnings); unit 5,802 pass;
  `build:only` pass; e2e crew-flow + crew-old-phone + scenes 41/41 pass.
- Phase 6: pending the chair's next real use.

## Also fixed

`collage-page-source.test.ts` hard-coded the photo day 2026-12-19 as "upcoming" and failed
from 2026-12-20 on (a date time-bomb like B-227). Moved to 2099-12-19 (also a Saturday).
