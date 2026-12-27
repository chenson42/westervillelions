import Link from "next/link";

const linkClass =
  "text-lions-blue hover:underline focus:outline-none focus:ring-2 focus:ring-lions-blue rounded";

/**
 * Bank Reconciliation (guide §10 — full-surface).
 *
 * DEVIATION FROM PHASE 3 DESIGN (recorded here + in the Phase 4 work-log
 * section): the design doc scoped this section as "live today: check
 * numbers, per-row reconcile toggle, uncashed checks" plus a concept-level
 * "coming soon" half, written when Bank Reconciliation inc2 had shipped only
 * schema. inc2 has since shipped a full manual workbench at
 * /admin/ledger/reconciliation — sessions, CSV upload, a matching grid, a
 * tie-out summary with a hard close gate, and reopen. This section documents
 * that real, shipped workflow instead of describing it as unbuilt.
 *
 * DECISION-051 (batch reconciliation): general many-to-one matching — select
 * several ledger transactions, income or expense alike, whose amounts sum
 * exactly to one bank-statement line, and commit them together — shipped and
 * is documented below as live, not Zeffy-specific (Zeffy's weekly dues
 * deposit is simply the most common real-world example). Clear one-to-one pairs
 * are suggested for confirmation (DECISION-136); suggesting several entries for
 * one line (B-23) is not built.
 */
