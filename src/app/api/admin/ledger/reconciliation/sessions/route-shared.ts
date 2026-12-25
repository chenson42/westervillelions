/** Refusals and body checks shared by the reconciliation session routes. */
import { NextResponse } from "next/server";
import {
  SESSION_NOT_FOUND,
  SESSION_NOT_OPEN_REFUSAL,
  TRY_AGAIN_REFUSAL,
} from "@/lib/reconciliation";

const REFUSALS = {
  not_found: { status: 404, body: SESSION_NOT_FOUND },
  not_open: { status: 409, body: SESSION_NOT_OPEN_REFUSAL },
  try_again: { status: 409, body: TRY_AGAIN_REFUSAL },
} as const;

export function sessionRefusal(outcome: keyof typeof REFUSALS): NextResponse {
  const { status, body } = REFUSALS[outcome];
  return NextResponse.json(body, { status });
}

const INT4_MIN = -2_147_483_648;
const INT4_MAX = 2_147_483_647;

/** A balance in a JSON body: null (blank) or whole cents that fit the column. */
export function isBalanceValue(v: unknown): v is number | null {
  return (
    v === null ||
    (typeof v === "number" && Number.isInteger(v) && v >= INT4_MIN && v <= INT4_MAX)
  );
}

export const INVALID_BALANCE_REFUSAL = {
  code: "invalid_balance",
  error: "Enter a number like 1234.56, or leave it blank.",
} as const;
