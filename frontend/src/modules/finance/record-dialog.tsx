import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { FormError, Shell } from '@/components/shared/form-dialog'
import { useMember } from '@/app/guards'
import { fieldErrors } from '@/lib/field-errors'
import { todayIn } from '@/lib/zoned-time'
import { cn } from '@/lib/utils'
import { CATEGORY_KIND, useCategories, useDeleteRecord, useSaveCategory, useSaveRecord, type MoneyRecord, type RecordKind } from './api'
import { amountExample, exponentOf, minorToInput, normaliseAmount } from './money'

const WORDS = {
  expenses: { add: 'Add expense', edit: 'Edit expense', added: 'Expense added', saved: 'Expense saved', deleted: 'Expense deleted', what: 'expense', help: 'Record what you spent, in your account currency.' },
  incomes: { add: 'Add income', edit: 'Edit income', added: 'Income added', saved: 'Income saved', deleted: 'Income deleted', what: 'income record', help: 'Record money you received, in your account currency.' },
} as const

/** Amount with the currency code beside it and a decimal keypad on phones (wireframe §6.2). */
export function AmountInput({ value, onChange, ...rest }: { value: string; onChange: (v: string) => void } & Record<string, unknown>) {
  const me = useMember()
  return (
    <div className="flex items-stretch overflow-hidden rounded-md border border-input bg-background focus-within:ring-3 focus-within:ring-ring/50">
      <span aria-hidden className="tabular flex items-center bg-muted px-3 text-sm font-bold text-muted-foreground">
        {me.currency}
      </span>
      <input
        {...rest}
        inputMode={exponentOf(me) === 0 ? 'numeric' : 'decimal'}
        autoComplete="off"
        placeholder={amountExample(exponentOf(me))}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="tabular h-11 min-w-0 flex-1 bg-transparent px-3 text-lg outline-none"
      />
    </div>
  )
}

export function RecordDialog({ kind, record, onClose }: { kind: RecordKind; record: MoneyRecord | null; onClose: () => void }) {
  const me = useMember()
  const words = WORDS[kind]
  const categories = useCategories(CATEGORY_KIND[kind])
  const save = useSaveRecord(kind)
  const remove = useDeleteRecord(kind)
  const today = todayIn(me.time_zone)
  const [amount, setAmount] = useState(record ? minorToInput(record.amount_minor, exponentOf(me)) : '')
  const [categoryId, setCategoryId] = useState(record?.category.id ?? '')
  const [date, setDate] = useState(record?.local_date ?? today)
  const [note, setNote] = useState(record?.note ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const chosen = categoryId || categories.data?.[0]?.id || ''

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const parsed = normaliseAmount(amount, exponentOf(me), me.currency, me.locale)
    const local: Record<string, string> = {}
    if ('error' in parsed) local.amount = parsed.error
    if (!chosen) local.category_id = 'Choose a category.'
    if (date > today) local.local_date = "You can't record a future date."
    setErrors(local)
    if (Object.keys(local).length || 'error' in parsed) return
    save.mutate(
      { id: record?.id, version: record?.version, input: { category_id: chosen, amount: parsed.value, local_date: date, note: note.trim() || null } },
      {
        onSuccess: () => {
          toast.success(record ? words.saved : words.added)
          onClose()
        },
        onError: (error) => setErrors(fieldErrors(error)),
      },
    )
  }

  return (
    <Shell title={record ? words.edit : words.add} description={words.help} onClose={onClose}>
      <form noValidate onSubmit={submit} className="grid gap-4">
        <FormField label="Amount" error={errors.amount}>
          <AmountInput value={amount} onChange={setAmount} autoFocus />
        </FormField>
        <CategoryPicker kind={kind} value={chosen} onChange={setCategoryId} error={errors.category_id} />
        <FormField label="Date" error={errors.local_date}>
          <Input type="date" value={date} max={today} required onChange={(e) => setDate(e.target.value)} />
        </FormField>
        <FormField label="Note (optional)" error={errors.note}>
          <Textarea value={note} maxLength={1000} rows={2} onChange={(e) => setNote(e.target.value)} />
        </FormField>
        <FormError message={errors.form} />
        <DialogFooter className="items-center">
          {record ? (
            <span className="mr-auto">
              <ConfirmDelete
                what={words.what}
                disabled={remove.isPending}
                onConfirm={() =>
                  remove.mutate(record.id, {
                    onSuccess: () => {
                      toast.success(words.deleted)
                      onClose()
                    },
                    onError: (error) => setErrors(fieldErrors(error)),
                  })
                }
              />
            </span>
          ) : null}
          <Button type="submit" disabled={save.isPending}>
            {record ? 'Save changes' : words.add}
          </Button>
        </DialogFooter>
      </form>
    </Shell>
  )
}

/** Category chips as one radio group, plus "+ New category" in place (wireframe §6.2). */
function CategoryPicker({ kind, value, onChange, error }: { kind: RecordKind; value: string; onChange: (id: string) => void; error?: string }) {
  const id = useId()
  const categories = useCategories(CATEGORY_KIND[kind])
  const create = useSaveCategory()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [addError, setAddError] = useState<string>()

  const add = () => {
    if (!name.trim()) return setAddError('Name the category.')
    create.mutate(
      { kind: CATEGORY_KIND[kind], name: name.trim() },
      {
        onSuccess: (res) => {
          onChange(res.data.id)
          setAdding(false)
          setName('')
          setAddError(undefined)
        },
        onError: (e) => setAddError(fieldErrors(e).name ?? fieldErrors(e).form),
      },
    )
  }

  return (
    <fieldset className="grid gap-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-1.5 text-sm font-bold">Category</legend>
      <div role="radiogroup" aria-label="Category" className="flex flex-wrap gap-2">
        {(categories.data ?? []).map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={value === c.id}
            onClick={() => onChange(c.id)}
            className={cn(
              'min-h-9 rounded-full border border-input px-3.5 text-sm font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              value === c.id ? 'border-night bg-night text-white dark:text-background' : 'bg-background hover:bg-muted',
            )}
          >
            {c.name}
          </button>
        ))}
        {!adding ? (
          <Button type="button" variant="ghost" size="sm" className="min-h-9" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> New category
          </Button>
        ) : null}
      </div>
      {adding ? (
        <div className="flex flex-wrap items-start gap-2">
          <FormField label="New category name" error={addError} className="min-w-0 flex-1">
            <Input
              value={name}
              maxLength={40}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  add()
                }
              }}
            />
          </FormField>
          <div className="flex gap-2 sm:mt-7">
            <Button type="button" variant="secondary" disabled={create.isPending} onClick={add}>
              Add
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}
