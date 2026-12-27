# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Sections:** [Project Overview](#project-overview) · [Brand Guidelines](#brand-guidelines) · [Technology Stack](#technology-stack) · [Common Commands](#common-commands) · [Project Structure](#project-structure) · [Key Features](#key-features) · [Integrations](#integrations) · [Database Schema Patterns](#database-schema-patterns) · [Database Migrations](#database-migrations) · [Key Patterns](#key-patterns) · [UX Guidelines](#ux-guidelines) · [Content Guidelines](#content-guidelines) · [Gotchas](#gotchas) · [Agent Roster](#agent-roster) · [Development Pipeline](#development-pipeline) · [Periodic Reviews](#periodic-reviews) · [Document Naming](#document-naming) · [Workflow Rules](#workflow-rules) · [Key Invariants](#key-invariants)

## Project Overview

Westerville Lions Club Website - A public-facing website and member portal for the Westerville Lions Club. Built with Next.js 16 (App Router), TypeScript, PostgreSQL with Drizzle ORM, and NextAuth.js 5.0.

**Current Website:** https://westervillelions.org/ (reference for content)

**Mission Statement:** "Create and foster a spirit of understanding among all people for humanitarian needs by providing voluntary services through community involvement."

**Key Principles:**
- Promoting understanding among world populations
- Supporting good governance and citizenship
- Advancing community civic, cultural, social, and moral welfare

## Brand Guidelines

**Colors:**
- Primary: Blue (`lions-blue` / `#003F87`) - main brand color used throughout the site
- Accent: Gold (`lions-gold` / `#F9B222`, with `lions-gold-dark` / `#e09d0f` for hover)
- Dark Blue: `lions-blue-dark` / `#002d63` for hover states and gradients

Hex values above mirror `tailwind.config.ts` — the config is the source of truth; update this list if the tokens ever change.

**Focus:**
- Emphasize **broad community service** and volunteer engagement
- De-emphasize eyecare programs (the current website over-indexes on vision/eyeglasses)
- Highlight diverse humanitarian activities and local civic involvement

## Technology Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Database:** PostgreSQL with Drizzle ORM
- **Authentication:** NextAuth.js 5.0
- **Styling:** Tailwind CSS v3 (3.4.x)
- **UI Components:** shadcn/ui (Radix UI primitives)
- **Package Manager:** pnpm
- **Node Version:** 20.x (see .nvmrc)

## Common Commands

```bash
pnpm install          # Install dependencies
pnpm dev              # Start development server on localhost:3000
pnpm build            # Build for production (migrate + push + next build)
pnpm build:only       # Build without database changes (recommended local pre-push)
pnpm db:migrate       # Run SQL migrations only
pnpm db:push          # Push Drizzle schema changes to PostgreSQL
pnpm lint             # Run ESLint validation
pnpm exec tsc --noEmit  # Type check only (no build)
pnpm test             # Vitest unit tests (run once)
pnpm test:watch       # Vitest in watch mode
pnpm test:e2e         # Playwright e2e tests (needs `pnpm dev` running). Always runs with a single
                       # worker (serial, not just on CI) because every spec shares one database and
                       # asserts on state — parallel runs produce flaky false failures. Budget
                       # ~30 minutes locally (measured 2026-12-25), not the ~2.5 minutes a parallel run would suggest.
```

**Windows note:** `pnpm build:only` uses Unix-style inline env vars. Use Git Bash on Windows.

## Project Structure

```
src/
├── app/
│   ├── page.tsx           # Public homepage
│   ├── about/             # About the club
│   ├── mission/           # Mission & service areas
│   ├── events/            # Public events calendar
│   ├── programs/          # Service programs
│   ├── santas-workshop/   # Santa's Workshop sign-up page: static, no DB read, four date-driven states; /santasworkshop is a 307 redirect; the DECISION-118 preview was retired by DECISION-120
│   │   ├── crew/[slug]/   # Worker app: code screen or CrewApp, noindex layout, code-gated by requireCrew()
│   │   ├── c/[token]/     # Public collage: noindex, force-dynamic, no names (v1.96)
│   │   └── f/[token]/     # A family's page: the stuffy's portrait from the moment it exists, collage link once published, printable (v1.98)
│   ├── white-cane/        # White Cane 2026 donation page: static, no DB read; /whitecane is a 307 redirect (next.config.ts) adding UTM tags (DECISION-119); facts in src/components/white-cane/campaign-facts.ts
│   ├── donate/            # Donation page (Zeffy embedded donation forms, EIN + impact band)
│   ├── privacy/           # Public privacy policy
│   ├── contact/           # Contact information
│   ├── join/              # Membership application
│   ├── meetings/          # Meeting info
│   ├── connect/           # Contact / social
│   ├── causes/, campaigns/  # Cause / campaign surfaces
│   ├── signin/            # Sign-in (Google OAuth + password)
│   ├── register/          # Account registration
│   ├── forgot-password/, reset-password/  # Password reset flow
│   ├── access-pending/    # Landing for authenticated users with no usable role
│   ├── (dashboard)/       # Admin portal (authenticated)
│   │   └── admin/         # Admin functions (users, roles, permissions, members, events, groups, campaigns, announcements, programs, membership, dues, ledger, club-files, documents, minutes, subscriptions, suggestions, testimonials, email-queue, sync-log, security, release-notes, contact, welcome-packets, proposals, social-requests, santas-workshop)
│   ├── members/           # Member portal (authenticated — auth() per page)
│   │   ├── events/        # Internal events & per-occurrence RSVP
│   │   ├── events/past/   # Past events list
│   │   ├── groups/        # Member group list and detail
│   │   ├── profile/       # Member profile and picture upload
│   │   ├── dues/          # Member's own dues payment history
│   │   ├── reimbursements/ # Member expense-reimbursement requests (The Ledger)
│   │   ├── proposals/     # Project/activity proposals — submit, draft, track own status
│   │   ├── social-requests/  # Social media post requests — submit, edit pre-decision, track status
│   │   ├── records/       # Club Records hub — browse minutes by Lions year + search; governing documents (any linked member)
│   │   ├── records/[id]/  # Single meeting-minutes record — motions, action items
│   │   ├── records/documents/[slug]/  # Governing document current text, /history, /compare
│   │   ├── records/welcome-packet/  # Current welcome packet, DB-backed, live (any linked member)
│   │   ├── records/files/  # Club Files list — all uploaded PDFs, public and members-only (any linked member)
│   │   ├── impact/        # Philanthropy / community impact dashboard (impact.view gated when philanthropyVisibility='board'; open to any linked member when ='members')
│   │   ├── financial-reports/  # Monthly Statement of Financial Condition (read-only, print-friendly; any linked member)
│   │   └── finances/      # "Club Finances" hub — fans out to impact/ and financial-reports/ (DECISION-074)
│   ├── api/               # API routes
│   │   ├── zeffy/webhook/ # signed Zeffy webhook (no auth(); the signature is the auth)
│   │   ├── santas-workshop/crew/[slug]/  # 13 worker routes, each calls requireCrew() first (enter excepted)
│   │   ├── santas-workshop/photos/[id]/  # the one photo door
│   │   └── admin/santas-workshop/  # sessions, Connect, question map, Sync, Reprocess, registrants
│   ├── robots.ts          # robots.txt
│   └── sitemap.ts         # sitemap.xml
├── components/            # React components
│   ├── ui/                # shadcn/ui primitives + ConfirmDialog
│   ├── admin/             # Admin-only compositions (incl. santas-workshop/)
│   ├── public/            # Public marketing surfaces
│   ├── santas-workshop/crew/  # Worker app and phone outbox ('use client')
│   ├── santas-workshop/collage/  # The public gallery client island
│   ├── santas-workshop/family/   # Family page client islands (print QR, save)
│   ├── members/, events/, campaigns/, home/, join/, layout/  # Surface-specific
│   └── (top-level forms)  # contact-form, newsletter-form, membership-application-form, suggestion-box-*
├── lib/                   # Utility libraries
│   ├── db/                # Database connection & schema
│   ├── auth/              # NextAuth config + password-reset helpers
│   ├── hooks/             # Client-side React hooks (e.g., use-permissions)
│   ├── permissions.ts     # FEATURES catalog + hasFeature() (client-safe)
│   ├── permissions-server.ts  # Server-side permission helpers
│   ├── email.ts           # sendEmail() + email_queue helpers
│   ├── events.ts          # Event helpers
│   ├── zeffy/             # Generic Zeffy module: signature check, client, snapshot, events log
│   ├── santas-workshop/   # Facts + state for the public page, and server code (consumer, mapper, apply, sync, session queries, crew auth, stuffy transitions, photo-store/ with memory, local and Drive adapters behind PhotoStore)
│   ├── members.ts         # Member helpers
│   ├── google-groups.ts   # Google Group sync
│   └── utils.ts           # General utilities
└── types/                 # TypeScript type declarations
drizzle/
├── migrations/            # Idempotent SQL migrations (re-run every deploy)
└── run-migrations.mjs     # Runner used by build + db:migrate
scripts/                   # One-off tsx scripts (roster import, sync-roster, etc.)
docs/
├── decisions.md           # ADR-style decision log
├── backlog.md             # Agreed-on feature ideas not yet started (B-nn IDs)
│   # NOTE: docs/treasurer-todo.md (T-nn) and docs/board-motions.md (Motion/Q-n/A-n)
│   # were REMOVED on 2026-08-12 when this repo was prepared for publication — they
│   # held the club's books, board deliberations and member data. Older work-logs,
│   # decisions and release notes still cite T-nn / Q-n identifiers; those live on in
│   # the private archive repository, not here. A dangling reference is expected, not a bug.
├── work-log/              # Per-feature pipeline tracking
├── reviews/               # Review log + detail files
├── release-notes/         # vX.Y.md files per minor version
├── marketing/             # Print assets with no personal data (White Cane poster: layout, art, QR, PDF; rendered by scripts/render-white-cane-poster.mjs)
└── features/              # Long-form feature specs (historical)
.claude/
├── agents/                # Agent definitions
└── skills/                # Slash-command skills
```

## Key Features

