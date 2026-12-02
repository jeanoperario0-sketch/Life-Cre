# 10 — Finance Rules (Phase 10)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-12-02 |
| Code | `backend/app/Domain/Finance`, `Domain/Shared/Money`; `frontend/src/modules/finance` |
| Decisions | ADR-0021; ERD §1.3, §5.13 |
| Contract | `docs/api/openapi.yaml`, tag Finance |

Money is recordkeeping and budgeting in one account currency. It does not connect to banks or payment providers and gives no investment, tax or financial advice (EX-03, EX-04). Each rule names the test that proves it.

## 1. Scope

Built:

- expenses and expense categories (FR-FIN-001, FR-FIN-002);
- income and income sources (FR-FIN-003);
- monthly budgets, overall and per category (FR-FIN-004);
- savings goals and contributions (FR-FIN-005);
- monthly summary for any month (FR-FIN-006);
- currency lock and the erase path (FR-FIN-007);
- export and deletion;
- "Spent this month" on Today.

Not built:

- bills and bill reminders (no SRS requirement; CR-04);
- CSV import (FR-FIN-008, Later);
- multi-currency or conversion (OQ-19 open);
- bank or payment connections (EX-03).

## 2. Money values

| Rule | Implementation | Test |
|---|---|---|
| Stored as `bigint` minor units with a 3-letter code; no float, real or money types | Migration `2026_12_03_100000_create_finance_tables` | `FinanceTest` "stores amounts as exact minor units…" |
| Decimal places from ISO 4217 (JPY 0, USD 2, KWD 3, CLF 4); codes without a minor unit cannot be the account currency | `Shared\Money\Currency`, `AccountDefaults::isCurrency` | `MoneyTest`, `FinanceTest` "uses the currency exponent…", "refuses a currency change…" (XAU) |
| Input is a decimal string; extra decimals are refused with an example, never rounded | `Shared\Money\Amount::parse` | `MoneyTest` "refuses, never rounds…" |
| Range 0.01 (one minor unit) to 999,999,999,999,999 minor units | `Amount::parse`, database CHECK | `MoneyTest` "accepts the largest amount…" |
| Responses give `amount_minor` and the same value as an exact decimal string | `Amount::decimal`, `MoneyRecordResource` | `MoneyTest` "formats minor units back…" |
| Percentages are whole numbers rounded down, with exact integer arithmetic; savings capped at 100 | `Amount::percent`, `SavingsGoalResource` | `MoneyTest` "rounds percentages down…", `FinanceTest` savings |
| The app never converts an amount to a float | `modules/finance/money.ts` (string parsing), `formatMoney` (decimal string to `Intl`) | `money.test.ts`, `finance.test.tsx` |

## 3. Currency

- Every finance row has `currency`, set by the server from the account. A `currency` sent by the client is ignored.
- A composite foreign key to `users(id, currency)`:
  - makes a row in another currency impossible;
  - with `ON UPDATE RESTRICT`, makes a currency change impossible while rows exist.
- `PATCH /me` explains the refusal with `currency_locked`: "Your money records are in EUR. To use another currency, export your data, then delete your money records."
- `POST /finance/erase` deletes every finance row in one transaction:
  - needs the current password, plus the code when two-step is on;
  - rate-limited to 5 a minute;
  - afterwards the currency can change.
- No code adds amounts in different currencies. The monthly summary refuses to run if a month ever holds two currencies.

Tests: `FinanceTest` "refuses a currency change while money records exist…", "never adds amounts in different currencies".

## 4. Dates and periods

- A record's `local_date` defaults to today in the member's time zone. Future dates are refused (`future_date`). Any past date is allowed.
- A spending period is a calendar month of local dates. The summary, budgets and Today use the same `Month` value object.
- 16:30 UTC on 31 December is 1 January in Manila: a record made then lands in January. The current month changes at local midnight.
- 29 February 2028 belongs to February. 29 February 2027 is not a date and is refused.

Tests: `FinanceTest` "puts records on the right side of month boundaries…", `MoneyTest` "treats a spending period as a calendar month…".

## 5. Aggregation and reconciliation

- `GET /finance/summary?month=YYYY-MM` returns:
  - spending and income totals;
  - category lines, largest first;
  - `income_minus_spending_minor`, which can be negative;
  - the budgets in effect for that month.
- Category lines add up to the total. The total equals the sum of `GET /expenses?month=` for the same month. A budget's `spent_minor` equals its category line; the overall budget's equals the spending total.
- Sums run in PostgreSQL `numeric` and are converted to integers only when they fit exactly.
- A savings goal's `saved_minor` equals the sum of its contributions. Deleting a contribution recomputes it.

Tests: `FinanceTest` "summarises any month with totals that reconcile…", "reconciles exactly on many small amounts and near the largest totals", "tracks budgets…", "computes savings progress…".

## 6. Budgets

- A budget applies from its month until a later change for the same category. Setting one changes this month or a later month only.
- The status of a budget:
  - `under` with `remaining_minor`;
  - `reached`;
  - `over` with `over_minor`.
- The interface shows the state as an icon and words ("⚠ ₱20.00 over"), never colour alone.
- Removing a budget removes it from every month. Deleting a category removes its budgets.

## 7. Categories

- Defaults are created on first use:
  - expense: Food, Transport, Home, Health, Other;
  - income: Salary, Other.
- Names are unique per kind, case-insensitive. A rename shows on every record.
- Deleting a category with records needs `replacement_id` of the same kind. The records move with their versions increased, in one transaction. The last category of a kind stays.

Test: `FinanceTest` "renames, adds and deletes categories…".

## 8. Ownership and privacy

| Rule | Implementation | Test |
|---|---|---|
| Every route is owner-scoped; another member's id returns 404 | `OwnedModel` scope, `OwnedRecordPolicy` for all six models | `FinanceTest` "keeps member A's money records away from member B" |
| Another member's category id cannot be used for a record, a budget or a replacement; the database composite keys `(id, owner_id, kind)` also refuse it | `RecordMoney::category`, `ManageBudgets::set`, `ManageCategories::delete`; migration FKs | same test |
| Notes and amounts never appear in logs or error responses | Redaction processor; validation messages never echo input | `PrivacyAndTransportTest` "never writes member content to logs…", `FinanceTest` "keeps money notes out of error responses" |
| Writes that touch several rows run in one transaction (category move, budget upsert, contribution with goal lock, erase) | `DB::transaction` in the actions | `FinanceTest` |

## 9. Export and deletion

- The account export has a `finance/` section with JSON and CSV for categories, expenses, income, budgets, savings goals and contributions.
- Each amount appears as `amount_minor` with its currency and as a decimal string. Category and goal names are included.
- CSV cells that a spreadsheet would run as a formula (starting with `=`, `+`, `-`, `@`) are prefixed with an apostrophe. JSON keeps the text as written.
- Deleting a record is permanent. Account deletion cascades every finance row. `POST /finance/erase` deletes only money data.

Tests: `FinanceTest` "exports finance records…", `ExportAndDeletionTest` (archive contents, coverage, account deletion leaves no rows).

## 10. Wording

- Money copy describes records and budgets only. Every Money page says: "Money is for keeping your own records and budgets. It doesn't connect to banks, move money or give financial advice."
- Savings copy: "Life OS keeps the record; the money stays where it is."
