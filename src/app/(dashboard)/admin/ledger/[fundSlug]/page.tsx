import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { hasAnyFeature, hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import {
  getEntities,
  getEntity,
  getFunds,
  getBankAccounts,
  getCategories,
  listTransactions,
  listLedgerFiscalYears,
  listAcknowledgmentsSummary,
  getBudgetLineOptions,
} from "@/lib/ledger-queries";
import { currentFiscalYear, fiscalYearLabel } from "@/lib/fiscal-year";
import FiscalYearSelector from "@/components/admin/ledger/fiscal-year-selector";
import TransactionFormDialog from "@/components/admin/ledger/transaction-form-dialog";
import TransactionActions from "@/components/admin/ledger/transaction-actions";
import FundManageDialog from "@/components/admin/ledger/fund-manage-dialog";
import ReconcileToggle, { ReconcileAllButton } from "@/components/admin/ledger/reconcile-toggle";
import TxnDonorActions from "@/components/admin/ledger/txn-donor-actions";
import ReceiptWaiverControl from "@/components/admin/ledger/receipt-waiver-control";
import RowHighlighter from "@/components/admin/ledger/row-highlighter";
import ReceiptsDialog from "@/components/admin/ledger/receipts-dialog";
import { listReceiptsForRequests } from "@/lib/ledger-reimbursement-receipts";
import { receiptCellKind, type ReceiptRef } from "@/lib/reimbursement-receipts";
import ReceiptIssuerNote from "@/components/admin/ledger/receipt-issuer-note";
import { loadMirrorProjections } from "@/lib/ledger-category-queries";
import { listMoveRegisterContext } from "@/lib/ledger-fund-move-preview";
import { buildFundLabels, fundExplainer, fundKindBadge } from "@/lib/ledger-fund-labels";
import { db } from "@/lib/db";
import {
  listPaidReimbursementTransactionIds,
  mapPaidReimbursementIdsByTransaction,
} from "@/lib/ledger-reimbursement-link";
import { getFundLabels } from "@/lib/ledger-fund-labels-queries";
import { listSweepBadges } from "@/lib/ledger-sweep-link";
import type { SweepRowBadge } from "@/lib/ledger-sweep";
import SweepRowChip from "@/components/admin/ledger/sweep-row-chip";
import SweepBatchButton from "@/components/admin/ledger/sweep-batch-button";
import { sweepRowControls } from "@/components/admin/ledger/sweep-row-controls";
import type { LedgerTransaction } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

function formatDollars(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function flowBadgeClass(flow: string, isTransfer: boolean): string {
  if (isTransfer) return "bg-purple-50 text-purple-700";
  if (flow === "income") return "bg-green-50 text-green-700";
  return "bg-orange-50 text-orange-700";
}

function flowLabel(flow: string, isTransfer: boolean): string {
  if (isTransfer) return "Transfer";
  return flow === "income" ? "Income" : "Expense";
}

function statusBadge(status: string) {
  if (status === "posted") return null; // no badge for normal posted rows
  if (status === "pending") {
    return (
      <span className="ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold bg-yellow-50 text-yellow-700 border border-yellow-200">
        Pending
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="ml-1.5 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold bg-gray-100 text-gray-500 border border-gray-200">
        Rejected
      </span>
    );
  }
  return null;
}

export default async function AdminLedgerFundPage({
  params,
  searchParams,
}: {
  params: Promise<{ fundSlug: string }>;
  searchParams: Promise<{
    entity?: string;
    fy?: string;
    receipt?: string;
    highlight?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");

  const canView = await hasAnyFeature(session.user.id, [
    FEATURES.LEDGER_VIEW,
    FEATURES.LEDGER_RECORD,
    FEATURES.LEDGER_MANAGE,
  ]);
  if (!canView) redirect("/access-pending");

  const canRecord = await hasFeature(session.user.id, FEATURES.LEDGER_RECORD);
  const canManage = await hasFeature(session.user.id, FEATURES.LEDGER_MANAGE);

  const { fundSlug } = await params;
  const {
    entity: entityParam,
    fy: fyParam,
    receipt: receiptParam,
    highlight: highlightParam,
  } = await searchParams;

  // Validate entity
  const entities = await getEntities();
  const validSlugs = entities.map((e) => e.slug);
  const resolvedEntitySlug =
    entityParam && validSlugs.includes(entityParam) ? entityParam : entities[0]?.slug ?? "";
  const entity = await getEntity(resolvedEntitySlug);
  if (!entity) redirect("/admin/ledger");

  // `all` pseudo-fund-slug (DECISION-035): entity-wide register, skipping the
  // single-fund lookup/chrome — the only honest target for the missing-receipt
  // guardrail link, since Check 11 is computed per-entity across all funds.
  // Confirmed no real fund resolves to slug "all" before this became load-bearing.
  const isAllMode = fundSlug === "all";
  const missingReceiptFilter = receiptParam === "missing";

  // Validate fund slug (skipped entirely in `all` mode)
  const allFunds = await getFunds(entity.id);
  const fund = isAllMode ? undefined : allFunds.find((f) => f.slug === fundSlug);
  if (!isAllMode && !fund) notFound();

  // Validate fiscal year
  const currentFY = currentFiscalYear(new Date());
  const parsedFY = fyParam ? parseInt(fyParam, 10) : NaN;
  const fiscalYear = !isNaN(parsedFY) && parsedFY > 2000 && parsedFY < 2100 ? parsedFY : currentFY;

  const isFoundationEntity = entity.donationsDeductible === true;

  const [bankAccounts, categories, transactions, fiscalYears, ackSummary, budgetLines, moveContext] =
    await Promise.all([
    getBankAccounts(entity.id),
    getCategories(entity.id),
    listTransactions(entity.id, {
      fundId: fund?.id,
      fiscalYear,
      missingReceipt: missingReceiptFilter || undefined,
    }),
    listLedgerFiscalYears(entity.id),
    // Fetch ack statuses for EVERY entity's register (DECISION-112): a receipt
    // follows its issuer, so a gift moved from the Foundation to the Club keeps
    // its receipt, and the Club row's Delete dialog must know it is "sent". The
    // table is tiny and the map below is keyed by transaction id, so rows of
    // other entities are unaffected. The ack CONTROLS stay Foundation-only.
    canRecord
      ? listAcknowledgmentsSummary({ pendingOnly: false, includePii: false })
      : Promise.resolve([]),
    // Explicit budget-line link (B-30, DECISION-061) — every expense-flow
    // budget line for this entity, threaded to the picker in both the
    // transaction form and per-row edit actions.
    getBudgetLineOptions(entity.id),
    // Every entity's funds and which entities can receive money: the Move
    // button's eligibility is decided over ALL funds (a gift can move across
    // entities), not just this register's.
    canRecord
      ? listMoveRegisterContext()
      : Promise.resolve({ funds: [], entityIdsWithActiveBank: [] as string[] }),
  ]);

  // Build txnId → ack status map for Foundation income rows
  const ackStatusByTxnId = new Map<string, "pending" | "sent">();
  const ackByTxnId = new Map<string, (typeof ackSummary)[number]>();
  for (const ack of ackSummary) {
    ackByTxnId.set(ack.donationTxnId, ack);
    ackStatusByTxnId.set(
      ack.donationTxnId,
      ack.sentAt !== null ? "sent" : "pending",
    );
  }

  // Build transfer-partner lookup for display
  const transferGroupIds = transactions
    .filter((t) => t.transferGroupId)
    .map((t) => t.transferGroupId!);

  // Fetch all transfer partners (rows that share a transferGroupId with transactions in this view).
  // Not needed in `all` mode: both sides of every transfer are already present
  // in `transactions` (no fundId filter), so each row shows its own Fund
  // column value instead of a resolved partner-fund label.
  let allRelatedTxns: LedgerTransaction[] = [];
  if (fund && transferGroupIds.length > 0) {
    // listTransactions on the entity (no fundId filter) for the same FY, then filter by groupId
    const entityTxns = await listTransactions(entity.id, { fiscalYear });
    const groupSet = new Set(transferGroupIds);
    allRelatedTxns = entityTxns.filter(
      (t) => t.transferGroupId && groupSet.has(t.transferGroupId)
    );
  }

  // Map: transferGroupId → partner row (the other row in the pair, different fundId)
  const partnerByGroupId = new Map<string, LedgerTransaction>();
  if (fund) {
    for (const txn of allRelatedTxns) {
      if (txn.transferGroupId && txn.fundId !== fund.id) {
        partnerByGroupId.set(txn.transferGroupId, txn);
      }
    }
  }

  // Which approved expense rows a PAID reimbursement links to (B-108 /
  // DECISION-114). One query over only this page's approved expense rows; the
  // fact is derived server-side and never client-supplied. Failure degrades to
  // "none", which only means the generic Approved label shows.
  const paidReimbursementIds = canRecord
    ? await listPaidReimbursementTransactionIds(
        db,
        transactions.filter((t) => t.flow === "expense" && t.approvedAt).map((t) => t.id),
      ).catch(() => new Set<string>())
    : new Set<string>();

  // Receipt source for paid-reimbursement rows (their receipt lives on the
  // reimbursement request, not the ledger row). Shown to every ledger viewer
  // through the LEDGER_VIEW-gated admin reimbursement receipt route; no storage
  // key or URL ever reaches the page. Failure degrades to "No receipt".
  const reimbursementIdByTxnId = await mapPaidReimbursementIdsByTransaction(
    db,
    transactions
      .filter((t) => t.flow === "expense" && !t.receiptStorageKey && !t.transferGroupId)
      .map((t) => t.id),
  ).catch(() => new Map<string, string>());
  // The receipts of those paid requests, in one batch read. Failure degrades to
  // the single "View receipt" link, which still opens the first receipt.
  const receiptsByReimbursementId = await listReceiptsForRequests(db, [
    ...reimbursementIdByTxnId.values(),
  ]).catch(() => new Map<string, ReceiptRef[]>());

  // The sweep chip of every row, from ONE read (two selects for the whole page,
  // never one per row; B-172 Inc 2b, B11). A failure only drops the chips: the
  // server still refuses every edit of a sweep row.
  // The words use ALL entities' stored fund names (a Foundation copy says where it
  // came from), so they come from getFundLabels(), not from this register's funds.
  const sweepLabels = await getFundLabels();
  const sweepBadges: Map<string, SweepRowBadge> = await listSweepBadges(
    db,
    transactions.map((t) => t.id),
  ).catch((err) => {
    console.error("Ledger register: could not load sweep badges", err);
    return new Map<string, SweepRowBadge>();
  });

  // Foundation counterparts for the form's hint (B-172); a failure only drops the hint.
  const mirrorHints = Object.fromEntries(
    await loadMirrorProjections(categories).catch(() => new Map<string, never>()),
  );

  // Category name lookup
  const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));
  // Fund name lookup for transfer labels
  const fundNameMap = new Map(allFunds.map((f) => [f.id, f.name]));

  const fundLabels = buildFundLabels(allFunds);
  const basePath = `/admin/ledger/${fundSlug}`;

  const nowIso = new Date().toISOString();

  const pageTitle = fund
    ? fund.name
    : missingReceiptFilter
      ? "Expenses Missing Receipts"
      : "All Transactions";
  const pageSubtitle = fund ? (
    <>
      <span>{fundKindBadge(fund.kind)} fund</span> &bull; {entity.shortName ?? entity.name} &bull;{" "}
      {fiscalYearLabel(fiscalYear)}
    </>
  ) : (
    <>
      All funds &bull; {entity.shortName ?? entity.name} &bull; {fiscalYearLabel(fiscalYear)}
      {missingReceiptFilter && " • filtered to expenses missing a receipt"}
    </>
  );

  return (
    <div className="space-y-6">
      {/* Deep-link handler for ?highlight=<txnId> (Ledger & Budget Search,
          DECISION-062/063) — scrolls-to and flashes the matching row, no
          auto-open. Renders nothing. */}
      <RowHighlighter targetId={highlightParam} idPrefix="txn-" />

      {/* Breadcrumb */}
      <div>
        <Link
          href={`/admin/ledger?entity=${resolvedEntitySlug}&fy=${fiscalYear}`}
          className="text-lions-blue hover:underline text-sm focus:outline-none focus:ring-2 focus:ring-lions-blue rounded"
        >
          &larr; Ledger Overview
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-3xl font-bold text-gray-900">{pageTitle}</h1>
            {canManage && fund && <FundManageDialog fund={fund} />}
          </div>
          <p className="mt-1 text-sm text-gray-500">{pageSubtitle}</p>
          {fund && fundExplainer(fund.kind, fundLabels) && (
            <p className="mt-1 text-sm text-gray-500 max-w-2xl">{fundExplainer(fund.kind, fundLabels)}</p>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {fund && (
            <Link
              href={`/admin/ledger/${fundSlug}/report?entity=${resolvedEntitySlug}&fy=${fiscalYear}`}
              className="border-2 border-lions-blue text-lions-blue px-4 py-2 rounded-lg text-sm font-semibold hover:bg-lions-blue/5 transition focus:outline-none focus:ring-2 focus:ring-lions-blue min-h-[44px] inline-flex items-center"
            >
              Budget / Actual Report
            </Link>
          )}

          <Link
            href={`/admin/ledger/reports?entity=${resolvedEntitySlug}&fy=${fiscalYear}`}
            className="border-2 border-lions-blue text-lions-blue px-4 py-2 rounded-lg text-sm font-semibold hover:bg-lions-blue/5 transition focus:outline-none focus:ring-2 focus:ring-lions-blue min-h-[44px] inline-flex items-center"
          >
            Reports
          </Link>

          {canRecord && !isFoundationEntity && fund?.kind === "activity" && (
            <Link
              href="/admin/ledger/sweep"
              className="border-2 border-lions-blue text-lions-blue px-4 py-2 rounded-lg text-sm font-semibold hover:bg-lions-blue/5 transition focus:outline-none focus:ring-2 focus:ring-lions-blue min-h-[44px] inline-flex items-center"
            >
              Sweep to the Foundation
            </Link>
          )}

          {canRecord && (
            <TransactionFormDialog
              entityId={entity.id}
              funds={allFunds}
              categories={categories}
              bankAccounts={bankAccounts}
              budgetLines={budgetLines}
              defaultFundId={fund?.id}
              mirrorHints={mirrorHints}
              triggerLabel="Record Transaction"
            />
          )}
        </div>
      </div>

      {/* FY selector */}
      <FiscalYearSelector
        fiscalYears={fiscalYears}
        currentFY={fiscalYear}
        basePath={basePath}
      />

      {/* Reconcile all button — shown above table when there are unreconciled posted transactions */}
      {canRecord && (() => {
        const unreconciledIds = transactions
          .filter((t) => t.status === "posted" && !t.reconciled)
          .map((t) => t.id);
        return unreconciledIds.length > 1 ? (
          <div className="flex justify-end">
            <ReconcileAllButton unreconciledIds={unreconciledIds} />
          </div>
        ) : null;
      })()}

      {/* Transaction table */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                  Date
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Type
                </th>
                {!fund && (
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                    Fund
                  </th>
                )}
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Category
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Party / Fund
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap">
                  Amount
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                  Method
                </th>
                {canRecord && (
                  <th
                    className="px-4 py-3 text-center text-xs font-medium uppercase tracking-wider text-gray-500 whitespace-nowrap"
                    title="Reconciled against bank statement"
                  >
                    Rec.
                  </th>
                )}
                {canRecord && (
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={(canRecord ? 8 : 6) + (fund ? 0 : 1)}>
                    <div className="bg-gray-50 rounded-2xl p-10 text-center text-gray-500 m-4">
                      <p className="font-medium">
                        {missingReceiptFilter
                          ? `No expense transactions are missing a receipt in ${fiscalYearLabel(fiscalYear)}.`
                          : fund
                            ? `No transactions recorded for this fund in ${fiscalYearLabel(fiscalYear)}.`
                            : `No transactions recorded in ${fiscalYearLabel(fiscalYear)}.`}
                      </p>
                      {canRecord && !missingReceiptFilter && (
                        <p className="mt-2 text-sm">
                          Use &ldquo;Record Transaction&rdquo; above to add the first entry.
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                transactions.map((txn) => {
                  const isTransfer = Boolean(txn.transferGroupId);
                  const partner = txn.transferGroupId
                    ? partnerByGroupId.get(txn.transferGroupId)
                    : undefined;
                  const partyLabel = isTransfer
                    ? partner
                      ? fundNameMap.get(partner.fundId) ?? "Transfer"
                      : "Transfer"
                    : txn.party ?? "";

                  const sweepBadge = sweepBadges.get(txn.id) ?? null;
                  const sweepControls = sweepRowControls(sweepBadge, canManage);

                  const isPending = txn.status === "pending";
                  const isRejected = txn.status === "rejected";
                  const isPosted = txn.status === "posted";
                  const rowClass = isPending
                    ? "hover:bg-yellow-50/40 bg-yellow-50/20"
                    : isRejected
                    ? "hover:bg-gray-50 opacity-60"
                    : "hover:bg-gray-50";

                  return (
                    <tr key={txn.id} id={`txn-${txn.id}`} className={rowClass}>
                      <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-600">
                        {txn.txnDate}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${flowBadgeClass(txn.flow, isTransfer)}`}
                        >
                          {flowLabel(txn.flow, isTransfer)}
                        </span>
                        {statusBadge(txn.status)}
                        {/* Receipt indicator — expense rows only (DECISION-035) */}
                        {!isTransfer && txn.flow === "expense" && (
                          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                            {txn.receiptStorageKey ? (
                              <a
                                href={`/api/admin/ledger/transactions/${txn.id}/receipt`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-semibold text-lions-blue hover:text-lions-blue-dark transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded"
                              >
                                View receipt
                              </a>
                            ) : reimbursementIdByTxnId.has(txn.id) ? (
                              <PaidReimbursementReceipts
                                reimbursementId={reimbursementIdByTxnId.get(txn.id)!}
                                receipts={receiptsByReimbursementId.get(reimbursementIdByTxnId.get(txn.id)!)}
                              />
                            ) : txn.receiptWaivedAt ? (
                              <>
                                <span
                                  className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-500 border border-gray-200"
                                  title={txn.receiptWaiverReason ?? undefined}
                                >
                                  Waived
                                </span>
                                {canManage && (
                                  <ReceiptWaiverControl
                                    transactionId={txn.id}
                                    waived
                                    waiverReason={txn.receiptWaiverReason}
                                  />
                                )}
                              </>
                            ) : (
                              <>
                                <span className="text-xs text-gray-400">No receipt</span>
                                {canManage && (
                                  <ReceiptWaiverControl
                                    transactionId={txn.id}
                                    waived={false}
                                    waiverReason={null}
                                  />
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </td>
                      {!fund && (
                        <td className="px-4 py-3 text-sm text-gray-600 max-w-[140px]">
                          <span className="truncate block">{fundNameMap.get(txn.fundId) ?? "—"}</span>
                        </td>
                      )}
                      <td className="px-4 py-3 text-sm text-gray-600 max-w-[140px]">
                        {txn.categoryId ? (
                          categoryNameMap.get(txn.categoryId) ?? <span className="text-gray-400">—</span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-gray-700 max-w-[160px]">
                        <div className="truncate">{partyLabel || <span className="text-gray-400">—</span>}</div>
                        {txn.memo && (
                          <div className="text-xs text-gray-400 truncate mt-0.5">{txn.memo}</div>
                        )}
                        {isRejected && txn.rejectionReason && (
                          <div className="text-xs text-gray-400 truncate mt-0.5" title={txn.rejectionReason}>
                            Rejected: {txn.rejectionReason}
                          </div>
                        )}
                        {/* The row's part in an itemized sweep. Recorders get the Batch
                            button beside the other row actions; readers get it here. */}
                        {sweepBadge && (
                          <div>
                            <SweepRowChip badge={sweepBadge} labels={sweepLabels} />
                            {!canRecord && sweepControls.batchButton && (
                              <SweepBatchButton legId={sweepBadge.legId} canManage={canManage} labels={sweepLabels} />
                            )}
                          </div>
                        )}
                        {/* Donor / ack controls — Foundation income rows only (LEDGER_RECORD) */}
                        {sweepControls.donorActions && isFoundationEntity && canRecord && !isTransfer && txn.flow === "income" && isPosted && (
                          <TxnDonorActions
                            txnId={txn.id}
                            amountCents={txn.amountCents}
                            txnDate={txn.txnDate}
                            donorId={txn.donorId ?? null}
                            ackStatus={ackStatusByTxnId.get(txn.id) ?? null}
                          />
                        )}
                        {/* Public Funds income rows (Club): Link donor only. The Foundation
                            issues the receipt after the sweep, so no Acknowledge here. */}
                        {sweepControls.donorActions && !isFoundationEntity && canRecord && !isTransfer && txn.flow === "income" && isPosted &&
                          allFunds.find((f) => f.id === txn.fundId)?.kind === "activity" && (
                          <TxnDonorActions
                            mode="public"
                            txnId={txn.id}
                            amountCents={txn.amountCents}
                            txnDate={txn.txnDate}
                            donorId={txn.donorId ?? null}
                            ackStatus={null}
                          />
                        )}
                        {/* Read-only: a receipt issued by the OTHER entity (a gift moved over
                            from the Foundation keeps the Foundation's receipt). */}
                        {canRecord && !isTransfer && txn.flow === "income" && (() => {
                          const ack = ackByTxnId.get(txn.id);
                          return ack ? (
                            <ReceiptIssuerNote
                              doneeEntityId={ack.doneeEntityId}
                              rowEntityId={entity.id}
                              issuerName={
                                entities.find((e) => e.id === ack.doneeEntityId)?.shortName ??
                                ack.entityName
                              }
                              sentAt={ack.sentAt}
                            />
                          ) : null;
                        })()}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-medium tabular-nums">
                        <span
                          className={
                            isPending
                              ? "text-gray-400"
                              : txn.flow === "income"
                              ? "text-green-700"
                              : "text-gray-900"
                          }
                          title={isPending ? "Not yet included in fund balance. Recorded as pending before approvals were retired." : undefined}
                        >
                          {txn.flow === "income" ? "+" : "-"}{formatDollars(txn.amountCents)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-sm text-gray-500 capitalize">
                        {txn.paymentMethod ?? <span className="text-gray-300">—</span>}
                      </td>
                      {canRecord && (
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {isPosted ? (
                            <ReconcileToggle
                              transactionId={txn.id}
                              reconciled={txn.reconciled}
                              locked={txn.reconciledSessionId != null}
                            />
                          ) : (
                            <span className="text-gray-300 text-xs">—</span>
                          )}
                        </td>
                      )}
                      {canRecord && (
                        <td className="whitespace-nowrap px-4 py-3">
                          <TransactionActions
                            transaction={txn}
                            transferPartner={partner ?? null}
                            entityId={entity.id}
                            funds={allFunds}
                            moveFunds={moveContext.funds}
                            entityIdsWithActiveBank={moveContext.entityIdsWithActiveBank}
                            foundationPointer={!isFoundationEntity && txn.flow === "income" && !isTransfer}
                            categories={categories}
                            bankAccounts={bankAccounts}
                            budgetLines={budgetLines}
                            canManage={canManage}
                            ackStatus={ackStatusByTxnId.get(txn.id) ?? null}
                            nowIso={nowIso}
                            entitySlug={resolvedEntitySlug}
                            paidReimbursement={paidReimbursementIds.has(txn.id)}
                            sweepBadge={sweepBadge}
                            fundLabels={sweepLabels}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {transactions.length > 0 && (
        <p className="text-sm text-gray-500">
          {transactions.length} transaction{transactions.length !== 1 ? "s" : ""} in {fiscalYearLabel(fiscalYear)}
        </p>
      )}
    </div>
  );
}

const RECEIPT_LINK_CLASS =
  "text-xs font-semibold text-lions-blue hover:text-lions-blue-dark transition focus:outline-none focus:ring-2 focus:ring-lions-blue rounded";

/**
 * Receipt cell of a paid-reimbursement row. The receipts live on the request,
 * never on the ledger row (DECISION-132): one receipt keeps the direct link,
 * several open the shared list, an unreadable lookup falls back to the link.
 */
function PaidReimbursementReceipts({
  reimbursementId,
  receipts,
}: {
  reimbursementId: string;
  receipts: ReceiptRef[] | undefined;
}) {
  const base = `/api/admin/ledger/reimbursements/${reimbursementId}`;
  if (receipts && receiptCellKind(receipts) === "multiple") {
    return (
      <ReceiptsDialog title="Receipts for this reimbursement" base={base} receipts={receipts}>
        <button type="button" className={`${RECEIPT_LINK_CLASS} min-h-[44px]`}>
          Receipts ({receipts.length})
        </button>
      </ReceiptsDialog>
    );
  }
  if (receipts && receiptCellKind(receipts) === "single" && !receipts[0].available) {
    return <span className="text-xs text-gray-500">File not found</span>;
  }
  return (
    <a href={`${base}/receipt`} target="_blank" rel="noopener noreferrer" className={RECEIPT_LINK_CLASS}>
      View receipt
    </a>
  );
}
