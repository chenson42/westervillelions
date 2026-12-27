/**
 * Fixtures for e2e/reconciliation-month.spec.ts (month-long reconciliation,
 * DECISION-135) and e2e/reconciliation-suggestions.spec.ts (DECISION-136).
 *
 * Direct DB inserts on the dev DB (`DATABASE_URL`, never prod). Everything hangs
 * off throwaway Club bank accounts named "E2E QA Recon ...", two example.invalid
 * users and one temporary role, so `cleanupReconFixtures()` removes exactly what
 * this suite made and nothing else. It is safe to call before and after: it
 * finds leftovers of a crashed run by those names.
 *
 * Fixture entries are dated 2001 and MUST be removed: an unreconciled 2001 entry
 * would hold every monthly financial statement.
 *
 * Every bank row and CSV here is invented. Never a real download.
 */
import type { APIRequestContext, Browser, BrowserContext } from "@playwright/test";
import bcrypt from "bcryptjs";
import { and, eq, inArray, isNotNull, like, or, sql } from "drizzle-orm";
import { db } from "../../src/lib/db";
import {
  features,
  ledgerAuditLog,
  ledgerBankAccounts,
  ledgerBankLines,
  ledgerEntities,
  ledgerFunds,
  ledgerReconciliationMatches,
  ledgerReconciliationSessions,
  ledgerTransactions,
  roleFeatures,
  roles,
  userRoles,
  users,
} from "../../src/lib/db/schema";

export const ACCOUNT_PREFIX = "E2E QA Recon";
export const PARTY = "E2E RECON";
export const SESSIONS_API = "/api/admin/ledger/reconciliation/sessions";

const RECORDER_ROLE = "QA E2E Recon Recorder";
const PASSWORD = "E2eReconMonth!2026";
export const USERS = {
  viewOnly: { email: "qa-recon-viewonly@example.invalid", name: "QA Recon ViewOnly" },
  recordOnly: { email: "qa-recon-recorder@example.invalid", name: "QA Recon Recorder" },
} as const;

export interface ReconIds {
  clubEntityId: string;
  fundId: string;
  adminUserId: string;
}

export async function loadReconIds(): Promise<ReconIds> {
  const [club] = await db.select().from(ledgerEntities).where(eq(ledgerEntities.slug, "club"));
  const [fund] = await db
    .select()
    .from(ledgerFunds)
    .where(and(eq(ledgerFunds.entityId, club.id), eq(ledgerFunds.slug, "administrative")));
  const [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, process.env.E2E_ADMIN_EMAIL ?? ""));
  if (!club || !fund || !admin) throw new Error("e2e fixture lookup failed (club, fund or admin user)");
  return { clubEntityId: club.id, fundId: fund.id, adminUserId: admin.id };
}

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

export async function cleanupReconFixtures(): Promise<void> {
  const accounts = await db
    .select({ id: ledgerBankAccounts.id })
    .from(ledgerBankAccounts)
    .where(like(ledgerBankAccounts.name, `${ACCOUNT_PREFIX}%`));
  const accountIds = accounts.map((a) => a.id);

  if (accountIds.length > 0) {
    const sessions = await db
      .select({ id: ledgerReconciliationSessions.id })
      .from(ledgerReconciliationSessions)
      .where(inArray(ledgerReconciliationSessions.bankAccountId, accountIds));
    // Audit notes first: they name the session or the account only inside `before`.
    const needles = [...accountIds, ...sessions.map((s) => s.id)];
    await db.delete(ledgerAuditLog).where(
      and(
        inArray(ledgerAuditLog.action, [
          "reconciliation_line_removed",
          "reconciliation_balances_changed",
          "reconciliation_session_discarded",
        ]),
        or(...needles.map((id) => like(ledgerAuditLog.before, `%${id}%`))),
      ),
    );
    await db
      .delete(ledgerReconciliationSessions)
      .where(inArray(ledgerReconciliationSessions.bankAccountId, accountIds));
    // Sweep copies first: their pointer to the leg is ON DELETE RESTRICT.
    await db
      .delete(ledgerTransactions)
      .where(
        and(
          inArray(ledgerTransactions.bankAccountId, accountIds),
          isNotNull(ledgerTransactions.sweepLegTxnId),
        ),
      );
    await db.delete(ledgerTransactions).where(inArray(ledgerTransactions.bankAccountId, accountIds));
    await db.delete(ledgerBankAccounts).where(inArray(ledgerBankAccounts.id, accountIds));
  }
  await db.delete(ledgerTransactions).where(like(ledgerTransactions.party, `${PARTY}%`));

  const fixtureUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(inArray(users.email, Object.values(USERS).map((u) => u.email)));
  if (fixtureUsers.length > 0) {
    const ids = fixtureUsers.map((u) => u.id);
    await db.delete(userRoles).where(inArray(userRoles.userId, ids));
    await db.delete(users).where(inArray(users.id, ids));
  }
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, RECORDER_ROLE));
  if (role) {
    await db.delete(userRoles).where(eq(userRoles.roleId, role.id));
    await db.delete(roleFeatures).where(eq(roleFeatures.roleId, role.id));
    await db.delete(roles).where(eq(roles.id, role.id));
  }
}

