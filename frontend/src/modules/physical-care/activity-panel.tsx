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
import { cn } from '@/lib/utils'
import { formatDuration, todayIn, utcToWallTime, wallTimeToUtc } from '@/lib/zoned-time'
import { ApiError } from '@/services/api-client'
import type { Me } from '@/modules/auth/api'
import {
  ACTIVITY_INTENSITIES,
  activitySchema,
  useActivities,
  useActivityTypes,
  useAddActivityType,
  useDeleteActivity,
  useSaveActivity,
  type Activity,
} from './api'

const M_PER_MILE = 1609.344

function formatDistance(m: number, units: Me['units'], locale: string): string {
  const value = units === 'imperial' ? m / M_PER_MILE : m / 1000
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value)} ${units === 'imperial' ? 'mi' : 'km'}`
}

/** FR-PHY-003 / US-023. A log only: no calories, targets or health interpretation. */
export function ActivityPanel({ me }: { me: Me }) {
  const list = useActivities()
  const remove = useDeleteActivity()
  const [editing, setEditing] = useState<Activity | 'new' | null>(null)

  return (
    <div className="space-y-4">
      <Button onClick={() => setEditing('new')}>
        <Plus aria-hidden />
        Log activity
      </Button>
      {list.isPending ? (
        <LoadingState label="Loading activity" rows={2} />
      ) : list.error ? (
        <ErrorState title="Activity didn't load" error={list.error} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title="No activity logged yet" description="Log a walk, a class or anything that got you moving." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {list.data.slice(0, 6).map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-bold">
                  {a.type_name} · {formatDuration(a.duration_minutes)}
                  {a.distance_m ? ` · ${formatDistance(a.distance_m, me.units, me.locale)}` : ''}
                </span>
                <span className="tabular text-muted-foreground">
                  {formatLocalDate(a.local_date, me.locale, 'short')} · {formatTime(a.started_at, me.time_zone, me.locale)} · {a.intensity}
                </span>
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${a.type_name ?? 'activity'}`} onClick={() => setEditing(a)}>
                <Pencil aria-hidden />
              </Button>
              <ConfirmDelete
                what="activity"
                disabled={remove.isPending}
                onConfirm={() => remove.mutate(a.id, { onSuccess: () => toast('Activity deleted'), onError: (e) => toast.error(errorMessage(e)) })}
              />
            </li>
          ))}
        </ul>
      )}
      {editing ? <ActivityDialog me={me} activity={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  )
}

type TypeRef = { type_code: string; custom_type_id: null } | { type_code: null; custom_type_id: string }

