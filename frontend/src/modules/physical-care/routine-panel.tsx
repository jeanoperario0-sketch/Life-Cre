import { useState } from 'react'
import { ArrowDown, ArrowUp, Bell, Plus, Settings2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { ReminderTimes } from '@/components/shared/reminder-times'
import { EmptyState, ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatWallTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { todayIn } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import {
  TIMES_OF_DAY,
  useAddStep,
  useArchiveRoutine,
  useCareRoutines,
  useCreateRoutine,
  useDeleteRoutine,
  useRemoveStep,
  useRenameStep,
  useReorderSteps,
  useSetReminders,
  useToggleStep,
  useUpdateRoutine,
  type CareRoutine,
  type TimeOfDay,
} from './routine-api'

const TIME_LABEL: Record<TimeOfDay, string> = { morning: 'Morning', midday: 'Midday', evening: 'Evening', night: 'Night', any: 'Any time' }
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]

/** ISO weekday 1..7 to a short local name (2024-01-01 was a Monday). */
function dayName(iso: number, locale: string, style: 'short' | 'long' = 'short'): string {
  return new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, iso)))
}

function scheduleLabel(days: number[], locale: string): string {
  if (days.length === 7) return 'Every day'
  return days.map((d) => dayName(d, locale)).join(', ')
}

/** FR-PHY-004 / US-024. Today's checklist; completion comes from the server. */
export function RoutinePanel({ me }: { me: Me }) {
  const today = todayIn(me.time_zone)
  const list = useCareRoutines(today)
  const [editing, setEditing] = useState<CareRoutine | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing('new')}>
        <Plus aria-hidden />
        New routine
      </Button>
      {list.isPending ? (
        <LoadingState label="Loading routines" rows={2} />
      ) : list.error ? (
        <ErrorState title="Routines didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title="No routines yet" description="Make a checklist for skincare, hygiene or anything you do in steps." />
      ) : (
        <ul className="space-y-3">
          {list.data.map((r) => (
            <RoutineCard key={r.id} routine={r} date={today} locale={me.locale} onManage={() => setEditing(r)} />
          ))}
        </ul>
      )}
      {editing === 'new' ? <NewRoutineDialog locale={me.locale} onClose={() => setEditing(null)} /> : null}
      {editing && editing !== 'new' ? (
        <ManageRoutineDialog routine={list.data?.find((r) => r.id === editing.id) ?? editing} locale={me.locale} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  )
}

