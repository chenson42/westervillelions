-- Migration 0118: several receipts per reimbursement request
-- docs/work-log/2026-12-21-reimbursement-multiple-receipts.md (Phase 3, Data Model), DECISION-132
--
-- New child table, a short explicitly named FK (drizzle's derived name would be 74 chars and
-- Postgres truncates at 63, so drizzle-kit push would re-propose it every run), the legacy
-- ledger_reimbursements.receipt_storage_key made nullable, and a one-row-per-request backfill.
-- Idempotent: replays on every deploy.
--
-- DO NOT LOOSEN (both guards are load-bearing):
--  * The backfill's NOT EXISTS filters on reimbursement_id ONLY ("this request has no receipt
--    rows at all"), never on the key, so a replay cannot resurrect a receipt a member removed.
--  * The legacy-column work sits in a block guarded on the column existing, so the later drop
--    release (B-229) does not leave this file referencing a missing column on every replay.

CREATE TABLE IF NOT EXISTS ledger_reimbursement_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reimbursement_id uuid NOT NULL,
  storage_key text NOT NULL,
  sort_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ledger_reimb_receipts_reimbursement_fk') THEN
    ALTER TABLE ledger_reimbursement_receipts
      ADD CONSTRAINT ledger_reimb_receipts_reimbursement_fk
      FOREIGN KEY (reimbursement_id) REFERENCES ledger_reimbursements(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS ux_ledger_reimb_receipts_reimb_key
  ON ledger_reimbursement_receipts (reimbursement_id, storage_key);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'ledger_reimbursements' AND column_name = 'receipt_storage_key'
  ) THEN
    ALTER TABLE ledger_reimbursements ALTER COLUMN receipt_storage_key DROP NOT NULL;

    INSERT INTO ledger_reimbursement_receipts (reimbursement_id, storage_key, sort_order)
    SELECT r.id, r.receipt_storage_key, 0
    FROM ledger_reimbursements r
    WHERE r.receipt_storage_key IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM ledger_reimbursement_receipts x WHERE x.reimbursement_id = r.id
      )
    ON CONFLICT DO NOTHING;
  END IF;
END $$;