function ActivityDialog({ me, activity, onClose }: { me: Me; activity: Activity | null; onClose: () => void }) {
  const save = useSaveActivity()
  const types = useActivityTypes()
  const addType = useAddActivityType()
  const [start] = useState(() => (activity ? utcToWallTime(activity.started_at, me.time_zone) : { date: todayIn(me.time_zone), time: utcToWallTime(new Date().toISOString(), me.time_zone).time }))
  const [type, setType] = useState<TypeRef | null>(
    activity ? (activity.type_code ? { type_code: activity.type_code, custom_type_id: null } : { type_code: null, custom_type_id: activity.custom_type_id! }) : null,
  )
  const [date, setDate] = useState(start.date)
  const [time, setTime] = useState(start.time)
  const [minutes, setMinutes] = useState(activity ? String(activity.duration_minutes) : '30')
  const distanceUnit = me.units === 'imperial' ? 'mi' : 'km'
  const [distance, setDistance] = useState(
    activity?.distance_m ? String(Math.round((activity.distance_m / (me.units === 'imperial' ? M_PER_MILE : 1000)) * 100) / 100) : '',
  )
  const [intensity, setIntensity] = useState<Activity['intensity']>(activity?.intensity ?? 'moderate')
  const [note, setNote] = useState(activity?.note ?? '')
  const [newType, setNewType] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [conflict, setConflict] = useState<Activity | null>(null)

  const submit = (version?: number) => {
    const startedAt = wallTimeToUtc(date, time, me.time_zone)
    const next: Record<string, string> = {}
    if (!type) next.type_code = 'Choose an activity type.'
    if (!startedAt) next.started_at = 'Enter a date and a time.'
    const mins = Number(minutes)
    if (!Number.isInteger(mins) || mins < 1 || mins > 1440) next.duration_minutes = 'Enter a duration from 1 to 1,440 minutes.'
    const dist = distance.trim() === '' ? null : Number(distance)
    if (dist !== null && (!Number.isFinite(dist) || dist <= 0)) next.distance_m = `Enter a distance in ${distanceUnit}, or leave it empty.`
    setErrors(next)
    if (Object.keys(next).length > 0 || !type || !startedAt) return

    save.mutate(
      {
        ...type,
        started_at: startedAt,
        duration_minutes: mins,
        distance_m: dist === null ? null : Math.round(dist * (me.units === 'imperial' ? M_PER_MILE : 1000)),
        intensity,
        note: note.trim() || null,
        id: activity?.id,
        version: version ?? activity?.version,
      },
      {
        onSuccess: () => {
          toast.success(activity ? 'Activity updated' : 'Activity saved')
          onClose()
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'version_conflict') {
            const parsed = activitySchema.safeParse(error.current)
            if (parsed.success) setConflict(parsed.data)
            return
          }
          if (error instanceof ApiError && error.fields) setErrors(Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k, v[0]])))
          else setErrors({ form: errorMessage(error) })
        },
      },
    )
  }

  const chips = types.data
    ? [
        ...types.data.predefined.map((t) => ({ ref: { type_code: t.code, custom_type_id: null } as TypeRef, name: t.name })),
        ...types.data.custom.map((t) => ({ ref: { type_code: null, custom_type_id: t.id } as TypeRef, name: t.name })),
      ]
    : []
  const same = (a: TypeRef | null, b: TypeRef) => a !== null && a.type_code === b.type_code && a.custom_type_id === b.custom_type_id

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
              <DialogTitle>{activity ? 'Edit activity' : 'Log activity'}</DialogTitle>
              <DialogDescription>Times are in your time zone ({me.time_zone}).</DialogDescription>
            </DialogHeader>
            {errors.form ? <p role="alert" className="text-sm font-bold text-destructive">{errors.form}</p> : null}
            <fieldset>
              <legend className="mb-2 font-bold">Type</legend>
              {types.isPending ? (
                <LoadingState label="Loading types" rows={1} />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {chips.map(({ ref, name }) => (
                    <button
                      key={`${ref.type_code ?? ''}${ref.custom_type_id ?? ''}`}
                      type="button"
                      aria-pressed={same(type, ref)}
                      onClick={() => setType(ref)}
                      className={cn('min-h-9 rounded-full border px-3 text-sm', same(type, ref) ? 'border-lagoon bg-lagoon/10 font-bold' : 'border-input')}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
              {errors.type_code || errors.custom_type_id ? (
                <p role="alert" className="mt-1 text-sm font-bold text-destructive">{errors.type_code ?? errors.custom_type_id}</p>
              ) : null}
              <div className="mt-2 flex gap-2">
                <Input aria-label="Add your own activity type" placeholder="Add your own" value={newType} maxLength={60} onChange={(e) => setNewType(e.target.value)} />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!newType.trim() || addType.isPending}
                  onClick={() => addType.mutate(newType.trim(), { onSuccess: () => setNewType(''), onError: (e) => toast.error(errorMessage(e)) })}
                >
                  Add
                </Button>
              </div>
            </fieldset>
            <fieldset className="grid grid-cols-2 gap-3">
              <legend className="mb-1 font-bold">Started</legend>
              <FormField label="Date" error={errors.started_at}>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </FormField>
              <FormField label="Time">
                <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </FormField>
            </fieldset>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Minutes" error={errors.duration_minutes}>
                <Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
              </FormField>
              <FormField label={`Distance in ${distanceUnit} (optional)`} error={errors.distance_m}>
                <Input inputMode="decimal" value={distance} onChange={(e) => setDistance(e.target.value)} />
              </FormField>
            </div>
            <fieldset>
              <legend className="mb-2 font-bold">Intensity</legend>
              <div role="radiogroup" aria-label="Intensity" className="flex gap-2">
                {ACTIVITY_INTENSITIES.map((level) => (
                  <Button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={intensity === level}
                    variant={intensity === level ? 'default' : 'outline'}
                    onClick={() => setIntensity(level)}
                    className="capitalize"
                  >
                    {level}
                  </Button>
                ))}
              </div>
            </fieldset>
            <FormField label="Note (optional)" hint={`${note.length} / 1000`} error={errors.note}>
              <Textarea value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? 'Saving…' : 'Save activity'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConflictDialog
        open={conflict !== null}
        mine={`${minutes} min · ${intensity}`}
        saved={conflict ? `${conflict.duration_minutes} min · ${conflict.intensity}` : ''}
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
