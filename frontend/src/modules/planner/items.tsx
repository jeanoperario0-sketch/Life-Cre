import { Check, ChevronDown, ChevronsUp, Repeat } from 'lucide-react'
import { toast } from 'sonner'
import { errorMessage } from '@/components/shared/states'
import { formatLocalDate, formatWallTime } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useCompleteTask, type Occurrence, type PlannerBlock, type PlannerTask } from './api'
import { PRIORITY_LABEL, blockTimes, occurrenceTimes } from './format'

/**
 * One row per planner item. Each kind keeps one look everywhere (day, week, month):
 * routine blocks sit on a lagoon rule, events on a plum rule, tasks have a tick box.
 * The kind is also in the group heading and in text, never in colour alone (NFR-A11Y).
 */
const ROW = 'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function Gutter({ children }: { children: React.ReactNode }) {
  return <span className="tabular w-[6.5rem] shrink-0 pt-px text-sm text-muted-foreground">{children}</span>
}

export function PriorityMark({ priority }: { priority: PlannerTask['priority'] }) {
  if (priority === 'medium') return null
  const Icon = priority === 'high' ? ChevronsUp : ChevronDown
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-sm', priority === 'high' ? 'font-bold' : 'text-muted-foreground')}>
      <Icon aria-hidden className="size-4" />
      {PRIORITY_LABEL[priority]}
    </span>
  )
}

export function RepeatMark({ repeat }: { repeat: string | null }) {
  if (!repeat || repeat === 'none') return null
  return (
    <span className="inline-flex items-center text-muted-foreground" title={`Repeats ${repeat}`}>
      <Repeat aria-hidden className="size-3.5" />
      <span className="sr-only">, repeats {repeat}</span>
    </span>
  )
}

export function TaskRow({ task, locale, showDue, onOpen }: { task: PlannerTask; locale: string; showDue?: boolean; onOpen: () => void }) {
  const complete = useCompleteTask()
  const done = task.status === 'done'
  const toggle = () =>
    complete.mutate(
      { id: task.id, done: !done },
      {
        onSuccess: (res) => {
          const next = res.meta?.next_task
          toast(done ? 'Task reopened' : next?.due_date ? `Done. The next one is on ${formatLocalDate(next.due_date, locale, 'short')}.` : 'Task done')
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )
  return (
    <div className="flex items-start gap-2 rounded-lg border bg-card px-2 py-1.5">
      <button
        type="button"
        aria-pressed={done}
        aria-label={`${task.title}, done`}
        disabled={complete.isPending}
        onClick={toggle}
        className={cn(
          'mt-1 grid size-7 shrink-0 place-items-center rounded-md border-2 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none',
          done ? 'border-lagoon bg-lagoon text-card' : 'border-input text-transparent hover:border-lagoon',
        )}
      >
        <Check aria-hidden className="size-4" strokeWidth={3} />
      </button>
      <button type="button" onClick={onOpen} className={cn(ROW, 'px-1 py-1')}>
        <span className="min-w-0 flex-1">
          <span className={cn('font-bold break-words', done && 'text-muted-foreground line-through')}>{task.title}</span>
          <RepeatMark repeat={task.recurrence} />
          <span className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            {showDue && task.due_date ? <span>due {formatLocalDate(task.due_date, locale, 'short')}</span> : null}
            {task.due_time ? <span className="tabular">{formatWallTime(task.due_time, locale)}</span> : null}
          </span>
        </span>
        <PriorityMark priority={task.priority} />
        <span className="sr-only">Edit</span>
      </button>
    </div>
  )
}

export function BlockRow({ block, locale, onOpen }: { block: PlannerBlock; locale: string; onOpen: () => void }) {
  const carried = block.continues_from_previous_day
  return (
    <button type="button" onClick={onOpen} className={cn(ROW, 'border-l-4 border-lagoon bg-[color-mix(in_oklch,var(--card),var(--lagoon)_7%)] hover:bg-[color-mix(in_oklch,var(--card),var(--lagoon)_13%)]')}>
      <Gutter>{carried ? `Until ${formatWallTime(block.end_time, locale)}` : blockTimes(block, locale)}</Gutter>
      <span className="min-w-0 flex-1">
        <span className="font-bold break-words">{block.name}</span>
        <span className="block text-sm text-muted-foreground">
          {[carried ? 'From last night' : null, block.life_area].filter(Boolean).join(' · ') || 'Routine'}
        </span>
      </span>
    </button>
  )
}

export function EventRow({ event, timeZone, locale, onOpen }: { event: Occurrence; timeZone: string; locale: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={cn(ROW, 'border-l-4 border-plum bg-[color-mix(in_oklch,var(--card),var(--plum)_7%)] hover:bg-[color-mix(in_oklch,var(--card),var(--plum)_13%)]')}>
      <Gutter>{occurrenceTimes(event, timeZone, locale)}</Gutter>
      <span className="min-w-0 flex-1">
        <span className="font-bold break-words">{event.title}</span>
        <RepeatMark repeat={event.recurrence} />
        {event.is_all_day && event.start_date !== event.end_date ? (
          <span className="block text-sm text-muted-foreground">
            {formatLocalDate(event.start_date!, locale, 'short')} – {formatLocalDate(event.end_date!, locale, 'short')}
          </span>
        ) : null}
      </span>
    </button>
  )
}
