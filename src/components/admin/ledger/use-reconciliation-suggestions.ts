"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ConfirmSuggestionsResponse, SuggestionPair } from "@/lib/reconciliation";
import type { BankLineWithMatch, CandidateTransactionRow } from "@/lib/reconciliation-queries";
import {
  UNKNOWN_FAILURE_MESSAGE,
  confirmFailure,
  confirmNotice,
  pairKey,
  pairLabel,
  tickedPairs,
  type PairChoice,
  type PairChoices,
  type ResultNotice,
  type SuggestionRow,
} from "./reconciliation-suggestions-logic";

/**
 * State for the suggested-matches panel. Called by the matching grid, which stays
 * mounted across router.refresh(): an unticked pair stays unticked, and the
 * result message outlives a panel that has emptied or a session that closed.
 */
export function useReconciliationSuggestions(
  sessionId: string,
  rows: SuggestionRow<BankLineWithMatch, CandidateTransactionRow>[],
) {
  const router = useRouter();
  const [choices, setChoices] = useState<PairChoices>(new Map());
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<ResultNotice | null>(null);
  const [isRefreshing, startTransition] = useTransition();
  const inFlight = useRef(false);
  // Set by a clean success, so the grid can move focus if the panel is gone.
  const confirmedCleanly = useRef(false);

  const refresh = () => startTransition(() => router.refresh());

  function choose(pairs: readonly SuggestionPair[], choice: PairChoice) {
    setChoices((prev) => {
      const next = new Map(prev);
      for (const p of pairs) next.set(pairKey(p), choice);
      return next;
    });
  }

  async function confirm() {
    const pairs = tickedPairs(
      rows.map((r) => r.suggestion),
      choices,
    );
    if (pairs.length === 0 || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setNotice(null);
    const labels = new Map(rows.map((r) => [pairKey(r.suggestion), pairLabel(r.line)]));
    try {
      const res = await fetch(
        `/api/admin/ledger/reconciliation/sessions/${sessionId}/confirm-suggestions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pairs }),
        },
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const failure = confirmFailure(res.status, data ?? {});
        toast.error(failure.message);
        if (failure.sessionGone) {
          setNotice({ headline: failure.message, items: [] });
          refresh();
        }
        return;
      }
      const result = confirmNotice(
        data as ConfirmSuggestionsResponse,
        (p) => labels.get(pairKey(p)) ?? "One pair",
      );
      if (result.toast) {
        toast.success(result.toast);
        confirmedCleanly.current = true;
      }
      setNotice(result.notice);
      refresh();
    } catch {
      toast.error(UNKNOWN_FAILURE_MESSAGE);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return {
    choices,
    choose,
    confirm,
    busy: submitting || isRefreshing,
    notice,
    dismissNotice: () => setNotice(null),
    confirmedCleanly,
  };
}
