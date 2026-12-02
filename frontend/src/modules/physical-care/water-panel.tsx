import { useState } from 'react'
import { Droplets, Minus, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/shared/form-field'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { formatTime, formatVolume } from '@/lib/format'
import { todayIn } from '@/lib/zoned-time'
import type { Me } from '@/modules/auth/api'
import { useAddWater, useDeleteWater, useSetWaterGoal, useWaterDay, useWaterEntries } from './api'

const ML_PER_FL_OZ = 29.5735295625

/** One glass: 250 ml, or 8 fl oz (≈237 ml) for imperial units. */
function glassMl(units: Me['units']): number {
  return units === 'imperial' ? Math.round(8 * ML_PER_FL_OZ) : 250
}

/** FR-PHY-001 / US-020, US-021. */
export function WaterPanel({ me }: { me: Me }) {
  const today = todayIn(me.time_zone)
  const day = useWaterDay(today)
  const entries = useWaterEntries(today)
  const add = useAddWater()
  const remove = useDeleteWater()
  const glass = glassMl(me.units)

  const addAmount = (ml: number) =>
    add.mutate(
      { amount_ml: ml },
      {
        onSuccess: () => toast.success(`${formatVolume(ml, me.units, me.locale)} added`),
        onError: (e) => toast.error(errorMessage(e)),
      },
    )

  if (day.isPending) return <LoadingState label="Loading water" rows={2} />
  if (day.error) return <ErrorState title="Water didn't load" error={day.error} onRetry={() => void day.refetch()} />

  const { total_ml, goal_ml, goal_is_default } = day.data
  const percent = Math.min(100, Math.round((total_ml / goal_ml) * 100))
  const total = formatVolume(total_ml, me.units, me.locale)
  const goal = formatVolume(goal_ml, me.units, me.locale)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Droplets aria-hidden className="size-6 shrink-0 text-lagoon" />
        <div
          role="progressbar"
          aria-label="Water today"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${total} of ${goal}`}
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-track"
        >
          <div className="h-full rounded-full bg-lagoon transition-[width]" style={{ width: `${percent}%` }} />
        </div>
        <span className="tabular text-sm">{percent}%</span>
      </div>
      <p className="tabular text-sm text-muted-foreground">
        {total} of {goal}
        {goal_is_default ? ' · starting goal, you can change it' : ''}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => addAmount(glass)} disabled={add.isPending}>
          <Plus aria-hidden />
          Add a glass
        </Button>
        <CustomAmount me={me} onAdd={addAmount} pending={add.isPending} />
        <GoalDialog me={me} currentMl={goal_ml} />
      </div>

      {entries.data && entries.data.length > 0 ? (
        <div>
          <h3 className="mb-1 text-sm font-bold">Today</h3>
          <ul className="divide-y rounded-lg border">
            {entries.data.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                <span>
                  {formatVolume(e.amount_ml, me.units, me.locale)}{' '}
                  <span className="tabular text-muted-foreground">{formatTime(e.occurred_at, me.time_zone, me.locale)}</span>
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${formatVolume(e.amount_ml, me.units, me.locale)} entry`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(e.id, { onSuccess: () => toast('Water entry removed'), onError: (err) => toast.error(errorMessage(err)) })}
                >
                  <Minus aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function CustomAmount({ me, onAdd, pending }: { me: Me; onAdd: (ml: number) => void; pending: boolean }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | undefined>()
  const unit = me.units === 'imperial' ? 'fl oz' : 'ml'

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const n = Number(value)
    const ml = me.units === 'imperial' ? Math.round(n * ML_PER_FL_OZ) : Math.round(n)
    if (!Number.isFinite(n) || ml < 1 || ml > 5000) {
      setError(me.units === 'imperial' ? 'Enter an amount between 1 and 169 fl oz.' : 'Enter an amount between 1 and 5,000 ml.')
      return
    }
    onAdd(ml)
    setOpen(false)
    setValue('')
    setError(undefined)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Other amount</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Add water</DialogTitle>
            <DialogDescription>Counts toward today.</DialogDescription>
          </DialogHeader>
          <FormField label={`Amount (${unit})`} error={error}>
            <Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          </FormField>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              Add water
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function GoalDialog({ me, currentMl }: { me: Me; currentMl: number }) {
  const setGoal = useSetWaterGoal()
  const [open, setOpen] = useState(false)
  const toDisplay = (ml: number) => (me.units === 'imperial' ? String(Math.round(ml / ML_PER_FL_OZ)) : String(ml))
  const [value, setValue] = useState(toDisplay(currentMl))
  const [error, setError] = useState<string | undefined>()
  const unit = me.units === 'imperial' ? 'fl oz' : 'ml'

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const n = Number(value)
    const ml = me.units === 'imperial' ? Math.round(n * ML_PER_FL_OZ) : Math.round(n)
    if (!Number.isFinite(n) || ml < 1 || ml > 20000) {
      setError('Enter a goal greater than 0.')
      return
    }
    setGoal.mutate(ml, {
      onSuccess: () => {
        toast.success('Water goal saved')
        setOpen(false)
      },
      onError: (e) => setError(errorMessage(e)),
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setValue(toDisplay(currentMl))
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost">Change goal</Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Daily water goal</DialogTitle>
            <DialogDescription>Applies from today. Earlier days keep the goal they had. This is your own target, not health advice.</DialogDescription>
          </DialogHeader>
          <FormField label={`Goal (${unit})`} error={error}>
            <Input inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
          </FormField>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={setGoal.isPending}>
              Save goal
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
