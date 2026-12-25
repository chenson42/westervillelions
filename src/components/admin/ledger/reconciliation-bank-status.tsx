import { formatCalendarDate, parseCalendarDate } from "@/lib/format-date";
import { formatBankDollars, type BankBalanceCheck } from "@/lib/reconciliation";
import { easternDateString } from "@/lib/eastern-date";

/** "Mar 9" (no year), from a "YYYY-MM-DD" calendar date. */
export function monthDayLabel(date: string): string {
  return parseCalendarDate(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "March 2001", from a "YYYY-MM-DD" calendar date. */
export function monthYearLabel(date: string): string {
  return parseCalendarDate(date).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

/** "March", from a "YYYY-MM-DD" calendar date. */
export function monthNameLabel(date: string): string {
  return parseCalendarDate(date).toLocaleDateString("en-US", { month: "long" });
}

interface ReconciliationBankStatusProps {
  uploadedAt: Date | null;
  /** Latest in-period posting date held, or null. */
  loadedThrough: string | null;
  isOpen: boolean;
  canRecord: boolean;
  check: BankBalanceCheck;
}

function loadedText(p: ReconciliationBankStatusProps): string {
  if (p.uploadedAt) {
    const uploaded = formatCalendarDate(easternDateString(p.uploadedAt), "long");
    return p.loadedThrough
      ? `Bank activity loaded through ${formatCalendarDate(p.loadedThrough, "long")} (uploaded ${uploaded}).`
      : `No bank activity for this month yet (uploaded ${uploaded}).`;
  }
  return p.isOpen && p.canRecord
    ? "Upload your first download to start matching."
    : "No bank activity loaded yet.";
}

function checkText(check: BankBalanceCheck): string {
  switch (check.state) {
    case "matches":
      return `Matches the bank's balance through ${monthDayLabel(check.date)}: ${formatBankDollars(check.bankCents)}.`;
    case "differs":
      return `The rows here differ from the bank's balance by ${formatBankDollars(Math.abs(check.differenceCents))}. The bank shows ${formatBankDollars(check.bankCents)} at ${monthDayLabel(check.date)}. The opening balance may be wrong, or a row may be missing or listed twice.`;
    case "cannot_check":
      return check.reason === "no_opening"
        ? "Enter the opening balance to check these rows against the bank."
        : "The latest download has no bank balance to check against.";
    default: {
      const unhandled: never = check;
      return unhandled;
    }
  }
}

/** How far the loaded bank activity goes and whether it agrees with the bank's
 *  own running balance. A warning only; nothing here blocks Close. */
export default function ReconciliationBankStatus(props: ReconciliationBankStatusProps) {
  const { uploadedAt, check, isOpen } = props;
  // A closed month already tied out to its statement; "nothing to check" there
  // (every session saved before v1.110.0) would only read as a problem.
  const showCheck = uploadedAt && (isOpen || check.state !== "cannot_check");
  const tone =
    check.state === "differs"
      ? "text-amber-700 font-medium"
      : check.state === "matches"
        ? "text-green-700 font-medium"
        : "text-gray-600";
  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden p-6 space-y-1 text-sm">
      <p className="text-gray-700">{loadedText(props)}</p>
      {showCheck && <p className={tone}>{checkText(check)}</p>}
    </div>
  );
}