// ---------------------------------------------------------------------------
// Fixture rows
// ---------------------------------------------------------------------------

export async function createAccount(
  ids: ReconIds,
  suffix: string,
  last4 = "0000",
): Promise<{ id: string; name: string }> {
  const name = `${ACCOUNT_PREFIX} ${suffix}`;
  const [row] = await db
    .insert(ledgerBankAccounts)
    .values({ entityId: ids.clubEntityId, name, accountType: "checking", last4 })
    .returning({ id: ledgerBankAccounts.id });
  return { id: row.id, name };
}

/** A posted ledger entry on a fixture account. `cents` is signed (negative = expense). */
export async function seedEntry(
  ids: ReconIds,
  accountId: string,
  date: string,
  cents: number,
  label: string,
  extra: { checkNumber?: string; categoryId?: string; sweepLegTxnId?: string } = {},
): Promise<string> {
  const [row] = await db
    .insert(ledgerTransactions)
    .values({
      entityId: ids.clubEntityId,
      fundId: ids.fundId,
      bankAccountId: accountId,
      txnDate: date,
      flow: cents < 0 ? "expense" : "income",
      amountCents: Math.abs(cents),
      party: `${PARTY} ${label}`,
      status: "posted",
      recordedByUserId: ids.adminUserId,
      ...extra,
    })
    .returning({ id: ledgerTransactions.id });
  return row.id;
}

export interface SeedSession {
  accountId: string;
  start: string;
  end: string;
  opening?: number | null;
  closing?: number | null;
  uploadedAt?: Date | null;
  status?: "open" | "closed";
}

export async function seedSession(s: SeedSession): Promise<string> {
  const [row] = await db
    .insert(ledgerReconciliationSessions)
    .values({
      bankAccountId: s.accountId,
      statementPeriodStart: s.start,
      statementPeriodEnd: s.end,
      openingBalanceCents: s.opening ?? null,
      closingBalanceCents: s.closing ?? null,
      uploadedAt: s.uploadedAt ?? null,
      status: s.status ?? "open",
      closedAt: s.status === "closed" ? new Date() : null,
    })
    .returning({ id: ledgerReconciliationSessions.id });
  return row.id;
}

/** A stored bank row, matched to `entryIds` when given. */
export async function seedLine(args: {
  sessionId: string;
  accountId: string;
  date: string;
  cents: number;
  description: string;
  balanceCents?: number | null;
  inPeriod?: boolean;
  entryIds?: string[];
  adminUserId: string;
  check?: string;
  rawType?: string;
}): Promise<string> {
  const [line] = await db
    .insert(ledgerBankLines)
    .values({
      sessionId: args.sessionId,
      bankAccountId: args.accountId,
      postingDate: args.date,
      description: args.description,
      amountCents: args.cents,
      balanceCents: args.balanceCents ?? null,
      checkOrSlipNumber: args.check ?? null,
      rawType: args.rawType ?? null,
      inStatementPeriod: args.inPeriod ?? true,
      dedupeKey: `${args.date}|${args.description.toLowerCase()}|${args.cents}||0`,
    })
    .returning({ id: ledgerBankLines.id });
  for (const transactionId of args.entryIds ?? []) {
    await db.insert(ledgerReconciliationMatches).values({
      sessionId: args.sessionId,
      bankLineId: line.id,
      transactionId,
      createdByUserId: args.adminUserId,
    });
  }
  return line.id;
}