export default function ReconciliationSection() {
  return (
    <section id="reconciliation" className="bg-white rounded-2xl shadow-sm overflow-hidden p-6">
      <h2 className="text-xl font-bold text-gray-900">Bank Reconciliation</h2>
      <p className="mt-2 text-sm text-gray-700">
        Reconciliation ties your recorded transactions to what the bank actually shows, account by
        account, for a statement period. The workflow:
      </p>

      <ol className="mt-4 space-y-3 text-sm text-gray-700 list-decimal pl-5">
        <li>
          <span className="font-semibold">Start the month.</span> Pick the bank account and month.
          You can leave both balances blank until the statement arrives. Cash accounts like Petty
          Cash have no bank statement, so they&rsquo;re not offered here.
        </li>
        <li>
          <span className="font-semibold">Upload, as often as you like.</span> Download the
          account&rsquo;s activity from Chase and upload it. Only new rows are added, and matches
          you have made stay. Pending items are not loaded until the bank posts them.
        </li>
        <li>
          <span className="font-semibold">Confirm the suggested matches.</span> When a bank row has
          one ledger entry for the same amount that fits no other bank row, the page lists the pair
          under Suggested matches. Read each pair, untick any that is wrong, and choose Match N
          ticked.
          Nothing is matched until you do. A pair is ticked for you only when the entry is dated up
          to 30 days before or 3 days after the bank row, or the check number matches; others are
          listed unticked. A suggestion is always one bank row and one entry. Deposits that add up
          several entries are not worked out for you; match those by hand. One can still be listed
          if its total equals some single entry, so read each pair.
        </li>
        <li>
          <span className="font-semibold">Match</span> — for each bank-statement line, select one
          or more ledger transactions from the candidate list whose amounts sum exactly to that
          line, then commit them together as one match — a single pick is just a batch of one.
          This handles a lump-sum deposit that bundles several recorded rows (a week of Zeffy dues,
          a bundled fundraiser deposit) or a split expense (one card charge recorded as several
          category rows) exactly the same way. A running total shows the selected sum against the
          bank line&rsquo;s amount as you check rows; committing is disabled until they match to
          the penny. If nothing in the books matches yet, create a new transaction directly from
          that line instead. A matched line shows &ldquo;Matched &middot; N&rdquo; and expands to
          list its matched transactions, each with its own Unmatch action — correcting a wrong
          pick means unmatching the affected rows and re-selecting the corrected set, since a bank
          line is matched once, as a complete set. Entries for the same amount are listed first. A
          new transaction made from a bank row may start with the fund and category used for the
          last similar row; check them before saving. Paid checks, and rows whose bank description
          starts with &ldquo;Check&rdquo; or &ldquo;Deposit&rdquo;, are not prefilled.
        </li>
        <li>
          <span className="font-semibold">Rows the bank changed.</span> If a row is marked Not in
          the latest download, the bank has usually reworded or re-dated it and the new version is
          in the list. Use Remove on the old row, then match your entry to the new one. Removing a
          row never changes your ledger.
        </li>
        <li>
          <span className="font-semibold">Check as you go.</span> The page says whether the rows
          agree with the bank&rsquo;s own running balance. A difference means the opening
          balance is wrong, or a row is missing or listed twice.
        </li>
        <li>
          <span className="font-semibold">Close when the statement arrives.</span> Upload a
          download made after the month ended, enter the statement&rsquo;s balances and close.
          Close needs both balances, every row matched, and totals that agree to the penny. There
          is no override.
        </li>
        <li>
          <span className="font-semibold">Reopen</span> — a closed session can be reopened if
          something needs correcting, but only by someone who can manage the Ledger (a stricter
          permission than viewing or recording).
        </li>
        <li>
          <span className="font-semibold">Discard</span> — opened a session for the wrong account
          or period? Use <span className="font-semibold">Discard session</span> on its page to
          permanently remove it along with its uploaded statement lines and matches and start a
          fresh one right away; no ledger transaction is changed, though any transaction you
          created from a bank line stays in your books and has to be deleted from the transaction
          list if it landed on the wrong account. Only an open session can be discarded: a closed
          one must be reopened first, and a session that has ever been reopened can be discarded
          only by someone who can manage the Ledger.
        </li>
      </ol>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Rows from other months
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        A bank export usually covers more than one month. Rows dated outside the statement period
        are kept in a collapsed section at the bottom of the page. They are not part of this
        statement, can&rsquo;t be matched or turned into a transaction here, and each one says where
        it belongs: <span className="font-semibold">Matched in</span> a month (nothing to do here),{" "}
        <span className="font-semibold">Unmatched in</span> a month (finish it there),{" "}
        <span className="font-semibold">Belongs to</span> a month (that month is still open or not
        started), or <span className="font-semibold">Not in any reconciled month</span> (its month
        is already closed and never had it, often a late, back-dated bank posting; check it against
        that month&rsquo;s bank statement).
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Recorded in the books, not on this statement
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        The bank lines only show what the bank cleared. Below them, each session lists what the
        books hold for this account, dated on or before the statement&rsquo;s last day, that no bank
        row has cleared: <span className="font-semibold">deposits in transit</span> (income recorded
        but not yet deposited) and <span className="font-semibold">outstanding payments</span>{" "}
        (checks not yet cashed). It ends with the balance the books should show: closing balance
        plus deposits in transit minus outstanding payments. A deposit normally appears on the next
        statement; one marked <span className="font-semibold">From an earlier month</span> needs a
        follow-up: it may never have been deposited, the check may be lost, or it may have been
        recorded twice. This list does not stop a session from closing.
      </p>
      <p className="mt-2 text-sm text-gray-700">
        Several deposits of the same amount (a run of $500 sponsor checks) all fit the same bank
        lines, so the totals tie even when the wrong checks are matched. Match by the deposit date
        and the check you deposited that day, and the list above stays true.
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Paying a reimbursement by check, and the duplicate warning
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        A reimbursement paid from Mark Paid is already in the register, with its bank account and
        check number, so its check line matches like any other check. Do not use{" "}
        <span className="font-semibold">Create transaction</span> for it: that would record the
        payment twice.
      </p>
      <ul className="mt-2 space-y-2 text-sm text-gray-700 list-disc pl-5">
        <li>
          When you create a transaction from a debit line and a paid reimbursement of the same amount
          is waiting, the dialog warns you. Choose{" "}
          <span className="font-semibold">Use that entry instead</span>: if the entry has no bank
          account it opens Add bank account with this session&rsquo;s account preselected, and then
          you match it. To create a new entry anyway, tick{" "}
          <span className="font-semibold">This is a different payment</span>.
        </li>
        <li>
          If a debit line&rsquo;s match list has no row of the same amount, the picker tells you when a
          paid reimbursement of that amount has no bank account, with an Add bank account button.
        </li>
        <li>
          A payment that was already double-booked in a closed period: reopen the session (Manage
          Ledger), unmatch the extra entry, delete it with a reason, match the reimbursement&rsquo;s
          entry to the bank line, and close the session again.
        </li>
      </ul>

      <p className="mt-4 text-sm text-gray-700">
        Structured check numbers and the uncashed-checks list (see that section above) exist
        independently of a reconciliation session — you don&rsquo;t need to open a session just to
        record a check number or see what&rsquo;s outstanding.
      </p>

      <p className="mt-4 text-sm">
        <Link href="/admin/ledger/reconciliation" className={linkClass}>
          Open Bank Reconciliation &rarr;
        </Link>
      </p>
    </section>
  );
}
