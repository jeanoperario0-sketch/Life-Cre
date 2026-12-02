import { useState } from 'react'
import { Bell, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { errorMessage } from '@/components/shared/states'

/**
 * FR-NOT-002 / FR-NOT-006: up to five in-app reminder times for one record. Used by care routines and habits.
 * `save` resolves with the times the server stored.
 */
export function ReminderTimes({
  saved,
  hint,
  save,
  pending,
}: {
  saved: string[]
  hint: string
  save: (times: string[]) => Promise<string[]>
  pending: boolean
}) {
  const [times, setTimes] = useState<string[]>(saved)
  const [error, setError] = useState<string | null>(null)
  const changed = times.join() !== saved.join()

  const submit = () => {
    const filled = times.filter(Boolean)
    if (new Set(filled).size !== filled.length) {
      setError('Each reminder time can be used once.')
      return
    }
    setError(null)
    save(filled).then(
      (stored) => {
        setTimes(stored)
        toast.success(filled.length ? 'Reminders saved' : 'Reminders turned off')
      },
      (e: unknown) => setError(errorMessage(e)),
    )
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 font-bold">Reminders</legend>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {times.map((t, i) => (
        <div key={i} className="flex gap-2">
          <Input type="time" aria-label={`Reminder ${i + 1}`} value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} className="w-40" />
          <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove reminder ${i + 1}`} onClick={() => setTimes(times.filter((_, j) => j !== i))}>
            <X aria-hidden />
          </Button>
        </div>
      ))}
      {error ? <p role="alert" className="text-sm font-bold text-destructive">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={times.length >= 5} onClick={() => setTimes([...times, '21:00'])}>
          <Bell aria-hidden /> Add reminder
        </Button>
        {changed ? (
          <Button type="button" disabled={pending} onClick={submit}>
            {pending ? 'Saving…' : 'Save reminders'}
          </Button>
        ) : null}
      </div>
    </fieldset>
  )
}
