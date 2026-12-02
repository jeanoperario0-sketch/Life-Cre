# ADR-0021: Money handling, budgets and finance defaults

- **Status:** Accepted (architect decision within the approved SRS, Phase 10, 2026-12-02). Items marked *assumption* need owner confirmation.
- **Date:** 2026-12-02
- **Deciders:** Architect
- **Related:** FR-FIN-001..007, US-100..105, EC-08, EC-09, EC-10, EC-19, A-05, OQ-19, EX-03, EX-04, ERD §1.3 and §5.13, `docs/architecture/10-finance-rules.md`

## Context

Phase 10 builds finance. The SRS and ERD fix the storage: integer minor units (`bigint amount_minor`), an ISO 4217 code on every row, and one currency per account (A-05). A database foreign key to `users(id, currency)` with `ON UPDATE RESTRICT` locks the currency while finance rows exist (FR-FIN-007). OQ-19 (multi-currency) is open; nothing here depends on its answer beyond "one currency now".

The SRS leaves open how amounts enter and leave the API, how rounding works, what a budget period is in data, the default categories, and whether future dates are allowed.

## Decision

1. **Decimal places come from ISO 4217.**
   - `App\Domain\Shared\Money\Currency` holds the exponent table: 0 decimal places (JPY, KRW, VND, CLP, ISK and others), 3 (BHD, IQD, JOD, KWD, LYD, OMR, TND), 4 (CLF, UYW), and 2 for every other code.
   - Codes without a minor unit (XAU, XAG, XPD, XPT, XDR, XTS, XXX and the bond units) cannot be an account currency.
   - `GET /me` returns `currency_minor_unit`, so the app formats with the server's table instead of the browser's.
2. **Amounts go in as decimal strings and are never rounded.**
   - The API takes `amount: "12.50"`. The server converts it with string arithmetic to `1250`.
   - More decimal places than the currency has is refused with `invalid_amount` and an example: "USD has 2 decimal places. Enter an amount like 12.50." "12.500" is also refused for USD.
   - Zero, negative values, exponents, grouping separators and JSON numbers with a fraction are refused. Whole JSON integers are accepted.
   - The range is 1 to 999,999,999,999,999 minor units, the database CHECK.
   - Responses carry `amount_minor` (exact integer) and `amount` (the same value as a decimal string). Totals are summed by PostgreSQL in `numeric` and returned as integers.
   - The frontend never converts an amount to a float. It validates and normalises strings, accepts the locale's decimal comma, and refuses grouping characters instead of guessing.
3. **Rounding.** Amounts are never rounded. Percentages shown beside amounts (category share, budget spent, savings progress) are whole numbers rounded down, computed with exact integer arithmetic (bcmath). Savings progress is capped at 100; budget percent is not capped, because "106%" is the information.
4. **Dates.** A record has a local date. The default is today in the member's time zone. Future dates are refused (`future_date`) (*assumption*: no planned expenses; bills are not approved). There is no backfill limit: any past date is allowed, unlike the 7-day self-care rule.
5. **Spending periods are calendar months of local dates** (EC-19, US-104 AC3). February 2028 ends on the 29th. A month boundary needs no time-zone arithmetic, because each record already carries its local date.
6. **Budgets carry forward.** A budget row applies from its `effective_from_month` until a later row for the same category (or overall). Setting a budget changes the current or a later month only, so past months keep their figures. Removing a budget removes every row for that category. Deleting a category removes its budgets (ERD cascade).
7. **Categories.**
   - Defaults are created on first use, not at sign-up: expense Food, Transport, Home, Health, Other (wireframe §6.2); income Salary, Other (*assumption*).
   - Names are unique per kind, case-insensitive, up to 40 characters.
   - Deleting a category with records needs a replacement of the same kind. The records move and their versions increase, all in one transaction (US-101 AC3, EC-09).
   - The last category of a kind cannot be deleted.
8. **Currency change (FR-FIN-007, EC-10).**
   - `PATCH /me` refuses a different currency while any finance row exists, with `currency_locked` and the reason. The database FK refuses it too.
   - The way out is: export, then `POST /finance/erase` (re-authenticated, rate-limited), then change the currency.
9. **No mixing of currencies.** Nothing adds amounts in different currencies. The database makes it impossible (composite FK to the account currency). The summary also refuses to add a month that contains more than one currency, as a second guard. No conversion source exists or is used.
10. **Scope limits.** No bank or payment connections (EX-03). No investment, tax or financial advice (EX-04); the Money screens say so. Bills and bill reminders have no SRS requirement and are not built (CR-04). CSV import (FR-FIN-008) is Later.

## Alternatives considered

- **Accept amounts as JSON numbers.** Rejected: clients serialise floats (0.1 + 0.2), and the server cannot tell 12.5 from 12.4999999.
- **Accept amounts in minor units only.** Rejected for the public contract: every client would need the exponent table and the conversion. The response still carries minor units for exact maths.
- **Round extra decimals half-even.** Rejected: silently changing what the member typed hides input mistakes; EC-08 says reject.
- **One budget row per month.** Rejected: the member would have to re-enter budgets every month, and "new month resets" (US-104 AC3) is about spending, not the limit.
- **Seed categories in `RegisterAccount`.** Rejected: Identity would depend on Finance. Lazy creation on first use is idempotent and also covers accounts created before Phase 10.

## Consequences

- **Positive:** Amounts are exact end to end. Totals reconcile by construction: the summary lines add up to the total, and the total equals the listed records (tested). The currency lock holds even if application code is bypassed.
- **Negative:** Changing currency requires deleting all finance data. Members typing grouped numbers ("1,000") get an error instead of a guess.
- **Follow-up:** OQ-19 decides multi-currency. If option (c) is chosen, a conversion source and a rate timestamp per converted figure need a new ADR. Owner to confirm the *assumptions* in items 4 and 7.
