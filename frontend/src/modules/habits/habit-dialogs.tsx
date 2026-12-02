import { useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { ReminderTimes } from '@/components/shared/reminder-times'
import { errorMessage } from '@/components/shared/states'
import { cn } from '@/lib/utils'
import { addDays } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import {
  useArchiveHabit,
  useChangeSchedule,
  useCreateHabit,
  useDeleteHabit,
  useHabitDay,
  useReorderHabits,
  useSetHabitReminders,
  useUpdateHabit,
  type Habit,
  type HabitDayStatus,
  type ScheduleInput,
  type ScheduleType,
} from './api'
import { DayMark } from './habit-ribbon'
import { DAY_WORDS, dayName } from './format'

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]

function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.fields) {
    return Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k.replace(/^schedule\./, '').replace(/\.\d+$/, ''), v[0]]))
  }
  return { form: errorMessage(error) }
}

const SCHEDULE_LABEL: Record<ScheduleType, string> = { daily: 'Every day', weekdays: 'On certain days', times_per_week: 'A number of times a week' }

function ScheduleFields({ value, onChange, errors, locale }: { value: ScheduleInput; onChange: (v: ScheduleInput) => void; errors: Record<string, string>; locale: string }) {
  const days = value.weekdays ?? []
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 font-bold">When</legend>
      <div role="radiogroup" aria-label="When" className="flex flex-wrap gap-2">
        {(Object.keys(SCHEDULE_LABEL) as ScheduleType[]).map((t) => (
          <Button
            key={t}
            type="button"
            role="radio"
            aria-checked={value.type === t}
            variant={value.type === t ? 'default' : 'outline'}
            onClick={() => onChange({ type: t, weekdays: t === 'weekdays' ? (days.length ? days : [1, 2, 3, 4, 5]) : null, times_per_week: t === 'times_per_week' ? (value.times_per_week ?? 3) : null })}
          >
            {SCHEDULE_LABEL[t]}
          </Button>
        ))}
      </div>
      {value.type === 'weekdays' ? (
        <div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
            {ALL_DAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(d)}
                aria-label={dayName(d, locale, 'long')}
                onClick={() => onChange({ ...value, weekdays: days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort() })}
                className={cn('min-h-9 min-w-11 rounded-full border px-2 text-sm', days.includes(d) ? 'border-lagoon bg-lagoon/10 font-bold' : 'border-input')}
              >
                {dayName(d, locale)}
              </button>
            ))}
          </div>
          {errors.weekdays ? <p role="alert" className="mt-1 text-sm font-bold text-destructive">{errors.weekdays}</p> : null}
        </div>
      ) : null}
      {value.type === 'times_per_week' ? (
        <FormField label="Times a week" hint="Any days you like. Weeks start on the day set in your profile." error={errors.times_per_week}>
          <Input type="number" inputMode="numeric" min={1} max={7} className="w-24" value={value.times_per_week ?? ''} onChange={(e) => onChange({ ...value, times_per_week: e.target.value === '' ? null : Number(e.target.value) })} />
        </FormField>
      ) : null}
    </fieldset>
  )
}

function checkSchedule(s: ScheduleInput): Record<string, string> {
  if (s.type === 'weekdays' && !(s.weekdays ?? []).length) return { weekdays: 'Choose at least one day.' }
  if (s.type === 'times_per_week' && !(Number.isInteger(s.times_per_week) && (s.times_per_week ?? 0) >= 1 && (s.times_per_week ?? 0) <= 7))
    return { times_per_week: 'Choose how many times per week, from 1 to 7.' }
  return {}
}

function checkTarget(type: 'check' | 'count', target: string): Record<string, string> {
  const n = Number(target)
  return type === 'count' && !(Number.isInteger(n) && n >= 1 && n <= 99) ? { daily_target: 'Set a daily target from 1 to 99.' } : {}
}