### Public Website
- **Homepage:** Hero section, mission statement, featured activities
- **About:** Club history, leadership, meeting times/location
- **Mission:** Service areas (youth, community, humanitarian, international)
- **Events:** Public events calendar and past events, with per-occurrence and full-series "Add to Calendar" (.ics) download
- **Donate:** Zeffy donation forms embedded per campaign
- **Contact:** Contact form, meeting info, social media links
- **Unlisted prototypes (DECISION-118):** a clickable prototype for a stakeholder to confirm look and workflow ships at a `/<name>/preview` route, with the final URL left a 404 so an early QR code fails loudly. `metadata.robots` noindex in the preview layout, never an entry in `robots.ts` (robots.txt is public and would advertise the URL), `sitemap.ts` or navigation; a banner on every screen; sample data in one module (`sample-data.ts`) and real proposals such as dates, price and cap in `event-facts.ts`; source-scan tests pin it. The first was Santa's Workshop (`/santas-workshop/preview`, v1.91), retired by DECISION-120 when the real page shipped in v1.93 (the preview path now 307s to it); the pattern stays valid for future prototypes.
- **White Cane campaign page (v1.92, DECISION-119):** `/white-cane` is reused every year. Everything that changes lives in `src/components/white-cane/campaign-facts.ts` (Zeffy share link, the annual month-day window `opens 09-15 / start 10-15 / end 10-31`, goal, funded projects, the `RECEIPT_VARIANT` selector); the page makes no database query and is statically generated (`revalidate = 300`). State is `closed` outside the window (Eastern month-day compared as a string, never a UTC `Date`), `pre-form` with no Zeffy URL, else `live`; it closes Nov 1 and reopens Sep 15 with no deploy. The form is embedded inline as a plain iframe (no Zeffy script, no CSP change; `toEmbedUrl()` in `campaigns/zeffy-url.ts` is the one share-link-to-embed converter, shared with the `/donate` modal). `RECEIPT_VARIANT` is the only switch that may print "tax-deductible" or the EIN (`foundation`, matching `/donate`). The poster QR encodes `/whitecane`, a `permanent: false` (307) redirect carrying year-free UTM tags, so the printed code never changes and can be repointed (browsers cache a 308 indefinitely). The homepage hero's White Cane button comes from an active homepage announcement linking to `/white-cane` (v1.103.0 made this generic: see *Homepage announcements*), so admins switch it at `/admin/announcements` and its end date must be Oct 31. The poster source and render script are `docs/marketing/white-cane-poster/` and `scripts/render-white-cane-poster.mjs`. B-170 covers the post-campaign "where it went" line.
- **Homepage announcements are hero buttons only (v1.103.0):** `/admin/announcements` rows appear on the homepage solely as buttons in the hero banner; nothing lists them in What's Happening (that section is upcoming events only). `heroAnnouncementButtons()` in `src/lib/homepage-hero-buttons.ts` takes the active, in-window rows in sort order: the first with a link gets the gold button, a second an outlined one, more than two are not shown, and Join the Club moves to the outlined slot after them (with none, the hero is Join + Attend a Meeting). The label is `linkLabel`, else the title; the API requires a link URL on create and refuses clearing it. The body field is internal notes only. The start/end dates are the only switch, so a campaign's announcement must end when its page closes.
- **Santa's Workshop sign-up page (v1.93, DECISION-120):** `/santas-workshop` is a static, database-free Server Component page. Everything that changes lives in the typed `WORKSHOP_2026` constant in `src/lib/santas-workshop/facts.ts` behind an async loader (dates, windows, price, `registrationOpens`, `lastSignupDay`, `zeffyShareUrl`, `collagePath`); state is `before | open | closed | after` from the Eastern date string (`src/lib/eastern-date.ts`, shared with White Cane), so it changes with no deploy. The Zeffy ticket form is an inline iframe shown only in `open` with a non-empty URL; **Zeffy's own sales window is the control**, the page state is cosmetic. Copy is ticket, never donation or tax-deductible, never scarcity words: `banned.ts` holds the patterns and unit tests scan every string and the metadata. `/santasworkshop` and `/santas-workshop/preview/*` are 307 redirects. `SANTAS_WORKSHOP_NOW` (development only) clocks the page to any state. Slice 1 of B-167 (sessions admin and Zeffy ingestion) has shipped; workers, photos, the collage, frames and the family page follow (DECISION-121 to 125).
- **Santa's Workshop sessions and Zeffy ingestion (v1.94, B-167 Slice 1, DECISION-123):** `/admin/santas-workshop` under `santas_workshop.manage` (bound to `admin` and `board_member`; never `treasurer`, `member` or an `admin.*` key; the holders read about 100 families' names, emails and mobiles). A session (`practice` or `real`, immutable) carries its own dates, windows, the connected Zeffy campaign, the stuffy ticket rate ids and a per-session question map (normalized question text to field, several strings per field, plus `ignored`). Connect, then a purchase or Sync, then assign questions, then Remap. Needs attention is a flag with the raw text, never a drop; refund state is derived from the order, never stored per stuffy; Sync and Remap never touch worker-owned columns. A campaign maps to one session and cannot be disconnected in Slice 1, so the real campaign connects to a **real** session only; rehearse on a separate practice form. Nothing prompts the Friday-morning Sync before doors open; it is on the go-live checklist and the chair's calendar.
- **Santa's Workshop worker (crew) surface and photo store (v1.95, B-167 Slice 2, DECISION-121/122):** `/santas-workshop/crew/<slug>` is **code-gated, not permission-gated**. A volunteer enters a shared per-session code (8 unambiguous characters, stored AES-GCM-encrypted so an admin can re-read it, never in a URL) and receives a signed `HttpOnly` cookie bound to session id, code version, a random device id and 72 hours; `requireCrew()` re-checks the session row on **every** request (active, not paused, code version, Eastern closing date), so pause, rotate and close take effect on the next request; a `santas_workshop.manage` holder bypasses the code in the same helper. Entry is throttled in `sw_crew_attempts` (per IP-hash 5 failures in 10 minutes, per session 30); every denial is one identical 401. **Crew DTOs carry no parent email, mobile, Zeffy id or note** (`crew-contract-no-contact.test.ts`); the parent's name leaves the server only in the tag card and the `pickup-name` response, and the history must hold `name_shown`, then `pickup_check`, then the pickup transition, each newer than the stuffy's last revert. Every state write is pinned to the expected state under `FOR UPDATE` with a rollback sentinel; one current portrait per stuffy is a partial unique index. **Photo store:** bytes live in a private Google shared drive reached by a service account behind the `PhotoStore` interface (Drive in production or a hard failure; local filesystem in development; in-memory in tests); the database keeps metadata and a `storage_key` only. **One photo door:** only `photo-access.ts` reads photo bytes, routes resolve a credential, and every failure is 404; no web link or Drive file id appears anywhere in `src/` (scan-tested). `next.config.ts` adds a path-scoped `Permissions-Policy: camera=(self)` for the crew path after the global `camera=()`. The crew cookie is not a NextAuth session and never populates `session.user`. A photo that has not sent exists only on the volunteer's phone; closing a session signs phones out, so check that no phone says photos are waiting first. Dependencies added: `jsqr`, `qrcode`, `@types/qrcode`.
- **Santa's Workshop collage (v1.96, B-167 Slice 3, DECISION-125):** `/santas-workshop/c/<token>` is "anyone with the link": a 128-bit token created with the session, never rotated, never in a sitemap, `noindex, nofollow`, `Referrer-Policy: no-referrer`, `force-dynamic` so HTML never outlives a hide, images `private, max-age=300` (the accepted 5-minute window). **One visibility rule:** `decidePhotoAccess({ kind: 'public' })` in `photo-access.ts` decides both what the collage lists and what the photo door serves a stranger (published, unhidden group pictures; current, unhidden, consented portraits uploaded before the last publish; never check-in photos), through one row mapper, so the page cannot list what the door would refuse — never add a second filter on the page. The public DTO is a photo id and a kind only, plus, since v1.101.0 (DECISION-128), the admin-typed title and caption of scenes that hold an approved group picture (scan-tested); alt text is ordinal and every sentence is a fixed string. **Review before publish is enforced by the server, not the button:** publish is refused (`409 photos_unreviewed`) until an admin records the newest group photo's id as reviewed (`group_photos_reviewed` session-log row; "reviewed" is `created_at <= that photo's created_at`, compared in SQL); photos uploaded after the last publish, portraits included, stay private until "Publish late photos". An unpublished token shows "The photos arrive on <photo day>" (or "being prepared" once the day has passed), a purged one "These photos have been removed" (both 200, because the QR is printed before the photos exist and outlives them); an unknown or malformed token is one identical 404. An unrecognised photo-sharing answer on the Zeffy form means no portrait on the collage (fails safe). The collage does not expire by itself: the Jan 31 purge is a manual admin action (calendar reminder set).
- **Group-photo storyline scenes (v1.101.0, DECISION-128):** a session holds an ordered list of scenes (`sw_scenes`: title up to 60, caption up to 280, at most 20), written only by `scene-admin.ts` under `santas_workshop.manage` on the session page's Scenes card; `sw_photos.scene_id` is nullable with `ON DELETE SET NULL`, so deleting a scene moves its photos to "Other pictures" and never deletes a photo. The crew phone **reads** scenes (`GET …/crew/[slug]/scenes`) and sends only a scene UUID on a group upload; an unknown, deleted, foreign or malformed id gives the same 200 and the photo lands unscened (a scene problem never fails an upload), and a scan fails the build if crew code writes scene rows. The sticky choice and cached list live in `scene-store.ts` (localStorage, try/catch) and are cleared whenever the code screen shows. Admins reassign a photo's scene on the photos page. The collage groups **after** the single `decidePhotoAccess` pass: scenes in order (only those with an approved picture), then "Other pictures" (or "Group pictures" when there are no scenes), then portraits; a zero-scene page is the pre-v1.101 markup, and `photo-access.ts` must never mention scenes (scan-tested). Scene text is public and the validator rejects only contact shapes (email, link, long digit runs), not names: an admin reads every scene on the live collage before the real publish. "Copy scenes from another session" on the Scenes card (only into a session with no scenes, not into a purged one) and the "Include the N scenes" checkbox on Clone session both go through `copyScenes()` in `scene-admin.ts` (v1.102.0). **Storybook (v1.102.0):** `/santas-workshop/c/<token>/book` is a print-styled Server Component over `getCollage()` only (no db, photo-access or photo-store imports, scan-tested), one scene per Letter page, group pictures only (never portraits, check-in photos, names or an "Other" page), live state with at least one scene picture or it redirects to the collage; "Save as PDF" is the browser print dialog. Its headers come from the collage rule in `next.config.ts`, whose source is `/santas-workshop/c/:token/:path*` so every page under the token gets `no-referrer` and `noindex, nofollow` (pinned in `permissions-policy.test.ts`).
- **Frame export (v1.97, B-167 Slice 4, DECISION-124):** `/admin/santas-workshop/<id>/frames` (laptop only) turns each stuffy's current, unhidden portrait into a **1200 x 1800 (4x6 at 300 dpi) JPEG composited in the admin's browser** (canvas: portrait cover-cropped into a 1050 x 990 window, the stuffy's name and a small frame number drawn with `fillText`, the collage QR from `qrcode` module data at whole pixels per module with a quiet zone on a white plate, caption in words plus `westervillelions.org` and never the token link; JFIF density rewritten to 300 dpi by `jpeg-dpi.ts`) and zips them with `fflate` (`zipSync`, parts of `frame_part_size`, default 100). **Nothing about a frame is stored and there is no server rendering.** The server only allocates and persists **frame numbers** (`POST …/frames/manifest`: `sw_stuffies.frame_number` under a session lock, alphabetical within the first batch, never reassigned, a late portrait gets `max + 1`), lists withheld stuffies (hidden or no portrait), and records what the browser produced (`POST …/frames/exported`, idempotent, stamps `frame_exported_photo_id` so a retake shows as `changed`). **The zips contain pictures only; the index CSV (names, produced yes/no, reason) is a separate admin-only download** because the zips go to a photo counter. **Origin guard:** a real session's manifest is refused (`409 collage_url_not_production`) unless the collage URL starts with the production origin; practice sessions are exempt. The optional `frame-art` slot in `art-slots.ts` (1200 x 1800 transparent PNG with a clear window at x 75, y 225, 1050 x 990) replaces the drawn frame when supplied. Dependencies: `fflate`.
- **Family page and retention (v1.98, B-167 Slice 5, DECISION-125):** `/santas-workshop/f/<token>` (128-bit token per stuffy, identical 404 for unknown, malformed or withdrawn; `noindex`; no site chrome; printable, one Letter sheet after the print tweak) shows **the family's own current, unhidden portrait from the moment it exists, independent of consent and of the publish batch**; only the "whole day's photos" link waits for publish. The family portrait door is `GET /api/santas-workshop/family/[token]/portrait`, decided by the same `decidePhotoAccess` matrix. **Retention** (`src/lib/santas-workshop/retention.ts`): `purgeSession(id, 'personal' | 'public')` is resumable (`done:false` + `remaining`; re-post until done), eligible only when the session is closed and the Eastern date is on or after the scope's date, else `409 not_eligible` unless `force` with a reason — the reason is the only free text in `sw_session_log`, so the dialog says not to type a family's name; `personal` nulls parent and child data, raw answers, notes and the stored webhook snapshot and deletes check-in photo bytes, then sets `personal_purged_at`; `public` deletes portrait and group bytes, stamps every photo `purged_at`, then sets `public_purged_at`, after which **the photo door refuses every photo for every viewer, admin included**. Tombstones kept: payment id, item key, tag code, family token, state stamps, stuffy name (the description and every admin-typed reason are nulled by the personal scope; the forced-purge reason is the one free text kept for the audit). `resetPracticeSession` (practice only, `403 practice_only` on real) deletes bytes and rows, returns status to `draft`, clears both markers and the publish stamp, keeps configuration. **Nothing runs on a schedule and nothing closes a session by itself:** the purges are manual admin actions on the session's Retention card, eligible once the session is closed or its pickup day is a day past, and the privacy page's promises (details deleted by Jan 31; collage down by end of January) are kept only by the two calendar reminders (Jan 19 personal, Jan 31 public, 2027) plus a Close on Dec 21. Purge and reset are gated by `santas_workshop.manage` like everything else here.

### Member Portal
- **Login:** Google OAuth (via Google for Nonprofits) + password authentication. Any Google account can sign in and gets the `member` role, so **`members.view` does not mean "is a member"**: a page or route showing other members' data calls `canViewMemberData()` (`src/lib/member-access.ts`; DECISION-134). The session follows the database within 60 seconds (roles, suspension, member link), and a password change ends other sessions; routes that change any of these call `clearUserPermissionCache()`. `/register` takes no password: it emails a set-password link. Ten wrong passwords in 15 minutes pause password sign-in for that account.
- **Browser-supplied images** are checked by their bytes with `src/lib/image-data-uri.ts` when stored and when served (an SVG can run script in our origin). JSON-LD goes through `serializeJsonLd()`, never a bare `JSON.stringify`.
- **Member Directory:** Contact information for club members
- **Events:** Internal event calendar, per-occurrence RSVP system, "Add to Calendar" (.ics) download
- **Philanthropy Dashboard:** `/members/impact` — all-time and current-FY giving totals, giving by cause (CSS bar list), giving by fiscal year, recent named gifts. Two-tier gate: `impact.view` required when `philanthropyVisibility='board'`; any linked member when `='members'`.
- **Project/Activity Proposals:** `/members/proposals` — any linked member submits a proposal (draft-saved, autosaved, 5 required + ~5 optional fields) and tracks its status; the board reviews at `/admin/proposals` under `proposals.review`. Decisions are an **append-only** `proposalDecisions` history (`Submitted / Under Review / Approved / Declined / Deferred`) so a repeated deferral never overwrites the prior record — DECISION-084. Money/date/headcount fields are **tri-state**: a nullable value paired with an `*Unknown` boolean, because "I don't know yet" and "left blank" are different answers. Visibility is proposer-or-`proposals.review`, enforced server-side. **Submitting enqueues an HTML summary of the proposal to `board@westervillelions.org`** via `sendEmail()` (plus a confirmation to the proposer), isolated from the DB write per the deny-by-default outbound email invariant — this has shipped since v1.64; it carries every field the review page shows, in the same order, preserves the tri-state distinction, and sets `Reply-To` to the proposer. Approval deliberately triggers **no** automation — an approved proposal does not become an event, campaign, or budget line.
- **Treasurer role baseline (v1.88, DECISION-115):** the `treasurer` role holds `ledger.manage` by default (migration 0110) — next year's treasurer is expected NOT to be an admin, and `ledger.manage` gates reopen, categories, settings, fund edit, filings, waivers, and reconciled/prior-year/cross-entity moves. **Never bind `admin.users` / `admin.roles` to `treasurer`** (a holder could grant themselves admin); `src/lib/default-role-bundles.test.ts` parses the migrations and fails if that ever happens, so new bind statements must use the canonical `CROSS JOIN … NOT EXISTS` idiom (model: 0104/0110; `/add-permission` has it). Board-group membership is still needed for a working treasurer, but no longer for disbursements: it supplies `admin.dashboard` (without which the bare `/admin` front door bounces — B-137) and `ledger.approve` for budget approve/unlock only. Never bind `ledger.approve` to `treasurer`. **Email Queue** is gated by `email_queue.manage` (bound to admin + treasurer); for one release the five consumers (nav entry, page, retry route, layout badge, sidebar badge) accept `EMAIL_QUEUE_FEATURES` = that key OR `admin.users`, pinned together by `email-queue-gate-parity.test.ts`; dropping `admin.users` (B-136) must change all five (B-131 shipped in v1.109.0, so a role change now reaches an open session within about 60 s). **Queued email bodies are credentials:** the page runs `redactQueuedEmailHtml()` (`src/lib/email-queue-view.ts`) once before render — reset-token links, password shapes and 32+-hex runs — because the forgot-password and welcome emails carry live reset links; retry still re-sends the stored, unredacted row. Any new surface that renders persisted bodies must redact the same way. Budget writes use `BUDGET_WRITE_FEATURES` (`ledger.manage` OR `budget.edit`) everywhere, source-scan-tested; fund edit, donor delete and settings changes write `ledger_audit_log` rows (no reader yet — B-132).
- **Paid reimbursements are reconcilable and correctable (v1.88, DECISION-114):** paying records `bankAccountId` (required) and an optional normalized check number so the posted expense appears as a match candidate. The only write path onto a reimbursement-derived approved row is `POST/GET /api/admin/ledger/transactions/[id]/correct` with an explicit `operation` (`fill_bank_account` — record tier even for prior-year rows, atomic on `bank_account_id IS NULL`; `correct` — category, budget line, method, check number, memo, and bank account/date only while unmatched and unreconciled, tier via `requiredMoveTier()`), reason required for `correct` (fill uses a fixed reason), FOR UPDATE, pinned UPDATE, rollback sentinel on zero rows, audit `transaction_corrected` last; tier via `requiredCorrectionTier()`; the self-action rule (`isOwnReimbursementRequest`) applies to both operations — nobody reclassifies money paid to themselves. The `approvedAt` guards on PATCH/DELETE/split stay **unconditional** (DECISION-099 item 4, DECISION-106) — never carve them. Eligibility is one EXISTS on `ledger_reimbursements.ledger_transaction_id` in `src/lib/ledger-reimbursement-link.ts` (no marker column; B-85 narrowed). An earlier date or a method change away from Check that would newly hide a sent monthly statement is refused (`would_hide_statement`). Create-from-bank-line 409s `possible_duplicate` for a debit line matching a reimbursement row unless `acknowledgeDuplicate: true` (server-enforced). Shared helpers in `src/lib/ledger.ts`: the check-number normalizer (five call sites — never add a sixth), the payment-method set, `pickDefaultBankAccount`, strict `parseIsoDate`; `ledger-duplicate-candidates.ts` is the one finder (the move keeps a thin wrapper). `backfill-bank-account.ts` stays only as the bulk dry-run tool. A paid reimbursement over the large payment notice threshold also emails `board@` once, after the pay commits (DECISION-130; `boardNotice` in the 200 body).
- **Expense Reimbursements:** `/members/reimbursements` — any linked member submits a request with one or more receipts; the treasurer (any `ledger.record` holder) rejects or pays it at `/admin/ledger/reimbursements`. **No board approval step** — the board voted this out in September 2026 (DECISION-106); the board reviews paid items after the fact on the Paid tab. The submit email goes to the Board-position Treasurer (`resolveTreasurer()`), falling back to the other `ledger.record` holders. Since 2026-12-03 an informational notice also goes to `BOARD_EMAIL` through `sendEmail()` on every submit (asks the board for nothing; own try, never fails the 201). Nobody can pay or reject their own request, so a second `ledger.record` holder is required for the treasurer's own expenses. Mark Paid carries the amount and `updatedAt` the treasurer saw and 409s if the member edited the request meanwhile. Paying stamps the posted expense as approved so it stays locked. A legacy `approved` row is still payable/rejectable. Paying one over the large payment notice threshold also emails `board@` once (DECISION-130); that is a notice, not an approval. Not a durable-claim email path.
- **Several receipts per request (v1.107.0, DECISION-132):** a request carries one total, one description, one optional cause and **1 to 20 receipts**, held in `ledger_reimbursement_receipts` (FK named `ledger_reimb_receipts_reimbursement_fk`, unique on `(reimbursement_id, storage_key)`, read `ORDER BY sort_order, id`; no global unique on the key, no FK to the byte store, no key-format CHECK). **No partial payment:** a request with a non-reimbursable receipt is rejected and resubmitted (per-receipt amounts are B-228). **The paid ledger expense never copies a receipt key**; it stays linked through `ledger_reimbursements.ledger_transaction_id`, because the transaction edit route deletes replaced receipt bytes and a copied key would let it destroy the request's file. `src/lib/ledger-reimbursement-receipts.ts` is the only module that touches the child table or the legacy column (source-scan-tested; the reimbursement row type omits the legacy key). **One-release compatibility (removed by B-229):** `ledger_reimbursements.receipt_storage_key` is nullable, a request with zero receipt rows shows the legacy key as one synthetic receipt served only by `/receipt`, create and replace dual-write the first key, and POST/PATCH still accept the single `receiptStorageKey` field. Migration 0118's backfill is guarded on "request has no receipt rows" (never on the key) and sits inside a column-exists block; keep both guards when the column is dropped. **Pay guard:** `pay` reads the receipt fingerprint (ordered receipt ids) BEFORE the request row, then in the transaction locks the request row `FOR UPDATE` and re-reads the fingerprint in a later statement; any difference is the existing stale 409. Every receipt-set writer locks the request row first. Submit and PATCH verify every key with `ReceiptStorage.existingKeys()` (batch, key column only); that is a typo guard, **not a security boundary**: keys are not bound to the uploader and an unguessable UUID is the only protection (accepted residual, same as before the change; B-232 proposed). Lists carry `ReceiptRef = { id, displayName, sortOrder, available }` and never a key; the per-receipt routes resolve ownership and belonging in one query with one identical 404. The browser prepares (shrink, HEIC via WASM) and uploads each file as it is picked, one at a time, through `src/lib/receipt-upload-client.ts`; `receiptResponse()` is the one bytes-streaming response for the four reimbursement receipt routes (B-231 migrates the other two). The treasurer and board emails carry "Receipts: N attached" with no attachment or file link; still not a durable-claim path.
- **Social Media Post Requests:** `/members/social-requests` — any linked member requests the club post something to its social accounts (platform multi-select, post copy, optional image or link, desired post date, notes); editable/withdrawable until decided. The board reviews at `/admin/social-requests` under `social_requests.review` (bound to `admin` + `board_member`). Decisions are an **append-only** `socialRequestDecisions` history (`Posted / Declined / Deferred`), same shape as Proposals — a repeated deferral never overwrites the prior record. Submitting enqueues an email to `board@westervillelions.org` via `sendEmail()`, isolated from the DB write per the deny-by-default outbound email invariant. Deliberately no meeting-minutes citation trio (unlike Proposals) — a post request is operational, not a formal board commitment. No automation on decision.
- **Acknowledgment Letter Email:** `/admin/ledger/donors/letters` — emails an existing acknowledgment letter to the donor's addresses (all of them; `ledgerDonors.emails` is a flat `text[]` with no primary). **The claim is atomic on purpose**: `UPDATE ledger_acknowledgments SET sent_at = now(), sent_via = 'email' WHERE id = $id AND sent_at IS NULL RETURNING id` runs BEFORE any send, and a total send failure reverts it — a donor must never receive one receipt twice, nor have a row claim "sent" when nothing arrived. Results are regrouped by index, never by address: two donors can share one address. The treasurer is envelope-only (Reply-To/BCC), never body prose, because the letter carries its own signature block. **The UI must say "Emailed", never "Delivered"** — bounce visibility does not exist (B-47).
- **Club Files:** `/admin/club-files` — admins (`club_files.manage`, admin-only) upload PDFs (25MB cap) with a `public`/`members_only` visibility flag and attach them to events (`club_file_events` many-to-many). Bytes live in Postgres via `src/lib/club-file-storage/` (a **sibling** of receipt-storage, never `ledger_receipt_files` — DECISION-094) because document files can NEVER enter this public repo (the driving PDF carries personal emails; binary files evade the /pre-push PII grep). Uploads use a **chunked 3MB protocol** (DECISION-095) because Vercel hard-caps function request bodies at 4.5MB; downloads go through ONE route — `GET /api/club-files/[id]/download` — that re-checks visibility per request, 404s every failure (never 403), and returns a genuinely **streamed** Response (buffered responses hit the same 4.5MB cap). Replace-in-place swaps bytes under `SELECT ... FOR UPDATE` (no version history). Members see all files at `/members/records/files`; attached public files render on public event pages.
- **Event Announcement Emails:** `/admin/events/[id]/announce` — an `events.announce` holder (bound to `admin` + `board_member`; deliberately narrower than `events.edit`) emails every active member an event announcement from the club's domain, per-occurrence or full-series, with the .ics calendar file as a **true MIME attachment** (built by the same `src/lib/events.ts` helpers as the public ICS routes — never reimplemented). Attachments persist in `email_queue.attachments` (jsonb) because the queue's retry route bypasses `sendEmail()` and re-sends persisted rows directly — DECISION-092; dropping this would silently strip the calendar from retries. Every attempted recipient gets an `event_announcements` row under a shared `batchId` (success and failure alike, DECISION-093); members without email are shown, not dropped. Body is a fixed event-data template + optional note, signed "Westerville Lions Club". **UI says "Emailed", never "Delivered"** (B-47). Bulk send via `sendBulkMemberEmail()` as always.
- **Dues Reminders:** `/admin/dues/reminders` — the treasurer manually emails members whose dues are not recorded for the season. Signed by the holder of the Board `position = 'Treasurer'` via `resolveTreasurer()` (`src/lib/board-positions.ts`, DECISION-086), never by the sender; sending is gated separately on `dues.manage`. Partial payers are a separate, unchecked cohort with different wording; members with no email are shown, not dropped. Every send is recorded in `dues_reminders` (member + fiscal year) for the last-reminded badge. **Bulk member mail must go through `sendBulkMemberEmail()`** — never a hand-rolled loop over `sendEmail()`.
- **Club Records:** `/members/records` — meeting minutes (general, board, committee) and governing documents. Readable by any linked member; authored under `minutes.manage` / `documents.manage` (the **Notetaker** role, intended for the secretary), deleted under `minutes.delete`. Minutes are soft-deleted only and are retained permanently. Browsable by Lions year (July–June pills, per-year counts, opens on the current year) via `/members/records/[id]`; search spans every year regardless of the selected pill, matches minutes text/motions/action items, and shows a highlighted excerpt plus which field matched.
- **Governing Documents:** `/members/records/documents/[slug]` — the club's Constitution & By-Laws with full version history and side-by-side diffing. Versions are append-only: **corrections** take effect immediately, **amendments** stay `pending` until adopted under `documents.manage`, which records the adopter, the timestamp, and (optionally, backfillable) the citing minutes. The document's `currentVersionId` is the single source of truth for which text is operative.
- **Welcome Packet:** `/members/records/welcome-packet` — the club's annual new-member/orientation deck as a live, database-backed page (`welcomePackets` + a `welcomePacketCurrent` singleton pointer), not a git-committed file — the packet embeds the club's real giving/budget figures, so its content can never live in this public repo (see `docs/decisions.md` DECISION-090). Authored at `/admin/welcome-packets` under `welcome_packet.manage`, **admin-only by default** — this is load-bearing, since raw HTML is rendered as-authored (a documented, narrow exception to the project's no-raw-HTML-passthrough rule for admin-typed content). Editing an existing packet updates it in place; there is no version history. Members see only the packet marked current; `.flag` (board-review) annotations are always suppressed on the live page.
- **Monthly Financial Statements:** `/members/financial-reports` — read-only, print-friendly Statement of Financial Condition (One Month / Twelve Months / Annual Budget columns) for the Club's Administrative fund and the Foundation's Charitable fund, reproducing the treasurer's monthly board reports. Open to any linked member, no `FEATURES` gate; a month only appears once every posted transaction on/before its last day is reconciled (auto-appears, no manual publish step).
- **Same-title event fan-out:** The 2026-27 meeting schedule (General / Activities / Board) is seeded as **independent event rows, not a recurring series** (`scripts/add-2026-27-meeting-schedule.ts`), because the real schedule has exceptions a monthly rule can't express. Editing one such event at `/admin/events/[id]` offers "Also apply to N other upcoming '<title>' events" — exact-title match, upcoming only (filtered in JS with `isUpcomingWallClock()`, never `start_date >= now()` in SQL — DECISION-005), flat fields only from the server-side `EVENT_SIBLING_FAN_OUT_FIELDS` allowlist, one transaction, siblings recomputed from the stored title. Start/end date never fan out (B-78 tracks time-of-day).
- **Large-payment notice replaces disbursement approvals (DECISION-130, 2026-11-21):** nothing waits for approval. Every expense, Transfer/Sweep pair and itemized sweep batch inserts `posted`; no code path writes `pending` any more (source-scan-tested on the write sites), and `pending` survives only as a legacy read-only status on old rows, excluded from posted balances and shown with copy that points at no removed screen. After the write commits, `notifyBoardOfLargePayment()` (`src/lib/ledger-large-payment-notice.ts`) sends **one** escaped email to the `BOARD_EMAIL` constant through `sendEmail()` (never an address from input, no cc, never `sendBulkMemberEmail()`) when the amount is **strictly greater** than `disbApprovalThresholdCents` (0 = every payment; the field keeps its name, the label is "Large payment notice threshold"). **Only money going out notifies:** income never emails the board (QA caught a large donation notifying; the transactions route guards on `flow === "expense"` and the notifier input has no income kind). A paid reimbursement over the threshold notifies too; bank-line expenses, split children, dues and post-hoc amount edits do not (accepted residuals, measured 0/1 for the amount edit). `exceedsNoticeThreshold()` in the client-safe `src/lib/ledger-board-notice.ts` is the one `>` (the sweep preview's `willNotifyBoard` and the notifier share it; never write the comparison elsewhere). The notifier never throws and returns `not_needed | queued | failed`, carried in a non-persistent `boardNotice` response field that drives the recorder's toast (and the sweep builder's persistent alert); copy says "emailed"/"recorded"/"posted", never "delivered" or "approved". **Not a durable-claim path:** nothing records that a notice was sent, so DECISION-102/103 do not apply; adding such a record would trigger that exception and `sendEmailForDurableClaim()`. The subject is built from integer cents only, and every free-text field (payee, memo, fund names, recorder name) goes through the one `escapeHtml`; the sweep notice has no party, memo or donor. **Removed:** the Approvals page, the approve/reject/co-sign routes (they 404), their libraries, `getPendingApprovals`, the dashboard badge, the nav entry and the approver email; `/admin/ledger/approvals[/...]` is a 307 (never 308) to `/admin/ledger` in `next.config.ts` and the query string is preserved (`?txn=x` survives, harmless). **Kept on purpose:** `ledgerTxnCosigns` and every decision column stay in `schema.ts` (a `drizzle-kit push --force` would drop them otherwise), `lockDecisionGroup()` (void of a sweep batch), `classifyDecisionGroup`, `displayDeciderName`, `BOARD_MINUTE_MAX_LEN`, `RejectReimbursementDialog`, `ledger.approve` (now budget approve/unlock only, never bound to `treasurer`) and `safeCallbackPath()`: the proxy carries `pathname + search` into `callbackUrl` and every consumer (proxy, `/signin`, `/register`) must validate it with it. New rows carry no `approved_at`, so a large payment is recorder-editable until reconciled; the unconditional `approvedAt` guards still lock old approved rows. `board@` is refused by `sendEmail()` outside production (a `blocked_non_production` queue row, still `queued`) and must never be put in `EMAIL_DEV_ALLOWLIST`. DECISION-130 supersedes DECISION-116 items 1/3/4, DECISION-117, DECISION-058's gate and DECISION-126 item 3. B-217 tracks a read-only history of past decisions.
- **Itemized sweep is entries-first (DECISION-133, 2026-12-21):** `/admin/ledger/sweep` lists only gifts whose bank deposit is **reconciled or matched** (a closed session or a match row in any session): the row refusal `not_in_bank` lives in `classifySweepRow` and is evaluated in memory under the source lock, never as a SQL filter, so an unmatched gift stays visible under Held back with a link to reconciliation. Nothing is typed: no bank amount, no board minute, no prior-year reason (`board_minute` is NULL on new legs and copies; the column stays; `ledger.manage` still gates a prior-year gift). The page sends `expectedTotalCents` (the total it displayed) and create answers 409 `total_changed` if the locked rows differ; the three legacy keys are accepted and ignored for one release (B-236). A sweep that takes Public Funds below zero is a **warning, never a refusal**: the evaluator's `fundBalance` / `exceeds_fund_balance` carry before and after, the review shows a signed amber alert, the confirm dialog repeats it, and `formatSweepMoney` is signed (`-$16.00`). After posting, the done screen and the batch dialog show derived bank-transfer instructions (`describeBankTransfer()`, a Copy amount control, `SweepBatchDetail.bankStatus` `waiting | matched | cleared`); the entries come first and the money has not moved until the treasurer makes the transfer, so an unmade transfer is an unmatched leg to void. The `board@` notice (DECISION-130) is unchanged.
- **Month-long reconciliation (v1.110.0, DECISION-135):** a session can start with either balance blank (NULL, never 0; a blank renders "Not entered") and takes any number of Chase uploads. `planUpload()` (`src/lib/reconciliation-upload.ts`, pure) compares counts per row identity: new rows are added, existing rows and matches are never rewritten, an in-period row absent from a file covering its date gets `not_in_latest` (a flag; never deleted, never blocks Close), pending rows (the blank-Balance run at the newest end) are skipped and counted, and an older file adds rows but changes no flags, bank balance or `uploadedAt`. `closeBlockers()` (`reconciliation-close.ts`) is the one list of Close conditions, shared by the page and the write: both balances, an upload made after the period ended (Eastern), every in-period row matched, entries still summing to their row, posted, same account, zero delta; no override. Every write to an existing session lives in `reconciliation-writes.ts` (Discard is in `reconciliation-queries.ts`) and locks the session row first, then ledger rows by ascending id, then lines and matches; no ledger edit route takes a session lock. On a reopened session, changing a balance or removing a row needs `ledger.manage`. Rolling back past this release: fill blank balances first (old code reads NULL as 0).
- **Suggested matches, picker order and prefill (v1.111.0, DECISION-136):** computed on read, never stored, never applied without a press. `suggestMatches()` (`src/lib/reconciliation-suggest.ts`, pure, client-safe) pairs a row with an entry only when the row has one candidate (same signed amount, entry 180 days before to 10 after) and that entry is a candidate of no other unmatched row on the account in any session; pre-ticked only within 30 before / 3 after or on a matching check number; sweep-batch copies and batch totals are held back (totals over the unwindowed pool). `POST sessions/[sessionId]/confirm-suggestions` (`ledger.record`) locks the session then every named entry by id, recomputes once, matches only pairs still suggested and reports the rest; it shares `judgeMatch()` with manual matching. The browser calls only `orderForPicker()`. Fund and category prefill (`reconciliation-prefill.ts`) comes from the last matched row with the same letters-only description key; do not change `descriptionKey()` without re-measuring. Tick choices live in the matching grid so they survive `router.refresh()`. The Match button follows the last pair, with no inner scroll box, so reaching it passes every pair; `position: sticky` is not an option while `globals.css` sets `overflow-x` on both `html` and `body`.
- **Ledger corrections (Move / Delete):** `POST /api/admin/ledger/transactions/[id]/move` (GET = preview, same evaluator) changes a posted row's fund — and, cross-entity only, its bank account. `src/lib/ledger-fund-move-policy.ts` is an explicit allow-list with exactly **two cells**: (1) same entity, income, Administrative→Activity (v1.86, DECISION-109); (2) cross-entity, income, Foundation Charitable→Club Activity, for a gift physically deposited in the Club's bank (v1.87, DECISION-112/113). Both are **one-way ratchets** — the reverse directions are what the two-fund firewall exists to prevent — and the policy must never be merged with `ledger-transfer-policy.ts`, which denies Charitable→Activity as a movement of value; a unit test asserts no cell is allowed by both. Cell 1 never touches the bank account (reconciliation is keyed on it; the second narrow carve-out to the reconciled lock after DECISION-099). Cell 2 **requires** an explicit `destBankAccountId` (400 on same-entity moves), `ledger.manage`, and an unreconciled, unmatched, current-FY row — no reconciled carve-out; a closed-session-owned row gets a guided checklist (reopen → unmatch → move → give the freed bank line its right entry → re-close → sweep), never automation. Tier is per destination: `ledger.record` for an unreconciled current-FY same-entity move, `ledger.manage` otherwise; computed on the `FOR UPDATE` row; `expectedFundId` makes a double-click one audit row. **Receipts follow the issuer, money follows the row:** `ledger_acknowledgments.donee_entity_id` (write-once; stamped by ack creation, the NULL-only backfill in migration 0109, and the move via COALESCE *before* the entity changes) is read through the shared `ackDoneeEntityId` fragment in `src/lib/ledger-ack-donee.ts` by letter composition, ack lists and the register marker; 990/compliance/entity totals read the transaction's entity. A move keeps a sent acknowledgment and deletes an unsent one, and that settlement runs before the pinned UPDATE with a rollback sentinel on zero rows — a plain `return` from `db.transaction` commits. A move never un-gates a reconciled month — don't promise it. **Delete** takes a JSON `{ reason }` body, snapshots the row(s) into `ledger_audit_log` (one row per request, both legs of a transfer pair), and 409s when a sent acknowledgment exists. Audit payloads are `v: 1` (same-entity) / `v: 2` (cross-entity, both entities); the parser accepts both and the compliance reader matches either entity. `recordLedgerAudit()` (`src/lib/ledger-audit.ts`, DB-importing, admin-only — never import from a member surface; pure vocabulary in `ledger-correction.ts`) is readable on `/admin/ledger/compliance` → Recent corrections. **Reconciliation guards (v1.87, B-105):** the match route re-verifies each submitted row's bank account and posted status under `FOR UPDATE` inside its write transaction (409), and the close route refuses (400, naming ids) when any matched row's bank account differs from the session's — a plain SELECT is not blocked by a move's `FOR UPDATE`, so without these a cross-entity move racing a match left an orphan that close happily reconciled (QA reproduced it 4/4). B-104 tracks the remaining mirror pointer work. **The reconcile toggle refuses rows owned by a closed session** (refusal pinned inside the UPDATE) — before v1.86 any recorder could unlock a cleared row that way. The mirror (Club row whose cash landed in Foundation Checking) is deliberately NOT a move (`club_to_foundation_not_supported`): delete, re-enter on the Foundation register, done — B-96 tracks it.
- **Public Funds name and category counterparts (v1.99, DECISION-127; B-172 Inc 1):** the fund with `kind = 'activity'` (slug `activity`, never changed) is displayed by its **stored name**, which the treasurer sets in Edit fund at `/admin/ledger/activity` after deploy (nothing renames it; fresh installs seed "Public Funds"). Every surface reads it through `FundLabels` (`src/lib/ledger-fund-labels.ts`; `getFundLabels()` on pages, `FundRef.name` in the pure policies), and `fund-name-literal-scan.test.ts` fails the build on the literals "Activity" and "Public Funds" in ledger surfaces outside that module. A raw fund kind is never printed: use `fundKindBadge()` ("Public" for `activity`). **Category counterparts:** `ledger_categories.mirrors_category_id` (migration 0115, one-shot NULL-only seed guarded by a `category_mirrors_seeded` audit-log marker so a replay never re-links a pair the treasurer cleared) links a Club Public Funds income category to a Foundation charitable income category via `checkCategoryMirror()` (`ledger-category-mirror.ts`, `ledger.manage`); the counterpart's `countsAsGiving` and `ackNotRequired` are read-only on the Club side. It is **informational until the itemized sweep ships**: only display and the category write guard read it, and today's lump sweep ignores it. A donor can be set on new Public Funds and Foundation income (`donorId` on create), and the donor page totals Foundation gifts only (`sumDeductibleGiving()`).
- **Admin:** Member management, content updates, role/permission management, Google Group sync, campaigns, announcements, programs, users, membership applications, annual dues tracking, event announcement emails, club files, The Ledger (online accounting: books, reimbursements, budgeting, reconciliation, compliance/990, reports, donors & acknowledgments, an admin search across ledger records, and an in-app Treasury User's Guide at `/admin/ledger/guide`), meeting minutes, governing documents, project/activity proposals, social media post requests, subscriptions, suggestions, testimonials, email-queue inspection, sync-log audit, failed-login security log, in-app release notes, and contact submissions

### Admin-Area Protection Is Derived, Never Hand-Maintained

`src/proxy.ts` does **not** carry its own list of which permission guards which `/admin/*` area. It derives those rules from `ADMIN_NAVIGATION` via `getAdminProtectionRules()` (DECISION-082), so a new admin area is protected the moment it appears in the nav. Five separate features shipped locked-out because the two lists were maintained separately — do not reintroduce a hand-written rule table.

Two rules follow from this:

1. **The proxy is a coarse outer gate, not the gate.** Every admin page must still call `auth()` + `hasFeature()` in its own body. `src/lib/admin-page-feature-gates.test.ts` fails the build if an admin page ships without its own check.
2. **Widening a nav entry's permission widens proxy access.** Before broadening one, confirm every page under that segment gates independently — a page relying solely on the proxy will silently become reachable by the wider permission (this is exactly how `/admin/subscriptions` nearly leaked subscriber PII; it now has its own `subscriptions.view` key).

## Integrations

### Google for Nonprofits
- Google OAuth for member authentication
- Google Group sync (members ↔ committees) via `src/lib/google-groups.ts`. **Deny-by-default outside production** (`googleGroupWritesAllowed()`: `NODE_ENV === "production"` only): a non-production run makes no Google API call, logs a "Skipped (not production)" row in the Sync Log and returns `{ success: true, skipped: true }`. There is no opt-in. Sync behaviour is verified only on the live site.
- Gmail API for email notifications (future)
- Google Calendar sync (future)

### Zeffy
- Donation platform for the `/donate` page — one card per row in the `campaigns` table
- Each card opens a Zeffy donation form in a modal via `ZeffyEmbed` (`src/components/campaigns/zeffy-embed.tsx`), which iframes `https://www.zeffy.com/embed/…`
- The CSP `frame-src` in `next.config.ts` must whitelist `https://www.zeffy.com`, or the browser blocks the iframe with "This content is blocked"
- Campaign cards show the campaign's stored `image` when one is set and no picture otherwise (no brand fallback since v1.92; every card carries its title). Cards stretch to equal height per grid row. Zeffy's Cloudflare 403s server-side fetches of `www.zeffy.com` pages; the supported server path is the API below.
- **API and webhooks (v1.94, DECISION-123):** `src/lib/zeffy/` is a workshop-agnostic module (signature check, a hand-typed payload subset and the whitelist `toSnapshot()`, a rate-limited client whose `listPayments` requires a campaign id, the `zeffy_events` log, `toEmbedUrl()`). `POST /api/zeffy/webhook` has no `auth()`: the `Zeffy-Signature` HMAC over the raw bytes is the authentication. It is **organization-wide** (White Cane gifts arrive too), so a payment whose campaign no session maps is logged by ids and time only and **nothing is stored**. `payment.updated`/`deleted` carry only an id, so the consumer fetches the payment and applies the fetched snapshot; a snapshot older than the stored one is refused. Dedupe is on terminal outcomes only, so a failed event re-runs on Zeffy's retry. Registrants are written only by `applyPaymentSnapshot()` (webhook, Sync, Reprocess). One Zeffy organisation serves both the Club and the Foundation and pays out to the Club's bank; every online dollar lands in Public Funds first and the Foundation's share is swept (B-172). Docs: https://api.zeffy.com/api/docs.

### Resend
- Outbound transactional email via `sendEmail()` in `src/lib/email.ts`
- Messages enqueue into the `email_queue` table for delivery

### Cloudflare Turnstile
- Bot protection on public form submissions (contact, newsletter, membership application)

## Database Schema Patterns

### Path Alias
```typescript
import { db } from "@/lib/db";  // @/* maps to ./src/*
```

### Environment Variables
- `DATABASE_URL` - PostgreSQL connection string (pooled host)
- `DB_URL` - Alias for `DATABASE_URL` (some deploy environments use the shorter name)
- `PROD_DATABASE_URL` - **Scripts only, never read by the app.** The one-off scripts under `scripts/` resolve their target as `PROD_DATABASE_URL || DATABASE_URL || DB_URL` and print a `*** TARGET: PRODUCTION ***` banner when the first is set. They stay dry-run until `--apply`. Because `.env.local` is loaded by every script, setting this there makes production the default target for all of them — including destructive ones like `clear-budget-fy.ts`. Comment it out to make dev the default again.
- `SEED_ADMIN_EMAIL` - Read by `drizzle/run-migrations.mjs` only, to substitute the `{{SEED_ADMIN_EMAIL}}` token a few migrations embed in a `WHERE u.email = '{{SEED_ADMIN_EMAIL}}'` seed. Grants that email's `users` row the `admin`/`treasurer`/`budget_committee` roles on the next `pnpm db:migrate`. Unset (the default) substitutes to an empty string, which matches no user — a safe no-op. Set this in your own `.env.local` after your first sign-in to bootstrap yourself as admin on a fresh install; not needed in production, where these grants were already applied historically.
- `SCRIPT_OPERATOR_EMAIL` - Read by several one-off `scripts/*.ts` (ledger corrections, category cleanups, event seeds) to attribute the write to a `users` row (`recorded_by_user_id`, `created_by`, audit-log actor). Required by those scripts; each throws a clear error if unset. Set it to your own account's email before running one.
- `SHARED_HOUSEHOLD_EMAIL` / `SHARED_HOUSEHOLD_EMAIL_ALT` / `SHARED_HOUSEHOLD_EMAIL_ALT_FIRST_NAME_MATCH` - Optional, read only by `scripts/import-roster.ts` and `scripts/sync-roster.ts`. Handles a roster where two household members share one email — gives the second member (matched by first-name substring) a distinct login. Unset (the default) is a no-op.
- `NEXTAUTH_URL` - Application URL. **Must be exactly `https://westervillelions.org` in production:** the Santa's Workshop frame export refuses a real session otherwise (the collage QR printed on every frame is built from it).
- `NEXTAUTH_SECRET` - NextAuth secret key
- `AUTH_SECRET` - Alias for `NEXTAUTH_SECRET` (fallback used by `src/lib/auth/index.ts`). Also derives the Santa's Workshop crew-cookie key, the worker-code encryption key and the IP-hash key (HKDF, distinct from NextAuth's); **rotating it signs out every worker phone and makes every stored worker code unreadable**, so an admin must regenerate the codes afterward — never rotate it during the event.
- `GOOGLE_CLIENT_ID` - Google OAuth client ID (sign-in)
- `GOOGLE_CLIENT_SECRET` - Google OAuth client secret (sign-in)
- `RESEND_API_KEY` - Resend API key (outbound email)
- `RESEND_FROM_EMAIL` - From-address for outbound mail (e.g., `Lions Club <noreply@your-domain>`)
- `EMAIL_DEV_ALLOWLIST` - Comma-separated addresses a **non-production** process may email. Unset or empty means nothing sends. Club distribution lists are refused even if listed. See *Outbound Email Is Deny-By-Default Outside Production*.
- `TURNSTILE_SECRET_KEY` / `NEXT_PUBLIC_TURNSTILE_SITE_KEY` - Cloudflare Turnstile (optional)
- `SANTAS_WORKSHOP_NOW` - **Development only.** A full ISO instant that clocks the Santa's Workshop page to any of its four states for QA and the chair (e.g. `2026-11-10T12:00:00Z` shows it open). Read only when `NODE_ENV !== "production"`; never from the URL. Unset (the default) uses the real clock.
- `ZEFFY_WEBHOOK_SECRET` - `whsec_...` from Zeffy Settings → Integrations → Webhook. Verifies `POST /api/zeffy/webhook`; unset makes the endpoint fail closed (500 `not_configured`). **Production only; `.env.local` must hold the made-up `whsec_devexample`**, which the e2e fixtures sign with — the real secret in a dev file is useless (Zeffy cannot reach a laptop) and makes every signed-order e2e fail with 400 (2026-10-13).
- `ZEFFY_API_KEY` - bearer key generated by the Zeffy organization owner. Needed for `payment.updated`/`payment.deleted` handling (those events carry only an id), Sync, Reprocess and the form picker. **Set it before registering the webhook URL.**
- `ZEFFY_DEV_CAMPAIGN_ALLOWLIST` - comma-separated Zeffy campaign ids a **non-production** process may read; unset means no Zeffy call. A dev server holding the production key can therefore never pull real parents' data. Never list a donation form.
- `ZEFFY_API_BASE_URL` - test-only override of the Zeffy API host; honoured only when `NODE_ENV` is not `production`.
- `GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON` - the Santa's Workshop photo store's service-account key file minified to one line (`jq -c . key.json`). Read only by `src/lib/santas-workshop/photo-store/config.ts`. Production hard-fails without it; never logged, never in a work-log.
- `GOOGLE_DRIVE_SHARED_DRIVE_ID` - the private shared drive the service account is a member of.
- `GOOGLE_DRIVE_PHOTO_ROOT_FOLDER_ID` - optional folder inside that drive (default: the drive root).
- `SW_PHOTO_STORE` - **Development only.** `drive` opts a non-production process into Drive; anything else uses the local store (`.santas-workshop-store/`, gitignored). Ignored in production, where Drive is mandatory (an `.env.local` has carried production credentials before, so a key's presence never selects Drive in development).
- `SW_LOCAL_STORE_DIR` - development only: where the local adapter writes (default `.santas-workshop-store`).
- `SW_ALLOW_NON_PRODUCTION_FRAME_ORIGIN` - **Development only.** `1` allows exporting a REAL session's frames from a non-production origin; ignored in production. Practice sessions never need it.
- `GOOGLE_GROUPS_CLIENT_ID` - OAuth client ID used by `src/lib/google-groups.ts` for Group sync
- `GOOGLE_GROUPS_CLIENT_SECRET` - OAuth client secret for Group sync
- `GOOGLE_GROUPS_REFRESH_TOKEN` - Refresh token used by Group sync (domain-wide delegation). `.env.local` holds a real one, so the sync refuses to run outside production. Before 2026-12-10 dev and e2e runs synced the real club@ list 46 times.
- `GOOGLE_ADMIN_EMAIL` - Workspace admin address used as the impersonation subject for Group sync
- `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` / `E2E_ADMIN_PASSWORD_HASH` - **e2e tests only.** `scripts/create-test-user.mjs` upserts a dedicated admin user in the target database using `E2E_ADMIN_EMAIL` + `E2E_ADMIN_PASSWORD_HASH` (a pre-computed bcrypt hash); `e2e/helpers/auth.ts` then signs in through the real credentials form using `E2E_ADMIN_EMAIL` + `E2E_ADMIN_PASSWORD` (the matching plaintext). All three must be set in `.env.local` before running `pnpm test:e2e`, or the suite throws immediately rather than running against an unknown account.

## Database Migrations

SQL migrations in `/drizzle/migrations/`. All migrations re-run on every deploy (no tracking table). Every migration must be fully idempotent.

**Critical Rules:**
1. Every statement must be idempotent (use `IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, etc.)
2. Never reference objects that may not exist
3. Never reference objects created by later migrations
4. Try old schema first, then new

**Safe pattern for seed data:**
```sql
INSERT INTO roles (name, description)
SELECT 'Admin', 'Administrator role'
WHERE NOT EXISTS (SELECT 1 FROM roles WHERE name = 'Admin');
```

The build pipeline runs `pnpm db:migrate` (SQL migrations) then `drizzle-kit push --force` (sync `src/lib/db/schema.ts` to the live DB). Locally `drizzle-kit push` prompts on the `ledger_entities_slug_unique` and `dues_settings_fiscal_year_unique` name drift and re-proposes ten foreign keys whose names exceed 63 characters (B-165); answer No to every truncate prompt.

## Key Patterns

### Authentication
```typescript
// Check if user is authenticated
import { auth } from "@/lib/auth";
const session = await auth();
if (!session?.user) {
  redirect("/signin");
}
```

### Permission Gating
```typescript
import { FEATURES, hasFeature } from "@/lib/permissions";

if (!hasFeature(session.user.features, FEATURES.MEMBERS_EDIT)) {
  redirect("/access-pending");
}
```

### Toast Notifications
```typescript
import { toast } from "sonner";
toast.success("Success message");
toast.error("Error message");
```

### Email
```typescript
import { sendEmail } from "@/lib/email";

await sendEmail({
  to: member.email,
  subject: "Your RSVP is confirmed",
  html: "<p>...</p>",
});
```

### Styling with Tailwind
- Use Tailwind CSS utility classes
- Custom brand colors: `bg-lions-blue`, `text-lions-gold`, `bg-lions-blue-dark`
- Responsive design: mobile-first approach

## UX Guidelines

These standards must be followed consistently across all pages.

### Card Styles

**Interactive cards** (clickable, hoverable — events, groups, service areas, campaigns):
```
bg-white rounded-2xl shadow-lg hover:shadow-xl transition transform hover:-translate-y-1 overflow-hidden
```

**Non-interactive cards** (informational — member list items, detail panels):
```
bg-white rounded-2xl shadow-sm overflow-hidden
```

Never mix `rounded-xl` and `rounded-2xl` in card containers. Always use `rounded-2xl`.

### Empty States
```
bg-gray-50 rounded-2xl p-10 text-center text-gray-500
```

### Buttons

**Primary button:**
```
bg-lions-blue text-white px-6 py-3 rounded-lg font-semibold hover:bg-lions-blue-dark transition
```

**Secondary button (outlined):**
```
border-2 border-lions-blue text-lions-blue px-6 py-3 rounded-lg font-semibold hover:bg-lions-blue/5 transition
```

**Always use `rounded-lg`** — never `rounded-full` for buttons, even in hero sections.

Hero buttons may use larger padding (`px-8 py-4`) and `text-lg`, but must still use `rounded-lg`.

**Hero/CTA variant:** buttons in hero and CTA bands may add `transform hover:scale-105` (always paired with `transition`) for a subtle zoom on hover. Keep this to hero/CTA bands — regular in-page buttons don't zoom.

**Chips are not buttons:** small follow/tag pills (e.g., the homepage social-follow links) may use `rounded-full`; the `rounded-lg` rule applies to buttons only. Chips still need a 44px tap height (`py-3`) and a focus ring.

### Confirm / Destructive Actions

**Never use `window.confirm()`, `window.alert()`, or `window.prompt()`.** These are browser-native dialogs that cannot be styled, block the main thread, and are inconsistent across platforms.

Always use `<ConfirmDialog>` from `@/components/ui/confirm-dialog` instead:

```tsx
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

const [deleteOpen, setDeleteOpen] = useState(false);

<button onClick={() => setDeleteOpen(true)}>Delete</button>
<ConfirmDialog
  open={deleteOpen}
  onOpenChange={setDeleteOpen}
  title="Delete item?"
  description="This action cannot be undone."
  confirmLabel="Delete"
  destructive
  onConfirm={handleDelete}
/>
```

Use `destructive` prop for irreversible actions — renders the confirm button in red.

### Colors

- **On dark (blue) backgrounds:** social icon hover = `hover:text-lions-gold`
- **On light backgrounds:** social icon hover = `hover:text-lions-blue`
- Use `lions-gold` as an accent (badges, highlights, section labels), not as a card border
- Do not use `lions-red` — it is not defined in the theme and renders transparent

### Page Hero Banners

**Public pages** (`py-20` with blue gradient):
```
bg-gradient-to-br from-lions-blue to-lions-blue-dark text-white py-20
```

**Member portal pages** (`py-12` — secondary context):
```
bg-gradient-to-br from-lions-blue to-lions-blue-dark text-white py-12
```

Public page subtitles use a gold eyebrow label with `uppercase tracking-widest text-sm text-lions-gold mb-2`.

### Links

- Back links: `text-lions-blue hover:underline` with `&larr;` arrow
- Inline "learn more" / "see all" links: `text-sm font-semibold text-lions-blue hover:text-lions-blue-dark` with SVG arrow icon
- All interactive links must have `focus:outline-none focus:ring-2 focus:ring-lions-blue rounded` for accessibility

## Content Guidelines

### Writing Tone
- Warm, welcoming, community-focused
- Highlight impact and service
- Encourage volunteerism and membership

### Service Areas to Highlight
- **Youth Programs:** Scholarships, youth activities
- **Community Service:** Local initiatives, partnerships
- **Humanitarian:** Disaster relief, community support
- **Vision:** Still important, but not the primary focus
- **Environment:** Conservation efforts
- **Hunger Relief:** Food drives, meal programs

## Gotchas

- **Blue/gold theme:** Primary color is `lions-blue`, accent is `lions-gold` — do not use red (`lions-red` is undefined and renders transparent)
- **Google OAuth:** Requires Google for Nonprofits account setup
- **Zeffy:** embedded forms are iframes (CSP `frame-src` must allow `https://www.zeffy.com`); `www.zeffy.com` 403s server-side fetches, `api.zeffy.com` with `ZEFFY_API_KEY` is the supported path; the webhook is organization-wide and stores nothing for an unmapped campaign
- **`neonctl connection-string --branch-id <id>` is silently ignored and returns the PRODUCTION endpoint.** Pass the branch id positionally (`neonctl connection-string <branch-id> --project-id … --pooled`) and compare the host before any write (caught by the database-admin on 2026-10-12 before anything ran)
- **CSP `script-src` needs `'wasm-unsafe-eval'`:** the in-browser HEIC receipt-upload fallback (DECISION-039) instantiates WebAssembly, which Chrome/Firefox refuse without this token. v1.75.0 dropped it as hardening and silently broke iPhone receipt uploads for five days (fixed in v1.76.1). See the inline comment above `script-src` in `next.config.ts` before touching that line again — note the comment there still cites the superseded DECISION-038.
- **Mobile-first:** Ensure all pages are mobile-responsive
- **Migrations re-run on every deploy:** Every SQL statement must be idempotent
- **No native browser dialogs:** Use `<ConfirmDialog>` (or shadcn `Dialog`), never `window.confirm()` / `window.alert()` / `window.prompt()`
- **A Postgres `timestamptz` carries microseconds and a JavaScript `Date` only milliseconds.** Never read a cutoff into a `Date` and compare it back against the column in SQL: the newest row is always "after" the truncated cutoff (S3-D1 left the newest collage photo permanently unreviewable). Keep such comparisons in SQL, or carry the row id.
- The collage page hides the site header and footer with a scoped `<style>` on `body > header, body > footer`; the family page reuses it.
- A frame's QR encodes the collage link; the production link is about 69 characters (QR version 5). The plate size is tuned so modules stay at or above 8 px at 1200 x 1800; do not shrink it. A vertical phone portrait loses about a quarter of its height in the near-square window, so the crew prompt says to shoot portraits sideways.

## Agent Roster

Agents live in `.claude/agents/`. Spawn the right one for the phase.

| Agent | Pipeline phase | When to invoke |
|-------|---------------|---------------|
| **analyst** | Phase 1 & 6 | Functional refinement before design; shipped-vs-intent review after QA. |
| **architect** | Phase 2 | New subdirectories, npm dependencies, structural changes. |
| **tech-lead** | Phase 3 | Before writing >50 lines; authors the design doc. |
| **database-admin** | Phase 4 (schema) | `schema.ts` changes, idempotent migrations, indexes. |
| **api-developer** | Phase 4 (server) | Route handlers, server actions, business logic. |
| **ux-developer** | Phase 4 (client) | React components, member portal and admin pages, forms. |
| **full-stack-developer** | Phase 4 (small/coupled) | Features small enough that splitting adds overhead. |
| **deployment-engineer** | Reactive | Invoked on demand; `/pre-push` covers the routine pre-deploy checklist. Production build verification, env vars, build failures. |
| **qa** | Phase 5 | Typecheck, production build, dev-server smoke, manual click-through, PASS/FAIL verdict. |

**The full six-phase pipeline is defined below. Every feature flows through it. Work is not complete until analyst issues SHIP IT in Phase 6.**

When handing off between phases, preserve the prior phase's full output in the work-log. Do not summarize away the analyst's gaps or the architect's invariant rulings.

## Development Pipeline

Every change — new feature or bug fix — flows through six phases. Loop-backs are expected.

```
Phase 1            Phase 2            Phase 3
─────────          ─────────          ─────────
analyst    ──►    architect   ──►    tech-lead
Functional         Architectural      Technical
refinement         review             design
   ▲                                    │
   │                                    ▼
   │                                  Phase 4
   │                                  ─────────
   │                                  Implementer
   │                                  (db-admin |
   │                                   api-developer |
   │                                   ux-developer |
   │                                   full-stack)
   │                                    │
   │                                    ▼
Phase 6            Phase 5
─────────          ─────────
analyst    ◄──    qa
Shipped vs         Verification
intent             (typecheck + build
sign-off            + manual click-through)
```

A loop-back from any later phase returns to the **earliest** phase where the failure originated, not just the previous phase.

### Phase 1 — Functional Refinement (analyst)

**Trigger:** New feature request or bug report.
**Output:** Five-pass review (user verbs, flow audit, permissions, gaps, adversarial pass).
**Gate:** Verdict must be `READY FOR DESIGN` or `READY WITH NOTES`.
**Loop-back:** `NEEDS REWORK` or `NOT YET` returns to the user. Pipeline pauses.

### Phase 2 — Architectural Review (architect)

**Trigger:** Phase 1 advanced.
**Output:** Verdict on directory placement, server/client split, dependency requirements, invariant compliance.
**Gate:** `Approved` or `Approved with suggestions`.
**Loop-back:** `Needs revision` returns to Phase 1 if the feature shape is wrong; otherwise the architect documents the resolution and advances.

### Phase 3 — Technical Design (tech-lead)

**Trigger:** Architect approved Phase 2.
**Output:** Design doc covering permissions, API contract, data model, component plan, implementation order, edge cases.
**Gate:** Design complete and the implementer is named.
**Loop-back:** Architectural concern returns to Phase 2. Functional inconsistency returns to Phase 1.

### Phase 4 — Implementation

**Trigger:** Tech-lead's design is complete.
**Implementer selection:**

| Scope | Implementer |
|-------|-------------|
| Schema only | **database-admin** |
| Route handlers, server actions, server logic | **api-developer** |
| React components, pages, forms | **ux-developer** |
| Spans server + client and is small | **full-stack-developer** |

**Specialist split vs. full-stack:** For a large feature with new schema + API + UI, run the specialist split (database-admin → api-developer → ux-developer) — every increment of The Ledger ran this way cleanly. Reserve **full-stack-developer** for work that is small and tightly coupled (~< 150 lines across API + UI) where a handoff would add more overhead than it removes.

**Scope is routed at the phase where it appears.** Every Phase 3 design opens with a "Rulings that differ from Phase 1/2 (read first)" section; every Phase 4 handoff has "Deviations from the design". Anything an implementer or user adds beyond the design is listed there and routed by size: under ~30 lines, no schema and no new API → absorbed with a note; a new schema, API or page → back to Phase 3; a new flow or permission → back to Phase 1. Scope added by an agent unprompted (as in the 2026-09-10 compiler-findings case) is rejected unless it meets the same test.

**Gate:** Typecheck passes. The production build (`pnpm build:only`) passes. No native browser dialogs. No `console.log` left in production paths. All invariants honored. Migrations are idempotent. Auth + `hasFeature()` gates present on every protected route/action. **Every unit test named in the Phase 3 design doc is written and passing** — the implementer delivers these, not qa.
**Loop-back:** Design unbuildable returns to Phase 3. Architectural problem discovered returns to Phase 2.

### Phase 5 — Verification (qa)

**Trigger:** Implementer reports Phase 4 complete.
**Output:** Build Verification Report in the work-log — typecheck, production build, dev-server smoke test, manual click-through of the user-facing flow.
**Gate:** Verdict must be `PASS`.
**Loop-back:** `FAIL` returns to the implementer (Phase 4) with the failing flow cited. If a failure reveals a design flaw, escalate to Phase 3.

### Phase 6 — Shipped vs Intent (analyst)

**Trigger:** QA's PASS.
**Output:** Final verdict comparing the shipped feature to the Phase 1 description.
**Gate:** Verdict must be `SHIP IT`. **No other verdict closes the pipeline.**
**Loop-back:** `SHIP WITH NOTES` ships, but each note becomes a tracked follow-up. `NEEDS REWORK` returns to Phase 3 or 4 depending on the issue.

### Bug-Fix Variant

| Phase | Bug-fix behavior |
|-------|-----------------|
| 1 (analyst) | Brief — confirms the bug is real and that the fix preserves intended behavior. |
| 2 (architect) | Skip if the fix doesn't touch invariants; document the skip in the work-log. |
| 3 (tech-lead) | Brief design or skip if the fix is trivial; document the root cause regardless. |
| 4 (implementer) | Writes the fix. Captures reproduction steps in the work-log. |
| 5 (qa) | Reproduces the original bug on the pre-fix code, then confirms the fix removes the failure. |
| 6 (analyst) | Confirms the bug no longer manifests for the user. |

**Durable-claim exception.** A change that adds, modifies, or converts a code path into one that
writes a durable "this was sent" claim — a permanent `sentAt`, a partial-unique-indexed success row,
an append-only history row recording a message as sent, or any equivalent — is **never** eligible for
a Phase 2 skip or an abbreviated Phase 3, regardless of how small the diff is. Phase 2 must confirm
the change uses `sendEmailForDurableClaim()` / `sendBulkMemberEmailForDurableClaim()`
(DECISION-102/103); Phase 3 must name which of the three outcomes reverts the claim.

This is phrased as a standing exception rather than a judgment call on purpose. The rule it backstops
("don't skip review when you're touching this invariant") is circular — the person who would skip it
is precisely the one who didn't notice they were touching it. Recognising *"am I writing a durable
sent-claim?"* requires no knowledge of DECISION-102. Six same-shaped defects shipped in 24 hours on
2026-09-25, several through exactly this seam; one of them cost a month of undelivered club mail.

**Skipping a phase requires explicit notation in the work-log. No silent skips.** Even a trivial bug fix gets a minimal work-log stub (slug, one-line root cause, reproduction steps, which phases were skipped and why) — the work-log is the pipeline's source of truth and an untracked fix is invisible to the next session.

### Concurrent Pipelines (shared working tree)

When more than one pipeline is in flight against one working tree:

1. **Scratch space.** Every agent works in `<scratchpad>/<pipeline-slug>/` from its first command and never writes to the scratchpad root. **`rm -rf` only a path you created in the same command** (from `mktemp -d` or your own `<pipeline-slug>/` subdirectory, verified non-empty and absolute) — never a directory you "just made by mistake" and cannot vouch for.
2. **One dev server, owned by the orchestrator.** Agents do not kill, replace or restart the `:3000` server; ask the orchestrator, which announces the restart in the affected work-logs. A schema change in any pipeline requires a restart before another pipeline's live checks. `pnpm dev` replays `drizzle/migrations/` at start: a pipeline's in-flight migration is applied by *every* pipeline's server start, so migration files are not added to the tree until the owner's Phase 4 schema step is complete.
3. **Gate failures in files you did not touch are "concurrent, not this diff."** Record file, line and owning pipeline; re-run until green or classify; never edit another pipeline's file to turn a gate green. A PASS states the tree state it was measured on.
4. **Filing.** Architects and analysts draft; only tech-lead edits `docs/decisions.md` (this narrows `tech-lead.md`'s "architect logs architectural ones" — in every log read, the architect already drafted rather than filed), only the orchestrator or tech-lead edits `docs/backlog.md`, `package.json` and `docs/release-notes/`. Other agents write "Proposed DECISION/backlog text" blocks. IDs are reserved by the orchestrator in a `Reserved IDs:` line in the work-log header at pipeline start; migration numbers are re-derived (`ls drizzle/migrations | sort | tail -3`) at Phase 4 start.
5. **Worktrees.** A pipeline that adds a migration, and any second pipeline in Phase 4/5 at the same time, runs its implementers and qa in an `isolation: "worktree"` with its own Neon branch for the dev database and its own `.env.local` copy. Read-only phases (1, 2, 3, 6) share the main tree. A soft cap of two pipelines past Phase 3 on one tree.
6. **Push.** One `/pre-push` on the combined tree after every in-flight pipeline reaches Phase 6; the orchestrator, not an individual QA, owns the push gates. Commits are split by pipeline with hunk-level staging where files interleave.

*Why:* the week of 2026-09-26 to 2026-10-02 ran four pipelines on one tree and logged 14 collision incidents (red gates from half-written files, one `rm -rf` on a path the agent could not vouch for, the single dev server killed by at least four agents, bundled commits that cannot be reverted separately), none of which shipped a defect. See `docs/reviews/2026-10-02-retrospective.md` §2.5.

### Per-Feature Tracking

Every piece of work gets a work-log file at `docs/work-log/YYYY-MM-DD-<slug>.md` (use the date the work started) from `docs/work-log/_template.md`. The work-log is the source of truth for pipeline state — Claude reads it at session start to determine where the work stands and which agent to invoke next.

## Periodic Reviews

Seven reviews run on rolling cadences to keep the codebase, docs, security posture, test coverage, instruction layer, dependency footprint, and the development process itself from drifting.

| Review | Cadence | Owner | Why it exists |
|--------|---------|-------|---------------|
| **Test coverage** | 7 d | qa | Coverage drifts faster than any other axis on a fast-moving project; a weekly sweep — Vitest unit tests, Playwright e2e, plus any manual click-throughs for flows the runner can't reach — catches gaps while the context for the missing tests is still recent. |
| **Retrospective** | 7 d | all agents → tech-lead synthesizes | Pipeline efficacy needs short feedback loops — a weekly retrospective produces concrete edits to agents and to this file before bad patterns calcify. |
| **Code** | 30 d | architect | Complexity hotspots, dead code, **copy-pasted logic that should be one shared helper**, and quiet violations of invariants accumulate over weeks; a monthly pass keeps the codebase shaped the way the project is meant to be shaped. |
| **Documentation** | 30 d | tech-lead | Docs drift silently — a monthly audit catches stale environment-variable lists, broken cross-links, and CLAUDE.md sections that no longer match reality. |
| **Security** | 30 d | api-developer + database-admin | A monthly sweep of auth boundaries (Google OAuth scopes, NextAuth session shape, member-data exposure), Google Group sync surface, OAuth-token storage, dependency CVEs, OWASP surface area, **and a PII sweep of the repository itself — personal addresses, phone numbers, postal addresses, and any person hard-coded into a migration or script. The repo is public; see *No Personal Data in the Repository*.** |
| **Agent & instruction** | 30 d | tech-lead | Agents and `.claude/` settings accumulate stale guidance, unused tools, and references to features that no longer exist; a monthly review keeps the instruction layer honest. |
| **Dependencies** | 30 d | deployment-engineer | A monthly review of `pnpm outdated` and `pnpm audit` keeps the dependency graph current without inviting weekly churn. |

Ownership claims for each review are reflected in the relevant agent file under `.claude/agents/` — read the named owner's agent file for the specifics of what each review covers and where its detail file lands.

### Duplication Is a Review Finding, Not a Style Preference

The code review must flag **the same decision implemented in more than two places** and
require it be consolidated. This is a correctness rule, not tidiness: a rule living in twelve
places is twelve places to get it wrong and nowhere to change it.

The case that prompted it (2026-08-12): the from-address fallback for outbound mail was
copy-pasted **12 times**, an HTML escaper **6 times** (in three different shapes), and the app-URL
fallback **8 times**. One of those escaper copies had simply been omitted, sending
member-supplied text unescaped into an email delivered to the whole board — caught in review
by luck rather than by structure.

What is NOT duplication: many features calling the same helper. Eighteen `sendEmail()` call
sites are eighteen features that legitimately send different messages. The finding is the
boilerplate repeated *around* each call, not the calls.

When the reviewer finds it, the expected output is a backlog item with a count and a proposed
shared home — not a note that the code "could be DRYer".

### Cadence Check at Session Start

`docs/reviews/log.md` is the source of truth for review history. Before starting any non-trivial work, read it and check the most recent date for each review type against its cadence. If any review exceeds its cadence — or has never been run — surface this:

> "Three reviews are due before we start:
> - Test coverage: 12 days (last YYYY-MM-DD)
> - Code: never run
> - Documentation: 35 days
>
> Want me to run all three, run one (which?), or proceed and defer?"

If the user says proceed, do not append a fake log entry — the next session will surface the gap again.

Also read the most recent `retrospective` line. If its `musts:` figure is not `n/n`, list the open MUSTs by name before any feature work, the same way an overdue review is surfaced. This is what lets a retrospective's edits land: the checkpoint sits in a file every session already reads.

**Trivial work skips the cadence check:** typo fixes, single-line config edits, answering codebase questions.

### Logging Outcomes

After a review, append one line to `docs/reviews/log.md`:

```
YYYY-MM-DD | <type> | <one-line outcome>
```

For substantial reviews, also write `docs/reviews/YYYY-MM-DD-<type>.md` with details and link it from the log entry.

A retrospective is not closed until each MUST it proposes has been applied or explicitly declined by the user, in the same session. Its log line ends with `musts: <applied>/<proposed>`. If the user is not present to approve edits, the retrospective logs `musts: 0/<n> (awaiting approval)` and the next session treats that as an overdue review.

## Document Naming

| Document type | Filename pattern | Example |
|---------------|------------------|---------|
| Work-log entry | `docs/work-log/YYYY-MM-DD-<slug>.md` | `docs/work-log/2026-05-18-volunteer-hours.md` |
| Review detail | `docs/reviews/YYYY-MM-DD-<type>.md` | `docs/reviews/2026-05-18-security.md` |
| Release notes | `docs/release-notes/vX.Y.md` | `docs/release-notes/v1.12.md` |
| Decision log | `docs/decisions.md` (single file, append at top) | `DECISION-007: ...` |

Slugs are short, lowercase, hyphenated, and stable. Don't rename them after the work-log is created.

## Workflow Rules

1. **Do not auto commit or push.** Wait for explicit user approval. Production deploys from `main`.
2. **No native browser dialogs.** `alert()`, `confirm()`, `prompt()` are forbidden anywhere in the app. Use `<ConfirmDialog>` from `@/components/ui/confirm-dialog` for destructive confirms, or shadcn `Dialog` for everything else.
3. **No secrets in committed files.** `.env.local` is gitignored; never read from `.env` files into committed code.
4. **Document decisions.** Architectural or implementation decisions go to `docs/decisions.md` (newest first, numbered).
5. **Use `/pre-push` before every push to `main`.** Typecheck, build, schema check, release notes. The skill never pushes — it only reports readiness.
6. **Run migrations after schema changes.** `export $(grep -E "^DATABASE_URL=" .env.local | xargs) && pnpm db:migrate`. Every statement in `drizzle/migrations/` must be idempotent — migrations re-run on every deploy.
7. **Test locally before pushing.** Run `pnpm dev` and verify changes in the browser. Run `pnpm build:only` to confirm the production build passes.
8. **Never rewrite `main`'s history to diagnose an external-system failure.** If a deploy/CI failure appears after a push, the commit is rarely the cause — especially when the *same input* (identical commit/author) suddenly produces a *different result*, which means the external system's state changed, not your code. Get ground truth from the failing service's dashboard/logs **before** amending, re-authoring, or force-pushing. The 2026-06-24 Vercel deploy block (a duplicate Vercel account had claimed the GitHub login — see `docs/reviews/2026-06-24-retrospective.md` and the deployment-engineer agent's "external-system failures" note) cost three needless force-pushes that fixed nothing.
9. **Delegate substantive work to background agents; keep the main thread responsive.** For any non-trivial or multi-step work — investigations, feature implementation, reviews, data diagnostics, doc-heavy changes — spawn an agent (via the Agent tool, which runs in the background) rather than doing the work inline on the main thread. The main thread is for orchestration, clarification, quick reads, and relaying results, so the user can ask questions and redirect without waiting on a long-running task. Trivial single-step actions (one file read, a one-line edit, answering a question directly) may stay inline. When several pieces of work are independent, launch them as parallel background agents; when they share files or the working tree, sequence them.
10. **Production data is read-only to agents.** A subagent never writes to the production database by any route: `PROD_DATABASE_URL`, the Neon MCP (`run_sql`, `run_sql_transaction`, `prepare_database_migration`, `create_branch`/`reset_*`/`restore_*` on the production branch), or a script run with `--apply` while `PROD_DATABASE_URL` is set. The orchestrator writes to production only when the user names that specific write in that turn — a general "fix it" or an earlier instruction does not count — and records the exact statement, the row counts before and after, and the user's words in the work-log. **Reads** are allowed to the orchestrator only: counts, booleans and role/config names; never copy personal data into the repo or a work-log; always pass `branchId` explicitly (the Neon MCP default branch *is* production). When a production data problem surfaces, report what the read shows, name the in-app audited path, or propose building it — do not propose hand SQL. A correction to the club's books goes through the app's audited routes so the audit log records that a correction happened; hand SQL leaves a history in which the original entry never existed.

## Key Invariants

### Server / Client Boundary

Next.js Server Components are the default. Add `'use client'` only when you need event handlers, hooks, refs, or browser APIs.

```typescript
// CORRECT — Server Component (default)
export default async function Page() {
  const session = await auth();
  return <main>{session?.user?.email}</main>;
}

// CORRECT — Client Component (interactivity)
"use client";
export function Toggle({ value }: { value: boolean }) {
  const [v, setV] = useState(value);
  return <button onClick={() => setV(!v)}>...</button>;
}
```

### Server Actions

Mark with `'use server'` at the top of the file or function. They run on the server; never trust their inputs without validation; always re-check session and permissions inside the action body.

### Auth Helpers and Database Access

The NextAuth config and helpers live in `src/lib/auth/`. Server-side code (route handlers, server actions, Server Components) can freely import both `@/lib/auth` and `@/lib/db`. There is no Edge-runtime middleware in this project that would forbid DB imports — protect routes inside the page or handler body with `auth()` + `hasFeature()` checks.

### Schema Is the Source of Truth

`src/lib/db/schema.ts` is canonical. Anything in the live database that isn't in `schema.ts` will be dropped on the next `pnpm db:push`. Add a new table to `schema.ts` *first*, then commit a matching idempotent SQL migration under `drizzle/migrations/`.

### Migrations Re-Run on Every Deploy

This project has no migration-tracking table. Every file in `drizzle/migrations/` is replayed on every deploy and on every `pnpm dev` startup. Every statement must therefore be idempotent (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, `WHERE NOT EXISTS`, guarded `DO $$ … END $$` blocks for indexes). A non-idempotent migration will succeed locally and break the next deploy.

### Permissions Are the Only Gating Mechanism

The project uses a single feature-based permission system:

| Concept | Mechanism | Question it answers |
|---------|-----------|---------------------|
| Permission | `FEATURES` + `hasFeature()` | "Is this *user* allowed to do X?" |

There is **no separate environment-flag system**. If a feature should ship "off by default for everyone except admins," that's a role-binding choice in the migration — bind the new `FEATURES.*` key only to the `Admin` role until you're ready to widen it.

### Outbound Email Is Deny-By-Default Outside Production

`sendEmail()` refuses to deliver to **any** address from a non-production process unless that
address is in `EMAIL_DEV_ALLOWLIST`. Blocked messages are still queued and still return
success, so callers and their tests behave exactly as in production; the message simply never
reaches Resend, and shows at `/admin/email-queue` as `blocked_non_production`.

This is deny-by-default because the deny-list version failed twice:

- **2026-08-09** — a QA run of the minutes email sent a real message to
  `club@westervillelions.org`, the ~44-person Google Group. The fix was to deny-list that
  address and `board@`.
- **2026-08-12** — a QA run created a pending disbursement in dev, which fired the existing
  board-approval notification and mailed **16 real board members** a fake $500 approval
  request. That path was neither a distribution list nor a bulk send, so nothing caught it.

A deny-list only protects the paths somebody remembered to enumerate, and there are ~18
`sendEmail()` call sites. `.env.local` carries the production `RESEND_API_KEY` and `next dev`
re-reads it, so a shell-level override does not survive — the block has to live in code.

**To receive test mail while developing,** put your own address in `EMAIL_DEV_ALLOWLIST`.
Never add another member's address, and never add a club distribution list (those are refused
even if allowlisted). **To email many members at once, use `sendBulkMemberEmail()`** — never a
hand-rolled loop over `sendEmail()`.

`board@` is one of those refused lists: the large-payment notice (DECISION-130) goes there, so outside production it is queued as `blocked_non_production` and returns `queued`; never put `board@` in `EMAIL_DEV_ALLOWLIST` to "see" it, read the row at `/admin/email-queue` instead.

### A Send Helper Must Never Claim Delivery It Didn't Get — and Neither May a Caller (DECISION-102)

Four defects of one shape shipped in a single day (2026-09-25): `sendEmail()`'s missing-key
branch marked mail `sent` in production for a month with zero real delivery (~34 messages lost);
the email-queue retry route had the identical bug independently; `sendEmail()` also discarded the
Resend SDK's returned `{ error }`, so an API-level rejection was written `sent` too; and a
financial-report send took `sendEmail()`'s (correct, DECISION-085-mandated) `success: true` on a
blocked non-production send and permanently claimed a statement as delivered that never went out.
Two rules, not one, because the defects sit at two layers:

1. **Send helpers** (`sendEmail()`, `sendBulkMemberEmail()`, the email-queue retry route) may
   report `sent`/`success` only for a message actually handed to the provider and accepted with
   no `error`.
2. **Any caller writing a durable, hard-to-reverse "sent" claim** (a permanent `sentAt`, a
   partial-unique-indexed success row, etc.) must use `sendEmailForDurableClaim()` /
   `sendBulkMemberEmailForDurableClaim()` (`src/lib/email-durable-claim.ts`, DECISION-103)
   instead of calling `sendEmail()`/`sendBulkMemberEmail()` directly. Those two functions return a
   `DurableSendResult` with **no bare `success` field** — `if (result.success)` is a `tsc`
   compile error, not a reviewable mistake, and an exhaustive `switch (result.outcome)` over
   `"delivered" | "failed" | "not_delivered"` is required (a `never`-check catches a missing
   branch). `success: true` on a blocked or no-API-key send is correct and load-bearing on
   `sendEmail()` itself (rule 1, above) for ordinary callers, but a trap for one holding a
   permanent claim — this is exactly the shape that shipped twice
   (docs/work-log/2026-09-25-financial-report-auto-send.md,
   docs/work-log/2026-09-25-ack-letter-blocked-claim.md).

Enforcement is now type-level for the two known durable-claim callers
(`sendMonthlyReportToBoard()` in `src/lib/financial-report-send.ts`,
`emailAcknowledgmentLetters()` in `src/lib/ledger-acknowledgment-letter-queries.ts`), which
migrated to the new entrypoints under DECISION-103 (B-70). **Before adding a third durable-claim
caller, use `sendEmailForDurableClaim()`/`sendBulkMemberEmailForDurableClaim()` from the start** —
a brand-new caller that calls `sendEmail()`/`sendBulkMemberEmail()` directly and writes its own
durable claim is still able to repeat this defect; the type only closes the gap for callers that
adopt it. Full incident detail and the DECISION-085 reconciliation are in `docs/decisions.md`
DECISION-102 and DECISION-103.

### No Personal Data in the Repository

**This repository is intended to be public.** Nothing in it may identify a member personally.

**Banned, without exception:**
- Personal email addresses (`@gmail.com`, `@att.net`, `@outlook.com`, anything not a club domain)
- Phone numbers, home or postal addresses
- Anything tying a named person to money, dues, health, or personal circumstances

**Allowed:**
- Club-domain addresses — `board@`, `club@`, `info@`, `treasurer@`, `noreply@westervillelions.org`. Organizational, already public, and several are load-bearing constants.
- Officer **names** in a governance context. The club publishes its officers on its own website; a name is not the problem, contact details are.
- `example.com` / `example.invalid` in tests and fixtures.

**Migrations and scripts must never hard-code a person to grant them access.** A `WHERE u.email = 'someone@example.com'` seed is both a leak and brittle — it silently stops working the day that person changes address. Drive it from an environment variable or a CLI argument.

**Why this is an invariant and not a preference.** On 2026-08-12 a `.env.local` backup was swept into a commit by `git add -A` and pushed, carrying every production credential; the same audit found nine personal addresses across 73 places, including inside migrations that ship to every deploy. The private repo is retained as an archive and the public project starts from a scrubbed tree — but that reset only buys one clean slate. `/pre-push` now fails on a personal address, and the 30-day security review owns the recurring check.

### No Secrets in Committed Files

`.env.local`, OAuth keys, `NEXTAUTH_SECRET`, the Resend API key — none of these belong in git. `.gitignore` already excludes `.env*`. Don't work around it.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
