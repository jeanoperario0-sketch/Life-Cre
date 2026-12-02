import { useState } from 'react'
import { Link } from 'react-router'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate } from '@/lib/format'
import { CATEGORY_KIND, useFinanceSummary, useMoneyRecords, type MoneyRecord, type RecordKind } from './api'
import { money, monthLabel } from './money'
import { Bar, BudgetLine, MoneyTabs, MonthSwitcher, NotAdvice } from './parts'
import { RecordDialog } from './record-dialog'
import { useMonth } from './use-month'

/**
 * Money month view (wireframe §6.1; FR-FIN-001, 003, 004, 006). Spending and Income share the layout:
 * the month total, the ledger by category with each share printed, and the latest records.
 */
const WORDS = {
  expenses: { title: 'Money', total: 'Spent', add: 'Add expense', ledger: 'By category', empty: 'No expenses this month.', all: 'See all expenses', recent: 'Recent' },
  incomes: { title: 'Income', total: 'Received', add: 'Add income', ledger: 'By source', empty: 'No income recorded this month.', all: 'See all income', recent: 'Recent' },
} as const

export function MoneyPage() {
  return <MonthView kind="expenses" />
}

export function IncomePage() {
  return <MonthView kind="incomes" />
}

function MonthView({ kind }: { kind: RecordKind }) {
  const me = useMember()
  const words = WORDS[kind]
  const [month, setMonth, now] = useMonth()
  const summary = useFinanceSummary(month)
  const [editing, setEditing] = useState<MoneyRecord | null | 'new'>(null)
  const section = summary.data ? (kind === 'expenses' ? summary.data.spending : summary.data.income) : null
  const overall = kind === 'expenses' ? summary.data?.budgets.find((b) => b.category_id === null) : undefined
  const byCategory = new Map((kind === 'expenses' ? summary.data?.budgets ?? [] : []).filter((b) => b.category_id).map((b) => [b.category_id, b]))

  return (
    <>
      <MoneyTabs />
      <PageHeader
        title={words.title}
        actions={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden /> {words.add}
          </Button>
        }
      />
      <MonthSwitcher month={month} now={now} onChange={setMonth} />
      {summary.isPending ? (
        <LoadingState label="Loading this month" rows={4} />
      ) : summary.error ? (
        <ErrorState title="This month didn't load" error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)] lg:items-start">
          <section aria-labelledby="money-total" className="grid gap-6 rounded-2xl border bg-card p-5 shadow-raised md:p-6">
            <div className="grid gap-1.5">
              <h2 id="money-total" className="text-sm font-bold text-muted-foreground">
                {words.total}
                {month === now ? ' this month' : ` in ${monthLabel(month, me.locale)}`}
              </h2>
              <p className="tabular text-[clamp(2.25rem,7vw,3.75rem)] leading-none font-medium tracking-[-0.04em] text-foreground">{money(me, section!.total_minor)}</p>
              {overall ? <BudgetLine budget={overall} /> : null}
              {kind === 'incomes' && summary.data!.spending.total_minor > 0 ? (
                <p className="text-sm text-muted-foreground">
                  Spent <span className="tabular">{money(me, summary.data!.spending.total_minor)}</span> · difference{' '}
                  <span className="tabular">{money(me, summary.data!.income_minus_spending_minor)}</span>
                </p>
              ) : null}
            </div>
            {section!.count === 0 ? (
              <EmptyState
                title={words.empty}
                action={
                  <Button variant="secondary" onClick={() => setEditing('new')}>
                    {words.add}
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-3">
                <h2 className="font-heading text-lg font-bold">{words.ledger}</h2>
                <ul className="grid gap-4">
                  {section!.categories.map((c) => {
                    const budget = byCategory.get(c.category_id)
                    return (
                      <li key={c.category_id} className="grid gap-1.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 font-bold break-words">{c.name}</span>
                          <span className="tabular">{money(me, c.amount_minor)}</span>
                        </div>
                        <Bar label={`${c.name}: ${c.percent ?? 0}% of the month`} percent={c.percent ?? 0} />
                        {budget ? <BudgetLine budget={budget} /> : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </section>
          <RecentRecords kind={kind} month={month} onEdit={setEditing} allLabel={words.all} heading={words.recent} />
        </div>
      )}
      <p className="mt-6">
        <Link to={`/money/categories?kind=${CATEGORY_KIND[kind]}`} className="font-bold underline underline-offset-2">
          Manage categories
        </Link>
      </p>
      <NotAdvice />
      {editing ? <RecordDialog kind={kind} record={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function RecentRecords({ kind, month, onEdit, allLabel, heading }: { kind: RecordKind; month: string; onEdit: (r: MoneyRecord) => void; allLabel: string; heading: string }) {
  const records = useMoneyRecords(kind, month)
  const [all, setAll] = useState(false)
  if (records.isPending) return <LoadingState label="Loading records" rows={3} />
  if (records.error) return <ErrorState title="Records didn't load" error={records.error} onRetry={() => void records.refetch()} />
  const rows = records.data.pages.flatMap((p) => p.data)
  if (!rows.length) return null
  const shown = all ? rows : rows.slice(0, 5)
  return (
    <section aria-labelledby="money-recent" className="grid gap-3">
      <h2 id="money-recent" className="font-heading text-lg font-bold">
        {all ? 'All records this month' : heading}
      </h2>
      <RecordList records={shown} onEdit={onEdit} />
      {!all && (rows.length > 5 || records.hasNextPage) ? (
        <Button variant="outline" className="justify-self-start" onClick={() => setAll(true)}>
          {allLabel}
        </Button>
      ) : null}
      {all && records.hasNextPage ? (
        <Button variant="outline" className="justify-self-start" disabled={records.isFetchingNextPage} onClick={() => void records.fetchNextPage()}>
          Show more
        </Button>
      ) : null}
    </section>
  )
}

/** Date, what, amount: a plain ledger. Each row opens the record for editing. */
function RecordList({ records, onEdit }: { records: MoneyRecord[]; onEdit: (r: MoneyRecord) => void }) {
  const me = useMember()
  return (
    <ul className="divide-y rounded-xl border bg-card">
      {records.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            onClick={() => onEdit(r)}
            className="grid w-full grid-cols-[5.5rem_minmax(0,1fr)_auto] items-baseline gap-3 px-4 py-3 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="tabular text-sm text-muted-foreground">
              <span className="sr-only">Edit </span>
              {formatLocalDate(r.local_date, me.locale, 'short')}
            </span>
            <span className="min-w-0">
              <span className="block truncate">{r.note || r.category.name}</span>
              {r.note ? <span className="block truncate text-sm text-muted-foreground">{r.category.name}</span> : null}
            </span>
            <span className="tabular">{money(me, r.amount_minor)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
