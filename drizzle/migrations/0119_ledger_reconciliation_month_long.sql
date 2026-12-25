-- Migration 0119: month-long bank reconciliation
-- docs/work-log/2026-12-25-month-long-reconciliation.md (Phase 3, Data model), DECISION-135
--
-- Balances may be blank while a session is open; repeat uploads flag rows instead of
-- deleting them; the bank's own running balance is kept from the newest download.
-- No index, backfill or CHECK. Idempotent: replays on every deploy (DROP NOT NULL on an
-- already-nullable column is a no-op).
--
-- Rolling back past this release: fill every blank balance first (old code reads NULL as 0).

ALTER TABLE ledger_reconciliation_sessions ALTER COLUMN opening_balance_cents DROP NOT NULL;
ALTER TABLE ledger_reconciliation_sessions ALTER COLUMN closing_balance_cents DROP NOT NULL;
ALTER TABLE ledger_reconciliation_sessions ADD COLUMN IF NOT EXISTS bank_balance_cents integer;
ALTER TABLE ledger_reconciliation_sessions ADD COLUMN IF NOT EXISTS bank_balance_date date;
ALTER TABLE ledger_bank_lines ADD COLUMN IF NOT EXISTS not_in_latest boolean NOT NULL DEFAULT false;
