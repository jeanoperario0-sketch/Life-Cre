import { useEffect, useState } from 'react'
import { Pause, Play, Square } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDelete } from '@/components/shared/confirm-delete'
import { FormField } from '@/components/shared/form-field'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatLocalDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { formatDuration } from '@/lib/zoned-time'
import type { Me } from '@/modules/auth/api'
import {
  formatClock,
  useCurrentFocus,
  useDeleteFocus,
  useFocusAction,
  useFocusHistory,
  useStartFocus,
  type FocusSession,
} from './api'

const PRESETS = [25, 50] as const

/** FR-MEN-001 / US-030. The server owns the clock; this view only counts forward between refreshes. */
export function FocusPanel({ me }: { me: Me }) {
  const current = useCurrentFocus()

  if (current.isPending) return <LoadingState label="Loading focus" rows={2} />
  if (current.error) return <ErrorState title="Focus didn't load" error={current.error} onRetry={() => void current.refetch()} />

  return (
    <div className="space-y-4">
      {current.data ? <ActiveSession session={current.data} fetchedAt={current.dataUpdatedAt} /> : <StartForm />}
      <History me={me} />
    </div>
  )
}

function useTick(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [active])
  return now
}

function ActiveSession({ session, fetchedAt }: { session: FocusSession; fetchedAt: number }) {
  const action = useFocusAction()
  const running = session.state === 'running'
  const now = useTick(running)
  const elapsed = session.elapsed_seconds + (running ? Math.max(0, Math.floor((now - fetchedAt) / 1000)) : 0)
  const planned = session.planned_minutes ? session.planned_minutes * 60 : null
  const percent = planned ? Math.min(100, Math.round((elapsed / planned) * 100)) : null

  const act = (kind: 'pause' | 'resume' | 'stop') =>
    action.mutate(
      { id: session.id, action: kind },
      {
        onSuccess: () => {
          if (kind === 'stop') toast.success(`Focus session saved: ${formatDuration(Math.max(1, Math.round(elapsed / 60)))}`)
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    )

  return (
    <div className="rounded-xl border p-4">
      <p className="text-sm text-muted-foreground">{session.label ?? 'Focus session'} · {running ? 'Running' : 'Paused'}</p>
      <p role="timer" aria-live="off" aria-label={`Focused for ${formatClock(elapsed)}`} className={cn('tabular font-heading text-5xl font-extrabold tracking-tight', !running && 'text-muted-foreground')}>
        {formatClock(elapsed)}
      </p>
      {planned ? (
        <div
          role="progressbar"
          aria-label="Progress toward planned time"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent ?? 0}
          aria-valuetext={`${formatClock(elapsed)} of ${session.planned_minutes} minutes`}
          className="mt-3 h-2 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-lagoon" style={{ width: `${percent}%` }} />
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {running ? (
          <Button variant="outline" onClick={() => act('pause')} disabled={action.isPending}>
            <Pause aria-hidden /> Pause
          </Button>
        ) : (
          <Button variant="outline" onClick={() => act('resume')} disabled={action.isPending}>
            <Play aria-hidden /> Resume
          </Button>
        )}
        <Button onClick={() => act('stop')} disabled={action.isPending}>
          <Square aria-hidden /> Stop and save
        </Button>
      </div>
    </div>
  )
}

function StartForm() {
  const start = useStartFocus()
  const [label, setLabel] = useState('')
  const [planned, setPlanned] = useState<number | null>(25)

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start.mutate(
          { label: label.trim() || null, planned_minutes: planned },
          { onSuccess: () => setLabel(''), onError: (err) => toast.error(errorMessage(err)) },
        )
      }}
    >
      <FormField label="What are you focusing on? (optional)">
        <Input value={label} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
      </FormField>
      <fieldset>
        <legend className="mb-2 text-sm font-bold">Planned time</legend>
        <div role="radiogroup" aria-label="Planned time" className="flex flex-wrap gap-2">
          {PRESETS.map((m) => (
            <Button key={m} type="button" role="radio" aria-checked={planned === m} variant={planned === m ? 'default' : 'outline'} onClick={() => setPlanned(m)}>
              {m} min
            </Button>
          ))}
          <Button type="button" role="radio" aria-checked={planned === null} variant={planned === null ? 'default' : 'outline'} onClick={() => setPlanned(null)}>
            No limit
          </Button>
        </div>
      </fieldset>
      <div>
        <Button type="submit" disabled={start.isPending}>
          <Play aria-hidden /> Start focus
        </Button>
      </div>
    </form>
  )
}

function History({ me }: { me: Me }) {
  const history = useFocusHistory()
  const remove = useDeleteFocus()
  const ended = history.data?.filter((s) => s.state === 'ended').slice(0, 4) ?? []
  if (ended.length === 0) return null
  return (
    <div>
      <h3 className="mb-1 text-sm font-bold">Recent sessions</h3>
      <ul className="divide-y rounded-lg border">
        {ended.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
            <span className="min-w-0 flex-1">
              <span className="font-bold">{formatDuration(Math.max(1, Math.round(s.elapsed_seconds / 60)))}</span>
              {s.label ? (
                <>
                  {' · '}
                  <span>{s.label}</span>
                </>
              ) : null}
              <span className="tabular block text-muted-foreground">{formatLocalDate(s.local_date, me.locale, 'short')}</span>
            </span>
            <ConfirmDelete
              what="focus session"
              disabled={remove.isPending}
              onConfirm={() => remove.mutate(s.id, { onSuccess: () => toast('Focus session deleted'), onError: (e) => toast.error(errorMessage(e)) })}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
