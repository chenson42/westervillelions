import { pgTable, text, timestamp, uuid, boolean, integer, bigint, date, jsonb, unique, index, uniqueIndex, primaryKey, varchar, customType, foreignKey, type AnyPgColumn } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Users table for authentication
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  password: text("password"), // hashed password for email/password auth
  image: text("image"),
  role: text("role").notNull().default("member"), // 'admin' | 'member' | 'guest'
  isActive: boolean("is_active").notNull().default(true),
  memberId: uuid("member_id").references((): AnyPgColumn => members.id, { onDelete: "set null" }),
  emailVerified: timestamp("email_verified"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Members table for club members
export const members = pgTable("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberNumber: integer("member_number").unique(), // Lions International member number
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(), // NOT NULL + CI unique enforced via migration 0035
  phone: text("phone"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zip: text("zip"),
  branch: text("branch"), // Branch/chapter (e.g., "Somali Branch")
  profilePicture: text("profile_picture"),
  dateOfBirth: text("date_of_birth"), // stored as YYYY-MM-DD
  gender: text("gender"),
  spouseName: text("spouse_name"),
  joinDate: timestamp("join_date"),
  membershipEndedDate: date("membership_ended_date"),
  isActive: boolean("is_active").notNull().default(true),
  // 'prospective' | 'active' | 'ended' — server-derived isActive = (membershipStatus === 'active')
  // via isActiveForStatus() in src/lib/members.ts; no route accepts client-submitted isActive.
  // No DB CHECK constraint — consistent with ledger_transactions.status pattern (DECISION-041).
  membershipStatus: text("membership_status").notNull().default("active"),
  duesCategory: text("dues_category").notNull().default("individual"), // 'individual' | 'family'
  // LCI membership TYPE (Active, Member at Large, Honorary, Privileged, Life Member, Associate
  // Member, Affiliate Member) — see MEMBERSHIP_TYPES in src/lib/members.ts. This is NOT club
  // standing (that's membershipStatus, above) and NOT a billing rate (that's duesCategory, above).
  // A member can be type 'life_member' with status 'active', or type 'active' with status 'ended'
  // (an ordinary member who resigned) — the two fields vary independently. No DB CHECK constraint —
  // app-layer enforcement only via isValidMembershipType(), consistent with membershipStatus and
  // duesCategory on this same table (DECISION-041).
  membershipType: text("membership_type").notNull().default("active"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Newsletter subscriptions
export const newsletterSubscriptions = pgTable("newsletter_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  isActive: boolean("is_active").notNull().default(true),
  source: text("source").notNull().default("website"),
  subscribedAt: timestamp("subscribed_at").notNull().defaultNow(),
  unsubscribedAt: timestamp("unsubscribed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Roles table for permission system
export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(999), // Lower numbers = higher priority
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// User roles junction table (many-to-many)
export const userRoles = pgTable("user_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Features table for granular permissions
export const features = pgTable("features", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(), // e.g., "members.view", "events.create"
  category: text("category").notNull(), // e.g., "members", "events", "admin"
  description: text("description"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Role features junction table (many-to-many)
export const roleFeatures = pgTable("role_features", {
  id: uuid("id").primaryKey().defaultRandom(),
  roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  featureId: uuid("feature_id").notNull().references(() => features.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Permission audit log
export const permissionAuditLog = pgTable("permission_audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(), // e.g., "role_assigned", "permission_granted"
  targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "set null" }),
  targetRoleId: uuid("target_role_id").references(() => roles.id, { onDelete: "set null" }),
  targetFeatureId: uuid("target_feature_id").references(() => features.id, { onDelete: "set null" }),
  details: text("details"), // JSON details
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Password reset tokens
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Campaigns table for Zeffy donation campaigns
export const campaigns = pgTable("campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  zeffyLink: text("zeffy_link").notNull(), // Zeffy campaign URL
  image: text("image"), // Campaign image path
  displayOrder: integer("display_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  isPublic: boolean("is_public").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Group types (committees, service teams, branches)
export const groupTypes = pgTable("group_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(), // e.g., "Committee", "Service Team", "Branch"
  description: text("description"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Groups (specific committees, teams, branches)
export const groups = pgTable("groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupTypeId: uuid("group_type_id").notNull().references(() => groupTypes.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color"), // Hex color for directory display (e.g. "#1a56db")
  availablePositions: text("available_positions"), // JSON array of position names
  showInDirectory: boolean("show_in_directory").notNull().default(false), // Show group tag on member cards
  showPositionAsTag: boolean("show_position_as_tag").notNull().default(false), // Show position instead of group name as tag
  parentGroupId: uuid("parent_group_id").references((): AnyPgColumn => groups.id, { onDelete: "set null" }), // For hierarchy
  emailPrefix: text("email_prefix"),
  googleGroupSyncedAt: timestamp("google_group_synced_at", { withTimezone: true }),
  googleGroupSyncError: text("google_group_sync_error"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Group roles (Leader, Member, etc.)
export const groupRoles = pgTable("group_roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(), // e.g., "Leader", "Member", "Co-Chair"
  description: text("description"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Group memberships (who belongs to which group with what role)
export const groupMemberships = pgTable("group_memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupId: uuid("group_id").notNull().references(() => groups.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  groupRoleId: uuid("group_role_id").notNull().references(() => groupRoles.id, { onDelete: "cascade" }),
  position: text("position"), // Optional position within the group (e.g. "President")
  joinedAt: timestamp("joined_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Events table
export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  description: text("description"),
  // mode: "string" — Drizzle returns the raw Postgres "YYYY-MM-DD HH:MM:SS" string
  // rather than constructing a Date object. This is a TypeScript-only annotation;
  // it emits no DDL. See DECISION-005 in docs/decisions.md.
  startDate: timestamp("start_date", { mode: "string" }).notNull(),
  endDate: timestamp("end_date", { mode: "string" }),
  location: text("location"),
  image: text("image"), // Event photo path
  isPublic: boolean("is_public").notNull().default(false), // public events shown on website
  isFeatured: boolean("is_featured").notNull().default(false), // featured on homepage
  requiresRsvp: boolean("requires_rsvp").notNull().default(false),
  maxAttendees: integer("max_attendees"),
  isAllDay: boolean("is_all_day").notNull().default(false),
  isRecurring: boolean("is_recurring").notNull().default(false),
  recurrenceType: text("recurrence_type"), // 'weekly' | 'biweekly' | 'monthly'
  recurrenceDays: integer("recurrence_days").array(), // days of week [0=Sun..6=Sat] for weekly/biweekly
  recurrenceEndDate: timestamp("recurrence_end_date", { mode: "string" }), // when the series ends
  allowGuestCount: boolean("allow_guest_count").notNull().default(false),
  // Optional single custom question asked at RSVP/signup time (e.g. "What dish are you bringing?")
  extraQuestion: text("extra_question"),
  extraQuestionType: text("extra_question_type").notNull().default("text"), // 'text' | 'select'
  extraQuestionOptions: jsonb("extra_question_options").$type<string[]>().notNull().default([]),
  extraQuestionRequired: boolean("extra_question_required").notNull().default(false),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// Event RSVPs
export const eventRsvps = pgTable("event_rsvps", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }), // nullable for anonymous RSVPs
  rsvpName: text("rsvp_name"), // for anonymous RSVPs
  rsvpEmail: text("rsvp_email"), // for anonymous RSVPs
  status: text("status").notNull().default("attending"), // 'attending' | 'maybe' | 'declined'
  guestCount: integer("guest_count").notNull().default(0),
  // mode: "string" — same wall-clock treatment as events.startDate. See DECISION-005.
  occurrenceDate: timestamp("occurrence_date", { mode: "string" }),
  extraAnswer: text("extra_answer"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
});

// Contact form submissions
export const contactSubmissions = pgTable("contact_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  isRead: boolean("is_read").notNull().default(false),
  handledBy: text("handled_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Membership applications
export const membershipApplications = pgTable("membership_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Personal info
  firstName: text("first_name").notNull(),
  middleInitial: text("middle_initial"),
  lastName: text("last_name").notNull(),
  suffix: text("suffix"),
  gender: text("gender"),
  occupation: text("occupation"),
  dateOfBirth: text("date_of_birth"),
  spouseName: text("spouse_name"),
  // Contact info
  address: text("address"),
  city: text("city"),
  state: text("state"),
  zip: text("zip"),
  country: text("country").default("USA"),
  phone: text("phone"),
  email: text("email").notNull(),
  // Membership type
  memberType: text("member_type").notNull().default("new"), // new | former | transfer | family | student | leo | young_adult
  sponsorName: text("sponsor_name"),
  previousMemberNumber: text("previous_member_number"),
  previousClubName: text("previous_club_name"),
  previousClubNumber: text("previous_club_number"),
  // Status
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  adminNotes: text("admin_notes"),
  reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Homepage announcements (content managed by admins)
export const homepageAnnouncements = pgTable("homepage_announcements", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body"),
  linkUrl: text("link_url"),
  linkLabel: text("link_label"),
  isActive: boolean("is_active").notNull().default(true),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type HomepageAnnouncement = typeof homepageAnnouncements.$inferSelect;
export type NewHomepageAnnouncement = typeof homepageAnnouncements.$inferInsert;

// Testimonials (public-facing member quotes)
export const testimonials = pgTable("testimonials", {
  id: uuid("id").primaryKey().defaultRandom(),
  quote: text("quote").notNull(),
  authorName: text("author_name").notNull(),
  authorTitle: text("author_title"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Testimonial = typeof testimonials.$inferSelect;
export type NewTestimonial = typeof testimonials.$inferInsert;

// Email queue for persistent delivery with retry support
// Delivery log and retry buffer, not a system of record: rows are deleted once older than
// EMAIL_QUEUE_RETENTION_DAYS (about six months, measured by COALESCE(sent_at, created_at));
// see pruneEmailQueue() in src/lib/email-queue-stats.ts and DECISION-107.
export const emailQueue = pgTable("email_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  to: text("to").notNull(),
  from: text("from").notNull(),
  cc: text("cc"),
  bcc: text("bcc"),
  subject: text("subject").notNull(),
  html: text("html").notNull(),
  status: text("status").notNull().default("pending"), // 'pending' | 'sent' | 'failed' | 'blocked_non_production' | 'dev_no_api_key' | 'retrying' (transient — see claimFailedRow() in src/app/api/admin/email-queue/retry/route.ts)
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  // Nullable, no default — existing rows and every non-attachment caller stay
  // null. Persisted (not just an in-memory sendEmail() param) so the deferred
  // admin-retry path (src/app/api/admin/email-queue/retry/route.ts), which
  // reads a queued row back out and re-sends independently of sendEmail(),
  // doesn't silently drop the attachment on retry. See DECISION-092.
  attachments: jsonb("attachments").$type<
    { filename: string; content: string; contentType?: string }[]
  >(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  sentAt: timestamp("sent_at"),
  nextRetryAt: timestamp("next_retry_at"),
  // Stamped by claimFailedRow() the instant a row is atomically claimed into
  // the transient 'retrying' status, cleared back to null by settleClaim()'s
  // every terminal write. Exists ONLY to let resetStaleRetryingEmails()
  // (src/lib/email-queue-stats.ts) tell "genuinely still in flight" apart
  // from "the process died mid-request and the row is stranded" — a JS
  // try/catch cannot survive a hard process death (Vercel timeout, instance
  // kill, mid-request deploy), so this is the sole recovery signal. A
  // genuine instant, not a naive local time — see the 2026-09-03 security
  // review's `timestamp`-vs-`timestamptz` drift finding — so this column
  // uses `withTimezone: true` even though the pre-existing columns above it
  // don't (that drift is out of scope for this fix). See
  // docs/work-log/2026-09-25-retry-stranding.md.
  retryingAt: timestamp("retrying_at", { withTimezone: true }),
}, (t) => [
  // Backs both the admin email-queue page's three status-filtered queries
  // and the failed-count badge on the admin nav (getFailedEmailCount(),
  // src/lib/email-queue-stats.ts) — the badge query runs on every admin
  // page render, so an unindexed sequential scan here would slow the whole
  // admin area as the table grows. See docs/work-log/
  // 2026-09-25-email-silent-success.md Phase 6 follow-up #1.
  index("ix_email_queue_status").on(t.status),
]);

export type EmailQueueItem = typeof emailQueue.$inferSelect;
export type NewEmailQueueItem = typeof emailQueue.$inferInsert;

// NextAuth required tables
export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  provider: text("provider").notNull(),
  providerAccountId: text("provider_account_id").notNull(),
  refresh_token: text("refresh_token"),
  access_token: text("access_token"),
  expires_at: integer("expires_at"),
  token_type: text("token_type"),
  scope: text("scope"),
  id_token: text("id_token"),
  session_state: text("session_state"),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  sessionToken: text("session_token").notNull().unique(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires").notNull(),
});

export const verificationTokens = pgTable("verification_tokens", {
  identifier: text("identifier").notNull(),
  token: text("token").notNull().unique(),
  expires: timestamp("expires").notNull(),
});

// Audit log of every Google Group sync run
export const googleGroupSyncLog = pgTable("google_group_sync_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  groupEmail: text("group_email").notNull(),
  groupId: uuid("group_id").references(() => groups.id, { onDelete: "set null" }),
  triggeredByUserId: uuid("triggered_by_user_id").references(() => users.id, { onDelete: "set null" }),
  triggerSource: text("trigger_source").notNull().default("manual"), // 'manual' | 'member_added' | 'member_removed' | 'member_updated'
  success: boolean("success").notNull(),
  added: jsonb("added").$type<string[]>().notNull().default([]),
  removed: jsonb("removed").$type<string[]>().notNull().default([]),
  failed: jsonb("failed").$type<{ email: string; op: "add" | "remove"; error: string }[]>().notNull().default([]),
  error: text("error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type GoogleGroupSyncLog = typeof googleGroupSyncLog.$inferSelect;
export type NewGoogleGroupSyncLog = typeof googleGroupSyncLog.$inferInsert;

// Suggestion box submissions from members
export const suggestions = pgTable("suggestions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  category: text("category").notNull(),
  message: text("message").notNull(),
  isAnonymous: boolean("is_anonymous").notNull().default(false),
  isRead: boolean("is_read").notNull().default(false),
  handledBy: text("handled_by"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Suggestion = typeof suggestions.$inferSelect;
export type NewSuggestion = typeof suggestions.$inferInsert;

// Eyeglass drop-off locations (configurable by admin)
export const glassesDropoffLocations = pgTable("glasses_dropoff_locations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  phone: text("phone"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type GlassesDropoffLocation = typeof glassesDropoffLocations.$inferSelect;
export type NewGlassesDropoffLocation = typeof glassesDropoffLocations.$inferInsert;

// Plastic film drop-off locations (configurable by admin)
export const plasticDropoffLocations = pgTable("plastic_dropoff_locations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  phone: text("phone"),
  entryInstructions: text("entry_instructions"),
  hours: text("hours"),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type PlasticDropoffLocation = typeof plasticDropoffLocations.$inferSelect;
export type NewPlasticDropoffLocation = typeof plasticDropoffLocations.$inferInsert;

// Per-occurrence cancellation overrides for recurring events
export const eventOccurrenceOverrides = pgTable(
  "event_occurrence_overrides",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    // Plain date column (YYYY-MM-DD string in JS) — no timezone, no time component.
    // Architecturally locked: see DECISION-001.
    occurrenceDate: date("occurrence_date").notNull(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }).notNull(),
    cancelledByUserId: uuid("cancelled_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    cancellationReason: text("cancellation_reason"),
  },
  (t) => [
    unique("event_occurrence_overrides_event_id_occurrence_date_key").on(t.eventId, t.occurrenceDate),
  ]
);

export type EventOccurrenceOverride = typeof eventOccurrenceOverrides.$inferSelect;
export type NewEventOccurrenceOverride = typeof eventOccurrenceOverrides.$inferInsert;

// Dues payment records — one row per payment event per member per fiscal year
export const duesPayments = pgTable(
  "dues_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(),
    // Convention: starting calendar year. FY2026 = Jul 1 2026 – Jun 30 2027 → 2026.
    paymentDate: date("payment_date").notNull(),
    // Wall-clock date of payment (YYYY-MM-DD string in JS). Date-only, no timezone.
    amountCents: integer("amount_cents").notNull(),
    // Integer cents. Negative = refund/reversal. Zero disallowed at app layer.
    method: text("method").notNull(),
    // 'check' | 'cash' | 'zeffy' | 'other'
    notes: text("notes"),
    recordedByUserId: uuid("recorded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("ix_dues_payments_member_fiscal_year").on(t.memberId, t.fiscalYear),
  ],
);

export type DuesPayment = typeof duesPayments.$inferSelect;
export type NewDuesPayment = typeof duesPayments.$inferInsert;

// One row per member per send attempt of a dues reminder email — answers
// "when was THIS member last reminded for THIS fiscal year" (Flow 3 of
// docs/work-log/2026-08-12-dues-reminder-emails.md) without a fragile join
// against email_queue's free-text `to` column, which has no memberId/
// fiscalYear of its own. `cohort` records which template variant ('unpaid'
// | 'partial') was actually sent, since dues status is mutable and a member
// who was unpaid at send time may be partial by the time anyone reads the
// log. `success`/`error` make the row self-describing even if its
// email_queue row is later pruned (emailQueueId is nullable, onDelete: "set
// null", matching the existing nullable-FK idiom used elsewhere in this
// file). `note` persists the treasurer's optional per-send free-text note
// verbatim so it doesn't depend on email_queue.html still existing.
//
// sentAt uses timestamp(..., { withTimezone: true }) — the current,
// deliberate convention (see the `proposals` table comment above, and
// 0084_proposals.sql), confirmed live on DEV as `timestamp with time zone`
// for proposals/proposal_decisions. Not reproducing the older minutes-table
// drift where schema.ts declares a naive timestamp but the live column is
// actually timestamptz.
export const duesReminders = pgTable(
  "dues_reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(),
    // Convention: starting calendar year, same as duesPayments.fiscalYear.
    cohort: text("cohort").notNull(),
    // 'unpaid' | 'partial' — which template variant was actually sent.
    sentByUserId: uuid("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Who clicked Send (any dues.manage holder).
    signedAsMemberId: uuid("signed_as_member_id").references(() => members.id, {
      onDelete: "set null",
    }),
    // The resolved Board `position = 'Treasurer'` office-holder at send time.
    emailQueueId: uuid("email_queue_id").references(() => emailQueue.id, {
      onDelete: "set null",
    }),
    success: boolean("success").notNull(),
    error: text("error"),
    note: text("note"),
    // The treasurer's optional per-send free-text note, verbatim.
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_dues_reminders_member_fy").on(t.memberId, t.fiscalYear),
    index("ix_dues_reminders_fy_sent").on(t.fiscalYear, t.sentAt),
  ],
);

export type DuesReminder = typeof duesReminders.$inferSelect;
export type NewDuesReminder = typeof duesReminders.$inferInsert;

// Event Announcement Emails — one row per member per attempted send, mirroring
// duesReminders. Unlike duesReminders (whose only read pattern is
// per-member-latest), Flow 3 of this feature wants a per-SEND aggregate view
// ("sent to 39 of 41 on Sep 10 by J. Smith" as one line) — hence the explicit
// batchId rather than grouping by sent_at equality. See DECISION-093.
export const eventAnnouncements = pgTable(
  "event_announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Shared by every row inserted from one Send click.
    batchId: uuid("batch_id").notNull(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    scope: text("scope").notNull(), // 'occurrence' | 'series' — never 'series' for a non-recurring event
    occurrenceDate: date("occurrence_date"), // null iff scope = 'series'
    memberId: uuid("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    sentByUserId: uuid("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Nullable, onDelete set null: email_queue rows are pruned after EMAIL_QUEUE_RETENTION_DAYS
    // (src/lib/email-queue-stats.ts, DECISION-107), so this goes null on purge. success/error/note
    // keep this row self-describing; nothing may dereference this id.
    emailQueueId: uuid("email_queue_id").references(() => emailQueue.id, {
      onDelete: "set null",
    }),
    success: boolean("success").notNull(),
    error: text("error"),
    note: text("note"),
    // The admin's optional free-text note, verbatim — same rationale as duesReminders.note.
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_event_announcements_event_sent").on(t.eventId, t.sentAt),
    index("ix_event_announcements_batch").on(t.batchId),
  ],
);

export type EventAnnouncement = typeof eventAnnouncements.$inferSelect;
export type NewEventAnnouncement = typeof eventAnnouncements.$inferInsert;

// Form submission cooldown — a short, cross-form, per-email dedup window for the
// public contact/newsletter/membership-application forms (public form spam
// hardening, docs/work-log/2026-09-28-public-form-spam.md). A dedicated table per
// the 2026-09-28 architectural review, rather than a query against
// contact_submissions / newsletter_subscriptions / membership_applications — see
// that review's "Cooldown storage" ruling. createdAt is a genuine instant compared
// against now() for staleness (same rationale as email_queue.retrying_at, 0106),
// hence withTimezone: true rather than this project's older naive-timestamp idiom.
export const formSubmissionCooldown = pgTable(
  "form_submission_cooldown",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Always lower-cased + trimmed before insert (see checkAndRecordFormCooldown()
    // in src/lib/form-guard.ts) — the SELECT there relies on this and does not
    // itself call lower().
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_form_submission_cooldown_email_created").on(t.email, t.createdAt),
  ],
);

export type FormSubmissionCooldown = typeof formSubmissionCooldown.$inferSelect;
export type NewFormSubmissionCooldown = typeof formSubmissionCooldown.$inferInsert;

// Dues settings — one row per fiscal year, two amount columns (individual + family)
export const duesSettings = pgTable("dues_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  fiscalYear: integer("fiscal_year").notNull().unique(),
  individualAmountCents: integer("individual_amount_cents").notNull(),
  // Standard annual dues in cents, per fiscal year (see the seed migration for the current rate).
  familyAmountCents: integer("family_amount_cents").notNull(),
  // Family/discounted annual dues in cents, per fiscal year (see the seed migration for the current rate).
  notes: text("notes"),
  isActive: boolean("is_active").notNull().default(false),
  // Only one row may have is_active = true at a time (enforced by partial unique index in migration 0042).
  // The active row determines the default FY shown on all dues surfaces.
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type DuesSettings = typeof duesSettings.$inferSelect;
export type NewDuesSettings = typeof duesSettings.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// The Ledger — Increment 1: Books
// Two-entity (Club 501c4 / Foundation 501c3) cash-basis accounting system.
// All money is stored as integer cents.  Fiscal year is start-year (DECISION-015).
// Transfers are two linked rows via transferGroupId (DECISION-016/017).
// ─────────────────────────────────────────────────────────────────────────────

// Legal / tax entities (Club = 501c4, Foundation = 501c3)
export const ledgerEntities = pgTable("ledger_entities", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(), // 'club' | 'foundation'
  name: text("name").notNull(),          // "Westerville Lions Club"
  shortName: text("short_name"),         // "Club" | "Foundation"
  taxClassification: text("tax_classification").notNull(), // '501c4' | '501c3'
  charityStatus: text("charity_status"), // 'public_charity' | 'private_foundation' (Foundation only)
  ein: text("ein"),                      // IRS EIN — placeholder; editable via ledger.manage
  ohioEntityNumber: text("ohio_entity_number"), // Ohio SOS number
  fiscalYearEnd: text("fiscal_year_end").notNull().default("06-30"), // MM-DD
  donationsDeductible: boolean("donations_deductible").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type LedgerEntity = typeof ledgerEntities.$inferSelect;
export type NewLedgerEntity = typeof ledgerEntities.$inferInsert;

// Bank accounts per entity (one or more per entity; signers table deferred to inc2)
export const ledgerBankAccounts = pgTable("ledger_bank_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  entityId: uuid("entity_id")
    .notNull()
    .references(() => ledgerEntities.id, { onDelete: "cascade" }),
  name: text("name").notNull(),                // "Chase Checking"
  institution: text("institution"),            // "JPMorgan Chase"
  last4: text("last4"),                        // last four digits of account number
  accountType: text("account_type").notNull().default("checking"), // 'checking' | 'savings' | 'investment'
  requiredSigners: integer("required_signers").notNull().default(2),
  isActive: boolean("is_active").notNull().default(true),
  // The entity's default/operating account — every new transaction (manual
  // entry or dues-sync auto-post) resolves to this account unless the
  // treasurer explicitly overrides it. At most one true per entityId,
  // enforced by a partial unique index (see drizzle/migrations/0070_*).
  isDefault: boolean("is_default").notNull().default(false),
  // Mirrors ledgerFunds.openingBalanceCents (DECISION-091) — without this, a
  // running balance for one account can only be computed by summing its own
  // transactions, which silently omits whatever pre-tracking balance it
  // started with. The 2026-09-01 incident (a real $250 in the club's petty
  // cash box, invisible everywhere because nothing tracked its starting
  // balance) is exactly the failure mode this closes.
  openingBalanceCents: integer("opening_balance_cents").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type LedgerBankAccount = typeof ledgerBankAccounts.$inferSelect;
export type NewLedgerBankAccount = typeof ledgerBankAccounts.$inferInsert;

// Funds — administrative | activity | charitable | scholarship
export const ledgerFunds = pgTable(
  "ledger_funds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(), // 'administrative' | 'activity' | 'charitable' | 'scholarship'
    name: text("name").notNull(), // "Administrative Fund"
    kind: text("kind").notNull(), // 'administrative' | 'activity' | 'charitable' | 'scholarship'
    openingBalanceCents: integer("opening_balance_cents").notNull().default(0),
    // Placeholder opening balance — set actual value via admin UI under LEDGER_MANAGE.
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("ledger_funds_entity_slug_key").on(t.entityId, t.slug),
    index("ix_ledger_funds_entity").on(t.entityId),
  ],
);

export type LedgerFund = typeof ledgerFunds.$inferSelect;
export type NewLedgerFund = typeof ledgerFunds.$inferInsert;

// Categories — income/expense line items, scoped per entity and fund kind
export const ledgerCategories = pgTable(
  "ledger_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    fundKind: text("fund_kind").notNull(), // 'administrative' | 'activity' | 'charitable' | 'scholarship'
    flow: text("flow").notNull(),           // 'income' | 'expense'
    name: text("name").notNull(),           // "Club dues"
    form990Line: text("form_990_line"),     // nullable IRS 990 line reference (inc4 prep)
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    // false marks categories whose spend is operational/fundraising overhead
    // (e.g. "Fundraising event costs", "Operations", "Insurance & bonding") —
    // excluded from philanthropy/impact reporting even though the money still
    // flows through a giving-eligible fund kind. See DECISION-030.
    countsAsGiving: boolean("counts_as_giving").notNull().default(true),
    // True marks INCOME categories whose transactions will never produce a
    // donor acknowledgment letter — race-entry fees, event receipts, pooled
    // fundraiser deposits, grants, and internal Club<->Foundation transfers,
    // where either the payer received something of value in return or the
    // money isn't an outside gift at all. Excluded from
    // listPendingAcknowledgments() (ledger-queries.ts) regardless of amount.
    // NOT the same axis as countsAsGiving above: countsAsGiving governs
    // OUTBOUND spend counted toward philanthropy/impact reporting; this flag
    // governs INBOUND Foundation income never needing an acknowledgment
    // queued in the first place. Default false preserves every existing
    // category's current behavior (still queued for acknowledgment review).
    // Only meaningful for income categories on a donations-deductible entity
    // (Foundation) — the admin UI only offers the checkbox there, though the
    // column itself has no such constraint (see
    // docs/work-log/2026-08-08-ack-not-required-flag.md).
    ackNotRequired: boolean("ack_not_required").notNull().default(false),
    // B-172 / DECISION-126: a Club Public Funds (activity) INCOME category may
    // declare the Foundation charitable income category its gifts become when
    // swept. Null = no counterpart (the gift stays in Public Funds). Validity
    // (entity, fund kind, flow, active) is enforced at write by the app, not a
    // CHECK. ON DELETE SET NULL: deleting the target only unlinks.
    mirrorsCategoryId: uuid("mirrors_category_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("ix_ledger_categories_entity_kind_flow").on(t.entityId, t.fundKind, t.flow),
    // Explicit short name (drizzle's default would be 61+ chars).
    foreignKey({
      columns: [t.mirrorsCategoryId],
      foreignColumns: [t.id],
      name: "ledger_categories_mirror_fk",
    }).onDelete("set null"),
  ],
);

export type LedgerCategory = typeof ledgerCategories.$inferSelect;
export type NewLedgerCategory = typeof ledgerCategories.$inferInsert;

// Ledger Category Management (2026-08-07 / DECISION-065/066): audit trail for
// destructive writes to ledgerCategories (rename, deactivate, reactivate,
// merge, countsAsGiving/form990Line flag edits) — moving these operations out
// of one-off tsx scripts and into an admin UI raised the value of a record of
// who did what considerably (Treasurer Decision 3). Mirrors
// permissionAuditLog's shape above: typed nullable FK columns per target
// kind (targetCategoryId today), not a polymorphic (targetType, targetId)
// pair — that keeps real ON DELETE SET NULL referential integrity instead of
// an unenforced string+uuid pair. Named ledger_audit_log (not
// ledger_category_audit_log) and deliberately schema-generalized ahead of
// need: a future transaction/budget-audit increment adds
// target_transaction_id / target_budget_id to this SAME table via an
// additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` migration, no rename,
// no second table to reconcile in reports. The code stays un-generalized
// (the audit-write helper lives with its one real caller in
// ledger-category-queries.ts, per DECISION-061) — only the schema pre-pays
// for the stated future need.
//
// before/after hold JSON-stringified diffs of ONLY the fields that changed
// in that call (e.g. a rename-only PATCH writes before: {"name":"Awards"},
// after: {"name":"Member recognition"}), NOT a full-row snapshot of the
// category. This is the difference between an audit log a reviewer can
// actually read at a glance — "what changed, from what, to what" — and one
// that just confirms "category edited" while forcing a diff against some
// other historical record to find out what. Both are null for
// 'category_merged' (a structural two-category re-point, not a field flip;
// its description lives in `details`).
export const ledgerAuditLog = pgTable(
  "ledger_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    // 'category_renamed' | 'category_merged' | 'category_deactivated' |
    // 'category_reactivated' | 'category_flags_updated' |
    // 'reconciliation_session_discarded' (both targets null; counts-only
    // `before`, see discardOpenSession() in reconciliation-queries.ts)
    // 'transaction_fund_moved' | 'transaction_deleted' (DECISION-109/110: these
    // two carry versioned JSON in before/after/details, written by
    // recordLedgerAudit() in ledger-audit.ts; a delete's target is null and its
    // before holds the row snapshot(s) — see ledger-correction.ts)
    // 'transaction_corrected' (B-108 / DECISION-114: a paid reimbursement's row repaired or
    // corrected through POST .../transactions/[id]/correct; versioned JSON in
    // before/after/details with `details.operation` = 'fill_bank_account' | 'correct',
    // see ledger-correction.ts)
    // 'fund_updated' | 'donor_deleted' | 'ledger_settings_updated' (DECISION-115:
    // lightweight same-transaction notes written by recordLedgerAuditNote() in
    // ledger-audit.ts; both targets null, plain-text details, no PII; they are
    // NOT in CORRECTION_AUDIT_ACTIONS so the board-visible reader never lists
    // them, and they have no reader yet)
    // 'category_mirror_changed' (B-172: a category's mirrors_category_id set or cleared;
    // ids only) | 'category_mirrors_seeded' (migration 0115's one-shot marker row; both
    // targets null — the third both-targets-null case beside
    // 'ack_letter_template_updated' and 'reconciliation_session_discarded'; no reader lists it)
    // B-172 Inc 2a sweep batches: 'sweep_batch_voided' (a CORRECTION action, listed by the
    // board-visible reader; ids, dates, amounts only, never party/memo/donor) |
    // 'sweep_batch_created' | 'sweep_closeout_marked' | 'sweep_closeout_unmarked' (notes,
    // no reader)
    // ('category_created' is a reserved future value — category creation is
    // NOT audited in v1, per DECISION-066 item 5.)
    action: text("action").notNull(),
    targetCategoryId: uuid("target_category_id").references(() => ledgerCategories.id, { onDelete: "set null" }),
    // Added 2026-09-21 (DECISION-099 / docs/work-log/2026-09-21-reconciled-donor-link-carveout.md):
    // the target_transaction_id column this table's origin migration
    // (0074_ledger_category_audit.sql) earmarked as a planned future
    // addition. First use: attributing a donor-link edit made through the
    // reconciled-row lock's narrow, allowlisted `donorId`-only carve-out.
    // Forward reference — `ledgerTransactions` is declared further down in
    // this file; Drizzle's `.references(() => table.column)` callback form
    // supports this without reordering. Same nullable-FK, ON DELETE SET NULL
    // shape as targetCategoryId, for the same reason: a deleted transaction
    // must not delete its own audit history, only detach it (mirrors
    // targetCategoryId's behavior on category deletion — an audit trail that
    // vanishes when its subject is deleted would defeat its purpose).
    // App-layer invariant: exactly one of targetCategoryId /
    // targetTransactionId is non-null per row (or, for the pre-existing cases
    // 'ack_letter_template_updated', 'reconciliation_session_discarded' and
    // 'category_mirrors_seeded', both are null).
    targetTransactionId: uuid("target_transaction_id").references(() => ledgerTransactions.id, { onDelete: "set null" }),
    before: text("before"),
    after: text("after"),
    // Human-readable note: affected fiscal years, merge partner name/id, $ impact.
    details: text("details"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("ix_ledger_audit_log_category").on(t.targetCategoryId),
    index("ix_ledger_audit_log_transaction").on(t.targetTransactionId),
    index("ix_ledger_audit_log_created").on(t.createdAt),
  ],
);

export type LedgerAuditLog = typeof ledgerAuditLog.$inferSelect;
export type NewLedgerAuditLog = typeof ledgerAuditLog.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// The Ledger — Increment 6a: Donors & Acknowledgments
// ledgerDonors must be defined BEFORE ledgerTransactions because
// ledgerTransactions.donorId has a FK reference to it.
// ─────────────────────────────────────────────────────────────────────────────

// Donors — individuals or orgs that make Foundation gifts subject to IRS Pub 1771.
// Optional link to a club member row; donor PII gated at ledger.record (DECISION-025).
export const ledgerDonors = pgTable("ledger_donors", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),      // max 200 chars enforced at app layer
  // Zero or more email addresses, all equal (no labels/primary — treasurer
  // explicitly wants a flat list, not a contact-management model). Replaced
  // the single nullable `email` column (migration 0077, 2026-08-08,
  // docs/work-log/2026-08-08-donor-multiple-emails.md). Each entry is
  // trimmed + lowercased and standard-email-format-validated at the app
  // layer; the array itself has no uniqueness constraint at the DB level
  // (enforced per-donor at the app layer instead).
  emails: text("emails").array().notNull().default([]),
  address: text("address"),          // nullable; max 500 chars at app layer
  memberId: uuid("member_id")
    .references(() => members.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type LedgerDonor = typeof ledgerDonors.$inferSelect;
export type NewLedgerDonor = typeof ledgerDonors.$inferInsert;

// Transactions — the core ledger table.
// flow is 'income' | 'expense' ONLY (DECISION-017).
// Transfers are two linked rows sharing transferGroupId (DECISION-016).
// amountCents is always positive; direction is encoded by flow.
// No fiscalYear column — derived at query time from txnDate (DECISION-015).
// Hard delete in inc1; approvedAt guard added in inc2 for immutability.
// Inc 6a adds: duesPaymentId (dues auto-post idempotency key, DECISION-025),
//              syncStale (out-of-sync marker, DECISION-025),
//              donorId (Foundation income → donor link, DECISION-025).
// Bank Reconciliation inc1 adds: checkNumber (structured check #, text not
// integer, DECISION-034) + composite (bank_account_id, check_number) index.
// Transaction Receipt Upload inc adds: receiptStorageKey (renamed from dead
// receiptUrl paste-URL field) + receiptWaivedAt/receiptWaivedByUserId/
// receiptWaiverReason waiver trio (DECISION-035).
// Impact Gift Public Note inc adds: publicNote (treasurer-curated, member-facing
// annotation, distinct from internal-only memo).
// Bank Reconciliation inc2 adds: reconciledSessionId — pointer to which
// session's close (if any) set reconciled/reconciledAt on this row. NULL for
// rows toggled via the legacy per-row route (out-of-band) or never
// reconciled. Reopen reverts only rows pointing at itself; the legacy toggle
// route clears this to null whenever it fires (out-of-band supersedes
// session provenance). DECISION-036 — modeled on DECISION-025's syncStale: a
// marker, not a parallel status.
export const ledgerTransactions = pgTable(
  "ledger_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    fundId: uuid("fund_id")
      .notNull()
      .references(() => ledgerFunds.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id")
      .references(() => ledgerBankAccounts.id, { onDelete: "set null" }),
    txnDate: date("txn_date").notNull(), // wall-clock date; YYYY-MM-DD string in JS
    flow: text("flow").notNull(),         // 'income' | 'expense' — NO 'transfer' value (DECISION-017)
    categoryId: uuid("category_id")
      .references(() => ledgerCategories.id, { onDelete: "set null" }),
    amountCents: integer("amount_cents").notNull(), // always positive; validated > 0 at app layer
    party: text("party"),          // payer (income) or payee (expense); required for income at app layer
    memo: text("memo"),
    beneficiaryCause: text("beneficiary_cause"), // optional cause taxonomy tag
    // Treasurer-curated, member-facing annotation shown on /members/impact (cause
    // drill-down + Recent Named Gifts). Distinct from `memo`, which stays fully
    // internal. Expense-only at the app layer; 200-char cap enforced server-side
    // (first ledger-transaction text field rendered to members).
    publicNote: text("public_note"),
    paymentMethod: text("payment_method"),        // 'check' | 'cash' | 'zeffy' | 'debit_card' | 'bill_pay' | 'other'
    checkNumber: text("check_number"), // structured check # (T-18); nullable — only checks have one
    // Opaque storage key `receipts/<uuid>/<name>` (DECISION-035); renamed from
    // receipt_url (was a dead paste-URL field, 0/147 non-null — no data migration).
    receiptStorageKey: text("receipt_storage_key"),
    // Waiver — mirrors approvedAt/approvedByUserId/rejectionReason's shape on this
    // table. Nullable trio; all three null = not waived. Un-waive clears all three.
    receiptWaivedAt: timestamp("receipt_waived_at"),
    receiptWaivedByUserId: uuid("receipt_waived_by_user_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    receiptWaiverReason: text("receipt_waiver_reason"),
    // transferGroupId links the debit and credit rows of a transfer pair — no FK (self-join key)
    transferGroupId: uuid("transfer_group_id"),
    status: text("status").notNull().default("posted"), // 'posted' | 'pending' | 'rejected' (inc2)
    // Approval / reconcile fields — inc2 sets approvedAt to lock approved rows
    approvedByUserId: uuid("approved_by_user_id")
      .references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at"),
    boardMinute: text("board_minute"),        // board-minute reference set on approval (inc2)
    rejectionReason: text("rejection_reason"), // reason set on rejection (inc2)
    // Who rejected a pending disbursement and when (DECISION-116, inc 2a). Nullable; no back-fill.
    rejectedByUserId: uuid("rejected_by_user_id")
      .references(() => users.id, { onDelete: "set null" }),
    rejectedAt: timestamp("rejected_at"),
    reconciled: boolean("reconciled").notNull().default(false),
    reconciledAt: timestamp("reconciled_at"),
    recordedByUserId: uuid("recorded_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "set null" }),
    // Inc 6a: dues auto-post idempotency key — unique, nullable, ON DELETE SET NULL (DECISION-025)
    duesPaymentId: uuid("dues_payment_id")
      .references(() => duesPayments.id, { onDelete: "set null" })
      .unique(),
    // Inc 6a: out-of-sync marker — set true when dues payment edited/deleted after reconcile (DECISION-025)
    syncStale: boolean("sync_stale").notNull().default(false),
    // Inc 6a: donor link — Foundation income → donor record (DECISION-025)
    donorId: uuid("donor_id")
      .references(() => ledgerDonors.id, { onDelete: "set null" }),
    // Bank Reconciliation inc2: provenance pointer — which session's close (if
    // any) set reconciled/reconciledAt on this row (DECISION-036). Forward
    // reference: ledgerReconciliationSessions is defined later in this file,
    // same pattern as users.memberId's forward reference to `members` above.
    reconciledSessionId: uuid("reconciled_session_id").references(
      (): AnyPgColumn => ledgerReconciliationSessions.id,
      { onDelete: "set null" },
    ),
    // Explicit link to a budget line item (B-30, DECISION-061) — nullable, expense-only
    // at the app layer (only expense-flow, giving-eligible categories have lines to point
    // at — see isCauseEligibleCategory). onDelete: 'set null' — collapsing a budget
    // breakdown deletes its ledger_budget_lines rows; a linked transaction survives as
    // simply un-linked, never orphaned/crashing. The UI warns before that happens (see
    // the collapse ConfirmDialog change) but the FK itself is the safety net.
    budgetLineId: uuid("budget_line_id").references(
      (): AnyPgColumn => ledgerBudgetLines.id,
      { onDelete: "set null" },
    ),
    // B-172 Inc 2a / DECISION-126: itemized sweep batch pointers. There is no batch
    // table; the sweep LEG (a Club expense row with its own one-row transferGroupId)
    // is the batch and its id is the batch id. Each Foundation income COPY carries
    // BOTH pointers: swept_from_txn_id = its source Public Funds gift,
    // sweep_leg_txn_id = its leg. Null on every other row. Written once, only by
    // createSweepBatch (scan-tested), never edited. ON DELETE RESTRICT: a referenced
    // gift or leg can never be deleted from under a batch (void deletes copies first).
    // No CHECK ties the two together. Self-referencing, so the FKs are declared in the
    // extra-config below with explicit short names (the inline form needs an
    // AnyPgColumn annotation and drizzle's default name would be 62+ characters).
    sweptFromTxnId: uuid("swept_from_txn_id"),
    sweepLegTxnId: uuid("sweep_leg_txn_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.sweptFromTxnId],
      foreignColumns: [t.id],
      name: "ledger_txn_swept_from_fk",
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.sweepLegTxnId],
      foreignColumns: [t.id],
      name: "ledger_txn_sweep_leg_fk",
    }).onDelete("restrict"),
    // At most one LIVE (non-rejected) copy per source gift; a rejected copy keeps its
    // pointers as history. LIVE_COPY_PREDICATE in ledger-sweep-link.ts must stay in
    // step with this predicate (pinned by ledger-sweep-schema.test.ts). If
    // `drizzle-kit push` ever proposes dropping and recreating this index, rewrite the
    // predicate to the text Postgres stores and re-run (live check S6).
    uniqueIndex("ux_ledger_txn_swept_from_live")
      .on(t.sweptFromTxnId)
      .where(sql`${t.sweptFromTxnId} IS NOT NULL AND ${t.status} <> 'rejected'`),
    index("ix_ledger_txn_sweep_leg")
      .on(t.sweepLegTxnId)
      .where(sql`${t.sweepLegTxnId} IS NOT NULL`),
    index("ix_ledger_txns_entity_fund").on(t.entityId, t.fundId),
    index("ix_ledger_txns_fund_date").on(t.fundId, t.txnDate),
    index("ix_ledger_txns_status").on(t.status),
    index("ix_ledger_txns_transfer_group").on(t.transferGroupId),
    index("ix_ledger_txns_check_number").on(t.bankAccountId, t.checkNumber),
    index("ix_ledger_txns_reconciled_session").on(t.reconciledSessionId),
    index("ix_ledger_txns_budget_line").on(t.budgetLineId),
  ],
);

export type LedgerTransaction = typeof ledgerTransactions.$inferSelect;
export type NewLedgerTransaction = typeof ledgerTransactions.$inferInsert;

// B-172 Inc 2a: a treasurer's closeout of a Public Funds gift that will never be swept
// (e.g. it was deposited straight into the Foundation's account). One row per gift;
// removing the row reopens it. Cascades with the gift; the actor is SET NULL so a deleted
// account leaves the record. The reason is the one free-text field and must never hold a
// donor's name (the dialog says so).
export const ledgerSweepCloseouts = pgTable(
  "ledger_sweep_closeouts",
  {
    txnId: uuid("txn_id").primaryKey(),
    reason: text("reason").notNull(),
    closedByUserId: uuid("closed_by_user_id"),
    closedAt: timestamp("closed_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.txnId],
      foreignColumns: [ledgerTransactions.id],
      name: "ledger_sweep_closeouts_txn_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.closedByUserId],
      foreignColumns: [users.id],
      name: "ledger_sweep_closeouts_user_fk",
    }).onDelete("set null"),
  ],
);

export type LedgerSweepCloseout = typeof ledgerSweepCloseouts.$inferSelect;

// Informational, append-only co-approvals on a board-approved disbursement (DECISION-117).
// Keyed on the EXPENSE leg. The posting approval stays on ledgerTransactions.approved_*;
// the first approval posts, later ones are co-signs. user_id is SET NULL (never cascade)
// so a deleted account leaves the signature count intact. NULLs are distinct in the unique key.
export const ledgerTxnCosigns = pgTable(
  "ledger_txn_cosigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    txnId: uuid("txn_id")
      .notNull()
      .references(() => ledgerTransactions.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    cosignedAt: timestamp("cosigned_at").notNull().defaultNow(), // naive; written from server new Date()
  },
  (t) => [unique("ledger_txn_cosigns_txn_user_key").on(t.txnId, t.userId)],
);

export type LedgerTxnCosign = typeof ledgerTxnCosigns.$inferSelect;

// Acknowledgments — IRS Pub 1771 substantiation records for Foundation donations.
// One acknowledgment per donation transaction (unique on donationTxnId — DECISION-026).
// amountCents is immutable after creation — copied from the transaction at ack time (DECISION-026).
// type: 'written_ack_250' = gift >= $250, no goods/services (or quid-pro-quo FMV < $75)
//        'quid_pro_quo_75' = goods/services with FMV >= $75 provided to donor (stricter — DECISION-026)
export const ledgerAcknowledgments = pgTable(
  "ledger_acknowledgments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Foundation income transaction being acknowledged — cascade-delete with the transaction
    donationTxnId: uuid("donation_txn_id")
      .notNull()
      .references(() => ledgerTransactions.id, { onDelete: "cascade" }),
    // Donor who made the gift — nullable in case the donor record is deleted
    donorId: uuid("donor_id")
      .references(() => ledgerDonors.id, { onDelete: "set null" }),
    // WHO ISSUED this receipt (the donee named on the letter). Nullable FK, no cascade (an entity with receipts
    // must not be deletable), no index (table is tiny; readers join per row). WRITE-ONCE: set by exactly three
    // writers (acknowledge POST at creation = the transaction's entity; the 0109 backfill, NULL rows only; the
    // cross-entity move, COALESCE(existing, source entity) before the row's entity changes). Readers that DESCRIBE
    // the receipt follow this column via COALESCE(donee_entity_id, ledger_transactions.entity_id) from
    // src/lib/ledger-ack-donee.ts; readers that SUM MONEY follow the transaction. DECISION-112.
    doneeEntityId: uuid("donee_entity_id").references(() => ledgerEntities.id),
    // Immutable copy of the transaction's amountCents at ack creation time (DECISION-026)
    amountCents: integer("amount_cents").notNull(),
    // Immutable copy of the transaction's txnDate at ack creation time
    txnDate: date("txn_date").notNull(),
    // 'written_ack_250' | 'quid_pro_quo_75' — auto-derived by deriveAckType(), manual override allowed
    type: text("type").notNull(),
    // Fair-market value of goods/services given to donor; required when type='quid_pro_quo_75'
    quidProQuoValueCents: integer("quid_pro_quo_value_cents"),
    // What the donor received in exchange (e.g. "one Rudolph Run 5K entry").
    // IRS Pub. 1771's quid-pro-quo disclosure requires a DESCRIPTION of the
    // goods/services provided, not just their fair-market value —
    // quidProQuoValueCents alone can't name what was given. Nullable: NULL
    // for legacy rows and for any written_ack_250 ack (no goods/services
    // involved); composeAcknowledgmentLetter() falls back to the generic
    // phrase "goods or services" when null — still accurate, just less
    // specific. See docs/decisions.md DECISION-073 and docs/work-log/
    // 2026-08-08-acknowledgment-letter-generation.md Phase 3.
    quidProQuoDescription: text("quid_pro_quo_description"),
    // What the gift was FOR, in the treasurer's own words (e.g. "the 2026
    // Rudolph Run"). Optional, donor-facing prose: when set,
    // composeAcknowledgmentLetter() extends the confirmation sentence to
    // "...received a cash contribution of $500.00 from you in support of the
    // 2026 Rudolph Run." When NULL or blank the letter is byte-identical to
    // one composed without it, so every existing letter is unaffected.
    //
    // Deliberately NOT derived from the transaction's category, campaign, or
    // budget line: those are internal accounting labels ("Fundraising Income —
    // Events"), not language a donor should read in a tax receipt. This is the
    // treasurer typing what the donor would recognise.
    //
    // Editable only while sentAt IS NULL — see the PATCH guard in
    // src/app/api/admin/ledger/transactions/[id]/acknowledge/route.ts. Once a
    // letter has gone out, the record of what the donor was told must not
    // change retroactively.
    purpose: text("purpose"),
    // null = pending acknowledgment; set to now() when treasurer marks sent
    sentAt: timestamp("sent_at"),
    // null = unset (legacy row, or not yet sent); 'email' | 'print' once a
    // send path succeeds. sentAt alone only says "this went" — once both a
    // print path and an email path exist, that's no longer enough to answer
    // "who still needs a printed copy," which the treasurer needs at a
    // glance (Phase 1 of docs/work-log/2026-08-12-acknowledgment-letter-
    // email.md). Plain text, not a DB enum/CHECK — validated in application
    // code, matching this project's minutes.kind/minutes.status convention
    // (DECISION-041). No backfill: nobody can truthfully say today whether a
    // pre-this-feature sentAt row was mailed or printed, so legacy rows stay
    // NULL rather than guess on a document with tax consequences. See
    // DECISION-087 item 3 / DECISION-088.
    sentVia: text("sent_via"),
    // Opaque Blob storage key for the uploaded letter file; pattern: acknowledgments/<uuid>/<filename>
    letterStorageKey: text("letter_storage_key"),
    // Free-text alternative to an uploaded letter file
    letterText: text("letter_text"),
    // User who created this acknowledgment record
    recordedByUserId: uuid("recorded_by_user_id")
      .references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // Defense-in-depth: one acknowledgment per donation transaction (DECISION-026)
    uniqueIndex("ux_ledger_acks_txn").on(t.donationTxnId),
    index("ix_ledger_acks_donor").on(t.donorId),
    index("ix_ledger_acks_sent_at").on(t.sentAt),
  ],
);

export type LedgerAcknowledgment = typeof ledgerAcknowledgments.$inferSelect;
export type NewLedgerAcknowledgment = typeof ledgerAcknowledgments.$inferInsert;

// Acknowledgment letter template — singleton row, mirrors the ledgerSettings
// singleton pattern (DECISION-072 §1).
//
// The five columns below are named "warmth" slots — greeting, thank-you
// body, closing, and signature. They are the ENTIRE writable surface this
// table exposes, and the ENTIRE allowlist the PATCH
// /api/admin/ledger/acknowledgments/letter-template endpoint accepts. That
// is deliberate and load-bearing, not an oversight: this table has NO
// column for the IRS Pub. 1771-required substantiation text (entity name,
// EIN, gift amount, gift date, the no-goods-or-services statement, or the
// quid-pro-quo FMV/deductible-amount statement). That text is never
// treasurer-authored — it is generated fresh at letter-composition time by
// an unexported helper inside src/lib/ledger-acknowledgment-letter.ts from
// ledgerEntities/ledgerAcknowledgments data, a function the template's
// writable columns cannot reach or influence in any way. A treasurer with
// full write access to every column here — including setting all five to
// empty strings — cannot produce a letter missing the required legal
// content, because that content was never stored as editable data to begin
// with. See DECISION-072 §2 and DECISION-073.
//
// No entityId/type column: one shell whose generated section adapts to
// written_ack_250 vs quid_pro_quo_75 at composition time (Treasurer
// Decision 4, 2026-08-08) — not a per-type or per-entity template. No
// version-history table: ledgerAcknowledgments.letterText already snapshots
// the fully-merged letter at generation time (DECISION-026 lineage) and is
// never re-derived from this row after the fact, so editing the template
// cannot retroactively change a letter that was already sent.
export const ledgerLetterTemplates = pgTable("ledger_letter_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  greeting: text("greeting").notNull().default("Dear {{donorName}},"),
  bodyText: text("body_text").notNull().default(
    "On behalf of the Westerville Lions Club Foundation, thank you for your generous gift. " +
      "Your support helps us carry out our mission of serving the Westerville community and " +
      "beyond — from youth scholarships to hunger relief to disaster response. Gifts like yours " +
      "make that work possible.",
  ),
  closing: text("closing").notNull().default("With gratitude,"),
  // Seeds empty, not a fake name — an unset signature is visibly,
  // obviously wrong the moment the treasurer opens the preview, which is
  // the right failure mode (obviously-incomplete beats plausibly-wrong).
  signatureName: text("signature_name").notNull().default(""),
  signatureTitle: text("signature_title").notNull().default("Treasurer, Westerville Lions Club Foundation"),
  updatedByUserId: uuid("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type LedgerLetterTemplate = typeof ledgerLetterTemplates.$inferSelect;
export type NewLedgerLetterTemplate = typeof ledgerLetterTemplates.$inferInsert;

// Budgets — per fund × fiscal year × category × flow
export const ledgerBudgets = pgTable(
  "ledger_budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    fundId: uuid("fund_id")
      .notNull()
      .references(() => ledgerFunds.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(), // start year, e.g. 2026 = FY2026 (Jul 2026–Jun 2027)
    categoryId: uuid("category_id")
      .references(() => ledgerCategories.id, { onDelete: "set null" }),
    flow: text("flow").notNull(), // 'income' | 'expense'
    annualAmountCents: integer("annual_amount_cents").notNull(),
    // Star/note annotations (DECISION-057, docs/work-log/2026-07-28-budget-star-notes.md).
    // starred: NOT NULL DEFAULT false — pure flag, no meaning tied to amount.
    // note: nullable, no default — null = no note. App-enforced length limit
    // (DECISION-041 precedent, no DB CHECK). Both writable even when the FY
    // budget is Approve-&-locked — see DECISION-057.
    starred: boolean("starred").notNull().default(false),
    note: text("note"),
    // Soft-delete-until-finalize (DECISION-052/053, docs/work-log/2026-07-28-budgeting-page-redesign.md
    // Increment 2). Nullable, no default: null = normal row; set = marked for
    // removal, purged in the same transaction as Approve & lock. Never written
    // alongside annualAmountCents changes — a pure flag-flip.
    pendingDeleteAt: timestamp("pending_delete_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("ledger_budgets_fund_year_cat_flow_key").on(t.fundId, t.fiscalYear, t.categoryId, t.flow),
    index("ix_ledger_budgets_fund_year").on(t.fundId, t.fiscalYear),
  ],
);

export type LedgerBudget = typeof ledgerBudgets.$inferSelect;
export type NewLedgerBudget = typeof ledgerBudgets.$inferInsert;

// Cause-tagged budget line items — child rows under a ledger_budgets row
// (DECISION-045). A budget row is either a lump sum (no children) or a cause
// breakdown (1+ children whose amounts sum to the parent's annualAmountCents,
// kept in sync by every write path). App-layer valid `cause` values: the
// BUDGET_CAUSES taxonomy + OTHER_COMMUNITY_SUPPORT_CAUSE (src/lib/ledger.ts).
// No DB CHECK/enum — DECISION-041 precedent.
export const ledgerBudgetLines = pgTable(
  "ledger_budget_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => ledgerBudgets.id, { onDelete: "cascade" }),
    cause: text("cause").notNull(),
    // Free-text label distinguishing multiple lines under the same cause
    // (DECISION-047/048). NOT NULL DEFAULT '' — blank is a real, collidable
    // value ("the one generic line per cause"), not an absence. Every
    // pre-existing v1.40.0 row becomes label='' on migration, i.e. it stays
    // that cause's generic line — no functional change to any row that
    // existed before this migration ran.
    label: text("label").notNull().default(""),
    amountCents: integer("amount_cents").notNull(),
    // Star/note annotations (DECISION-057, docs/work-log/2026-07-28-budget-star-notes.md).
    // Mirrors ledgerBudgets.starred/note exactly — see that table for the full
    // rationale (app-enforced note length, writable even when locked).
    starred: boolean("starred").notNull().default(false),
    note: text("note"),
    // Soft-delete-until-finalize (DECISION-056). Nullable, no
    // default: null = normal row; set = marked for removal, purged in the same transaction
    // as Approve & lock. Mirrors ledgerBudgets.pendingDeleteAt exactly — never written
    // alongside amountCents, so "restore brings the number back exactly" holds by
    // construction, not by special-casing (see setBudgetCauseLinePendingDelete).
    pendingDeleteAt: timestamp("pending_delete_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("ledger_budget_lines_budget_cause_label_key").on(t.budgetId, t.cause, t.label),
    index("ix_ledger_budget_lines_budget").on(t.budgetId),
  ],
);

export type LedgerBudgetLine = typeof ledgerBudgetLines.$inferSelect;
export type NewLedgerBudgetLine = typeof ledgerBudgetLines.$inferInsert;

// Budget approve/lock state — one row per (entityId, fiscalYear), unique-
// constrained on that pair. Single status-flip row (DECISION-043), NOT an
// event log: locking sets the approval trio + status='locked'; unlocking
// sets the unlock trio + status='unlocked'. Neither clears the other, so
// the most recent lock and most recent unlock are both visible at once.
export const ledgerBudgetApprovals = pgTable(
  "ledger_budget_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(), // start year, e.g. 2026 = FY2026 — same convention as ledgerBudgets.fiscalYear
    // App-layer valid values: 'locked' | 'unlocked'. No DB CHECK constraint —
    // consistent with ledger_transactions.status / ledger_reimbursements.status
    // (DECISION-041 precedent: enforce in application code, not a DB object
    // schema.ts has no builder for).
    status: text("status").notNull().default("unlocked"),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, { onDelete: "set null" }),
    approvedAt: timestamp("approved_at"),
    boardMinute: text("board_minute"),
    unlockedByUserId: uuid("unlocked_by_user_id").references(() => users.id, { onDelete: "set null" }),
    unlockedAt: timestamp("unlocked_at"),
    unlockReason: text("unlock_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("ledger_budget_approvals_entity_year_key").on(t.entityId, t.fiscalYear),
    index("ix_ledger_budget_approvals_entity").on(t.entityId),
  ],
);

export type LedgerBudgetApproval = typeof ledgerBudgetApprovals.$inferSelect;
export type NewLedgerBudgetApproval = typeof ledgerBudgetApprovals.$inferInsert;

// Budget-level "Notes & Assumptions" (Budgeting Overview/Drill-Down
// Restructure, DECISION-060) — one free-text note per (entityId, fiscalYear),
// INDEPENDENT of ledgerBudgetApprovals. Deliberately a separate table, not a
// nullable column on ledger_budget_approvals: a draft budget has no approval
// row at all (getBudgetApproval returns null until the first Approve & lock),
// so a note written DURING drafting — the primary use case — needs a home
// that exists before any approval row does. Write path (PATCH
// /api/admin/ledger/budget-notes) gates on LEDGER_MANAGE/BUDGET_EDIT only and
// deliberately NEVER checks the budget lock, mirroring the existing
// category-star/notes precedent (DECISION-057) — commentary isn't a budget
// figure.
export const ledgerBudgetNotes = pgTable(
  "ledger_budget_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(), // start year, e.g. 2026 = FY2026 — same convention as ledgerBudgetApprovals.fiscalYear
    notes: text("notes").notNull().default(""),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    unique("ledger_budget_notes_entity_year_key").on(t.entityId, t.fiscalYear),
    index("ix_ledger_budget_notes_entity").on(t.entityId),
  ],
);

export type LedgerBudgetNote = typeof ledgerBudgetNotes.$inferSelect;
export type NewLedgerBudgetNote = typeof ledgerBudgetNotes.$inferInsert;

// Settings — singleton row; guards inc1 guardrail checks (reserves threshold, bonded flag)
export const ledgerSettings = pgTable("ledger_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  philanthropyVisibility: text("philanthropy_visibility").notNull().default("board"), // 'board' | 'members'
  treasurerBonded: boolean("treasurer_bonded").notNull().default(false),
  reserveWarnThresholdCents: integer("reserve_warn_threshold_cents").notNull().default(2500000), // $25,000
  disbApprovalThresholdCents: integer("disb_approval_threshold_cents").notNull().default(25000),  // $250
  retentionYears: integer("retention_years").notNull().default(7),
  holdingPeriodWarnDays: integer("holding_period_warn_days").notNull().default(365),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type LedgerSettings = typeof ledgerSettings.$inferSelect;
export type NewLedgerSettings = typeof ledgerSettings.$inferInsert;

// Financial Report "Send to Board" — one row per attempted send, success or
// failure (DECISION-101 extends DECISION-100's Phase 2 shape). Detection of
// "ready to send" is entirely read-side (src/lib/financial-report-send.ts);
// this table only records what was actually attempted/sent. Mirrors
// duesReminders' shape (per-attempt row, success/error, resolved-treasurer
// signer) rather than ledgerAcknowledgments' claim-before-send pattern —
// here a corrected resend after a genuine restatement is legitimate, so the
// claim is a fingerprint comparison, not a permanent lock (DECISION-100).
export const financialReportSends = pgTable(
  "financial_report_sends",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    // Recorded for joins/rendering (which fund this statement covers), but
    // deliberately NOT part of the uniqueness key below — every seeded
    // entity has exactly one member-exposed fund today (Phase 1 ground
    // truth). If that ever changes, the unique index would need a second
    // look — flagging here rather than silently building on the assumption.
    fundId: uuid("fund_id")
      .notNull()
      .references(() => ledgerFunds.id, { onDelete: "cascade" }),
    // Calendar date, not an instant — matches monthBounds().monthEnd
    // ('YYYY-MM-DD'), the last day of the statement month. Using `date`
    // (not `timestamp`) avoids any timezone reinterpretation of a value
    // that was never a point in time to begin with.
    monthEnd: date("month_end").notNull(),
    // SHA-256 hex digest of the 9-field totals subset api-developer computes
    // from MonthlyStatement (DECISION-101) — this table only stores it.
    totalsFingerprint: text("totals_fingerprint").notNull(),
    // Who clicked Send (any LEDGER_REPORT_SEND holder).
    sentByUserId: uuid("sent_by_user_id").references(() => users.id, { onDelete: "set null" }),
    // The resolved Board position='Treasurer' holder at send time
    // (resolveTreasurer()) — never the clicking user. Mirrors
    // duesReminders.signedAsMemberId.
    signedAsMemberId: uuid("signed_as_member_id").references(() => members.id, {
      onDelete: "set null",
    }),
    // Nullable, onDelete set null: email_queue rows are pruned after EMAIL_QUEUE_RETENTION_DAYS
    // (src/lib/email-queue-stats.ts, DECISION-107), so this goes null on purge. success/error and
    // the stored fingerprint keep this row self-describing; nothing may dereference this id.
    emailQueueId: uuid("email_queue_id").references(() => emailQueue.id, { onDelete: "set null" }),
    success: boolean("success").notNull(),
    error: text("error"),
    // Genuine instant — when this send attempt was made.
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Double-click / concurrent-send guard, claimed AFTER confirmed success
    // (DECISION-100/101) — a failed attempt's row never collides with
    // anything, so a retry after failure is always insertable with no
    // cleanup step, while two concurrent successful sends for the same
    // (entity, month, fingerprint) collide and the loser gets already_sent.
    // A changed fingerprint (corrected resend) is a new row and therefore
    // allowed even against a prior successful send.
    uniqueIndex("financial_report_sends_unique_success")
      .on(t.entityId, t.monthEnd, t.totalsFingerprint)
      .where(sql`${t.success} = true`),
    index("financial_report_sends_entity_month_idx").on(t.entityId, t.monthEnd),
  ],
);

export type FinancialReportSend = typeof financialReportSends.$inferSelect;
export type NewFinancialReportSend = typeof financialReportSends.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────
// The Ledger — Bank Reconciliation inc2: sessions, bank lines, match links
// Session close writes the SAME ledgerTransactions.reconciled/reconciledAt
// columns the legacy per-row toggle writes (architect Ruling 3, parent
// work-log Phase 2 §3) — reconciledSessionId (added to ledgerTransactions,
// below) is a provenance pointer, not a parallel status. DECISION-036.
// Timestamp columns here use { withTimezone: true } (timestamptz) — the
// current convention for newly-added tables (see ledgerFilings,
// failedLoginAttempts), diverging deliberately from this file's older
// ledger tables (ledgerEntities..ledgerReimbursements), which predate that
// convention and remain naive timestamps.
// ─────────────────────────────────────────────────────────────────────────

export const ledgerReconciliationSessions = pgTable(
  "ledger_reconciliation_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => ledgerBankAccounts.id, { onDelete: "cascade" }),
    statementPeriodStart: date("statement_period_start").notNull(),
    statementPeriodEnd: date("statement_period_end").notNull(),
    // Nullable (DECISION-135): blank until entered; Close requires both. Blank is never 0.
    openingBalanceCents: integer("opening_balance_cents"),
    closingBalanceCents: integer("closing_balance_cents"),
    // Chase's own running Balance after the newest in-period row of the latest download
    // that carried one, and that row's date. Stored because same-day rows have no order.
    bankBalanceCents: integer("bank_balance_cents"),
    bankBalanceDate: date("bank_balance_date"),
    status: text("status").notNull().default("open"), // 'open' | 'closed'
    // uploadedAt, csvFilename and csvRowCount describe the LATEST upload; a session
    // takes any number of additive uploads, and a file older than what is loaded
    // leaves these three alone (DECISION-135).
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    csvFilename: text("csv_filename"), // display-only; the file itself is never stored (parse-and-discard)
    csvRowCount: integer("csv_row_count"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedByUserId: uuid("closed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    // Last-reopen-only (current state, not an append-only log — mirrors the
    // receipt-waiver trio's precedent, DECISION-035). Cleared on re-close.
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
    reopenedByUserId: uuid("reopened_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Defense-in-depth: exact-duplicate period for the same account rejected
    // at the DB layer too, not just by the route's overlap check.
    unique("ledger_recon_sessions_account_period_key").on(
      t.bankAccountId,
      t.statementPeriodStart,
      t.statementPeriodEnd,
    ),
    index("ix_ledger_recon_sessions_account").on(t.bankAccountId, t.statementPeriodEnd),
  ],
);
export type LedgerReconciliationSession = typeof ledgerReconciliationSessions.$inferSelect;
export type NewLedgerReconciliationSession = typeof ledgerReconciliationSessions.$inferInsert;

export const ledgerBankLines = pgTable(
  "ledger_bank_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => ledgerReconciliationSessions.id, { onDelete: "cascade" }),
    // Denormalized from the session for query convenience (e.g. a future
    // cross-session audit query) — not used for cross-session dedupe, which
    // is unnecessary given overlap is blocked at session creation.
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => ledgerBankAccounts.id, { onDelete: "cascade" }),
    postingDate: date("posting_date").notNull(),
    description: text("description").notNull(), // raw Chase text; no import-time escaping (see design doc Edge Cases)
    // SIGNED — positive=credit, negative=debit (Chase's own convention; deliberate
    // divergence from ledgerTransactions' positive-only + flow model).
    amountCents: integer("amount_cents").notNull(),
    rawType: text("raw_type"), // Chase "Type" column, kept as-is (e.g. "ACH_DEBIT")
    // Chase's own "Check or Slip #" column, verbatim. Meaning depends on sign
    // (deposit-slip-vs-check-number split, DECISION-036) — never split into two columns.
    checkOrSlipNumber: text("check_or_slip_number"),
    balanceCents: integer("balance_cents"), // Chase's running balance; display-only, not used in tie-out math
    inStatementPeriod: boolean("in_statement_period").notNull().default(true),
    // Set by an upload whose date range covers this row but which does not contain it;
    // cleared if a later file does. Advice only: nothing is deleted by an upload.
    notInLatest: boolean("not_in_latest").notNull().default(false),
    dedupeKey: text("dedupe_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The key ends in an occurrence index; a repeat upload compares identity counts and
    // gives each new row the lowest unused index (planUpload in reconciliation-upload.ts).
    unique("ledger_bank_lines_session_dedupe_key").on(t.sessionId, t.dedupeKey),
    index("ix_ledger_bank_lines_session_period").on(t.sessionId, t.inStatementPeriod),
    index("ix_ledger_bank_lines_check_slip").on(t.bankAccountId, t.checkOrSlipNumber), // shape inc3's auto-match will need
  ],
);
export type LedgerBankLine = typeof ledgerBankLines.$inferSelect;
export type NewLedgerBankLine = typeof ledgerBankLines.$inferInsert;

export const ledgerReconciliationMatches = pgTable(
  "ledger_reconciliation_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => ledgerReconciliationSessions.id, { onDelete: "cascade" }),
    bankLineId: uuid("bank_line_id")
      .notNull()
      .references(() => ledgerBankLines.id, { onDelete: "cascade" }),
    // UNIQUE forever — one book transaction clears against exactly one bank
    // line, even after inc3's Zeffy batch matching. bankLineId is
    // deliberately NOT unique — a future batch match links many transactions
    // to one bank line; inc2's /match route enforces 1:1 at the route layer
    // only, so inc3 can lift that route-level restriction with zero schema
    // change (DECISION-036).
    transactionId: uuid("transaction_id")
      .notNull()
      .unique()
      .references(() => ledgerTransactions.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (t) => [index("ix_ledger_recon_matches_bank_line").on(t.bankLineId)],
);
export type LedgerReconciliationMatch = typeof ledgerReconciliationMatches.$inferSelect;
export type NewLedgerReconciliationMatch = typeof ledgerReconciliationMatches.$inferInsert;

// Reimbursement requests — member self-service submission, reviewed and paid by the treasurer.
// Lifecycle: submitted → paid | rejected. 'approved' is a legacy read-only status from the
// board-approval era, never written again (DECISION-106).
// Marking paid creates a linked ledger_transactions row (flow='expense', status='posted').
// No CHECK constraint on status — consistent with ledger_transactions.status pattern (inc1 precedent).
// DECISION-020: receipt_storage_key stores an opaque provider-neutral key, never a URL.
export const ledgerReimbursements = pgTable(
  "ledger_reimbursements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    // Member who submitted the request — cascade-delete if the member is deleted
    submittedByMemberId: uuid("submitted_by_member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    // User account of the submitter
    submittedByUserId: uuid("submitted_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "set null" }),
    amountCents: integer("amount_cents").notNull(),          // always positive; validated > 0 at app layer
    description: text("description").notNull(),              // max 1000 chars at app layer
    beneficiaryCause: text("beneficiary_cause"),             // optional cause tag (member-supplied)
    // @deprecated DECISION-132 (B-229 drops it): receipts now live in ledger_reimbursement_receipts.
    // Kept nullable for one release as a dual-written compatibility copy of the FIRST receipt key
    // (rollback safety, zero-rows read fallback). Read it only through ledger-reimbursement-receipts.ts.
    // Opaque storage key (DECISION-020); not a URL. Pattern: receipts/<uuid>/<filename>
    receiptStorageKey: text("receipt_storage_key"),
    // Treasurer assigns the fund at pay time (R-3); null until then
    fundId: uuid("fund_id")
      .references(() => ledgerFunds.id, { onDelete: "set null" }),
    // App-layer valid values: 'submitted' | 'rejected' | 'paid' (+ legacy 'approved', never written, DECISION-106)
    // No DB CHECK constraint — consistent with ledger_transactions.status (inc1 precedent)
    status: text("status").notNull().default("submitted"),
    reviewedByUserId: uuid("reviewed_by_user_id")
      .references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at"),
    boardMinute: text("board_minute"),                       // legacy: collected only before DECISION-106
    rejectionReason: text("rejection_reason"),               // required when rejecting
    paidAt: timestamp("paid_at"),
    // FK to the expense transaction created when treasurer marks paid; null until paid
    ledgerTransactionId: uuid("ledger_transaction_id")
      .references(() => ledgerTransactions.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("ix_ledger_reimb_member").on(t.submittedByMemberId),
    index("ix_ledger_reimb_status").on(t.status),
  ],
);

export type LedgerReimbursement = typeof ledgerReimbursements.$inferSelect;
export type NewLedgerReimbursement = typeof ledgerReimbursements.$inferInsert;

// Receipts of a reimbursement request (DECISION-132): 1 to 20 per request, owned by the request
// (the paid ledger transaction copies none). storage_key is opaque and deliberately has no CHECK,
// no FK to ledger_receipt_files and no global unique. Read/written only by
// src/lib/ledger-reimbursement-receipts.ts.
export const ledgerReimbursementReceipts = pgTable(
  "ledger_reimbursement_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reimbursementId: uuid("reimbursement_id").notNull(),
    storageKey: text("storage_key").notNull(),
    sortOrder: integer("sort_order").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ux_ledger_reimb_receipts_reimb_key").on(t.reimbursementId, t.storageKey),
    // Explicit short name (drizzle's default would be 74 chars, truncated at 63; B-165 class).
    foreignKey({
      columns: [t.reimbursementId],
      foreignColumns: [ledgerReimbursements.id],
      name: "ledger_reimb_receipts_reimbursement_fk",
    }).onDelete("cascade"),
  ],
);

export type LedgerReimbursementReceipt = typeof ledgerReimbursementReceipts.$inferSelect;
export type NewLedgerReimbursementReceipt = typeof ledgerReimbursementReceipts.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// The Ledger — Increment 3: Compliance
// Per-entity per-fiscal-year compliance filings calendar.
// Due dates are stored as month/day pairs and computed at query time via
// computeDueDate(fiscalYear, dueMonth, dueDay) — DECISION-021.
// 5-year recurrence cadence controlled by nextDueYear — DECISION-022.
// ─────────────────────────────────────────────────────────────────────────────

export const ledgerFilings = pgTable(
  "ledger_filings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityId: uuid("entity_id")
      .notNull()
      .references(() => ledgerEntities.id, { onDelete: "cascade" }),
    fiscalYear: integer("fiscal_year").notNull(),
    // FY start year (e.g. 2026 = Jul 2026 – Jun 2027)
    agency: text("agency").notNull(),
    // 'IRS' | 'Ohio Attorney General' | 'Ohio Secretary of State' |
    // 'Ohio Dept. of Commerce' | 'Internal — Audit Committee'
    title: text("title").notNull(),
    // Human display name, e.g. '990-N', 'Ohio AG Annual Report'
    dueMonth: integer("due_month").notNull(),
    // 1–12; combined with dueDay + fiscalYear to derive the absolute due date:
    // month >= 7 → new Date(fiscalYear, dueMonth-1, dueDay)
    // month < 7  → new Date(fiscalYear+1, dueMonth-1, dueDay)
    dueDay: integer("due_day").notNull(),
    // 1–31
    recurrence: text("recurrence").notNull().default("annual"),
    // 'annual' | '5_year'
    nextDueYear: integer("next_due_year"),
    // Non-null only for recurrence='5_year'. Stores the calendar year in which
    // this specific row's due date falls (DECISION-022). listFilings includes
    // a 5-year row only when nextDueYear === (dueMonth >= 7 ? fiscalYear : fiscalYear+1).
    status: text("status").notNull().default("not_started"),
    // 'not_started' | 'in_progress' | 'filed' | 'future' | 'na'
    // No DB CHECK constraint — consistent with ledger_transactions.status (inc1 precedent).
    confirmation: text("confirmation"),
    // Agency confirmation/acknowledgment code; max 100 chars at app layer
    filedOn: date("filed_on"),
    // Wall-clock date filed; required when status → 'filed' (enforced at app layer)
    note: text("note"),
    // Max 1000 chars at app layer
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("ledger_filings_entity_fy_agency_title_key").on(
      t.entityId,
      t.fiscalYear,
      t.agency,
      t.title,
    ),
    index("ix_ledger_filings_entity_fy").on(t.entityId, t.fiscalYear),
  ],
);

export type LedgerFiling = typeof ledgerFilings.$inferSelect;
export type NewLedgerFiling = typeof ledgerFilings.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Failed Login Visibility
// Append-only audit log of failed sign-in attempts (Credentials + Google
// OAuth-deactivated denials). Passive recording only — see
// src/lib/auth/failed-login.ts for the recorder, enums, and opportunistic
// 90-day prune. DECISION-033.
// ─────────────────────────────────────────────────────────────────────────────

export const failedLoginAttempts = pgTable(
  "failed_login_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptedEmail: varchar("attempted_email", { length: 255 }).notNull(),
    provider: text("provider").notNull(), // 'credentials' | 'google'
    reason: text("reason").notNull(), // see FAILED_LOGIN_REASONS in src/lib/auth/failed-login.ts
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("ix_failed_login_attempts_created_at").on(t.createdAt),
    index("ix_failed_login_attempts_email").on(t.attemptedEmail),
  ],
);

export type FailedLoginAttempt = typeof failedLoginAttempts.$inferSelect;
export type NewFailedLoginAttempt = typeof failedLoginAttempts.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Receipt Storage in the Database — DECISION-040
// Bytes for ledger transaction receipts, reimbursement receipts, and
// acknowledgment letters, keyed by the existing opaque
// `receipts/<uuid>/<name>` / `acknowledgments/<uuid>/<name>` key (DECISION-020
// format, unchanged). Deliberately a side table, not a bytea column on
// ledger_transactions/ledger_reimbursements/ledger_acknowledgments — keeps
// those hot, frequently-SELECT *'d rows narrow (same reasoning that produced
// ledger_filings, ledger_reconciliation_matches, etc. as side tables).
// created_at is NOT re-stamped on ON CONFLICT DO UPDATE (see
// DatabaseReceiptStorage.save()) — first-write-wins for the timestamp,
// deliberate per architect Suggestion.
// ─────────────────────────────────────────────────────────────────────────────

/** First binary column in this schema. driverData/data both Buffer — postgres.js decodes bytea to Buffer natively, no custom to/fromDriver mapping needed. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

export const ledgerReceiptFiles = pgTable("ledger_receipt_files", {
  key: text("key").primaryKey(), // receipts/<uuid>/<name> or acknowledgments/<uuid>/<name> — DECISION-020 format
  contentType: text("content_type").notNull(),
  bytes: bytea("bytes").notNull(),
  byteSize: integer("byte_size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type LedgerReceiptFile = typeof ledgerReceiptFiles.$inferSelect;
export type NewLedgerReceiptFile = typeof ledgerReceiptFiles.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Event Images — Site Review Fixes Batch 3, docs/work-log/2026-09-04-site-review-fixes.md
//
// Bytes for admin-uploaded event banner images, served via
// GET /api/public/events/[id]/image. A sibling byte store alongside
// ledgerReceiptFiles / clubFileBlobs (DECISION-094's spirit) — never reuses
// either. eventId is the primary key (not a separate uuid id) because there
// is at most one image per event; ON DELETE CASCADE removes the row when
// the parent event is deleted. `events.image` stores only the URL to fetch
// it (`/api/public/events/{id}/image?v=<version>`) — the bytes never live
// in that column, unlike the legacy base64 data: URIs this replaces.
// ─────────────────────────────────────────────────────────────────────────────

export const eventImages = pgTable("event_images", {
  eventId: uuid("event_id")
    .primaryKey()
    .references(() => events.id, { onDelete: "cascade" }),
  data: bytea("data").notNull(),
  contentType: text("content_type").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EventImage = typeof eventImages.$inferSelect;
export type NewEventImage = typeof eventImages.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Meeting Minutes — DECISION-074/075 (architect), DECISION-077 (tech-lead),
// DECISION-079 (Phase 4 loop-back: attendance is a single count, not a roster)
// docs/work-log/2026-08-08-meeting-minutes.md
//
// One parent table (minutes) + two child tables (motions, action items).
// Deliberately NOT part of the `ledger_*` family — DECISION-074 Ruling 2 is
// explicit that minutes shares no tables, permission keys, or audience
// boundary with the Ledger. Read access is universal (any linked member, any
// kind, any status) — there is no minutes.view/read gate by design. Write
// access is gated by minutes.manage (create/edit/approve/reopen) and
// minutes.delete (soft-delete/restore only), added in the companion permission
// migration 0080_minutes_permissions.sql via the notetaker role.
//
// DECISION-079 superseded the original per-member `minutesAttendance` child
// table (roster checklist, memberId FK, memberNameSnapshot) — the treasurer
// clarified the actual requirement was "a single count number for
// attendance," not a per-member roster fact. That table never shipped (the
// migration adding it was never committed), so it was removed outright
// rather than deprecated — see `presentCount` below.
// ─────────────────────────────────────────────────────────────────────────────

export const minutes = pgTable(
  "minutes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Open-ended, DECISION-041 pattern: plain text, no DB CHECK/enum. Validated
    // against MINUTES_KINDS in src/lib/minutes.ts. Adding a new kind (e.g. a
    // new ad hoc committee) is a one-line const change + deploy — it must NEVER
    // require a migration. Same shape as ledger_budget_lines.cause.
    kind: text("kind").notNull(),
    // Nullable — not every record ties to a scheduled event occurrence (ad hoc
    // or historical minutes can exist with no matching events row).
    eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
    // `date`, NOT `timestamp` — deliberate, and NOT copied from
    // eventRsvps.occurrenceDate, which is a naive timestamp("...", { mode:
    // "string" }) column with a known, previously-tripped-over bug (12:30 PM
    // wall-clock reads back as 8:30 AM in EDT because it's silently treated as
    // UTC). A minutes record belongs to a calendar day, not a wall-clock
    // instant — same reasoning DECISION-001 already used for
    // event_occurrence_overrides.occurrence_date. Do NOT "fix" this to
    // timestamp later; that would reintroduce the exact bug this column type
    // was chosen to avoid. When eventId is set this is that occurrence's
    // calendar date; when null the notetaker enters it directly.
    meetingDate: date("meeting_date").notNull(),
    // DECISION-041 pattern: 'draft' | 'approved', validated in src/lib/minutes.ts.
    status: text("status").notNull().default("draft"),
    // Optional disambiguation label (e.g. "Officer Elections") for the rare case
    // of two minutes records sharing a kind + meetingDate (no unique constraint
    // forbids this — see below). UI falls back to "{kind} minutes — {meetingDate}"
    // when null.
    title: text("title"),
    // A single headcount of members present, not a per-member roster —
    // DECISION-079 (Phase 4 loop-back). Nullable: a set of minutes may
    // legitimately not record a count at all (an ad hoc/historical record,
    // or simply not taken that meeting). Deliberately NOT tied to `members`
    // in any way — the treasurer's own framing, "attendance should have
    // nothing to do with members records," taken literally. A future
    // quorum check (still not built, by design — Phase 1) would consume
    // this count directly against the by-laws' "majority of the members in
    // good standing" threshold for a regular meeting.
    presentCount: integer("present_count"),
    // Notetaker of record — WHO TOOK THE MINUTES, per governance convention
    // that minutes name their recorder. Distinct from authorUserId below,
    // which is data-entry attribution only (whoever typed the record into
    // the app) and is never displayed. The secretary may take notes on
    // paper and someone else types them up later, or a substitute may cover
    // a meeting — the two people are frequently different.
    //
    // Follows the pattern the schema already got right for attendance
    // (nullable member FK + ON DELETE SET NULL, paired with a name snapshot
    // that is the display source of truth): notetakerMemberId is nullable
    // and degrades gracefully if the member is later hard-deleted;
    // notetakerNameSnapshot is written once, from the submitted payload, at
    // create/update time — it is NEVER recomputed from, or invalidated by,
    // the current roster. A notetaker who later resigns must still show as
    // the notetaker of that meeting, forever; a hard member-delete only
    // nulls the FK, the name snapshot survives untouched.
    //
    // Both columns are nullable, unlike minutesAttendance's old NOT NULL
    // snapshot — that NOT NULL was safe there because an attendance ROW only
    // ever existed once a member had been picked (the row's existence
    // implied a name). Here the notetaker is one optional field on a row
    // that always exists regardless of whether a notetaker was ever
    // recorded — historical minutes entered later may have no clear record
    // of who took them, and forcing a value would produce false data, not
    // real accountability.
    notetakerMemberId: uuid("notetaker_member_id").references(() => members.id, { onDelete: "set null" }),
    notetakerNameSnapshot: text("notetaker_name_snapshot"),
    bodyMarkdown: text("body_markdown"),
    // Data-entry attribution ONLY — who created/is editing this row, not who
    // took the notes (that's notetakerMemberId/notetakerNameSnapshot above).
    // Never displayed in any UI or the emailed version; kept for internal
    // accountability only (mirrors every other *_user_id attribution column
    // in this schema).
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, { onDelete: "set null" }),
    // { withTimezone: true } (2026-09-03 security review fix): this column, and
    // createdAt/updatedAt below, were declared as bare `timestamp(...)` even
    // though 0079_meeting_minutes.sql — and the live database — created all
    // three as timestamptz. schema.ts is the source of truth for `drizzle-kit
    // push --force` (CLAUDE.md), so the mismatch would have silently ALTERed
    // these columns from timestamptz to timestamp on the next push,
    // reinterpreting every stored instant in the session's timezone — the
    // same naive-timestamp bug class already fixed once for events/RSVPs.
    // Fixed here to match the live schema; no migration needed, the DB
    // already has the correct type.
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    // Column SHAPE reused from ledgerBudgets.pendingDeleteAt (nullable timestamp,
    // flag-flip, restorable) — the PURGE behavior is explicitly NOT reused.
    // ledgerBudgets purges pending-delete rows in the same transaction as
    // Approve & lock, a budget-specific finalize event minutes has no
    // equivalent of. Meeting minutes are a permanent governance record (IRS
    // guidance treats board minutes as core records retained forever) — a
    // soft-deleted minutes row must stay in the database indefinitely, hidden
    // from every read path, restorable by admin. There is no purge path for
    // this table anywhere in the app; if a true hard-delete is ever genuinely
    // needed it is a separate, rare, manual-only action, not this column.
    pendingDeleteAt: timestamp("pending_delete_at"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // No unique(kind, meetingDate) — two sets of minutes for one meeting (a
    // split session, or a re-do) must be representable. DECISION-077 §9;
    // read-time queries (next-meeting pointer, most-recent-approved) resolve
    // the ambiguity by preferring status='approved' and breaking ties by most
    // recent approvedAt/createdAt, rather than the schema forbidding it.
    index("ix_minutes_kind").on(t.kind),
    index("ix_minutes_meeting_date").on(t.meetingDate),
    index("ix_minutes_event").on(t.eventId),
    index("ix_minutes_status").on(t.status),
    index("ix_minutes_notetaker").on(t.notetakerMemberId),
  ],
);

export type Minutes = typeof minutes.$inferSelect;
export type NewMinutes = typeof minutes.$inferInsert;

export const minutesMotions = pgTable(
  "minutes_motions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    minutesId: uuid("minutes_id").notNull().references(() => minutes.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    // Free text, NOT a members FK — DECISION-077 §2. A mover/seconder can be a
    // guest, and unlike attendance, this club has no stated need to ever query
    // motions by member identity. Forcing a member-picker here would be the
    // over-structuring failure mode the brief warned against.
    moverName: text("mover_name").notNull(),
    seconderName: text("seconder_name"), // nullable — small bodies don't always formally second
    // DECISION-041 pattern: 'passed' | 'failed' | 'tabled' | 'withdrawn',
    // validated against MOTION_RESULTS in src/lib/minutes.ts.
    result: text("result").notNull().default("passed"),
    // { withTimezone: true } — matches 0079_meeting_minutes.sql / the live DB
    // (timestamptz); see the note on minutes.approvedAt above.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ix_minutes_motions_minutes").on(t.minutesId)],
);

export type MinutesMotion = typeof minutesMotions.$inferSelect;
export type NewMinutesMotion = typeof minutesMotions.$inferInsert;

export const minutesActionItems = pgTable(
  "minutes_action_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    minutesId: uuid("minutes_id").notNull().references(() => minutes.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    ownerName: text("owner_name").notNull(), // free text — same reasoning as motions above, DECISION-077 §2
    dueDate: date("due_date"), // nullable — some action items are "ongoing" / "before next meeting"
    // { withTimezone: true } — matches 0079_meeting_minutes.sql / the live DB
    // (timestamptz); see the note on minutes.approvedAt above.
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ix_minutes_action_items_minutes").on(t.minutesId)],
);

export type MinutesActionItem = typeof minutesActionItems.$inferSelect;
export type NewMinutesActionItem = typeof minutesActionItems.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Governance Documents — Versioning, Diffing & Adoption
// docs/work-log/2026-08-09-governance-document-versioning.md
// DECISION-076 (architect), DECISION-081 (currentVersionId FK ruling)
//
// Two tables, sibling to minutes, NOT merged with it (DECISION-076 Ruling 1):
// `documents` (one row per governed document — today, exactly one, the
// by-laws) and `documentVersions` (every save, forever). Read access is
// universal for the current/adopted-history text (any linked member, gated
// only by `documents.visibility`) — there is no documents.view/read key by
// design, same shape as minutes. Write access — create a version, adopt a
// pending substantive version, link a citing minutes record after the fact —
// is gated by documents.manage (bound to notetaker + admin, companion
// migration 0082_governance_documents_permissions.sql). No documents.delete
// key exists anywhere in this design: every version is a PERMANENT,
// IMMUTABLE row. There is no edit path and no delete path for a version once
// inserted — the version chain itself IS the audit trail (this is what
// satisfies the "should have auditing" requirement; no separate audit table
// was added for this feature). Do not add a soft-delete column or an
// updatedAt column to documentVersions later — either would be a quiet lie
// about what an immutable row is (same reasoning minutes_motions already
// uses for its own child rows).
// ─────────────────────────────────────────────────────────────────────────────

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    slug: text("slug").notNull(), // routing handle, e.g. "constitution-bylaws"
    // DECISION-041 pattern: 'public' | 'members', validated in
    // src/lib/documents.ts, no DB CHECK. Ships 'members' for the by-laws
    // (treasurer, B-38) — the column exists so a future public document is a
    // one-row change, not a rewrite.
    visibility: text("visibility").notNull().default("members"),
    // Pointer to the operative version — NEVER a derived MAX(versionNumber)
    // or "latest adopted" query (DECISION-076 Ruling 1). This is what makes
    // "what does a member see right now" a single indexed FK lookup at every
    // instant, including while a substantive amendment sits pending.
    //
    // DELIBERATELY NO `.references()` HERE — DECISION-081. `documents` and
    // `documentVersions` have a circular table-creation dependency (this
    // column points into documentVersions, which itself has a NOT NULL FK
    // back to documents.id), and this project's build pipeline runs
    // `pnpm db:migrate` (raw SQL) and then `drizzle-kit push --force`
    // (CLAUDE.md, Common Commands) on every deploy. A constraint added by raw
    // SQL — e.g. a guarded `ALTER TABLE documents ADD CONSTRAINT ...` in the
    // migration — but never declared here in schema.ts is exactly the shape
    // of drift `push --force` treats as unmanaged and can silently drop on
    // the very next deploy. Enforcement is instead entirely app-side:
    // src/lib/documents-queries.ts is the ONLY code path that ever writes
    // this column, and it always does so inside the same transaction as the
    // version row it points to (insert-and-flip for an editorial save,
    // adopt-and-flip for a substantive one). DO NOT "fix" this by adding the
    // constraint back later — that reintroduces the exact drop risk this
    // column was deliberately built without it to avoid.
    currentVersionId: uuid("current_version_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ix_documents_slug").on(t.slug)],
);

export type Document = typeof documents.$inferSelect;
export type NewDocument = typeof documents.$inferInsert;

export const documentVersions = pgTable(
  "document_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    // DECISION-041 pattern: 'editorial' | 'substantive', validated in
    // src/lib/documents.ts, no DB CHECK. Editorial saves flip
    // documents.currentVersionId immediately, in the same transaction as the
    // insert. Substantive saves insert with adoptedByUserId/adoptedAt/
    // citingMinutesId all NULL and do NOT touch currentVersionId — the row
    // exists and is queryable by documents.manage holders, but is not "the
    // document" until a separate adopt action flips the pointer.
    changeType: text("change_type").notNull(),
    changeNote: text("change_note").notNull(),
    // Attribution only, same convention as minutes.authorUserId — nullable
    // so a hard user-delete degrades gracefully instead of orphaning the row.
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    // Adoption trio — all three stay NULL forever for an `editorial` row
    // (there is no vote for an editorial change) and are set together, in
    // one transaction alongside the currentVersionId flip, only by the
    // 'adopt' action on a pending `substantive` row.
    adoptedByUserId: uuid("adopted_by_user_id").references(() => users.id, { onDelete: "set null" }),
    adoptedAt: timestamp("adopted_at"),
    // Deliberately backfillable — minutes are not approved until the meeting
    // after the vote that adopted the amendment, so adoption and citation are
    // routinely two separate writes, sometimes weeks apart (Phase 1). A
    // citation is a stateless FK: it does not care about the referenced
    // minutes row's current status (e.g. later reopened) and reopening does
    // not retroactively invalidate it.
    citingMinutesId: uuid("citing_minutes_id").references(() => minutes.id, { onDelete: "set null" }),
    adoptionNote: text("adoption_note"),
    // NO `updatedAt` — deliberate, not an oversight. Every version row is
    // PERMANENT and IMMUTABLE from the moment it's inserted: there is no edit
    // path, no delete path, anywhere in this design. `adoptedByUserId`/
    // `adoptedAt`/`adoptionNote`/`citingMinutesId` are the only columns ever
    // written after insert (by the adopt / link-citing-minutes actions), and
    // those writes are adoption metadata being recorded once, not an edit of
    // the version's content (bodyMarkdown/changeType/changeNote never
    // change after insert). A mutable-timestamp column on a row that's
    // otherwise permanent would be a quiet lie about what the row is — same
    // reasoning minutes_motions already applies to its own child rows. The
    // version chain IS the audit trail; do not add a soft-delete column or
    // an updatedAt column here later.
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ix_document_versions_doc_version").on(t.documentId, t.versionNumber),
    index("ix_document_versions_document").on(t.documentId),
    index("ix_document_versions_change_type").on(t.changeType),
    index("ix_document_versions_citing_minutes").on(t.citingMinutesId),
  ],
);

export type DocumentVersion = typeof documentVersions.$inferSelect;
export type NewDocumentVersion = typeof documentVersions.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Welcome Packet — DB-backed, admin-authored raw HTML
// docs/work-log/2026-08-21-welcome-packet-live-page.md, DECISION-090.
//
// A documented, narrow, admin-only exception to DECISION-076 Ruling 3
// (governing documents' markdown-only, no-raw-HTML-passthrough policy) — the
// packet's custom CSS variables, fixed print pagination, and embedded images
// cannot be expressed as markdown. The entire safety argument rests on
// welcome_packet.manage staying bound to `admin` only; no sanitization
// library was added (the user's explicit choice). Do not widen the
// permission, and do not cite this table as precedent for raw HTML
// elsewhere, without revisiting DECISION-090 directly.
//
// Two sibling tables, NOT `documents`' parent-pointing-at-child shape —
// welcome packets have no parent identity; each Lions year is a peer row,
// not a version of one shared document.
// ─────────────────────────────────────────────────────────────────────────────

export const welcomePackets = pgTable(
  "welcome_packets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Administrative label only (e.g. "2027-28"), validated against
    // /^\d{4}-\d{2}$/ in src/lib/welcome-packets.ts (DECISION-041 pattern,
    // no DB CHECK). NOT parsed from rawHtml's <title> — that stays a
    // display string inside the content, extracted at read time.
    // NOT unique-constrained — same reasoning as minutes' no-
    // unique(kind, meetingDate): a redo or correction for one Lions year
    // must stay representable as a second row, not force an overwrite.
    lionsYear: text("lions_year").notNull(),
    // The ENTIRE admin-authored source — <title>/<style>/<div class="deck">
    // ...</div>, unmodified. One field, not split into title/style/deck
    // columns: the admin authors and edits this as one raw-HTML textarea,
    // and extractPacketParts() already parses this exact shape reliably at
    // read time. Storing three separate columns would just be a redundant,
    // driftable cache of what one parse of this field already gives for
    // free.
    rawHtml: text("raw_html").notNull(),
    // Attribution only, same convention as minutes.authorUserId /
    // documentVersions.authorUserId — nullable, ON DELETE SET NULL, never
    // displayed to members.
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid("updated_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    // NO pendingDeleteAt / soft-delete column — no delete verb is scoped in
    // this feature (Phase 1 Supplemental, Flows A-E). Add one later, against
    // minutes' or ledgerBudgets' precedent, if a real delete requirement
    // shows up. Do not build a column for a verb that doesn't exist yet.
  },
  (t) => [index("ix_welcome_packets_lions_year").on(t.lionsYear)],
);

export type WelcomePacket = typeof welcomePackets.$inferSelect;
export type NewWelcomePacket = typeof welcomePackets.$inferInsert;

// Singleton current-pointer — same convention as ledgerSettings / the
// ledger acknowledgment-letter-template table (plain uuid PK, "one row"
// enforced by application convention, not a hardcoded literal id). NOT
// documents.currentVersionId copied verbatim — that pointer lives ON the
// parent `documents` row because every documentVersions row belongs to one
// document identity; welcome packets have no equivalent parent, so the
// pointer needs its own tiny home. "Mark as current" is a single
// `UPDATE welcome_packet_current SET packet_id = $id, ...` — structurally
// race-free, since one column can only ever hold one value (unlike a
// boolean-per-row model, which needs "unset all others, set this one" as
// two logical operations).
export const welcomePacketCurrent = pgTable("welcome_packet_current", {
  id: uuid("id").primaryKey().defaultRandom(),
  packetId: uuid("packet_id").references(() => welcomePackets.id, { onDelete: "set null" }),
  setByUserId: uuid("set_by_user_id").references(() => users.id, { onDelete: "set null" }),
  setAt: timestamp("set_at"),
});

export type WelcomePacketCurrent = typeof welcomePacketCurrent.$inferSelect;

// ── Project / Activity Proposals ────────────────────────────────────────────
// docs/work-log/2026-08-09-project-proposal-form.md (Phase 3, DECISION-084).
// Replaces the paper "give it to any Board Member" workflow with a
// draft-and-submit member-portal form + a board review/decide surface.
//
// Two tables, not one: `proposals` (one row per proposal, mutable while
// unlocked) + append-only `proposalDecisions` (one row per status
// transition). A single mutable decision-column set on `proposals` would
// silently overwrite an earlier deferral's decidedAt/decidedByUserId the
// moment a later decision is recorded — Deferred is a routine, repeatable
// transition, not a one-shot terminal state. This generalizes the
// documentVersions adoption-trio shape (decidedByUserId/decidedAt/
// citingMinutesId) rather than inventing a new one.
//
// Every instant-in-time column here is `timestamp(..., { withTimezone: true })`
// — deliberately, not by habit. schema.ts's `minutes` table declares its
// timestamp columns WITHOUT { withTimezone: true } even though the live
// column (per 0079_meeting_minutes.sql, hand-written timestamptz) actually IS
// timestamptz — a real, confirmed drift, not reproduced here. `documentVersions`
// happens to be consistent with its own (non-tz) live columns, which is a
// coincidence of that table's history, not a convention to copy forward.
export const proposals = pgTable(
  "proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Nullable FK + name/email/phone snapshot — same shape as
    // minutes.notetakerMemberId/notetakerNameSnapshot, not a hard cascade.
    // A hard-deleted member's already-submitted proposal is a governance
    // record (the board may have decided on it, cited it in minutes) and
    // must survive the member row's deletion. While status = 'draft' the
    // snapshot columns stay null and every read uses the live member join;
    // the snapshot is written once, by the submit action, at the moment the
    // proposal becomes board-visible — never recomputed afterward.
    proposerMemberId: uuid("proposer_member_id").references(() => members.id, { onDelete: "set null" }),
    proposerUserId: uuid("proposer_user_id").references(() => users.id, { onDelete: "set null" }),
    proposerNameSnapshot: text("proposer_name_snapshot"),
    proposerEmailSnapshot: text("proposer_email_snapshot"),
    proposerPhoneSnapshot: text("proposer_phone_snapshot"),

    // DECISION-041 pattern, validated in src/lib/proposals.ts, no DB CHECK.
    // 'draft' | 'submitted' | 'under_review' | 'approved' | 'declined' | 'deferred'
    status: text("status").notNull().default("draft"),

    projectName: text("project_name"), // NOT NULL enforced at submit time only (draft rows may be blank)
    // 'fundraiser' | 'service_project' | 'both' — DECISION-041 pattern.
    type: text("type"),
    needDescription: text("need_description"), // 2-3 sentence what/why
    // "Not yet identified" is a valid literal submitted value, not a null —
    // Phase 1's treasurer ruling. Editable by the proposer while unlocked;
    // once locked (status >= under_review), only a PROPOSALS_REVIEW holder
    // may update it, via the optional `chairName` field on the decide action.
    chairName: text("chair_name"),

    // The money GATE — required tri-state answer, not a value/unknown pair.
    moneyNeeded: text("money_needed"), // 'yes' | 'no' | 'not_sure'

    // Conditional on moneyNeeded === 'yes'. Value + unknown pair — "not sure"
    // and "blank/invalid" are different facts and must not collapse into one
    // NULL.
    estimatedCostCents: integer("estimated_cost_cents"),
    estimatedCostUnknown: boolean("estimated_cost_unknown").notNull().default(false),

    // Conditional on type including fundraising ('fundraiser' | 'both'). Value + unknown pair.
    estimatedIncomeCents: integer("estimated_income_cents"),
    estimatedIncomeUnknown: boolean("estimated_income_unknown").notNull().default(false),

    // "When would this happen" — `date`, not `timestamp`: it names a calendar
    // day a volunteer picked, not a wall-clock instant. Typing this as
    // timestamp would resurrect the naive-timestamp-as-UTC bug class already
    // documented for eventRsvps.occurrenceDate. Value + unknown pair.
    proposedDate: date("proposed_date"),
    proposedDateUnknown: boolean("proposed_date_unknown").notNull().default(false),

    // "Roughly how many volunteers" — value + unknown pair.
    volunteersNeeded: integer("volunteers_needed"),
    volunteersNeededUnknown: boolean("volunteers_needed_unknown").notNull().default(false),

    clubResourcesNeeded: text("club_resources_needed"), // optional; absorbs paper form's tech/equipment item
    publicityPlan: text("publicity_plan"),               // optional; merged club+community per treasurer decision #2
    additionalNotes: text("additional_notes"),           // optional

    submittedAt: timestamp("submitted_at", { withTimezone: true }), // null while draft
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_proposals_proposer_member").on(t.proposerMemberId),
    index("ix_proposals_proposer_user").on(t.proposerUserId),
    index("ix_proposals_status").on(t.status),
  ],
);

export type Proposal = typeof proposals.$inferSelect;
export type NewProposal = typeof proposals.$inferInsert;

// Append-only — one row per status transition. The FIRST row for any
// submitted proposal is always status='submitted', written by the submit
// action itself in the same transaction as the proposals.status flip (a
// self-transition: decidedByUserId is the proposer's own user id, not a
// board decision) — this keeps one unified, complete timeline instead of
// special-casing the first transition.
export const proposalDecisions = pgTable(
  "proposal_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    proposalId: uuid("proposal_id").notNull().references(() => proposals.id, { onDelete: "cascade" }),
    // The status this row transitions the proposal TO. Same vocabulary as
    // proposals.status minus 'draft' — no decision row is ever written for
    // the draft state.
    status: text("status").notNull(),
    // Nullable + set-null, same attribution convention as every other
    // *_user_id column in this schema (minutes.authorUserId,
    // documentVersions.adoptedByUserId).
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
    // Post-Phase-3 ruling (2026-08-09): the calendar day of the board
    // meeting that actually decided this, DISTINCT from decidedAt (the
    // instant the decision was recorded in the app). They diverge in the
    // ordinary case — the board meets, and someone records the outcome days
    // later. `date`, not `timestamp`, same reasoning as minutes.meetingDate
    // (DECISION-001): a meeting belongs to a calendar day, not a wall-clock
    // instant. Nullable + backfillable for the same reason citingMinutesId
    // is — a decision may be recorded before the meeting date is confirmed.
    meetingDate: date("meeting_date"),
    // Backfillable — same pattern as documentVersions.citingMinutesId. Board
    // decisions happen at a meeting whose minutes aren't written until the
    // NEXT meeting; this column is null at decision time and filled in later.
    citingMinutesId: uuid("citing_minutes_id").references(() => minutes.id, { onDelete: "set null" }),
    note: text("note"), // optional free text, e.g. "tabled pending updated budget"
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_proposal_decisions_proposal").on(t.proposalId),
    index("ix_proposal_decisions_status").on(t.status),
  ],
);

export type ProposalDecision = typeof proposalDecisions.$inferSelect;
export type NewProposalDecision = typeof proposalDecisions.$inferInsert;

// ── Social Media Post Requests ──────────────────────────────────────────────
// docs/work-log/2026-09-03-social-media-requests.md (Phase 3). A member-portal
// form routes a request to post something to the club's social accounts to
// the board; the board reviews and decides in a new admin dashboard. This
// reuses the `proposals`/`proposalDecisions` two-table shape almost exactly
// (mutable request row while unlocked + append-only decision history — the
// same reasoning: a repeated `deferred` must never overwrite an earlier
// deferral's decidedAt/decidedByUserId), with three deliberate deviations:
//
// 1. `status` vocabulary uses `posted`, not `approved`, as the terminal
//    success state — "posted" is what a board member actually did, not an
//    approval of a future action; approving and posting are the same event
//    here, so there is no separate `approved` state.
// 2. No `meeting_date`/`citing_minutes_id` trio on decisions. A social post
//    request is an operational routing decision, not a formal club
//    commitment the board votes on and records in minutes (unlike
//    Proposals). If that changes later, the columns can be added the same
//    way Proposals' were.
// 3. A new `platforms` multi-value field (native `text[]`, no join table —
//    matches `ledgerDonors.emails`'s precedent: a small, closed, rarely-
//    changing vocabulary, not a relationship needing referential integrity).
export const socialRequests = pgTable(
  "social_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),

    // Nullable FK + name/email/phone snapshot — same shape as
    // proposals.proposerMemberId/proposerNameSnapshot etc. A hard-deleted
    // member's already-decided request is still a governance record and
    // must survive the member row's deletion. Snapshot columns stay null
    // while draft; written once, at submit, never recomputed afterward.
    requesterMemberId: uuid("requester_member_id").references(() => members.id, { onDelete: "set null" }),
    requesterUserId: uuid("requester_user_id").references(() => users.id, { onDelete: "set null" }),
    requesterNameSnapshot: text("requester_name_snapshot"),
    requesterEmailSnapshot: text("requester_email_snapshot"),
    requesterPhoneSnapshot: text("requester_phone_snapshot"),

    // DECISION-041 pattern, validated in src/lib/social-requests.ts, no DB
    // CHECK. 'draft' | 'submitted' | 'under_review' | 'posted' | 'declined' |
    // 'deferred'.
    status: text("status").notNull().default("draft"),

    // Multi-select platform vocabulary: 'facebook' | 'instagram' |
    // 'twitter_x' | 'linkedin' | 'other', validated in
    // src/lib/social-requests.ts. Draft rows may be empty; submit requires
    // at least one.
    platforms: text("platforms").array().notNull().default([]),

    postCopy: text("post_copy"), // the caption/post text; required at submit, blank allowed in draft

    // Chosen shape: data-URI-in-column, mirroring
    // src/app/api/members/profile-picture/route.ts — not the ReceiptStorage
    // adapter. The field is optional and a plain link is an equally valid
    // alternative, so a second storage adapter would be the wrong
    // complexity trade for what this feature needs today. Capped at ~300KB
    // (409,600 chars) at the application layer; unlike the profile-picture
    // route, the upload path also runs validateMagicBytes() against the
    // decoded bytes rather than trusting the data: prefix alone.
    imageDataUri: text("image_data_uri"),
    linkUrl: text("link_url"), // optional/supplemental to imageDataUri; validated as http(s):// at write time

    // "When would this ideally post" — `date`, not `timestamp`: it names a
    // calendar day, not a wall-clock instant (same reasoning as
    // proposals.proposedDate). Deliberately NO value+unknown pair, unlike
    // proposedDate: nothing downstream branches on "no preference" vs.
    // "haven't decided," so a blank value unambiguously means "no
    // preference" and a second boolean column would model a distinction
    // with no behavioral consequence.
    desiredPostDate: date("desired_post_date"),

    notes: text("notes"), // optional free-text context

    submittedAt: timestamp("submitted_at", { withTimezone: true }), // null while draft
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_social_requests_requester_member").on(t.requesterMemberId),
    index("ix_social_requests_requester_user").on(t.requesterUserId),
    index("ix_social_requests_status").on(t.status),
  ],
);

export type SocialRequest = typeof socialRequests.$inferSelect;
export type NewSocialRequest = typeof socialRequests.$inferInsert;

// Append-only — one row per status transition. The FIRST row for any
// submitted request is always status='submitted', written by the submit
// action itself in the same transaction as the socialRequests.status flip
// (a self-transition: decidedByUserId is the requester's own user id, not a
// board decision) — same unified-timeline pattern as proposalDecisions.
export const socialRequestDecisions = pgTable(
  "social_request_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    socialRequestId: uuid("social_request_id")
      .notNull()
      .references(() => socialRequests.id, { onDelete: "cascade" }),
    // The status this row transitions the request TO. Same vocabulary as
    // socialRequests.status minus 'draft' — no decision row is ever written
    // for the draft state.
    status: text("status").notNull(),
    // Nullable + set-null, same attribution convention as every other
    // *_user_id column in this schema (proposalDecisions.decidedByUserId).
    decidedByUserId: uuid("decided_by_user_id").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
    // Optional free text — also carries "posted where/when" detail on a
    // `posted` transition (no separate column; free text either way). No
    // meeting_date/citing_minutes_id trio here — see table doc comment
    // above for why this deliberately diverges from proposalDecisions.
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_social_request_decisions_request").on(t.socialRequestId),
    index("ix_social_request_decisions_status").on(t.status),
  ],
);

export type SocialRequestDecision = typeof socialRequestDecisions.$inferSelect;
export type NewSocialRequestDecision = typeof socialRequestDecisions.$inferInsert;

// ─────────────────────────────────────────────────────────────────────────────
// Club Files — general-purpose admin-authored file library (PDFs in v1)
// docs/work-log/2026-09-04-club-documents.md (Phase 3), DECISION-094/095
//
// club_files: metadata row. club_file_blobs: single-row-per-file bytea,
// mirrors ledger_receipt_files exactly (DECISION-094 — a sibling storage
// table, not a reuse of the Ledger's receipt storage). club_file_events:
// many-to-many junction to events, mirrors group_memberships' shape.
// club_file_upload_sessions / club_file_upload_chunks: the chunked-upload
// transport (DECISION-095) — a session assembles N raw-byte chunks
// server-side before any durable club_files/club_file_blobs row is written.
// The composite PK on club_file_upload_chunks makes a chunk re-PUT
// idempotent by construction (ON CONFLICT (session_id, chunk_index)).
// ─────────────────────────────────────────────────────────────────────────────

export const clubFiles = pgTable("club_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  visibility: text("visibility").notNull(), // 'public' | 'members-only' — no CHECK (DECISION-041)
  filename: text("filename").notNull(), // original name, sanitized, for Content-Disposition
  contentType: text("content_type").notNull().default("application/pdf"),
  byteSize: integer("byte_size").notNull(),
  storageKey: text("storage_key").notNull(), // -> club_file_blobs.key, e.g. club-files/<uuid>/<name>
  uploadedByUserId: uuid("uploaded_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClubFile = typeof clubFiles.$inferSelect;
export type NewClubFile = typeof clubFiles.$inferInsert;

// Single-row-per-file bytea — mirrors ledgerReceiptFiles exactly. Chunking
// (below) is purely an upload-transport concern; once finalize assembles
// and validates the bytes, they live here as one row, same as the Ledger's
// receipt storage.
export const clubFileBlobs = pgTable("club_file_blobs", {
  key: text("key").primaryKey(), // club-files/<uuid>/<sanitized-filename>
  contentType: text("content_type").notNull(),
  bytes: bytea("bytes").notNull(),
  byteSize: integer("byte_size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClubFileBlob = typeof clubFileBlobs.$inferSelect;
export type NewClubFileBlob = typeof clubFileBlobs.$inferInsert;

// Junction table, mirrors groupMemberships' shape. Cascades both directions:
// delete the file -> attachments vanish; delete the event -> attachment
// vanishes but the file (and any other event's attachment of it) survives.
export const clubFileEvents = pgTable(
  "club_file_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubFileId: uuid("club_file_id").notNull().references(() => clubFiles.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ux_club_file_events_file_event").on(t.clubFileId, t.eventId),
    index("ix_club_file_events_event").on(t.eventId),
  ],
);

export type ClubFileEvent = typeof clubFileEvents.$inferSelect;
export type NewClubFileEvent = typeof clubFileEvents.$inferInsert;

// One row per in-progress chunked upload. replaceFileId is set only when
// this session is replacing an existing file's bytes (replace-in-place,
// per Phase 1's ruling) — null for a brand-new upload. No cron cleanup:
// the next init call sweeps any session older than 24h that never reached
// status = 'complete' (cascades to its chunk rows via FK).
export const clubFileUploadSessions = pgTable("club_file_upload_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  filename: text("filename").notNull(),
  declaredSize: integer("declared_size").notNull(),
  chunkSize: integer("chunk_size").notNull(),
  totalChunks: integer("total_chunks").notNull(),
  replaceFileId: uuid("replace_file_id").references(() => clubFiles.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("uploading"), // 'uploading' | 'complete' | 'failed' — no CHECK (DECISION-041)
  createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ClubFileUploadSession = typeof clubFileUploadSessions.$inferSelect;
export type NewClubFileUploadSession = typeof clubFileUploadSessions.$inferInsert;

// Composite PK (session_id, chunk_index) gives idempotent chunk upsert for
// free — a re-PUT of the same chunk is always safe (ON CONFLICT DO UPDATE),
// no separate unique constraint needed.
export const clubFileUploadChunks = pgTable(
  "club_file_upload_chunks",
  {
    sessionId: uuid("session_id").notNull().references(() => clubFileUploadSessions.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    bytes: bytea("bytes").notNull(),
    byteSize: integer("byte_size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.chunkIndex] }),
  ],
);

export type ClubFileUploadChunk = typeof clubFileUploadChunks.$inferSelect;
export type NewClubFileUploadChunk = typeof clubFileUploadChunks.$inferInsert;

// ---------------------------------------------------------------------------
// Santa's Workshop sessions, Zeffy ingestion, worker screens, photos
// (B-167, increment 2; DECISION-121 to 125; migration 0113).
//
// Prefix `sw_` keeps derived FK names under Postgres' 63-character limit
// (session-schema.test.ts iterates every name). No pgEnum and no CHECK: status
// columns are text + a TypeScript tuple in the carrier module, per the project
// convention; integrity that matters is partial unique indexes. Dates are `date`
// columns read as YYYY-MM-DD strings and compared as Eastern wall-clock strings
// (DECISION-005), never through UTC. No bytes live in these tables: photo bytes
// are in the PhotoStore (Drive), `sw_photos` holds opaque keys only.
// ---------------------------------------------------------------------------

// One event run (practice or real). `kind` is immutable (no update path).
export const swSessions = pgTable(
  "sw_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull(), // [a-z0-9-]{3,40}, immutable
    name: text("name").notNull(),
    kind: text("kind").notNull(), // 'practice' | 'real', immutable
    status: text("status").notNull().default("draft"), // 'draft' | 'active' | 'closed' | 'purged'
    dropoffDate: date("dropoff_date").notNull(),
    photoDate: date("photo_date").notNull(),
    pickupDate: date("pickup_date").notNull(),
    // [{ id, label, start: 'HH:MM', end: 'HH:MM' }], Eastern wall-clock
    windows: jsonb("windows")
      .$type<{ id: string; label: string; start: string; end: string }[]>()
      .notNull()
      .default([]),
    crewClosesOn: date("crew_closes_on").notNull(), // inclusive Eastern date
    zeffyCampaignId: text("zeffy_campaign_id"),
    zeffyCampaignTitle: text("zeffy_campaign_title"),
    zeffyTicketRateIds: text("zeffy_ticket_rate_ids").array().notNull().default([]),
    questionMap: jsonb("question_map").$type<Record<string, string[]>>().notNull().default({}),
    crewCodeEnc: text("crew_code_enc"), // AES-256-GCM v1.<nonce>.<ct>.<tag>
    crewCodeVersion: integer("crew_code_version").notNull().default(1),
    crewPaused: boolean("crew_paused").notNull().default(false),
    collageToken: text("collage_token").notNull(), // 128-bit base64url
    collagePublishedAt: timestamp("collage_published_at", { withTimezone: true }),
    storageFolderKey: text("storage_folder_key"),
    storageQuotaBytes: bigint("storage_quota_bytes", { mode: "number" }).notNull(),
    frameArtKey: text("frame_art_key").notNull().default("plain"),
    frameFilePrefix: text("frame_file_prefix").notNull().default(""),
    framePartSize: integer("frame_part_size").notNull().default(100),
    purgePersonalOn: date("purge_personal_on").notNull(),
    purgePublicOn: date("purge_public_on").notNull(),
    personalPurgedAt: timestamp("personal_purged_at", { withTimezone: true }),
    publicPurgedAt: timestamp("public_purged_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ux_sw_sessions_slug").on(t.slug),
    uniqueIndex("ux_sw_sessions_collage_token").on(t.collageToken),
    // One Zeffy campaign, one session.
    uniqueIndex("ux_sw_sessions_zeffy_campaign")
      .on(t.zeffyCampaignId)
      .where(sql`${t.zeffyCampaignId} IS NOT NULL`),
  ],
);

// One Zeffy payment (or a manual add). Buyer contact data: crew never sees it.
export const swOrders = pgTable(
  "sw_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => swSessions.id, { onDelete: "cascade" }),
    zeffyPaymentId: text("zeffy_payment_id"), // null for manual
    source: text("source").notNull(), // 'webhook' | 'sync' | 'manual'
    paymentStatus: text("payment_status"),
    buyerFirstName: text("buyer_first_name"),
    buyerLastName: text("buyer_last_name"),
    buyerEmail: text("buyer_email"),
    buyerPhone: text("buyer_phone"),
    amountCents: integer("amount_cents"),
    refundStatus: text("refund_status").notNull().default("none"), // 'none' | 'partial' | 'full'
    refundedCents: integer("refunded_cents").notNull().default(0),
    paymentDeleted: boolean("payment_deleted").notNull().default(false),
    refundResolutionCents: integer("refund_resolution_cents"),
    refundResolvedAt: timestamp("refund_resolved_at", { withTimezone: true }),
    refundResolvedByUserId: uuid("refund_resolved_by_user_id").references(() => users.id, { onDelete: "set null" }),
    windowId: text("window_id"),
    windowLabelRaw: text("window_label_raw"),
    buyerAnswers: jsonb("buyer_answers").$type<unknown[]>().notNull().default([]),
    acknowledged: boolean("acknowledged"),
    snapshotAt: timestamp("snapshot_at", { withTimezone: true }),
    manualReason: text("manual_reason"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ux_sw_orders_payment")
      .on(t.zeffyPaymentId)
      .where(sql`${t.zeffyPaymentId} IS NOT NULL`),
    index("ix_sw_orders_session").on(t.sessionId),
  ],
);

// One stuffy. State vocabulary lives in the carrier module:
// 'registered' | 'tagged' | 'checked_in' | 'portrait_taken' | 'picked_up'.
export const swStuffies = pgTable(
  "sw_stuffies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => swSessions.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => swOrders.id, { onDelete: "cascade" }),
    zeffyItemKey: text("zeffy_item_key"),
    name: text("name"),
    description: text("description"),
    childFirstName: text("child_first_name"),
    snack: text("snack"),
    noteToSanta: text("note_to_santa"),
    careNote: text("care_note"),
    photoConsent: boolean("photo_consent").notNull().default(false),
    rawAnswers: jsonb("raw_answers").$type<unknown[]>().notNull().default([]),
    attentionCodes: text("attention_codes").array().notNull().default([]),
    needsAttention: boolean("needs_attention").notNull().default(false),
    attentionDismissedAt: timestamp("attention_dismissed_at", { withTimezone: true }),
    state: text("state").notNull().default("registered"),
    taggedAt: timestamp("tagged_at", { withTimezone: true }),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    portraitAt: timestamp("portrait_at", { withTimezone: true }),
    pickedUpAt: timestamp("picked_up_at", { withTimezone: true }),
    tagCode: text("tag_code"), // opaque sticker text, trimmed, <= 200 chars
    familyToken: text("family_token").notNull(), // 128-bit base64url
    frameNumber: integer("frame_number"),
    frameExportedPhotoId: uuid("frame_exported_photo_id"),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    withdrawnByUserId: uuid("withdrawn_by_user_id").references(() => users.id, { onDelete: "set null" }),
    withdrawnReason: text("withdrawn_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ux_sw_stuffies_item")
      .on(t.sessionId, t.zeffyItemKey)
      .where(sql`${t.zeffyItemKey} IS NOT NULL`),
    uniqueIndex("ux_sw_stuffies_tag")
      .on(t.sessionId, t.tagCode)
      .where(sql`${t.tagCode} IS NOT NULL`),
    uniqueIndex("ux_sw_stuffies_family_token").on(t.familyToken),
    uniqueIndex("ux_sw_stuffies_frame")
      .on(t.sessionId, t.frameNumber)
      .where(sql`${t.frameNumber} IS NOT NULL`),
    index("ix_sw_stuffies_session_state").on(t.sessionId, t.state),
    index("ix_sw_stuffies_order").on(t.orderId),
  ],
);

// Append-only history of every stuffy write (precedent: proposalDecisions).
export const swStuffyEvents = pgTable(
  "sw_stuffy_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => swSessions.id, { onDelete: "cascade" }),
    stuffyId: uuid("stuffy_id")
      .notNull()
      .references(() => swStuffies.id, { onDelete: "cascade" }),
    // 'transition' | 'revert' | 'tag_bound' | 'tag_replaced' | 'tag_moved_in' | 'tag_moved_out'
    // | 'pickup_check' | 'refund_continue' | 'withdraw' | 'manual_add'
    kind: text("kind").notNull(),
    fromState: text("from_state"),
    toState: text("to_state"),
    tagCode: text("tag_code"),
    prevTagCode: text("prev_tag_code"),
    actorKind: text("actor_kind").notNull(), // 'crew' | 'admin'
    deviceId: text("device_id"), // 22-char random, or 'admin'
    codeVersion: integer("code_version"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    idempotencyKey: uuid("idempotency_key"),
    clientTakenAt: timestamp("client_taken_at", { withTimezone: true }),
    note: text("note"), // capped 500; nulled at the personal purge
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ix_sw_stuffy_events_stuffy").on(t.stuffyId, t.createdAt),
    uniqueIndex("ux_sw_stuffy_events_idem")
      .on(t.sessionId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    index("ix_sw_stuffy_events_prev_tag")
      .on(t.sessionId, t.prevTagCode)
      .where(sql`${t.prevTagCode} IS NOT NULL`),
    index("ix_sw_stuffy_events_device").on(t.sessionId, t.createdAt),
  ],
);

// Photo metadata only. NO bytes, no bytea: bytes live in the PhotoStore (Drive),
// reachable only through photo-access.ts. `id` is the client-generated idempotency key.
// Group-photo scenes: an admin-authored storyline (title + caption + order) per session.
// Session-scoped configuration like windows and frame art. Plain club copy, not personal data.
// Text policy is enforced by scene-input.ts, not by CHECK constraints (push --force drops them).
export const swScenes = pgTable(
  "sw_scenes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => swSessions.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    caption: text("caption"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ix_sw_scenes_session_position").on(t.sessionId, t.position)],
);

export const swPhotos = pgTable(
  "sw_photos",
  {
    id: uuid("id").primaryKey(), // no default: the client's photo id
    sessionId: uuid("session_id")
      .notNull()
      .references(() => swSessions.id, { onDelete: "cascade" }),
    stuffyId: uuid("stuffy_id").references(() => swStuffies.id, { onDelete: "cascade" }), // null for group photos
    kind: text("kind").notNull(), // 'check_in' | 'portrait' | 'group'
    storageKind: text("storage_kind").notNull().default("drive"),
    storageKey: text("storage_key"),
    thumbStorageKey: text("thumb_storage_key"),
    contentType: text("content_type"),
    byteSize: integer("byte_size"),
    thumbByteSize: integer("thumb_byte_size"),
    width: integer("width"),
    height: integer("height"),
    sha256: text("sha256"),
    takenAt: timestamp("taken_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deviceId: text("device_id"),
    recordedByUserId: uuid("recorded_by_user_id").references(() => users.id, { onDelete: "set null" }),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    supersededByPhotoId: uuid("superseded_by_photo_id"),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenByUserId: uuid("hidden_by_user_id").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }), // group photos: set by the publish batch
    purgedAt: timestamp("purged_at", { withTimezone: true }),
    // Group photos only: the storyline scene. A deleted scene sends its photos back to "no scene".
    sceneId: uuid("scene_id").references(() => swScenes.id, { onDelete: "set null" }),
  },
  (t) => [
    // One current portrait and one current check-in photo per stuffy, enforced by the database.
    uniqueIndex("ux_sw_photos_current")
      .on(t.stuffyId, t.kind)
      .where(sql`${t.kind} IN ('check_in', 'portrait') AND ${t.supersededAt} IS NULL`),
    index("ix_sw_photos_session_kind").on(t.sessionId, t.kind),
    index("ix_sw_photos_device").on(t.sessionId, t.deviceId, t.createdAt),
    index("ix_sw_photos_stuffy").on(t.stuffyId),
  ],
);

// Inbound Zeffy webhook log (generic, organization-wide; deliberately no sw_ prefix).
// Unmapped campaigns store ids and times only (payload null).
export const zeffyEvents = pgTable(
  "zeffy_events",
  {
    id: text("id").primaryKey(), // the Zeffy event id
    type: text("type"),
    version: text("version"),
    paymentId: text("payment_id"),
    campaignId: text("campaign_id"),
    sessionId: uuid("session_id").references(() => swSessions.id, { onDelete: "set null" }),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    // 'received' | 'processed' | 'ignored_unmapped' | 'ignored_type' | 'invalid' | 'unsupported_version' | 'failed'
    outcome: text("outcome").notNull().default("received"),
    errorCode: text("error_code"), // a code, never payload text
    attempts: integer("attempts").notNull().default(1),
    payload: jsonb("payload").$type<Record<string, unknown>>(), // whitelisted PaymentSnapshot, mapped campaigns only
  },
  (t) => [
    index("ix_zeffy_events_campaign_received").on(t.campaignId, t.receivedAt.desc()),
    index("ix_zeffy_events_payment").on(t.paymentId),
    index("ix_zeffy_events_received").on(t.receivedAt),
  ],
);

// Admin-action audit for a session: counts and ids only, never names or contact data.
export const swSessionLog = pgTable(
  "sw_session_log",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => swSessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ix_sw_session_log_session").on(t.sessionId, t.createdAt.desc())],
);

// DB-backed throttle for crew code entry. Failures only; never a raw IP in scope_key.
export const swCrewAttempts = pgTable(
  "sw_crew_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    scopeKey: text("scope_key").notNull(), // 'ip:<16 hex of HMAC>' or 'sess:<uuid>'
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ix_sw_crew_attempts_scope").on(t.scopeKey, t.createdAt)],
);

export type SwSession = typeof swSessions.$inferSelect;
export type NewSwSession = typeof swSessions.$inferInsert;
export type SwOrder = typeof swOrders.$inferSelect;
export type SwStuffy = typeof swStuffies.$inferSelect;
export type SwStuffyEvent = typeof swStuffyEvents.$inferSelect;
export type SwPhoto = typeof swPhotos.$inferSelect;
export type ZeffyEvent = typeof zeffyEvents.$inferSelect;
