# Santa's Workshop crew app on an old phone — Work Log

> **Slug:** `2026-12-19-crew-checkin-old-phone`
> **Surface:** public (code-gated crew app, `/santas-workshop/crew/<slug>`) and the crew API
> **Permission(s):** none new; the crew code gate (DECISION-121) covers this
> **Estimated complexity:** small to medium
> **Pipeline mode:** Bug-fix variant for items 2 and 3; brief Phase 1 for item 4. Phase 2 skipped (see below). Phases 5 and 6 still to run by the qa and analyst agents.

Reported by the chair after the real 2026 event (session `workshop-2026`): on one check-in volunteer's old phone, (1) scanning the sticker QR did not work, (2) uploading a picture failed, (3) typing the sticker number failed. (4) Requested: offer "enter the number" from the start, not only as a fallback.

No device, OS, browser or error text is known yet. Nothing below comes from production data; no parent data is in this log.

---

## Per-Phase Status

| Phase | Owner | Status | Verdict | Date |
|-------|-------|--------|---------|------|
| 1 — Functional refinement | orchestrator (brief) | Done | READY WITH NOTES | 2026-12-19 |
| 2 — Architectural review | architect | Skipped (reason below) | — | 2026-12-19 |
| 3 — Technical design | orchestrator (brief, root causes) | Done | — | 2026-12-19 |
| 4 — Implementation | orchestrator | Done | — | 2026-12-19 |
| 5 — Verification | qa | **Pending** (orchestrator's own checks below are not a qa PASS) | — | — |
| 6 — Shipped vs intent | analyst | Pending | — | — |

**Phase 2 skip:** no new directory, dependency or permission; no schema or migration; no durable "sent" claim. Two new client modules sit beside their only callers in `src/components/santas-workshop/crew/`, one pure module in `src/lib/santas-workshop/`. The one invariant touched (DECISION-121's "the sticker code is opaque, stored exactly as scanned") is narrowed for one input shape, written up as proposed decision text below for tech-lead to file.

---

# Phase 1 — Brief

**Items 2 and 3 (bug-fix):** real bugs; the fixes must keep the existing behaviour (scanned text stored verbatim, a code bound in another session invisible, no contact data in crew DTOs).

**Item 4:** the typed field already existed but sat BELOW the camera box, labelled "Or type the code printed on the sticker", with a text keyboard. On a 360 px phone it is below the fold. Change: the scan screen opens with "Sticker number" first, a numeric keyboard and a Go key; the camera follows as "Or point the camera at the sticker". The same `Scanner` serves the tag panel, so it changes there too.

Gaps: (a) the chair's real phone is unknown, so items 1 and 2 are reproduced by simulation, not on the device; (b) whether next year's stickers keep the `westervillelions.org/t/NNNN` format is the chair's call (the typed-number rule depends on it; other sticker texts keep working by scan as before).

---

# Phase 3 — Root causes

### Item 3: typing the number could never work (reproduced, deterministic)

The stickers' QR holds `https://westervillelions.org/t/NNNN` (backlog B-entry for `/t/[code]`); the sticker shows NNNN in print. `scanCode()` and `bindTag()` compared the typed text with the stored code **byte for byte**, so:
- typing `0417` for a stuffy tagged by scanning answered "No stuffy has this sticker";
- worse, "Tag it now" then bound `0417` as a **second** code for the same physical sticker, which a later QR scan of that sticker cannot find, and the unique `(session, tag_code)` index cannot see as a duplicate;
- typing a number already on another stuffy did not ask to move it; it bound the duplicate (reproduced: Rex got `0417` while Pip held the link).

### Item 2: "Couldn't save the photo on this phone" (reproduced under simulation)

The outbox stored photos in IndexedDB as **Blobs**. Older WebKit (iOS Safari before about 14; also some private modes) throws `DataCloneError` on a Blob in IndexedDB, and some versions cannot upload a Blob read back from it. `queuePhoto` then shows *"Couldn't save the photo on this phone. Check that the phone has free space, then take it again."* With only `createImageBitmap` and the camera API removed, the upload still worked (checked), so the IndexedDB Blob is the cause in this simulation.

### Item 1: scanning (partly explained)

- No `getUserMedia` (iOS before 14.3 outside Safari, old WebViews): the camera box says it cannot be used. Expected; typing is the answer.
- "Scan from a photo" called `createImageBitmap` with no fallback; it is missing before Safari 15, so it always said *"That photo couldn't be read"* (reproduced).
- Not explained by code: a live camera on an old phone that runs but decodes nothing (jsqr on a dim, small frame). Needs the device.

### Reproduction steps

`e2e/santas-workshop-crew-old-phone.spec.ts` with an init script that deletes `BarcodeDetector`, `createImageBitmap` and `navigator.mediaDevices`, and makes `IDBObjectStore.put` throw `DataCloneError` for any value holding a Blob. Against the pre-fix code (with the old field label), every case failed: typed `0417`/`417`/` 04 17 `/`04-17`/`#0417`/upper-case link/no-scheme link did not open the stuffy; typed-then-tag stored `418`; the move dialog never appeared; the check-in photo alert read "Couldn't save the photo on this phone…"; scan-from-photo read "That photo couldn't be read."

---

# Phase 4 — Implementation

**Deviations from the design:** none (the design is the root-cause section above).

- `src/lib/santas-workshop/sticker-code.ts` (new, pure, client-safe): `typedSerialToCode` turns a typed bare number (spaces, dashes, dots, a leading `#` ignored; 1 to 8 digits) into `https://westervillelions.org/t/` + the number padded to 4; `stickerSerial` reads the serial (no leading zeros) from that link in any case, with or without scheme or `www.`, or from a bare number; `pickStoredSticker` picks the stored code with the same serial (current codes first, then retired; ambiguous or none: input unchanged). Any other text is untouched.
- `normalizeTagCode` (tag-binding.ts): a bare number becomes the sticker link; everything else stays verbatim as before.
- `resolveStickerCode(sessionId, code)` (crew-queries.ts): session-scoped; runs only for sticker-shaped input; used by `scanCode` and by the tag route before `bindTag`, so the existing exact-match logic, collision table and unique index all work on the one stored string.
- Scanner: "Sticker number" field first (numeric keyboard, Go key, help line), then the camera, then "Scan from a photo" (its input is cleared after each pick so the same photo can be retried). The typed number is turned into the link on the phone too, so "ending 0418" reads the same everywhere. Scan screen heading "Find a sticker".
- `image-decode.ts` (new): one decoder for the downscaler and scan-from-photo: HEIC helper (falls through to the raw bytes if it fails), `createImageBitmap` when present and willing, else an `<img>` waited on with `onload` (not `img.decode()`); `canvasToJpeg` falls back to `toDataURL` when `toBlob` is missing.
- `outbox-pack.ts` (new) + `outbox-idb.ts`: items are written with ArrayBuffers + type (packed before the transaction opens) and turned back into Blobs on read; items an earlier version stored as Blobs still read.
- e2e: `santas-workshop-crew-flow.spec.ts` helper uses the new label.

Crew DTOs are unchanged (no new field); `crew-contract-no-contact.test.ts` passes.

---

# Orchestrator checks (not a qa PASS)

- `pnpm exec tsc --noEmit`: clean. ESLint on the changed files: clean.
- Vitest: 18 files / 303 tests in the crew and tag modules, including new `sticker-code.test.ts`, `outbox-pack.test.ts`, `scanner-source.test.ts` and the added `normalizeTagCode` case.
- Playwright on a dev server at :3105: `santas-workshop-crew-old-phone.spec.ts` 11/11; `crew-flow`, `crew-entry`, `crew-admin`, `scenes` 42/42.
- Screenshot of the scan screen at 360 px with no camera API: field first, camera message points to it.
- Not run: `pnpm build:only`, the full e2e suite, a real old phone.

---

# Questions for the volunteer (via the chair)

1. Phone make and model, and roughly how old (or the iOS / Android version: Settings → General → About, or Settings → About phone).
2. Which browser opened the crew link (Safari, Chrome, Samsung Internet, or inside another app such as Facebook or Gmail), and its version if they can find it.
3. When scanning: did the camera picture appear at all, or a message in the black box? Which words?
4. For the photo: the exact words on screen after "Use photo" (for example "Couldn't save the photo on this phone…", "That photo couldn't be prepared…", or a red bar at the top).
5. For the typed number: what they typed (e.g. `0417` or `417`), and what the screen said ("No stuffy has this sticker", or nothing).
6. Was the phone in private / incognito mode, or low on storage?

---

# Proposed DECISION text (for tech-lead to file)

> **DECISION-131 (filed): A typed sticker number is the club sticker's link (narrows DECISION-121's opaque code).** The 2026 stickers encode `https://westervillelions.org/t/NNNN` and print NNNN. A bare typed number (spaces, dashes, dots, a leading `#` ignored) is stored as that link padded to four digits, and any sticker-shaped input is resolved, within the session, to the stored code with the same serial (current, then retired; ambiguous means no resolution). Every other sticker text stays opaque and verbatim. `sticker-code.ts` is the one home of the format; if the club orders stickers in another format, change it there.

# Proposed backlog text

> **B-226 (filed): Confirm the crew app on a real old phone before the 2027 workshop.** Ask the volunteer the questions in `docs/work-log/2026-12-19-crew-checkin-old-phone.md`; run the old-phone e2e's flow by hand on that phone (type a number, take a check-in photo, scan from a photo). Also decide whether a live camera that never decodes needs a "Can't scan? Type the number" nudge after a few seconds.
