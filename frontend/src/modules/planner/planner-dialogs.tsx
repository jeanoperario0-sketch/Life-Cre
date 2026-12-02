import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatLocalDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { addDays, utcToWallTime, wallTimeToUtc } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import {
  PRIORITIES,
  useCreateEvent,
  useArchiveBlock,
  useCreateTask,
  useDeleteBlock,
  useDeleteEvent,
  useDeleteTask,
  useEvent,
  useRoutineBlocks,
  useSaveBlock,
  useTask,
  useUpdateEvent,
  useUpdateTask,
  type EventInput,
  type EventRepeat,
  type EventScope,
  type Occurrence,
  type Priority,
  type RoutineBlock,
  type Task,
  type TaskRepeat,
} from './api'
import { PRIORITY_LABEL, REPEAT_LABEL } from './format'

const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]

function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.fields) return Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k.replace(/\.\d+$/, ''), v[0]]))
  if (error instanceof ApiError && error.code === 'version_conflict') return { form: 'This changed on another device. Close and open it again to see the latest version.' }
  return { form: errorMessage(error) }
}

function FormError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="text-sm font-bold text-destructive">
      {message}
    </p>
  ) : null
}

/** A set of toggle buttons that behaves as one radio group. */
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-bold">{label}</legend>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
        {options.map(([v, text]) => (
          <Button key={v} type="button" role="radio" aria-checked={value === v} variant={value === v ? 'default' : 'outline'} size="sm" onClick={() => onChange(v)}>
            {text}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

function DialogShell({ title, description, onClose, children }: { title: string; description?: string; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

/* ---------------------------------------------------------------- Tasks (US-070, FR-PLAN-001, FR-PLAN-005) */

export function TaskDialog({ taskId, defaultDate, onClose }: { taskId: string | null; defaultDate: string | null; onClose: () => void }) {
  const task = useTask(taskId)
  if (taskId === null)
    return (
      <DialogShell title="New task" description="A date is optional. Tasks without one wait under No date." onClose={onClose}>
        <TaskFields task={null} defaultDate={defaultDate} onClose={onClose} />
      </DialogShell>
    )
  return (
    <DialogShell title="Edit task" onClose={onClose}>
      {task.isPending ? (
        <LoadingState label="Loading task" rows={2} />
      ) : task.error ? (
        <ErrorState title="The task didn't load" error={task.error} onRetry={() => void task.refetch()} />
      ) : (
        <TaskFields task={task.data} defaultDate={null} onClose={onClose} />
      )}
    </DialogShell>
  )
}

function TaskFields({ task, defaultDate, onClose }: { task: Task | null; defaultDate: string | null; onClose: () => void }) {
  const create = useCreateTask()
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const [title, setTitle] = useState(task?.title ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [date, setDate] = useState(task ? (task.due_date ?? '') : (defaultDate ?? ''))
  const [time, setTime] = useState(task?.due_time ?? '')
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 'medium')
  const [repeat, setRepeat] = useState<TaskRepeat | 'none'>(task?.recurrence ?? 'none')
  const [reminder, setReminder] = useState(task?.reminder ?? false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const busy = create.isPending || update.isPending

  const submit = () => {
    const next: Record<string, string> = {}
    if (!title.trim()) next.title = 'Give the task a title.'
    if (time && !date) next.due_time = 'Choose a date for this time.'
    if (repeat !== 'none' && !date) next.recurrence = 'Choose a date for the first one.'
    setErrors(next)
    if (Object.keys(next).length) return
    const input = {
      title: title.trim(),
      notes: notes.trim() || null,
      due_date: date || null,
      due_time: date && time ? time : null,
      priority,
      recurrence: repeat === 'none' ? null : repeat,
      reminder: Boolean(date && time && reminder),
    }
    const done = { onSuccess: () => (toast.success('Task saved'), onClose()), onError: (e: unknown) => setErrors(fieldErrors(e)) }
    if (task) update.mutate({ ...input, id: task.id, version: task.version }, done)
    else create.mutate(input, done)
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <FormError message={errors.form} />
      <FormField label="Title" error={errors.title}>
        <Input value={title} maxLength={200} placeholder="Call the landlord" onChange={(e) => setTitle(e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Date (optional)" error={errors.due_date}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </FormField>
        <FormField label="Time (optional)" error={errors.due_time}>
          <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </FormField>
      </div>
      <Choice label="Priority" value={priority} options={PRIORITIES.map((p) => [p, PRIORITY_LABEL[p]] as const)} onChange={setPriority} />
      <div className="grid gap-1">
        <Choice
          label="Repeat"
          value={repeat}
          options={[
            ['none', 'Does not repeat'],
            ['daily', 'Every day'],
            ['weekly', 'Every week'],
            ['monthly', 'Every month'],
          ]}
          onChange={setRepeat}
        />
        <p className="text-sm text-muted-foreground">When you finish a repeating task, the next one appears on its next date.</p>
        <FormError message={errors.recurrence} />
      </div>
      <div className="flex items-start gap-3">
        <Checkbox id="task-reminder" checked={reminder && Boolean(date && time)} disabled={!date || !time} onCheckedChange={(v) => setReminder(v === true)} />
        <div className="grid gap-1">
          <Label htmlFor="task-reminder">Remind me at the due time</Label>
          <p className="text-sm text-muted-foreground">{date && time ? 'One reminder in the app. Quiet hours still apply.' : 'Add a date and time to set a reminder.'}</p>
          <FormError message={errors.reminder} />
        </div>
      </div>
      <FormField label="Notes (optional)" error={errors.notes}>
        <Textarea value={notes} maxLength={4000} rows={2} onChange={(e) => setNotes(e.target.value)} />
      </FormField>
      <DialogFooter className="items-center">
        {task ? (
          <span className="mr-auto">
            <ConfirmDelete
              what="task"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(task.id, { onSuccess: () => (toast('Task deleted'), onClose()), onError: (e) => toast.error(errorMessage(e)) })}
            />
          </span>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save task'}
        </Button>
      </DialogFooter>
    </form>
  )
}

/* ---------------------------------------------------------------- Routine blocks (US-072, FR-PLAN-003) */

export function BlockDialog({ blockId, me, onClose }: { blockId: string | null; me: Me; onClose: () => void }) {
  const blocks = useRoutineBlocks()
  const block = blockId ? blocks.data?.find((b) => b.id === blockId) : null
  return (
    <DialogShell title={blockId ? 'Edit routine block' : 'New routine block'} description="A block of time you keep on certain days, like deep work or sleep." onClose={onClose}>
      {blockId && blocks.isPending ? (
        <LoadingState label="Loading block" rows={2} />
      ) : blockId && !block ? (
        <ErrorState title="The block didn't load" error={blocks.error ?? new Error('Not found')} onRetry={() => void blocks.refetch()} />
      ) : (
        <BlockFields block={block ?? null} me={me} onClose={onClose} />
      )}
    </DialogShell>
  )
}

function BlockFields({ block, me, onClose }: { block: RoutineBlock | null; me: Me; onClose: () => void }) {
  const save = useSaveBlock()
  const archive = useArchiveBlock()
  const remove = useDeleteBlock()
  const [name, setName] = useState(block?.name ?? '')
  const [area, setArea] = useState(block?.life_area ?? '')
  const [start, setStart] = useState(block?.start_time ?? '09:00')
  const [end, setEnd] = useState(block?.end_time ?? '10:00')
  const [days, setDays] = useState<number[]>(block?.weekdays ?? [1, 2, 3, 4, 5])
  const [reminder, setReminder] = useState(block?.reminder ?? false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const submit = () => {
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Give the block a name.'
    if (!start) next.start_time = 'Use a time like 09:00.'
    if (!end) next.end_time = 'Use a time like 12:00.'
    else if (start === end) next.end_time = 'The end time must differ from the start time.'
    if (!days.length) next.weekdays = 'Choose at least one day.'
    setErrors(next)
    if (Object.keys(next).length) return
    save.mutate(
      { id: block?.id, version: block?.version, name: name.trim(), life_area: area.trim() || null, start_time: start, end_time: end, weekdays: days, reminder },
      { onSuccess: () => (toast.success('Routine block saved'), onClose()), onError: (e) => setErrors(fieldErrors(e)) },
    )
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <FormError message={errors.form} />
      <FormField label="Name" error={errors.name}>
        <Input value={name} maxLength={80} placeholder="Deep work" onChange={(e) => setName(e.target.value)} />
      </FormField>
      <FormField label="Life area (optional)" hint="For example Work, Rest or Family." error={errors.life_area}>
        <Input value={area} maxLength={40} onChange={(e) => setArea(e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Starts" error={errors.start_time}>
          <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
        </FormField>
        <FormField label="Ends" hint={start && end && end < start ? 'Ends the next morning.' : undefined} error={errors.end_time}>
          <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </FormField>
      </div>
      <fieldset>
        <legend className="mb-2 font-bold">Days</legend>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Days">
          {ALL_DAYS.map((d) => {
            const long = new Intl.DateTimeFormat(me.locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d)))
            const short = new Intl.DateTimeFormat(me.locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, d)))
            const on = days.includes(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                aria-label={long}
                onClick={() => setDays(on ? days.filter((x) => x !== d) : [...days, d].sort())}
                className={cn('min-h-9 min-w-11 rounded-full border px-2 text-sm', on ? 'border-lagoon bg-lagoon/10 font-bold' : 'border-input')}
              >
                {short}
              </button>
            )
          })}
        </div>
        <FormError message={errors.weekdays} />
      </fieldset>
      <div className="flex items-start gap-3">
        <Checkbox id="block-reminder" checked={reminder} onCheckedChange={(v) => setReminder(v === true)} />
        <div className="grid gap-1">
          <Label htmlFor="block-reminder">Remind me when it starts</Label>
          <p className="text-sm text-muted-foreground">In the app, on these days. Quiet hours still apply.</p>
        </div>
      </div>
      <DialogFooter className="items-center">
        {block ? (
          <span className="mr-auto flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              disabled={archive.isPending}
              onClick={() =>
                archive.mutate(
                  { id: block.id, archived: true },
                  { onSuccess: () => (toast('Routine block archived. Its reminder is paused.'), onClose()), onError: (e) => toast.error(errorMessage(e)) },
                )
              }
            >
              Archive
            </Button>
            <ConfirmDelete
              what="routine block"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(block.id, { onSuccess: () => (toast('Routine block deleted'), onClose()), onError: (e) => toast.error(errorMessage(e)) })}
            />
          </span>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving…' : 'Save block'}
        </Button>
      </DialogFooter>
    </form>
  )
}

/* ---------------------------------------------------------------- Events (US-073, FR-PLAN-004) */

export function EventDialog({ occurrence, defaultDate, me, onClose }: { occurrence: Occurrence | null; defaultDate: string; me: Me; onClose: () => void }) {
  const series = useEvent(occurrence?.event_id ?? null)
  return (
    <DialogShell title={occurrence ? 'Edit event' : 'New event'} onClose={onClose}>
      {occurrence && series.isPending ? (
        <LoadingState label="Loading event" rows={2} />
      ) : occurrence && series.error ? (
        <ErrorState title="The event didn't load" error={series.error} onRetry={() => void series.refetch()} />
      ) : (
        <EventFields occurrence={occurrence} series={series.data ?? null} defaultDate={defaultDate} me={me} onClose={onClose} />
      )}
    </DialogShell>
  )
}

interface EventForm {
  title: string
  allDay: boolean
  date: string
  endDate: string
  start: string
  end: string
  repeat: EventRepeat
  until: string
}

function initialForm(occurrence: Occurrence | null, series: { recurrence: EventRepeat; recurrence_until: string | null } | null, defaultDate: string, tz: string): EventForm {
  if (!occurrence) return { title: '', allDay: false, date: defaultDate, endDate: defaultDate, start: '09:00', end: '10:00', repeat: 'none', until: '' }
  const base = { title: occurrence.title, repeat: series?.recurrence ?? occurrence.recurrence, until: series?.recurrence_until ?? '' }
  if (occurrence.is_all_day) return { ...base, allDay: true, date: occurrence.start_date!, endDate: occurrence.end_date!, start: '09:00', end: '10:00' }
  const s = utcToWallTime(occurrence.starts_at!, tz)
  const e = utcToWallTime(occurrence.ends_at!, tz)
  return { ...base, allDay: false, date: s.date, endDate: s.date, start: s.time, end: e.time }
}

function EventFields({
  occurrence,
  series,
  defaultDate,
  me,
  onClose,
}: {
  occurrence: Occurrence | null
  series: { id: string; version: number; recurrence: EventRepeat; recurrence_until: string | null } | null
  defaultDate: string
  me: Me
  onClose: () => void
}) {
  const create = useCreateEvent()
  const update = useUpdateEvent()
  const remove = useDeleteEvent()
  const [f, setF] = useState(() => initialForm(occurrence, series, defaultDate, me.time_zone))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [asking, setAsking] = useState<null | { action: 'save' | 'delete'; input?: EventInput }>(null)
  const set = (patch: Partial<EventForm>) => setF((x) => ({ ...x, ...patch }))
  const repeating = series !== null && series.recurrence !== 'none'
  const busy = create.isPending || update.isPending || remove.isPending

  const build = (): EventInput | null => {
    const next: Record<string, string> = {}
    if (!f.title.trim()) next.title = 'Give the event a title.'
    if (!f.date) next.date = 'Choose a date.'
    if (f.allDay && f.endDate && f.endDate < f.date) next.end_date = 'The last day must be on or after the first day.'
    if (!f.allDay && (!f.start || !f.end)) next.end = 'Choose a start and end time.'
    if (f.repeat !== 'none' && f.until && f.until < f.date) next.recurrence_until = 'The repeat end must be on or after the first day.'
    setErrors(next)
    if (Object.keys(next).length) return null
    const common = { title: f.title.trim(), recurrence: f.repeat, recurrence_until: f.repeat === 'none' ? null : f.until || null }
    if (f.allDay) return { ...common, is_all_day: true, start_date: f.date, end_date: f.endDate || f.date }
    // An end time at or before the start time means the event ends the next day.
    const endDate = f.end <= f.start ? addDays(f.date, 1) : f.date
    const starts_at = wallTimeToUtc(f.date, f.start, me.time_zone)
    const ends_at = wallTimeToUtc(endDate, f.end, me.time_zone)
    if (!starts_at || !ends_at) {
      setErrors({ end: 'Choose a start and end time.' })
      return null
    }
    return { ...common, is_all_day: false, starts_at, ends_at }
  }

  const done = (message: string) => ({ onSuccess: () => (toast.success(message), onClose()), onError: (e: unknown) => (setAsking(null), setErrors(fieldErrors(e))) })

  const save = (scope: EventScope, input: EventInput) => {
    if (!series) create.mutate(input, done('Event saved'))
    else update.mutate({ id: series.id, version: series.version, scope, occurrence_date: occurrence?.occurrence_date ?? null, input }, done('Event saved'))
  }

  const destroy = (scope: EventScope) => {
    if (!series) return
    remove.mutate({ id: series.id, scope, occurrence_date: occurrence?.occurrence_date ?? null }, done('Event deleted'))
  }

  if (asking && occurrence) {
    const verb = asking.action === 'save' ? 'Change' : 'Delete'
    return (
      <div className="grid gap-4" role="group" aria-labelledby="event-scope">
        <p id="event-scope" className="font-bold">
          This event repeats. {verb} which events?
        </p>
        <div className="grid gap-2">
          <Button variant="outline" className="justify-start" disabled={busy} onClick={() => (asking.action === 'save' ? save('this', asking.input!) : destroy('this'))}>
            {verb} only this event
          </Button>
          <Button variant="outline" className="justify-start" disabled={busy} onClick={() => (asking.action === 'save' ? save('following', asking.input!) : destroy('following'))}>
            {verb} this and following events
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          This event is on {formatLocalDate(occurrence.occurrence_date, me.locale)}. Changing only this event keeps its title and times for this day; the repeat stays as it is.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setAsking(null)}>
            Back
          </Button>
        </DialogFooter>
      </div>
    )
  }

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        const input = build()
        if (!input) return
        if (repeating) setAsking({ action: 'save', input })
        else save('all', input)
      }}
    >
      <FormError message={errors.form} />
      <FormField label="Title" error={errors.title}>
        <Input value={f.title} maxLength={200} placeholder="Dentist" onChange={(e) => set({ title: e.target.value })} />
      </FormField>
      <div className="flex items-center gap-3">
        <Checkbox id="event-all-day" checked={f.allDay} onCheckedChange={(v) => set({ allDay: v === true })} />
        <Label htmlFor="event-all-day">All day</Label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={f.allDay ? 'First day' : 'Date'} error={errors.date ?? errors.start_date}>
          <Input type="date" value={f.date} onChange={(e) => set({ date: e.target.value, endDate: f.endDate < e.target.value ? e.target.value : f.endDate })} />
        </FormField>
        {f.allDay ? (
          <FormField label="Last day" error={errors.end_date}>
            <Input type="date" value={f.endDate} min={f.date} onChange={(e) => set({ endDate: e.target.value })} />
          </FormField>
        ) : null}
      </div>
      {f.allDay ? null : (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Starts" error={errors.starts_at}>
            <Input type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} />
          </FormField>
          <FormField label="Ends" hint={f.start && f.end && f.end <= f.start ? 'Ends the next day.' : undefined} error={errors.end ?? errors.ends_at}>
            <Input type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} />
          </FormField>
        </div>
      )}
      <Choice label="Repeat" value={f.repeat} options={(Object.keys(REPEAT_LABEL) as EventRepeat[]).map((r) => [r, REPEAT_LABEL[r]] as const)} onChange={(repeat) => set({ repeat })} />
      {f.repeat === 'monthly' && Number(f.date.slice(8)) > 28 ? (
        <p className="text-sm text-muted-foreground">In shorter months it falls on the last day of the month.</p>
      ) : null}
      {f.repeat !== 'none' ? (
        <FormField label="Repeat until (optional)" error={errors.recurrence_until}>
          <Input type="date" value={f.until} min={f.date} onChange={(e) => set({ until: e.target.value })} />
        </FormField>
      ) : null}
      <DialogFooter className="items-center">
        {series ? (
          <span className="mr-auto">
            {repeating ? (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setAsking({ action: 'delete' })}>
                Delete…
              </Button>
            ) : (
              <ConfirmDelete what="event" disabled={busy} onConfirm={() => destroy('all')} />
            )}
          </span>
        ) : null}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save event'}
        </Button>
      </DialogFooter>
    </form>
  )
}
