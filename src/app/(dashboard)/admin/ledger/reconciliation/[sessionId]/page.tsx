import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import {
  getReconciliationSessionById,
  getBankLinesForSession,
  getCandidateTransactionsForMatching,
  getTieOutAssembly,
  getMatchedTransactionsForSession,
  getOutOfPeriodStatuses,
  getReconciliationSessions,
  getUnmatchedRowsForAccount,
  getPrefillHistory,
} from "@/lib/reconciliation-queries";
import { suggestMatches } from "@/lib/reconciliation-suggest";
import { planPrefills, prefillSince } from "@/lib/reconciliation-prefill";
import {
  checkBankBalance,
  computeTieOut,
  loadedThroughDate,
  openingSuggestion,
} from "@/lib/reconciliation";
import { closeBlockers, linesWithEntriesMismatch } from "@/lib/reconciliation-close";
import { summarizeOutstanding } from "@/lib/reconciliation-outstanding";
import ReconciliationOutstandingPanel from "@/components/admin/ledger/reconciliation-outstanding-panel";
import { formatCalendarDate } from "@/lib/format-date";
import { getFunds, getCategories, getBankAccounts } from "@/lib/ledger-queries";
import ReconciliationBankStatus, {
  monthYearLabel,
} from "@/components/admin/ledger/reconciliation-bank-status";
import ReconciliationBalancesForm from "@/components/admin/ledger/reconciliation-balances-form";
import ReconciliationCsvUpload from "@/components/admin/ledger/reconciliation-csv-upload";
import ReconciliationTieOutSummary from "@/components/admin/ledger/reconciliation-tie-out-summary";
import ReconciliationMatchingGrid from "@/components/admin/ledger/reconciliation-matching-grid";
import ReconciliationReopenButton from "@/components/admin/ledger/reconciliation-reopen-button";
import ReconciliationDiscardButton from "@/components/admin/ledger/reconciliation-discard-button";

export const dynamic = "force-dynamic";

/** "Jul 1 – Jul 31, 2025" — date-only "YYYY-MM-DD" strings split by hand
 *  (never `new Date(dateOnlyString)`) per this project's known
 *  naive-timestamp-as-local-time bug class. */
function formatPeriodLabel(start: string, end: string): string {
  const fmt = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return new Date(y, m - 1, day).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
  return `${fmt(start)} – ${fmt(end)}`;
}

/**
 * The reconciliation workbench: bank status, upload (any open session),
 * statement balances, tie-out + close action, and the matching grid. Data is
 * fetched directly via the reconciliation-queries.ts helpers (this codebase's
 * existing convention — see /admin/ledger/donors — rather than an internal
 * fetch to this feature's own API routes, which exist for client-side
 * mutations).
 */
export default async function ReconciliationSessionDetailPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");

  const canView = await hasFeature(session.user.id, FEATURES.LEDGER_VIEW);
  if (!canView) redirect("/access-pending");

  const canRecord = await hasFeature(session.user.id, FEATURES.LEDGER_RECORD);
  const canManage = await hasFeature(session.user.id, FEATURES.LEDGER_MANAGE);

  const { sessionId } = await params;

  const reconSession = await getReconciliationSessionById(sessionId);
  if (!reconSession) notFound();

  // Suggestions and prefill are read and sent only to someone who can act on them.
  const canSuggest = reconSession.status === "open" && canRecord;

  const [
    bankLines,
    candidateTransactions,
    tieOutAssembly,
    funds,
    categories,
    matchedTransactions,
    outOfPeriodStatuses,
    accountSessions,
    bankAccounts,
    unmatchedRows,
    prefillHistory,
  ] = await Promise.all([
      getBankLinesForSession(sessionId),
      getCandidateTransactionsForMatching(reconSession.bankAccountId),
      getTieOutAssembly(sessionId),
      getFunds(reconSession.entityId),
      getCategories(reconSession.entityId),
      getMatchedTransactionsForSession(sessionId),
      getOutOfPeriodStatuses(sessionId, reconSession.bankAccountId),
      getReconciliationSessions({ bankAccountId: reconSession.bankAccountId }),
      getBankAccounts(reconSession.entityId),
      canSuggest ? getUnmatchedRowsForAccount(reconSession.bankAccountId) : Promise.resolve([]),
      // A form default only: a failed read never fails the page.
      canSuggest
        ? getPrefillHistory(
            reconSession.bankAccountId,
            prefillSince(reconSession.statementPeriodStart),
          ).catch((error) => {
            console.error("Error reading prefill history:", error);
            return [];
          })
        : Promise.resolve([]),
    ]);

  const suggestions = canSuggest
    ? suggestMatches({ sessionId, rows: unmatchedRows, entries: candidateTransactions })
    : [];
  const prefills = canSuggest
    ? planPrefills({ targets: bankLines, history: prefillHistory, funds, categories })
    : {};

  const tieOut = computeTieOut({
    openingBalanceCents: reconSession.openingBalanceCents,
    closingBalanceCents: reconSession.closingBalanceCents,
    matchedLineAmountsCents: tieOutAssembly.matchedLineAmountsCents,
    unmatchedInPeriodCount: tieOutAssembly.unmatchedInPeriodBankLineIds.length,
  });

  // Book side: recorded on this account, not cleared by any bank row
  // (2026-12-03). Same list the Match picker uses; no extra query.
  const outstanding = summarizeOutstanding(candidateTransactions, {
    start: reconSession.statementPeriodStart,
    end: reconSession.statementPeriodEnd,
    closingBalanceCents: reconSession.closingBalanceCents,
  });

  const isOpen = reconSession.status === "open";
  // A reopened month needs LEDGER_MANAGE to change balances or remove rows.
  const reopenedLocked = Boolean(reconSession.reopenedAt) && !canManage;
  const loadedThrough = loadedThroughDate(bankLines);
  const accountLast4 =
    bankAccounts.find((a) => a.id === reconSession.bankAccountId)?.last4 ?? null;
  const blockers = isOpen
    ? closeBlockers({ session: reconSession, lines: bankLines, matches: matchedTransactions })
    : [];
  const periodLabel = formatPeriodLabel(
    reconSession.statementPeriodStart,
    reconSession.statementPeriodEnd,
  );

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/ledger/reconciliation"
          className="text-lions-blue hover:underline text-sm focus:outline-none focus:ring-2 focus:ring-lions-blue rounded"
        >
          &larr; Reconciliation Sessions
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="uppercase tracking-widest text-sm text-lions-gold mb-1 font-semibold capitalize">
            {reconSession.entitySlug} &middot; {reconSession.bankAccountName}
          </p>
          <h1 className="text-3xl font-bold text-gray-900">{periodLabel}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {isOpen ? (
            <span className="inline-flex items-center rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold px-3 py-1.5">
              Open
            </span>
          ) : (
            <span className="inline-flex items-center rounded-lg bg-green-50 border border-green-200 text-green-800 text-sm font-semibold px-3 py-1.5">
              Closed
            </span>
          )}
          {!isOpen && canManage && (
            <ReconciliationReopenButton sessionId={sessionId} periodLabel={periodLabel} />
          )}
          {isOpen && canRecord && (!reconSession.reopenedAt || canManage) && (
            <ReconciliationDiscardButton
              sessionId={sessionId}
              periodLabel={periodLabel}
              accountName={reconSession.bankAccountName}
              bankLineCount={bankLines.length}
              matchCount={matchedTransactions.length}
            />
          )}
        </div>
      </div>

      <ReconciliationBankStatus
        uploadedAt={reconSession.uploadedAt}
        loadedThrough={loadedThrough}
        isOpen={isOpen}
        canRecord={canRecord}
        check={checkBankBalance({
          openingBalanceCents: reconSession.openingBalanceCents,
          bankBalanceCents: reconSession.bankBalanceCents,
          bankBalanceDate: reconSession.bankBalanceDate,
          lines: bankLines,
        })}
      />

      {isOpen && canRecord && (
        <ReconciliationCsvUpload
          sessionId={sessionId}
          accountName={reconSession.bankAccountName}
          accountLast4={accountLast4}
          periodLabel={monthYearLabel(reconSession.statementPeriodStart)}
        />
      )}

      <ReconciliationBalancesForm
        sessionId={sessionId}
        openingBalanceCents={reconSession.openingBalanceCents}
        closingBalanceCents={reconSession.closingBalanceCents}
        suggestion={openingSuggestion(accountSessions, reconSession.statementPeriodStart)}
        isOpen={isOpen}
        canRecord={canRecord}
        locked={reopenedLocked}
      />

      <ReconciliationTieOutSummary
        sessionId={sessionId}
        tieOut={tieOut}
        isOpen={isOpen}
        canRecord={canRecord}
        blockers={blockers}
      />

      <ReconciliationMatchingGrid
        sessionId={sessionId}
        bankLines={bankLines}
        candidateTransactions={candidateTransactions}
        matchedTransactions={matchedTransactions}
        funds={funds}
        categories={categories}
        isOpen={isOpen}
        canRecord={canRecord}
        bankAccountId={reconSession.bankAccountId}
        outOfPeriodStatuses={outOfPeriodStatuses}
        canRemove={isOpen && canRecord && !reopenedLocked}
        mismatchLineIds={isOpen ? linesWithEntriesMismatch(bankLines, matchedTransactions) : []}
        suggestions={suggestions}
        prefills={prefills}
      />

      <ReconciliationOutstandingPanel
        summary={outstanding}
        closingBalanceCents={reconSession.closingBalanceCents}
        periodEndLabel={formatCalendarDate(reconSession.statementPeriodEnd, "long")}
        loadedThroughLabel={
          isOpen && loadedThrough ? formatCalendarDate(loadedThrough, "long") : null
        }
      />
    </div>
  );
}
