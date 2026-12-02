import { useState } from 'react'
import { Moon, Pencil, Plus } from 'lucide-react'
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
import { addDays, formatDuration, todayIn, utcToWallTime, wallTimeToUtc } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import { sleepLogSchema, useDeleteSleep, useSaveSleep, useSleepLogs, type SleepInput, type SleepLog } from './api'

/** FR-PHY-002 / US-022. Times are entered as wall-clock time in the profile time zone (ADR-0006). */
export function SleepPanel({ me }: { me: Me }) {
  const logs = useSleepLogs()
  const remove = useDeleteSleep()
  const [editing, setEditing] = useState<SleepLog | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing('new')}>
        <Plus aria-hidden />
        Log sleep
      </Button>
      {logs.isPending ? (
        <LoadingState label="Loading sleep" rows={2} />
      ) : logs.error ? (
        <ErrorState title="Sleep didn't load" error={logs.error} onRetry={() => void logs.refetch()} />
      ) : logs.data.length === 0 ? (
        <EmptyState icon={Moon} title="No sleep logged yet" description="Log last night to start seeing your sleep here." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {logs.data.slice(0, 7).map((log) => (
            <li key={log.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {formatDuration(log.duration_minutes)} · quality {log.quality} of 5
                </span>
                <span className="tabular text-muted-foreground">
                  {formatLocalDate(log.local_date, me.locale, 'short')} · {formatTime(log.bed_at, me.time_zone, me.locale)}–
                  {formatTime(log.wake_at, me.time_zone, me.locale)}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label="Edit sleep" onClick={() => setEditing(log)}>
                <Pencil aria-hidden />
              </Button>
              <ConfirmDelete
                what="sleep entry"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(log.id, { onSuccess: () => toast('Sleep entry deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
      {editing ? <SleepDialog me={me} log={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

interface FormState {
  bedDate: string
  bedTime: string
  wakeDate: string
  wakeTime: string
  quality: number
  note: string
}

function initialState(me: Me, log: SleepLog | null): FormState {
  if (log) {
    const bed = utcToWallTime(log.bed_at, me.time_zone)
    const wake = utcToWallTime(log.wake_at, me.time_zone)
    return { bedDate: bed.date, bedTime: bed.time, wakeDate: wake.date, wakeTime: wake.time, quality: log.quality, note: log.note ?? '' }
  }
  const today = todayIn(me.time_zone)
  return { bedDate: addDays(today, -1), bedTime: '23:00', wakeDate: today, wakeTime: '07:00', quality: 3, note: '' }
}

function SleepDialog({ me, log, onClose }: { me: Me; log: SleepLog | null; onClose: () => void }) {
  const save = useSaveSleep()
  const [form, setForm] = useState<FormState>(() => initialState(me, log))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [conflict, setConflict] = useState<SleepLog | null>(null)
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }))

  const bedAt = wallTimeToUtc(form.bedDate, form.bedTime, me.time_zone)
  const wakeAt = wallTimeToUtc(form.wakeDate, form.wakeTime, me.time_zone)

  const submit = (version?: number) => {
    if (!bedAt || !wakeAt) {
      setErrors({ [bedAt ? 'wake_at' : 'bed_at']: 'Enter a date and a time.' })
      return
    }
    setErrors({})
    const input: SleepInput = { bed_at: bedAt, wake_at: wakeAt, quality: form.quality, note: form.note.trim() || null }
    save.mutate(
      { ...input, id: log?.id, version: version ?? log?.version },
      {
        onSuccess: () => {
          toast.success(log ? 'Sleep updated' : 'Sleep saved')
          onClose()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'version_conflict') {
            const parsed = sleepLogSchema.safeParse(error.current)
            if (parsed.success) setConflict(parsed.data)
            return
          }
          if (error instanceof ApiError && error.fields) {
            setErrors(Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k, v[0]])))
          } else {
            setErrors({ form: errorMessage(error) })
          }
        },
      },
    )
  }

  const summary = (s: { duration?: number; quality: number }) => `${s.duration !== undefined ? formatDuration(s.duration) + ' · ' : ''}quality ${s.quality} of 5`
  const mineMinutes = bedAt && wakeAt ? Math.round((Date.parse(wakeAt) - Date.parse(bedAt)) / 60_000) : 0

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
              <DialogTitle>{log ? 'Edit sleep' : 'Log sleep'}</DialogTitle>
              <DialogDescription>Times are in your time zone ({me.time_zone}).</DialogDescription>
            </DialogHeader>
            {errors.form ? (
              <p role="alert" className="text-sm font-bold text-destructive">
                {errors.form}
              </p>
            ) : null}
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-1 font-bold">Went to bed</legend>
              <FormField label="Date" error={errors.bed_at}>
                <Input type="date" value={form.bedDate} onChange={(e) => set({ bedDate: e.target.value })} />
              </FormField>
              <FormField label="Time">
                <Input type="time" value={form.bedTime} onChange={(e) => set({ bedTime: e.target.value })} />
              </FormField>
            </fieldset>
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-1 font-bold">Woke up</legend>
              <FormField label="Date" error={errors.wake_at}>
                <Input type="date" value={form.wakeDate} onChange={(e) => set({ wakeDate: e.target.value })} />
              </FormField>
              <FormField label="Time">
                <Input type="time" value={form.wakeTime} onChange={(e) => set({ wakeTime: e.target.value })} />
              </FormField>
            </fieldset>
            <p className="tabular text-sm text-muted-foreground" aria-live="polite">
              Duration: {mineMinutes > 0 ? formatDuration(mineMinutes) : '—'}
            </p>
            <fieldset>
              <legend className="mb-2 font-bold">How well did you sleep?</legend>
              <div role="radiogroup" aria-label="Sleep quality, 1 is poorly and 5 is very well" className="flex gap-2">
                {[1, 2, 3, 4, 5].map((q) => (
                  <Button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={form.quality === q}
                    variant={form.quality === q ? 'default' : 'outline'}
                    size="icon"
                    onClick={() => set({ quality: q })}
                  >
                    {q}
                  </Button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">1 = poorly · 5 = very well</p>
              {errors.quality ? <p role="alert" className="text-sm font-bold text-destructive">{errors.quality}</p> : null}
            </fieldset>
            <FormField label="Note (optional)" hint={`${form.note.length} / 1000`} error={errors.note}>
              <Textarea value={form.note} maxLength={1000} onChange={(e) => set({ note: e.target.value })} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : 'Save sleep'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConflictDialog
        open={conflict !== null}
        mine={summary({ duration: mineMinutes, quality: form.quality })}
        saved={conflict ? summary({ duration: conflict.duration_minutes, quality: conflict.quality }) : ''}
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