/** US-050. */
export function NewHabitDialog({ me, onClose }: { me: Me; onClose: () => void }) {
  const create = useCreateHabit()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<'check' | 'count'>('check')
  const [target, setTarget] = useState('8')
  const [schedule, setSchedule] = useState<ScheduleInput>({ type: 'daily' })
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = () => {
    const next = { ...(name.trim() ? {} : { name: 'Give the habit a name.' }), ...checkTarget(type, target), ...checkSchedule(schedule) }
    setErrors(next)
    if (Object.keys(next).length) return
    create.mutate(
      {
        name: name.trim(),
        description: description.trim() || null,
        life_area: null,
        completion_type: type,
        daily_target: type === 'count' ? Number(target) : null,
        schedule,
      },
      {
        onSuccess: () => {
          toast.success('Habit saved')
          onClose()
        },
        onError: (e) => setErrors(fieldErrors(e)),
      },
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>New habit</DialogTitle>
            <DialogDescription>It starts today. You can change the days later; past days stay as they were.</DialogDescription>
          </DialogHeader>
          {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
          <FormField label="Name" error={errors.name}>
            <Input value={name} maxLength={80} placeholder="Read 20 pages" onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label="Note (optional)" hint="Why it matters to you, or how you'll do it." error={errors.description}>
            <Textarea value={description} maxLength={1000} rows={2} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-bold">How you'll track it</legend>
            <div role="radiogroup" aria-label="How you'll track it" className="flex flex-wrap gap-2">
              <Button type="button" role="radio" aria-checked={type === 'check'} variant={type === 'check' ? 'default' : 'outline'} onClick={() => setType('check')}>
                Tick it off
              </Button>
              <Button type="button" role="radio" aria-checked={type === 'count'} variant={type === 'count' ? 'default' : 'outline'} onClick={() => setType('count')}>
                Count up to a target
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">This can't be changed later.</p>
          </fieldset>
          {type === 'count' ? (
            <FormField label="Daily target" hint="For example 8 glasses." error={errors.daily_target}>
              <Input type="number" inputMode="numeric" min={1} max={99} className="w-24" value={target} onChange={(e) => setTarget(e.target.value)} />
            </FormField>
          ) : null}
          <ScheduleFields value={schedule} onChange={setSchedule} errors={errors} locale={me.locale} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Saving…' : 'Save habit'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** US-051, 054, 055, 056: details, schedule from today, reminders, order, the past seven days, archive, delete. */
export function ManageHabitDialog({ habit, all, me, onClose }: { habit: Habit; all: Habit[]; me: Me; onClose: () => void }) {
  const update = useUpdateHabit()
  const changeSchedule = useChangeSchedule()
  const reminders = useSetHabitReminders()
  const reorder = useReorderHabits()
  const archive = useArchiveHabit()
  const remove = useDeleteHabit()
  const [name, setName] = useState(habit.name)
  const [description, setDescription] = useState(habit.description ?? '')
  const [target, setTarget] = useState(String(habit.daily_target ?? ''))
  const [schedule, setSchedule] = useState<ScheduleInput>({ type: habit.schedule.type, weekdays: habit.schedule.weekdays, times_per_week: habit.schedule.times_per_week })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const index = all.findIndex((h) => h.id === habit.id)

  const onStale = (e: unknown) => {
    if (e instanceof ApiError && e.code === 'version_conflict') toast.error('This habit changed on another device. The latest version is shown.')
    else toast.error(errorMessage(e))
  }

  const saveDetails = () => {
    const next = { ...(name.trim() ? {} : { name: 'Give the habit a name.' }), ...checkTarget(habit.completion_type, target) }
    setErrors(next)
    if (Object.keys(next).length) return
    update.mutate(
      {
        id: habit.id,
        version: habit.version,
        name: name.trim(),
        description: description.trim() || null,
        life_area: habit.life_area,
        ...(habit.completion_type === 'count' ? { daily_target: Number(target) } : {}),
      },
      { onSuccess: () => toast.success('Habit updated'), onError: (e) => (e instanceof ApiError && e.code === 'version_conflict' ? onStale(e) : setErrors(fieldErrors(e))) },
    )
  }

  const saveSchedule = () => {
    const next = checkSchedule(schedule)
    setErrors(next)
    if (Object.keys(next).length) return
    changeSchedule.mutate({ id: habit.id, schedule }, { onSuccess: () => toast.success('Schedule saved. It applies from today.'), onError: (e) => setErrors(fieldErrors(e)) })
  }

  const move = (by: -1 | 1) => {
    const ids = all.map((h) => h.id)
    ;[ids[index], ids[index + by]] = [ids[index + by], ids[index]]
    reorder.mutate(ids, { onError: onStale })
  }

  const scheduleChanged =
    schedule.type !== habit.schedule.type ||
    (schedule.weekdays ?? []).join() !== (habit.schedule.weekdays ?? []).join() ||
    (schedule.times_per_week ?? null) !== habit.schedule.times_per_week

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Manage habit</DialogTitle>
          <DialogDescription>Each part saves on its own.</DialogDescription>
        </DialogHeader>
        {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
        <form
          noValidate
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            saveDetails()
          }}
        >
          <FormField label="Name" error={errors.name}>
            <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label="Note (optional)" error={errors.description}>
            <Textarea value={description} maxLength={1000} rows={2} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
          {habit.completion_type === 'count' ? (
            <FormField label="Daily target" hint="A new target applies to past days too." error={errors.daily_target}>
              <Input type="number" inputMode="numeric" min={1} max={99} className="w-24" value={target} onChange={(e) => setTarget(e.target.value)} />
            </FormField>
          ) : null}
          <div>
            <Button type="submit" disabled={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save details'}
            </Button>
          </div>
        </form>

        <div className="grid gap-3 border-t pt-4">
          <ScheduleFields value={schedule} onChange={setSchedule} errors={errors} locale={me.locale} />
          <p className="text-sm text-muted-foreground">A new schedule applies from today. Past days keep the schedule they had.</p>
          {scheduleChanged ? (
            <div>
              <Button type="button" disabled={changeSchedule.isPending} onClick={saveSchedule}>
                {changeSchedule.isPending ? 'Saving…' : 'Save schedule'}
              </Button>
            </div>
          ) : null}
        </div>

        <div className="border-t pt-4">
          <ReminderTimes
            saved={habit.reminder_times}
            hint="Shown in your notifications on this habit's days. Held during quiet hours, and skipped once the day is done or skipped."
            pending={reminders.isPending}
            save={(times) => reminders.mutateAsync({ id: habit.id, times }).then((res) => res.data.reminder_times)}
          />
        </div>

        <PastDays habit={habit} me={me} />

        <fieldset className="border-t pt-4">
          <legend className="mb-2 font-bold">Order on your list</legend>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={index <= 0 || reorder.isPending} onClick={() => move(-1)}>
              <ArrowUp aria-hidden /> Move up
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={index < 0 || index >= all.length - 1 || reorder.isPending} onClick={() => move(1)}>
              <ArrowDown aria-hidden /> Move down
            </Button>
          </div>
        </fieldset>

        <DialogFooter className="flex-wrap gap-2 border-t pt-4 sm:justify-between">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              disabled={archive.isPending}
              onClick={() =>
                archive.mutate(
                  { id: habit.id, archived: true },
                  {
                    onSuccess: () => {
                      toast('Habit archived. Its history is kept.')
                      onClose()
                    },
                    onError: onStale,
                  },
                )
              }
            >
              Archive
            </Button>
            <ConfirmDelete
              what="habit"
              disabled={remove.isPending}
              onConfirm={() =>
                remove.mutate(habit.id, {
                  onSuccess: () => {
                    toast('Habit and its history deleted')
                    onClose()
                  },
                  onError: onStale,
                })
              }
            />
          </div>
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** FR-HAB-002 backfill: the six days before today (P-07), each with done / skip / clear. */
function PastDays({ habit, me }: { habit: Habit; me: Me }) {
  const day = useHabitDay()
  const [overrides, setOverrides] = useState<Record<string, HabitDayStatus>>({})
  const today = habit.recent.at(-1)?.date ?? habit.day.date
  const days = habit.recent.slice(0, -1).filter((d) => d.status !== 'not_tracked' && d.date >= addDays(today, -6)).reverse()
  if (days.length === 0) return null
  const canSkip = habit.schedule.type !== 'times_per_week'

  const run = (date: string, kind: 'complete' | 'uncomplete' | 'skip' | 'unskip') =>
    day.mutate(
      { id: habit.id, date, action: kind === 'complete' && habit.completion_type === 'count' ? { kind, count: habit.daily_target ?? 1 } : { kind } },
      {
        onSuccess: (res) => setOverrides((o) => ({ ...o, [date]: res.data.day.status })),
        onError: (e) => toast.error(errorMessage(e)),
      },
    )

  return (
    <fieldset className="border-t pt-4">
      <legend className="mb-1 font-bold">Past days</legend>
      <p className="mb-2 text-sm text-muted-foreground">Forgot to log? You can fill in the last week.</p>
      <ul className="divide-y rounded-lg border">
        {days.map((d) => {
          const status = overrides[d.date] ?? d.status
          const label = new Intl.DateTimeFormat(me.locale, { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d.date}T00:00:00Z`))
          return (
            <li key={d.date} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <DayMark status={status} />
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-bold">{label}</span> · {DAY_WORDS[status]}
              </span>
              {status === 'done' || status === 'partial' ? (
                <Button type="button" size="sm" variant="ghost" disabled={day.isPending} onClick={() => run(d.date, 'uncomplete')} aria-label={`Clear ${label}`}>
                  Clear
                </Button>
              ) : status === 'skipped' ? (
                <Button type="button" size="sm" variant="ghost" disabled={day.isPending} onClick={() => run(d.date, 'unskip')} aria-label={`Undo skip on ${label}`}>
                  Undo skip
                </Button>
              ) : (
                <>
                  <Button type="button" size="sm" variant="outline" disabled={day.isPending} onClick={() => run(d.date, 'complete')} aria-label={`Mark ${label} done`}>
                    Done
                  </Button>
                  {canSkip && status !== 'unscheduled' ? (
                    <Button type="button" size="sm" variant="ghost" disabled={day.isPending} onClick={() => run(d.date, 'skip')} aria-label={`Skip ${label}`}>
                      Skip
                    </Button>
                  ) : null}
                </>
              )}
            </li>
          )
        })}
      </ul>
    </fieldset>
  )
}