export async function markEntriesReconciled(entryIds: string[], sessionId: string): Promise<void> {
  await db
    .update(ledgerTransactions)
    .set({ reconciled: true, reconciledAt: new Date(), reconciledSessionId: sessionId })
    .where(inArray(ledgerTransactions.id, entryIds));
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function sessionRow(id: string) {
  const [row] = await db
    .select()
    .from(ledgerReconciliationSessions)
    .where(eq(ledgerReconciliationSessions.id, id));
  return row;
}

export async function sessionByPeriod(accountId: string, start: string) {
  const [row] = await db
    .select()
    .from(ledgerReconciliationSessions)
    .where(
      and(
        eq(ledgerReconciliationSessions.bankAccountId, accountId),
        eq(ledgerReconciliationSessions.statementPeriodStart, start),
      ),
    );
  return row;
}

/** Bank rows with the ids of the entries each is matched to, in a stable order. */
export async function linesOf(sessionId: string) {
  const lines = await db
    .select()
    .from(ledgerBankLines)
    .where(eq(ledgerBankLines.sessionId, sessionId));
  const matches = await db
    .select()
    .from(ledgerReconciliationMatches)
    .where(eq(ledgerReconciliationMatches.sessionId, sessionId));
  return lines
    .map((l) => ({
      ...l,
      entryIds: matches.filter((m) => m.bankLineId === l.id).map((m) => m.transactionId).sort(),
      matchIds: matches.filter((m) => m.bankLineId === l.id).map((m) => m.id).sort(),
    }))
    .sort((a, b) => a.postingDate.localeCompare(b.postingDate) || a.description.localeCompare(b.description));
}

export async function entriesOfAccount(accountId: string) {
  return db
    .select()
    .from(ledgerTransactions)
    .where(eq(ledgerTransactions.bankAccountId, accountId));
}

export async function auditFor(sessionId: string, action: string) {
  return db
    .select()
    .from(ledgerAuditLog)
    .where(and(eq(ledgerAuditLog.action, action), like(ledgerAuditLog.before, `%${sessionId}%`)));
}

export async function auditCount(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(ledgerAuditLog);
  return r.n;
}

// ---------------------------------------------------------------------------
// Users for the permission table
// ---------------------------------------------------------------------------

/**
 * view-only = the built-in board_member role (ledger.view, no ledger.record);
 * record-only = a temporary role with ledger.view + ledger.record and no
 * ledger.manage (no built-in role is shaped that way).
 */
export async function seedPermissionUsers(): Promise<void> {
  const hash = await bcrypt.hash(PASSWORD, 10);
  const [role] = await db
    .insert(roles)
    .values({ name: RECORDER_ROLE, description: "e2e only" })
    .returning({ id: roles.id });
  const wanted = await db
    .select({ id: features.id })
    .from(features)
    .where(inArray(features.name, ["admin.dashboard", "ledger.view", "ledger.record"]));
  if (wanted.length !== 3) throw new Error("e2e fixture lookup failed: ledger features");
  await db.insert(roleFeatures).values(wanted.map((f) => ({ roleId: role.id, featureId: f.id })));
  const [board] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, "board_member"));

  for (const [key, roleId] of [
    ["viewOnly", board.id],
    ["recordOnly", role.id],
  ] as const) {
    const [user] = await db
      .insert(users)
      .values({ ...USERS[key], password: hash, role: "member", isActive: true })
      .returning({ id: users.id });
    await db.insert(userRoles).values({ userId: user.id, roleId });
  }
}

export async function signedInContext(
  browser: Browser,
  who: keyof typeof USERS,
): Promise<BrowserContext> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/signin");
  await page.fill('input[type="email"]', USERS[who].email);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/signin"), { timeout: 30_000 });
  await page.close();
  return context;
}

// ---------------------------------------------------------------------------
// Invented Chase-shaped CSVs
// ---------------------------------------------------------------------------

export interface CsvRow {
  /** "YYYY-MM-DD" */
  date: string;
  description: string;
  cents: number;
  /** null = pending (blank Balance) */
  balanceCents: number | null;
  check?: string;
}

const HEADER = "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #";
const money = (cents: number) => (cents / 100).toFixed(2);

/** `rows` newest first, as Chase writes them. */
export function chaseCsv(rows: CsvRow[]): string {
  const body = rows.map((r) => {
    const [y, m, d] = r.date.split("-");
    return [
      r.cents < 0 ? "DEBIT" : "CREDIT",
      `${m}/${d}/${y}`,
      `"${r.description}"`,
      money(r.cents),
      "MISC",
      r.balanceCents === null ? "" : money(r.balanceCents),
      r.check ?? "",
    ].join(",");
  });
  return [HEADER, ...body].join("\n") + "\n";
}

export function csvFile(rows: CsvRow[], name = "Chase0000_Activity_20010315.CSV") {
  return { name, mimeType: "text/csv", buffer: Buffer.from(chaseCsv(rows)) };
}

export function uploadOver(
  request: APIRequestContext,
  sessionId: string,
  rows: CsvRow[],
  opts: { name?: string; confirm?: boolean } = {},
) {
  return request.post(`${SESSIONS_API}/${sessionId}/upload`, {
    multipart: {
      file: csvFile(rows, opts.name),
      ...(opts.confirm ? { confirmAccount: "true" } : {}),
    },
  });
}
