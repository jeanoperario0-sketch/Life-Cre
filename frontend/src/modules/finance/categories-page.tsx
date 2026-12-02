import { useId, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FormField } from '@/components/shared/form-field'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { ErrorState, LoadingState } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { fieldErrors } from '@/lib/field-errors'
import { cn } from '@/lib/utils'
import { useCategories, useDeleteCategory, useEraseFinance, useSaveCategory, type CategoryKind, type FinanceCategory } from './api'
import { NotAdvice } from './parts'

/** Categories and income sources (wireframe §6.3; FR-FIN-002, FR-FIN-003, FR-FIN-007). */
const KINDS: [CategoryKind, string][] = [
  ['expense', 'Expense categories'],
  ['income', 'Income sources'],
]
const RECORDS = { expense: ['expense', 'expenses'], income: ['income record', 'income records'] } as const

type Editing = { mode: 'name'; category: FinanceCategory | null } | { mode: 'delete'; category: FinanceCategory } | null

export function CategoriesPage() {
  const [params, setParams] = useSearchParams()
  const kind: CategoryKind = params.get('kind') === 'income' ? 'income' : 'expense'
  const list = useCategories(kind)
  const [editing, setEditing] = useState<Editing>(null)

  return (
    <>
      <Link to={kind === 'income' ? '/money/income' : '/money'} className="mb-4 inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" /> Back to Money
      </Link>
      <PageHeader
        title="Categories"
        description="Rename or remove categories. Removing one moves its records to another, so nothing is lost."
        actions={
          <Button onClick={() => setEditing({ mode: 'name', category: null })}>
            <Plus aria-hidden /> New category
          </Button>
        }
      />
      <div role="radiogroup" aria-label="Show" className="mb-5 inline-flex flex-wrap gap-1 rounded-xl bg-muted p-1">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setParams(k === 'expense' ? {} : { kind: k }, { replace: true })}
            className={cn('min-h-8 rounded-lg px-3 text-sm font-bold text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50', kind === k && 'bg-card text-foreground shadow-raised')}
          >
            {label}
          </button>
        ))}
      </div>
      {list.isPending ? (
        <LoadingState label="Loading categories" rows={4} />
      ) : list.error ? (
        <ErrorState title="Categories didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {list.data.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold break-words">{c.name}</p>
                <p className="tabular text-sm text-muted-foreground">{c.record_count === 1 ? `1 ${RECORDS[kind][0]}` : `${c.record_count} ${RECORDS[kind][1]}`}</p>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Rename ${c.name}`} onClick={() => setEditing({ mode: 'name', category: c })}>
                <Pencil aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`} disabled={list.data.length <= 1} onClick={() => setEditing({ mode: 'delete', category: c })}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <EraseSection />
      <NotAdvice />
      {editing?.mode === 'name' ? <NameDialog kind={kind} category={editing.category} onClose={() => setEditing(null)} /> : null}
      {editing?.mode === 'delete' ? <DeleteDialog category={editing.category} others={(list.data ?? []).filter((c) => c.id !== editing.category.id)} onClose={() => setEditing(null)} /> : null}
    </>
  )
}

function NameDialog({ kind, category, onClose }: { kind: CategoryKind; category: FinanceCategory | null; onClose: () => void }) {
  const save = useSaveCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return setErrors({ name: 'Name the category.' })
    save.mutate(
      { id: category?.id, version: category?.version, kind, name: name.trim() },
      {
        onSuccess: () => {
          toast.success(category ? 'Category renamed' : 'Category added')
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  }
  return (
    <Shell title={category ? 'Rename category' : 'New category'} description={category ? 'The new name shows on every record in it.' : 'Up to 40 characters.'} onClose={onClose}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <FormField label="Name" error={errors.name}>
          <Input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormError message={errors.form} />
        <DialogFooter>
          <Button type="submit" disabled={save.isPending}>
            {category ? 'Rename' : 'Add category'}
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}

/** "Move 5 expenses to: [ Other ▾ ] [ Move and delete ]" (wireframe §6.3, US-101 AC3). */
function DeleteDialog({ category, others, onClose }: { category: FinanceCategory; others: FinanceCategory[]; onClose: () => void }) {
  const id = useId()
  const remove = useDeleteCategory()
  const [target, setTarget] = useState(others.find((c) => c.name === 'Other')?.id ?? others[0]?.id ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const n = category.record_count
  const what = n === 1 ? `1 ${RECORDS[category.kind][0]}` : `${n} ${RECORDS[category.kind][1]}`
  const confirm = () =>
    remove.mutate(
      { id: category.id, replacementId: n > 0 ? target : null },
      {
        onSuccess: (res) => {
          toast.success(res.data.moved ? `Category deleted. ${what} moved.` : 'Category deleted')
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  return (
    <Shell title={`Delete ${category.name}?`} description={n > 0 ? `Its ${what} move to the category you choose.` : "It has no records. This can't be undone."} onClose={onClose}>
      <div className="grid gap-4">
        {n > 0 ? (
          <div className="grid gap-1.5">
            <Label htmlFor={id} className="font-bold">
              Move {what} to
            </Label>
            <select
              id={id}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              aria-invalid={errors.replacement_id ? true : undefined}
              className="h-10 rounded-md border border-input bg-background px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {others.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {errors.replacement_id ? <p className="text-sm font-bold text-destructive">{errors.replacement_id}</p> : null}
          </div>
        ) : null}
        <FormError message={errors.form} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={confirm}>
            {n > 0 ? 'Move and delete' : 'Delete category'}
          </Button>
        </DialogFooter>
      </div>
    </Shell>
  )
}

/**
 * FR-FIN-007: the account currency is fixed while money records exist. The way out is export, then delete
 * everything here, then change the currency in Settings.
 */
function EraseSection() {
  const me = useMember()
  const [open, setOpen] = useState(false)
  return (
    <section aria-labelledby="erase-heading" className="mt-10 grid max-w-prose gap-2 rounded-xl border border-destructive/40 p-4">
      <h2 id="erase-heading" className="font-heading text-lg font-bold">
        Delete all money records
      </h2>
      <p className="text-sm text-muted-foreground">
        Your money records are in {me.currency}, and the account currency can&apos;t change while they exist. To start over in another currency, export your data
        first, delete all money records here, then change the currency in{' '}
        <Link to="/settings" className="font-bold underline underline-offset-2">
          Settings
        </Link>
        .
      </p>
      <Button variant="destructive" className="justify-self-start" onClick={() => setOpen(true)}>
        Delete all money records
      </Button>
      {open ? <EraseDialog onClose={() => setOpen(false)} /> : null}
    </section>
  )
}

function EraseDialog({ onClose }: { onClose: () => void }) {
  const me = useMember()
  const erase = useEraseFinance()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    erase.mutate(
      { current_password: password, ...(me.two_factor_enabled ? { code } : {}) },
      {
        onSuccess: () => {
          toast.success('All money records deleted')
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  }
  return (
    <Shell title="Delete all money records?" description="Expenses, income, categories, budgets and savings goals are deleted for good. Export first if you want a copy." onClose={onClose}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <FormField label="Current password" error={errors.current_password}>
          <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        {me.two_factor_enabled ? (
          <FormField label="Code from your authenticator app" error={errors.code}>
            <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
          </FormField>
        ) : null}
        <FormError message={errors.form} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={erase.isPending || !password}>
            Delete everything
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}
