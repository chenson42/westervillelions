import type { FundLabels } from "@/lib/ledger-fund-labels";
import { SWEEP_FIFO_LINE } from "../sweep-builder-logic";

/**
 * Sweeping to the Foundation (guide, B-172 Increment 2b). The itemized sweep:
 * how a batch is built and reviewed, the board notice, void and why an
 * approved batch cannot be voided, the "already handled" closeout for gifts the
 * earlier single-amount sweep covered, and the FIFO wording. Fund names come
 * from `labels`; this file types none. Donors are not named anywhere in it.
 */
export default function ItemizedSweepSection({ labels }: { labels: FundLabels }) {
  return (
    <section id="itemized-sweep" className="bg-white rounded-2xl shadow-sm overflow-hidden p-6">
      <h2 className="text-xl font-bold text-gray-900">Sweeping to the Foundation</h2>
      <p className="mt-2 text-sm text-gray-700">
        Gifts that arrive in {labels.activity} belong to the Foundation. A sweep moves them there one
        gift at a time: the Foundation&rsquo;s books show each gift on its own line, with its original
        date, its donor and its Foundation category, so receipts, donor history and the Form 990
        preparation see what was actually given. On the Club&rsquo;s books the sweep is one transfer
        entry for the batch.
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Building a batch
      </h3>
      <ol className="mt-2 space-y-2 text-sm text-gray-700 list-decimal pl-5">
        <li>
          Open <span className="font-semibold">Sweep to the Foundation</span> (from the{" "}
          {labels.activity} register, or from <span className="font-semibold">Open the sweep page</span>{" "}
          after moving a gift). Only gifts whose bank deposit is matched or reconciled are listed; the
          others sit under <span className="font-semibold">Held back</span> with the reason.
        </li>
        <li>Tick the gifts that belong with the Foundation.</li>
        <li>
          Choose <span className="font-semibold">Review</span>. The review shows the total (worked
          out for you), the Foundation category each gift will land in, whether a receipt is still
          needed, and what {labels.activity} will be after the sweep. If the sweep would take{" "}
          {labels.activity} below zero it says so in amber; that is a warning, not a block. It also
          flags a gift from an earlier fiscal year, a month whose statement was already sent, a gift
          with no donor, and a gift deposited in a different bank account than the one you are
          sweeping from.
        </li>
        <li>
          Choose the sweep date and the two bank accounts, then post. You are asked to confirm once.
          No amount, board minute or reason is typed.
        </li>
      </ol>
      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        After you post: make the transfer
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        The entries come first; the money has not moved until you make the transfer at your bank. When
        the sweep posts, the page shows the transfer to make: the amount (with a{" "}
        <span className="font-semibold">Copy amount</span> button), the From and To accounts, the date
        and a reference. Make the transfer the same day, then match it in bank reconciliation. The same
        instructions are in the batch window until the transfer is matched to a bank line. If the
        transfer is never made, void the batch.
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Month ends
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        A sweep dated in one month whose bank line clears in the next holds that month&rsquo;s
        Statement of Financial Condition until the transfer is matched, so make the transfer the same
        day.
      </p>

      <p className="mt-3 text-sm text-gray-700">
        <span className="font-semibold">Why a gift may look unswept when its dollars are spent.</span>{" "}
        {SWEEP_FIFO_LINE} The sweep follows the gifts you tick, not the dollars, so it is the gift list
        that matters.
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Board notice
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        A sweep posts at once. If its total is more than the large payment notice threshold (see
        Ledger settings), the board@ group is emailed a short summary: the number of gifts, the total,
        the sweep date and the two funds. No donor, party or memo is included. The app says
        &ldquo;Emailed&rdquo;, never &ldquo;Delivered&rdquo;, because it cannot see whether a message
        arrived.
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Voiding a batch
      </h3>
      <ul className="mt-2 space-y-2 text-sm text-gray-700 list-disc pl-5">
        <li>
          Open the batch from the <span className="font-semibold">Batch</span> button on the
          transfer entry (or any swept gift). A person with the Manage Ledger permission can{" "}
          <span className="font-semibold">Void</span> a posted batch with a reason. Voiding removes the
          transfer entry and every copy on the Foundation&rsquo;s books and frees the gifts. The reason
          is kept for the board, so do not type a donor&rsquo;s name.
        </li>
        <li>
          <span className="font-semibold">An approved batch cannot be voided.</span> The board has
          decided it and it is locked. Record a correcting entry on each book instead.
        </li>
        <li>
          Void it if the transfer was never made or was for a different amount, then sweep again.
        </li>
        <li>
          A batch also cannot be voided once any of its entries has cleared a bank statement or is
          matched in a reconciliation session (reopen the session and unmatch first), once a receipt
          was sent for one of its gifts (record a refund on the Foundation instead), when it belongs to
          an earlier fiscal year, or when the Foundation has marked a gift&rsquo;s year as filed. The
          dialog says which and what to do.
        </li>
        <li>
          A batch left pending before approvals were retired cannot be voided here; ask the site administrator.
        </li>
      </ul>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        Gifts the earlier single-amount sweep already covered
      </h3>
      <p className="mt-2 text-sm text-gray-700">
        Before sweeps were itemized, the October 1, 2026 sweep was recorded as one amount. The gifts it
        carried are still unswept in {labels.activity}. On the Sweep to the Foundation page a person
        with the Manage Ledger permission marks them{" "}
        <span className="font-semibold">already handled</span>, with a reason (do not type a
        family&rsquo;s name), so they leave the list and are never swept twice. A marked gift can be
        unmarked from the collapsed list on the same page if it was marked by mistake.
      </p>

      <h3 className="mt-5 text-sm font-semibold text-gray-900 uppercase tracking-wide">
        After the sweep
      </h3>
      <ul className="mt-2 space-y-2 text-sm text-gray-700 list-disc pl-5">
        <li>
          The transfer entry carries a chip &ldquo;Sweep of N gifts to the Foundation&rdquo;, each
          source gift &ldquo;Swept to the Foundation&rdquo;, and each Foundation copy &ldquo;Swept
          from {labels.activity}&rdquo;. These rows cannot be edited, split, moved or deleted; the
          Batch button opens the summary. A copy keeps its donor link.
        </li>
        <li>
          A receipt that was already sent for a gift is not sent again by the Foundation; the review
          says so.
        </li>
        <li>
          In bank reconciliation, the match picker lists a batch&rsquo;s copies together with{" "}
          <span className="font-semibold">Match this batch</span>, which ticks exactly those entries.
          If the bank line is for the whole batch the total balances; if one copy was matched
          elsewhere the running total will not balance, and the match is refused.
        </li>
        <li>
          On a donor&rsquo;s page, the {labels.activity} gift reads &ldquo;Swept to the Foundation&rdquo;
          and the Foundation copy &ldquo;Swept from {labels.activity}&rdquo;; the giving total counts the
          gift once, from the Foundation copy.
        </li>
      </ul>
    </section>
  );
}
