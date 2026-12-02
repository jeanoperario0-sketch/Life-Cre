import { useState } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { ConflictDialog } from '@/components/shared/conflict-dialog'
import { FormField } from '@/components/shared/form-field'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatLocalDate, formatTime } from '@/lib/format'
import { todayIn, utcToWallTime, wallTimeToUtc } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import { MEAL_TYPES, mealSchema, useDeleteMeal, useMeals, useSaveMeal, type Meal } from './api'

const LABEL: Record<Meal['meal_type'], string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' }

/** FR-PHY-005 / US-025. A short note about a meal. No calories or nutrients (EX-05). */
export function MealPanel({ me }: { me: Me }) {
  const list = useMeals()
  const remove = useDeleteMeal()
  const [editing, setEditing] = useState<Meal | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing('new')}>
        <Plus aria-hidden />
        Add meal note
      </Button>
      {list.isPending ? (
        <LoadingState label="Loading meals" rows={2} />
      ) : list.error ? (
        <ErrorState title="Meals didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title="No meal notes yet" description="Jot down what you ate, if it helps you remember." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {list.data.slice(0, 6).map((m) => (
            <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">
                  {LABEL[m.meal_type]} · {m.description}
                </span>
                <span className="tabular text-muted-foreground">
                  {formatLocalDate(m.local_date, me.locale, 'short')} · {formatTime(m.eaten_at, me.time_zone, me.locale)}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${LABEL[m.meal_type].toLowerCase()} note`} onClick={() => setEditing(m)}>
                <Pencil aria-hidden />
              </Button>
              <ConfirmDelete
                what="meal note"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(m.id, { onSuccess: () => toast('Meal note deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
      {editing ? <MealDialog me={me} meal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

function MealDialog({ me, meal, onClose }: { me: Me; meal: Meal | null; onClose: () => void }) {
  const save = useSaveMeal()
  const [when] = useState(() => (meal ? utcToWallTime(meal.eaten_at, me.time_zone) : { date: todayIn(me.time_zone), time: utcToWallTime(new Date().toISOString(), me.time_zone).time }))
  const [type, setType] = useState<Meal['meal_type']>(meal?.meal_type ?? 'lunch')
  const [date, setDate] = useState(when.date)
  const [time, setTime] = useState(when.time)
  const [description, setDescription] = useState(meal?.description ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [conflict, setConflict] = useState<Meal | null>(null)

  const submit = (version?: number) => {
    const eatenAt = wallTimeToUtc(date, time, me.time_zone)
    const next: Record<string, string> = {}
    if (!eatenAt) next.eaten_at = 'Enter a date and a time.'
    if (!description.trim()) next.description = 'Describe what you ate.'
    setErrors(next)
    if (!eatenAt || Object.keys(next).length) return
    save.mutate(
      { meal_type: type, eaten_at: eatenAt, description: description.trim(), id: meal?.id, version: version ?? meal?.version },
      {
        onSuccess: () => {
          toast.success(meal ? 'Meal note updated' : 'Meal note saved')
          onClose()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'version_conflict') {
            const parsed = mealSchema.safeParse(error.current)
            if (parsed.success) setConflict(parsed.data)
            return
          }
          if (error instanceof ApiError && error.fields) setErrors(Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k, v[0]])))
          else setErrors({ form: errorMessage(error) })
        },
      },
    )
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <form
            noValidate
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <DialogHeader>
              <DialogTitle>{meal ? 'Edit meal note' : 'Add meal note'}</DialogTitle>
              <DialogDescription>A note for yourself. Nothing is counted or scored.</DialogDescription>
            </DialogHeader>
            {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
            <fieldset>
              <legend className="mb-2 font-bold">Meal</legend>
              <div role="radiogroup" aria-label="Meal" className="flex flex-wrap gap-2">
                {MEAL_TYPES.map((t) => (
                  <Button key={t} type="button" role="radio" aria-checked={type === t} variant={type === t ? 'default' : 'outline'} onClick={() => setType(t)}>
                    {LABEL[t]}
                  </Button>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Date" error={errors.eaten_at}>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </FormField>
              <FormField label="Time">
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </FormField>
            </div>
            <FormField label="What did you eat?" hint={`${description.length} / 1000`} error={errors.description}>
              <Textarea value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : 'Save meal note'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConflictDialog
        open={conflict !== null}
        mine={description}
        saved={conflict?.description ?? ''}
        onKeepMine={() => {
          const version = conflict?.version
          setConflict(null)
          submit(version)
        }}
        onKeepSaved={() => {
          setConflict(null)
          onClose()
        }}
      />
    </>
  )
}