function RoutineCard({ routine, date, locale, onManage }: { routine: CareRoutine; date: string; locale: string; onManage: () => void }) {
  const toggle = useToggleStep(date)
  const { checked, total, percent } = routine.completion
  const headingId = `routine-${routine.id}`

  return (
    <li className="rounded-lg border p-3" aria-labelledby={headingId}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="font-bold">
            {routine.name}
          </h3>
          <p className="text-sm text-muted-foreground">
            {TIME_LABEL[routine.time_of_day]} · {scheduleLabel(routine.weekdays, locale)}
            {routine.scheduled ? '' : ' · Not planned for today'}
          </p>
          {routine.reminder_times.length ? (
            <p className="tabular flex items-center gap-1 text-sm text-muted-foreground">
              <Bell aria-hidden className="size-3.5" />
              <span>Reminders at {routine.reminder_times.map((t) => formatWallTime(t, locale)).join(', ')}</span>
            </p>
          ) : null}
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={`Manage ${routine.name}`} onClick={onManage}>
          <Settings2 aria-hidden />
        </Button>
      </div>
      <div
        role="progressbar"
        aria-label={`${routine.name} today`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${checked} of ${total} steps, ${percent}%`}
        className="mt-2 flex items-center gap-2"
      >
        <span className="h-2 flex-1 overflow-hidden rounded-full bg-track">
          <span className="block h-full rounded-full bg-lagoon transition-[width] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
        </span>
        <span className="tabular text-sm font-bold">{percent}%</span>
      </div>
      <ul className="mt-2 space-y-1">
        {routine.steps.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-1 text-sm hover:bg-muted">
              <Checkbox
                checked={s.checked}
                disabled={toggle.isPending}
                onCheckedChange={(v) => toggle.mutate({ stepId: s.id, checked: v === true }, { onError: (e) => toast.error(errorMessage(e)) })}
              />
              <span className={cn(s.checked && 'text-muted-foreground line-through')}>{s.name}</span>
            </label>
          </li>
        ))}
      </ul>
    </li>
  )
}

function RoutineFields({
  locale,
  name,
  setName,
  time,
  setTime,
  days,
  setDays,
  errors,
}: {
  locale: string
  name: string
  setName: (v: string) => void
  time: TimeOfDay
  setTime: (v: TimeOfDay) => void
  days: number[]
  setDays: (v: number[]) => void
  errors: Record<string, string>
}) {
  return (
    <>
      <FormField label="Name" error={errors.name}>
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </FormField>
      <fieldset>
        <legend className="mb-2 font-bold">Time of day</legend>
        <div role="radiogroup" aria-label="Time of day" className="flex flex-wrap gap-2">
          {TIMES_OF_DAY.map((t) => (
            <Button key={t} type="button" role="radio" aria-checked={time === t} variant={time === t ? 'default' : 'outline'} onClick={() => setTime(t)}>
              {TIME_LABEL[t]}
            </Button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-bold">Days</legend>
        <div className="flex flex-wrap gap-2">
          {ALL_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(d)}
              aria-label={dayName(d, locale, 'long')}
              onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort())}
              className={cn('min-h-9 min-w-11 rounded-full border px-2 text-sm', days.includes(d) ? 'border-lagoon bg-lagoon/10 font-bold' : 'border-input')}
            >
              {dayName(d, locale)}
            </button>
          ))}
        </div>
        {errors.weekdays ? <p role="alert" className="mt-1 text-sm font-bold text-destructive">{errors.weekdays}</p> : null}
      </fieldset>
    </>
  )
}

function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.fields) {
    return Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k.replace(/\.\d+$/, ''), v[0]]))
  }
  return { form: errorMessage(error) }
}

function NewRoutineDialog({ locale, onClose }: { locale: string; onClose: () => void }) {
  const create = useCreateRoutine()
  const [name, setName] = useState('')
  const [time, setTime] = useState<TimeOfDay>('evening')
  const [days, setDays] = useState<number[]>(ALL_DAYS)
  const [steps, setSteps] = useState<string[]>(['', ''])
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = () => {
    const named = steps.map((s) => s.trim()).filter(Boolean)
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Give the routine a name.'
    if (days.length === 0) next.weekdays = 'Choose at least one day.'
    if (named.length === 0) next.steps = 'Add at least one step.'
    setErrors(next)
    if (Object.keys(next).length) return
    create.mutate(
      { name: name.trim(), time_of_day: time, weekdays: days, steps: named },
      {
        onSuccess: () => {
          toast.success('Routine saved')
          onClose()
        },
        onError: (e) => setErrors(fieldErrors(e)),
      },
    )
  }

  return (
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
            <DialogTitle>New routine</DialogTitle>
            <DialogDescription>Steps show as a checklist each day you plan it.</DialogDescription>
          </DialogHeader>
          {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
          <RoutineFields locale={locale} name={name} setName={setName} time={time} setTime={setTime} days={days} setDays={setDays} errors={errors} />
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-bold">Steps, in order</legend>
            {steps.map((s, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label={`Step ${i + 1}`} value={s} maxLength={80} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))} />
                <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove step ${i + 1}`} disabled={steps.length === 1} onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                  <X aria-hidden />
                </Button>
              </div>
            ))}
            {errors.steps ? <p role="alert" className="text-sm font-bold text-destructive">{errors.steps}</p> : null}
            <div>
              <Button type="button" variant="outline" disabled={steps.length >= 30} onClick={() => setSteps([...steps, ''])}>
                <Plus aria-hidden /> Add step
              </Button>
            </div>
          </fieldset>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Saving…' : 'Save routine'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ManageRoutineDialog({ routine, locale, onClose }: { routine: CareRoutine; locale: string; onClose: () => void }) {
  const update = useUpdateRoutine()
  const reorder = useReorderSteps()
  const addStep = useAddStep()
  const removeStep = useRemoveStep()
  const archive = useArchiveRoutine()
  const remove = useDeleteRoutine()
  const [name, setName] = useState(routine.name)
  const [time, setTime] = useState<TimeOfDay>(routine.time_of_day)
  const [days, setDays] = useState<number[]>(routine.weekdays)
  const [newStep, setNewStep] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const onStale = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'version_conflict') toast.error('This routine changed on another device. The latest version is shown.')
    else toast.error(errorMessage(e))
  }

  const move = (index: number, by: -1 | 1) => {
    const ids = routine.steps.map((s) => s.id)
    const target = index + by
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    reorder.mutate({ id: routine.id, step_ids: ids, version: routine.version }, { onError: onStale })
  }

  const saveDetails = () => {
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Give the routine a name.'
    if (days.length === 0) next.weekdays = 'Choose at least one day.'
    setErrors(next)
    if (Object.keys(next).length) return
    update.mutate(
      { id: routine.id, name: name.trim(), time_of_day: time, weekdays: days, version: routine.version },
      {
        onSuccess: () => {
          toast.success('Routine updated')
          onClose()
        },
        onError: (e) => (e instanceof ApiError && e.code === 'version_conflict' ? onStale(e) : setErrors(fieldErrors(e))),
      },
    )
  }

  const busy = reorder.isPending || addStep.isPending || removeStep.isPending

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            saveDetails()
          }}
        >
          <DialogHeader>
            <DialogTitle>Manage routine</DialogTitle>
            <DialogDescription>Step changes save straight away. Removing a step keeps your past days as they were.</DialogDescription>
          </DialogHeader>
          {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
          <RoutineFields locale={locale} name={name} setName={setName} time={time} setTime={setTime} days={days} setDays={setDays} errors={errors} />
          <fieldset>
            <legend className="mb-1 font-bold">Steps</legend>
            <ol className="divide-y rounded-lg border">
              {routine.steps.map((s, i) => (
                <StepRow
                  key={s.id}
                  step={s}
                  first={i === 0}
                  last={i === routine.steps.length - 1}
                  only={routine.steps.length === 1}
                  busy={busy}
                  onUp={() => move(i, -1)}
                  onDown={() => move(i, 1)}
                  onRemove={() => removeStep.mutate(s.id, { onError: onStale })}
                />
              ))}
            </ol>
            <div className="mt-2 flex gap-2">
              <Input aria-label="New step" placeholder="New step" value={newStep} maxLength={80} onChange={(e) => setNewStep(e.target.value)} />
              <Button
                type="button"
                variant="outline"
                disabled={!newStep.trim() || busy}
                onClick={() => addStep.mutate({ routineId: routine.id, name: newStep.trim() }, { onSuccess: () => setNewStep(''), onError: onStale })}
              >
                Add
              </Button>
            </div>
          </fieldset>
          <RoutineReminders routine={routine} />
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                disabled={archive.isPending}
                onClick={() =>
                  archive.mutate(routine.id, {
                    onSuccess: () => {
                      toast('Routine archived. Its history is kept.')
                      onClose()
                    },
                    onError: onStale,
                  })
                }
              >
                Archive
              </Button>
              <ConfirmDelete
                what="routine"
                disabled={remove.isPending}
                onConfirm={() =>
                  remove.mutate(routine.id, {
                    onSuccess: () => {
                      toast('Routine and its history deleted')
                      onClose()
                    },
                    onError: onStale,
                  })
                }
              />
            </div>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function StepRow({
  step,
  first,
  last,
  only,
  busy,
  onUp,
  onDown,
  onRemove,
}: {
  step: CareRoutine['steps'][number]
  first: boolean
  last: boolean
  only: boolean
  busy: boolean
  onUp: () => void
  onDown: () => void
  onRemove: () => void
}) {
  const rename = useRenameStep()
  const [value, setValue] = useState(step.name)
  const changed = value.trim() !== '' && value.trim() !== step.name

  return (
    <li className="flex items-center gap-1 px-2 py-1.5">
      <Input aria-label={`Name of step ${step.name}`} value={value} maxLength={80} onChange={(e) => setValue(e.target.value)} className="h-9" />
      {changed ? (
        <Button
          type="button"
          size="sm"
          disabled={rename.isPending}
          onClick={() => rename.mutate({ id: step.id, name: value.trim(), version: step.version }, { onError: (e) => toast.error(errorMessage(e)) })}
        >
          Save
        </Button>
      ) : null}
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${step.name} up`} disabled={first || busy} onClick={onUp}>
        <ArrowUp aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Move ${step.name} down`} disabled={last || busy} onClick={onDown}>
        <ArrowDown aria-hidden />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${step.name}`} disabled={only || busy} onClick={onRemove}>
        <X aria-hidden />
      </Button>
    </li>
  )
}

/** FR-NOT-002 / FR-NOT-006: in-app only, generic text, on this routine's days in the member's time zone. */
function RoutineReminders({ routine }: { routine: CareRoutine }) {
  const save = useSetReminders()
  return (
    <ReminderTimes
      saved={routine.reminder_times}
      hint="Shown in your notifications on this routine's days. Held during quiet hours, and skipped once every step is done."
      pending={save.isPending}
      save={(times) => save.mutateAsync({ id: routine.id, times }).then((res) => res.data.reminder_times)}
    />
  )
}
