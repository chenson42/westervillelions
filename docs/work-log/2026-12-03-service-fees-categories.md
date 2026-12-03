# Service Fees expense categories for the Club and the Foundation

> **Type:** production data write (no code change)
> **Started:** 2026-12-03
> **Pipeline:** none; a one-time configuration write done at the user's explicit instruction (CLAUDE.md Workflow Rule 10). Phases 1–6 not applicable.

## Why

The user wanted a service fee category for each organization. They could not add them in the app themselves: `POST /api/admin/ledger/categories` refuses a new category while the current year's budget is locked, and both FY2026 budgets are `locked`. B-223 tracks letting categories be created under a locked budget.

## What was written (production, 2026-12-03)

One transaction inserting two `ledger_categories` rows with the same columns the app's create route writes:

| Entity | Fund kind | Flow | Name | sort_order | counts_as_giving | form_990_line | mirrors_category_id | is_active |
|---|---|---|---|---|---|---|---|---|
| club | administrative | expense | Service Fees | 911 | false | NULL | NULL | true |
| foundation | charitable | expense | Service Fees | 903 | false | NULL | NULL | true |

`sort_order` = the highest active sort order in that entity/fund/flow + 1, as `nextCategorySortOrder()` computes. The insert was guarded by `NOT EXISTS` on a case-insensitive name match, like the route's duplicate check.

- **Before:** 83 `ledger_categories` rows; no category named like "fee" or "service" on the expense side except the existing "Service projects".
- **After:** 85 rows; both inserts returned.
- **Audit:** none written, matching the app's create route (DECISION-066 item 5).

## Control bypassed, with the user's consent

Club and Foundation FY2026 budgets are both `locked`; the app's create route would have refused these (that is why the user could not add them). No budget amount changed; the categories appear as unbudgeted expense lines.

## User's words

- "can you add a service fee category to the foundation and to the club?"
- Fund choice for the Club: "Administrative"
- "Yes, add them"
- "i didn't add them myself because it wouldn't let me. can we queue up a feature to allow categorries to be created when the budget is locked."

## Second write (production, 2026-12-03): Club Administrative income "Program supplies"

For a debit card return. One transaction, same columns as the app's create route; guarded by `NOT EXISTS` on a case-insensitive name match in club / administrative / income.

| Entity | Fund kind | Flow | Name | sort_order | counts_as_giving | is_active |
|---|---|---|---|---|---|---|
| club | administrative | income | Program supplies | 10000 | false | true |

- Name and casing match the existing active Club Administrative **expense** category "Program supplies".
- `counts_as_giving = false`: a returned purchase is not a gift (the default would have counted it toward giving totals).
- **Before:** 85 rows; 6 Club Administrative income categories. **After:** 86 rows.
- Same locked-budget bypass as above (B-223 removes the need).
- User's words: "also can you add a new category of program supplies in the income side of the club account (administrative). we had a debit card return"

## Third write (production, 2026-12-03): "Santa's Workshop" income, Club Public Funds and Foundation Charitable

One transaction: the Foundation row first, then the Club row with `mirrors_category_id` pointing at it (so Public Funds receipts are sweepable, B-172). Flags copied from the closest precedent, "Rudolph Run – Registration/Entry Fees" (event ticket income): `counts_as_giving = true`, `ack_not_required = true`. `form_990_line` NULL.

| Entity | Fund kind | Flow | Name | sort_order | counts_as_giving | ack_not_required | mirrors |
|---|---|---|---|---|---|---|---|
| foundation | charitable | income | Santa's Workshop | 933 | true | true | — |
| club | activity | income | Santa's Workshop | 69 | true | true | Foundation Santa's Workshop |

- **Before:** 86 rows; no category named like "santa" or "workshop". **After:** 88 rows.
- Note: the public page calls these tickets, never donations or tax-deductible; `counts_as_giving` true follows how Rudolph Run entry fees are booked. The treasurer can flip it in Settings → Categories.
- User's words: "we need a new category of santas workshop in the club public fund and the foundation for income"
