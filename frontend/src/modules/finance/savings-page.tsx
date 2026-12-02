import { useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatLocalDate } from '@/lib/format'
import { fieldErrors } from '@/lib/field-errors'
import { todayIn } from '@/lib/zoned-time'
import { useContribute, useDeleteContribution, useGoalAction, useSaveGoal, useSavingsGoal, useSavingsGoals, type SavingsGoal } from './api'
import { exponentOf, minorToInput, money, normaliseAmount } from './money'
import { MoneyTabs, NotAdvice } from './parts'
import { AmountInput } from './record-dialog'

/** Savings goals and contributions (FR-FIN-005, US-105). Progress comes from the contributions, rounded down. */
type Editing = { mode: 'goal'; goal: SavingsGoal | null } | { mode: 'open'; id: string } | null

export function SavingsPage() {
  const [archived, setArchived] = useState(false)
  const goals = useSavingsGoals(archived)
  const [editing, setEditing] = useState<Editing>(null)

  return (
    <>
      <MoneyTabs />
      <PageHeader
        title="Savings"
        description="Set a target, then add what you put aside. Life OS keeps the record; the money stays where it is."
        actions={
          <Button onClick={() => setEditing({ mode: 'goal', goal: null })}>
            <Plus aria-hidden /> New goal
          </Button>
        }
      />
      {goals.isPending ? (
        <LoadingState label="Loading savings goals" rows={3} />
      ) : goals.error ? (
        <ErrorState title="Savings goals didn't load" error={goals.error} onRetry={() => void goals.refetch()} />
      ) : !goals.data.length ? (
        archived ? (
          <p className="text-muted-foreground">No archived goals.</p>
        ) : (
          <EmptyState title="No savings goals yet" description="Name what you're saving for and how much you need." action={<Button onClick={() => setEditing({ mode: 'goal', goal: null })}>New goal</Button>} />
        )
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {goals.data.map((g) => (
            <GoalCard key={g.id} goal={g} onOpen={() => setEditing({ mode: 'open', id: g.id })} />
          ))}
        </ul>
      )}
      <Button variant="outline" className="mt-8" aria-pressed={archived} onClick={() => setArchived((a) => !a)}>
        {archived ? 'Show current goals' : 'Show archived goals'}
      </Button>
      <NotAdvice />
      {editing?.mode === 'goal' ? <GoalDialog goal={editing.goal} onClose={() => setEditing(null)} /> : null}
      {editing?.mode === 'open' ? <GoalDetail id={editing.id} onEdit={(goal) => setEditing({ mode: 'goal', goal })} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function Progress({ goal }: { goal: SavingsGoal }) {
  const me = useMember()
  return (
    <div className="grid gap-1.5">
      <div role="progressbar" aria-label={`${goal.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={goal.percent} className="h-2.5 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full bg-lagoon motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${goal.percent}%` }} />
      </div>
      <p className="text-sm text-muted-foreground">
        <span className="tabular font-bold text-foreground">{goal.percent}%</span> · <span className="tabular">{money(me, goal.saved_minor)}</span> of{' '}
        <span className="tabular">{money(me, goal.target_amount_minor)}</span>
        {goal.reached ? ' · target reached' : null}
      </p>
    </div>
  )
}

function GoalCard({ goal, onOpen }: { goal: SavingsGoal; onOpen: () => void }) {
  const me = useMember()
  return (
    <li className="grid gap-3 rounded-xl border bg-card p-4 shadow-raised">
      <div>
        <h2 className="font-heading text-xl font-bold break-words">{goal.name}</h2>
        <p className="text-sm text-muted-foreground">{goal.target_date ? `By ${formatLocalDate(goal.target_date, me.locale)}` : 'No target date'}</p>
      </div>
      <Progress goal={goal} />
      <Button variant="secondary" size="sm" className="justify-self-start" onClick={onOpen} aria-label={`Open ${goal.name}`}>
        Open
      </Button>
    </li>
  )
}

function GoalDialog({ goal, onClose }: { goal: SavingsGoal | null; onClose: () => void }) {
  const me = useMember()
  const save = useSaveGoal()
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? minorToInput(goal.target_amount_minor, exponentOf(me)) : '')
  const [date, setDate] = useState(goal?.target_date ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = normaliseAmount(target, exponentOf(me), me.currency, me.locale)
    const local: Record<string, string> = {}
    if (!name.trim()) local.name = 'Name the goal.'
    if ('error' in parsed) local.target_amount = parsed.error
    setErrors(local)
    if (Object.keys(local).length || 'error' in parsed) return
    save.mutate(
      { id: goal?.id, version: goal?.version, input: { name: name.trim(), target_amount: parsed.value, target_date: date || null } },
      {
        onSuccess: () => {
          toast.success(goal ? 'Goal saved' : 'Goal added')
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  }
  return (
    <Shell title={goal ? 'Edit goal' : 'New savings goal'} description="A name, the amount you need, and a date if you have one." onClose={onClose}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <FormField label="Name" error={errors.name}>
          <Input value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label="Target amount" error={errors.target_amount}>
          <AmountInput value={target} onChange={setTarget} />
        </FormField>
        <FormField label="Target date (optional)" error={errors.target_date}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </FormField>
        <FormError message={errors.form} />
        <DialogFooter>
          <Button type="submit" disabled={save.isPending}>
            {goal ? 'Save changes' : 'Add goal'}
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}

function GoalDetail({ id, onEdit, onClose }: { id: string; onEdit: (goal: SavingsGoal) => void; onClose: () => void }) {
  const me = useMember()
  const goal = useSavingsGoal(id)
  const action = useGoalAction()
  const removeContribution = useDeleteContribution()
  const contribute = useContribute()
  const today = todayIn(me.time_zone)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [errors, setErrors] = useState<Record<string, string>>({})

  if (goal.isPending || goal.error) {
    return (
      <Shell title="Savings goal" description="Loading" onClose={onClose}>
        {goal.error ? <ErrorState title="This goal didn't load" error={goal.error} onRetry={() => void goal.refetch()} /> : <LoadingState label="Loading goal" rows={3} />}
      </Shell>
    )
  }
  const g = goal.data
  const add = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = normaliseAmount(amount, exponentOf(me), me.currency, me.locale)
    if ('error' in parsed) return setErrors({ amount: parsed.error })
    if (date > today) return setErrors({ local_date: "You can't record a future date." })
    contribute.mutate(
      { goalId: g.id, input: { amount: parsed.value, local_date: date, note: null } },
      {
        onSuccess: () => {
          toast.success('Contribution added')
          setAmount('')
          setErrors({})
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  }
  const run = (kind: 'archive' | 'restore' | 'delete', done: string) =>
    action.mutate(
      { id: g.id, action: kind },
      {
        onSuccess: () => {
          toast.success(done)
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )

  return (
    <Shell title={g.name} description={g.target_date ? `Target date ${formatLocalDate(g.target_date, me.locale)}` : 'No target date'} onClose={onClose} wide>
      <div className="grid gap-5">
        <Progress goal={g} />
        {g.archived_at ? (
          <p className="text-sm text-muted-foreground">This goal is archived. Restore it to add to it.</p>
        ) : (
          <form noValidate onSubmit={add} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-start">
            <FormField label="Add a contribution" error={errors.amount}>
              <AmountInput value={amount} onChange={setAmount} />
            </FormField>
            <FormField label="Date" error={errors.local_date}>
              <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
            </FormField>
            <Button type="submit" className="sm:mt-7" disabled={contribute.isPending}>
              Add
            </Button>
          </form>
        )}
        <FormError message={errors.form} />
        <section aria-labelledby="contributions-heading" className="grid gap-2">
          <h3 id="contributions-heading" className="font-heading font-bold">
            Contributions
          </h3>
          {g.contributions?.length ? (
            <ul className="divide-y rounded-xl border">
              {g.contributions.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="tabular w-24 text-sm text-muted-foreground">{formatLocalDate(c.local_date, me.locale, 'short')}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{c.note}</span>
                  <span className="tabular">{money(me, c.amount_minor)}</span>
                  <ConfirmDelete what="contribution" disabled={removeContribution.isPending} onConfirm={() => removeContribution.mutate(c.id, { onSuccess: () => toast.success('Contribution deleted') })} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing added yet.</p>
          )}
        </section>
        <DialogFooter className="flex-wrap items-center">
          <span className="mr-auto">
            <ConfirmDelete what="savings goal" disabled={action.isPending} onConfirm={() => run('delete', 'Goal deleted')} />
          </span>
          {g.archived_at ? (
            <Button variant="outline" onClick={() => run('restore', 'Goal restored')}>
              Restore
            </Button>
          ) : (
            <Button variant="outline" onClick={() => run('archive', 'Goal archived')}>
              Archive
            </Button>
          )}
          <Button variant="secondary" onClick={() => onEdit(g)}>
            Edit goal
          </Button>
        </DialogFooter>
      </div>
    </Shell>
  )
}
