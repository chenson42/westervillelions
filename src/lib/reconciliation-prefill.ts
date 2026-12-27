/**
 * Fund and category prefill for a new entry made from a bank row (DECISION-136):
 * the last match of an earlier row with the same description key, on the same
 * account and in the same direction. A form default only; the create route's
 * own checks stay the authority. Pure.
 */

/**
 * The letters-only words of a bank description. Do not change without
 * re-measuring: the hit rate in DECISION-136 depends on this exact definition.
 */
export function descriptionKey(x: string): string {
  return x
    .toUpperCase()
    .replace(/[^A-Z ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .join(" ");
}

/** Checks and deposits: their descriptions say nothing about purpose. */
export function isPrefillSkipped(row: { rawType: string | null; description: string }): boolean {
  return row.rawType === "CHECK_PAID" || /^(CHECK|DEPOSIT)/i.test(row.description);
}

/** The first of the period's month, 24 months earlier. */
export function prefillSince(periodStart: string): string {
  const [year, month] = periodStart.split("-");
  return `${Number(year) - 2}-${month}-01`;
}

/** One per (matched in-period bank row, matched entry). */
export type PrefillHistoryRow = {
  bankLineId: string;
  postingDate: string;
  amountCents: number; // the bank row's, signed
  description: string;
  rawType: string | null;
  matchedAt: Date;
  fundId: string;
  categoryId: string | null;
  transferGroupId: string | null;
  sweepLegTxnId: string | null;
};

export type PrefillTarget = {
  id: string;
  postingDate: string;
  amountCents: number;
  description: string;
  rawType: string | null;
  inStatementPeriod: boolean;
  matchedTransactionIds: readonly string[];
};

export type BankLinePrefill = { fundId: string; categoryId: string | null; fromDate: string };

type Source = {
  bankLineId: string;
  postingDate: string;
  matchedAt: number;
  fundId: string;
  categoryId: string | null;
};

const groupKey = (amountCents: number, key: string) => `${amountCents < 0 ? "-" : "+"}${key}`;

/** Usable history, one source per bank row, grouped by direction and key. */
function sourcesByKey(history: readonly PrefillHistoryRow[]): Map<string, Source[]> {
  const byLine = new Map<string, PrefillHistoryRow[]>();
  for (const h of history) {
    const list = byLine.get(h.bankLineId);
    if (list) list.push(h);
    else byLine.set(h.bankLineId, [h]);
  }

  const out = new Map<string, Source[]>();
  for (const entries of byLine.values()) {
    const [first] = entries;
    const key = descriptionKey(first.description);
    if (!key || isPrefillSkipped(first)) continue;
    // Several entries count only when they agree; a transfer or sweep leg or
    // copy never does, because the create form makes one-sided entries.
    const usable = entries.every(
      (e) =>
        e.fundId === first.fundId &&
        e.categoryId === first.categoryId &&
        !e.transferGroupId &&
        !e.sweepLegTxnId,
    );
    if (!usable) continue;
    const k = groupKey(first.amountCents, key);
    const list = out.get(k) ?? [];
    list.push({
      bankLineId: first.bankLineId,
      postingDate: first.postingDate,
      matchedAt: Math.max(...entries.map((e) => e.matchedAt.getTime())),
      fundId: first.fundId,
      categoryId: first.categoryId,
    });
    out.set(k, list);
  }
  return out;
}

/** Newest posting date first, then latest match. */
const newestFirst = (a: Source, b: Source) =>
  b.postingDate.localeCompare(a.postingDate) ||
  b.matchedAt - a.matchedAt ||
  b.bankLineId.localeCompare(a.bankLineId);

export function planPrefills(input: {
  targets: readonly PrefillTarget[];
  history: readonly PrefillHistoryRow[];
  funds: readonly { id: string; kind: string }[]; // active, this entity
  categories: readonly { id: string; fundKind: string; flow: string }[]; // active, this entity
}): Record<string, BankLinePrefill> {
  const sources = sourcesByKey(input.history);
  for (const list of sources.values()) list.sort(newestFirst);
  const funds = new Map(input.funds.map((f) => [f.id, f]));
  const categories = new Map(input.categories.map((c) => [c.id, c]));

  const out: Record<string, BankLinePrefill> = {};
  for (const t of input.targets) {
    if (t.matchedTransactionIds.length > 0 || !t.inStatementPeriod || t.amountCents === 0) continue;
    const key = descriptionKey(t.description);
    if (!key || isPrefillSkipped(t)) continue;

    const source = sources
      .get(groupKey(t.amountCents, key))
      ?.find((s) => s.postingDate <= t.postingDate);
    if (!source) continue;
    // Never reach back to an older source when the newest one is unusable.
    const fund = funds.get(source.fundId);
    if (!fund) continue;
    const category = source.categoryId ? categories.get(source.categoryId) : undefined;
    const fits =
      category !== undefined &&
      category.fundKind === fund.kind &&
      category.flow === (t.amountCents < 0 ? "expense" : "income");

    out[t.id] = {
      fundId: fund.id,
      categoryId: fits ? category.id : null,
      fromDate: source.postingDate,
    };
  }
  return out;
}
