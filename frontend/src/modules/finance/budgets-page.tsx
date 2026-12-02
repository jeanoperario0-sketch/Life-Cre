import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/shared/form-field'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { fieldErrors } from '@/lib/field-errors'
import { useBudgets, useCategories, useRemoveBudget, useSetBudget, type BudgetStatus } from './api'
import { exponentOf, minorToInput, money, monthLabel, normaliseAmount } from './money'
import { BudgetLine, BudgetMeter, MoneyTabs, MonthSwitcher, NotAdvice } from './parts'
import { AmountInput } from './record-dialog'
import { useMonth } from './use-month'

/**
 * Monthly budgets, overall and per category (FR-FIN-004, US-104). A budget carries on month to month;
 * changing it applies from this month on, so past months keep their figures.
 */
type Row = { categoryId: string | null; name: string; budget: BudgetStatus | undefined }
type Editing = Row | null

export function BudgetsPage() {
  const me = useMember()
  const [month, setMonth, now] = useMonth()
  const budgets = useBudgets(month)
  const categories = useCategories('expense')
  const [editing, setEditing] = useState<Editing>(null)
  const past = month < now

  const rows: Row[] = [
    { categoryId: null, name: 'Overall', budget: budgets.data?.find((b) => b.category_id === null) },
    ...(categories.data ?? []).map((c) => ({ categoryId: c.id, name: c.name, budget: budgets.data?.find((b) => b.category_id === c.id) })),
  ]

  return (
    <>
      <MoneyTabs />
      <PageHeader title="Budgets" description="Set a monthly limit for all spending or for a category. Spending starts again from zero each month." />
      <MonthSwitcher month={month} now={now} onChange={setMonth} />
      {past ? <p className="mb-4 text-sm text-muted-foreground">Budgets for {monthLabel(month, me.locale)} as they were. You can change budgets from this month on.</p> : null}
      {budgets.isPending || categories.isPending ? (
        <LoadingState label="Loading budgets" rows={4} />
      ) : budgets.error || categories.error ? (
        <ErrorState title="Budgets didn't load" error={budgets.error ?? categories.error} onRetry={() => void Promise.all([budgets.refetch(), categories.refetch()])} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows
            .filter((r) => !past || r.budget)
            .map((r) => (
              <li key={r.categoryId ?? 'overall'} className="grid gap-2 rounded-xl border bg-card p-4 shadow-raised">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="min-w-0 font-heading text-lg font-bold break-words">{r.name}</h2>
                  {r.budget ? <span className="tabular">{money(me, r.budget.spent_minor)} spent</span> : null}
                </div>
                {r.budget ? (
                  <>
                    <BudgetMeter budget={r.budget} name={r.name} />
                    <BudgetLine budget={r.budget} />
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">No budget</p>
                )}
                {!past ? (
                  <Button variant={r.budget ? 'outline' : 'secondary'} size="sm" className="justify-self-start" onClick={() => setEditing(r)} aria-label={r.budget ? `Change budget for ${r.name}` : `Set budget for ${r.name}`}>
                    {r.budget ? 'Change budget' : 'Set budget'}
                  </Button>
                ) : null}
              </li>
            ))}
        </ul>
      )}
      {past && budgets.data?.length === 0 ? <p className="text-muted-foreground">No budgets in {monthLabel(month, me.locale)}.</p> : null}
      <NotAdvice />
      {editing ? <BudgetDialog row={editing} month={month} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function BudgetDialog({ row, month, onClose }: { row: Row; month: string; onClose: () => void }) {
  const me = useMember()
  const set = useSetBudget()
  const remove = useRemoveBudget()
  const [amount, setAmount] = useState(row.budget ? minorToInput(row.budget.amount_minor, exponentOf(me)) : '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const sameMonth = row.budget?.effective_from_month === month

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = normaliseAmount(amount, exponentOf(me), me.currency, me.locale)
    if ('error' in parsed) return setErrors({ amount: parsed.error })
    set.mutate(
      { category_id: row.categoryId, amount: parsed.value, ...(sameMonth ? { version: row.budget!.version } : {}) },
      {
        onSuccess: () => {
          toast.success('Budget saved')
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  }

  return (
    <Shell title={`Budget: ${row.name}`} description={`A monthly limit from ${monthLabel(month, me.locale)} on. Earlier months keep their budget.`} onClose={onClose}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <FormField label="Monthly budget" error={errors.amount}>
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </FormField>
        <FormError message={errors.form ?? errors.category_id ?? errors.version} />
        <DialogFooter className="items-center">
          {row.budget ? (
            <Button
              type="button"
              variant="ghost"
              className="mr-auto text-destructive"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(row.budget!.id, {
                  onSuccess: () => {
                    toast.success('Budget removed')
                    onClose()
                  },
                  onError: (error) => setErrors(fieldErrors(error)),
                })
              }
            >
              Remove budget
            </Button>
          ) : null}
          <Button type="submit" disabled={set.isPending}>
            Save budget
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}
