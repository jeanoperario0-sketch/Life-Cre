import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { FormField } from '@/components/shared/form-field'
import { errorMessage } from '@/components/shared/states'
import { ApiError } from '@/services/api-client'
import { useCreateGoal, useUpdateGoal, type Goal } from './api'
import { progressText } from './format'

export function GoalProgress({ goal, locale, size = 'sm' }: { goal: Goal; locale: string; size?: 'sm' | 'lg' }) {
  const pct = goal.progress.percent ?? 0
  const text = progressText(goal, locale)
  return (
    <div className="grid gap-1.5">
      <div
        role="progressbar"
        aria-label={`${goal.title} progress`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={text}
        className={size === 'lg' ? 'h-3 overflow-hidden rounded-full bg-track' : 'h-2 overflow-hidden rounded-full bg-track'}
      >
        <span className="block h-full rounded-full bg-lagoon transition-[width] motion-reduce:transition-none" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">{text}</p>
    </div>
  )
}

function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError && error.fields) return Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k.replace(/\.\d+$/, ''), v[0]]))
  if (error instanceof ApiError && error.code === 'version_conflict') return { form: 'This goal changed on another device. Close and open it again to see the latest version.' }
  return { form: errorMessage(error) }
}

function numberOrNull(v: string): number | null {
  return v.trim() === '' ? null : Number(v)
}

/** US-060 (new) and goal details (edit). The progress method is chosen once. */
export function GoalDialog({ goal, onClose, onCreated }: { goal: Goal | null; onClose: () => void; onCreated?: (g: Goal) => void }) {
  const create = useCreateGoal()
  const update = useUpdateGoal()
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [area, setArea] = useState(goal?.life_area ?? '')
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? '')
  const [method, setMethod] = useState<Goal['progress_method']>(goal?.progress_method ?? 'milestones')
  const [target, setTarget] = useState(goal?.target_value?.toString() ?? '')
  const [unit, setUnit] = useState(goal?.unit ?? '')
  const [current, setCurrent] = useState(goal?.current_value?.toString() ?? '0')
  const [milestones, setMilestones] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const busy = create.isPending || update.isPending

  const submit = () => {
    const next: Record<string, string> = {}
    if (!title.trim()) next.title = 'Give the goal a title.'
    if (method === 'numeric') {
      if (!(Number(target) > 0)) next.target_value = 'Set a target greater than 0, like 10.'
      if (!unit.trim()) next.unit = 'Add a unit, like km or books.'
      if (current.trim() !== '' && !(Number(current) >= 0)) next.current_value = 'Use 0 or more.'
    }
    setErrors(next)
    if (Object.keys(next).length) return
    const base = { title: title.trim(), description: description.trim() || null, life_area: area.trim() || null, target_date: targetDate || null }
    const numeric = method === 'numeric' ? { target_value: Number(target), unit: unit.trim(), current_value: numberOrNull(current) ?? 0 } : {}
    const fail = (e: unknown) => setErrors(fieldErrors(e))
    if (goal) {
      update.mutate({ ...base, ...numeric, id: goal.id, version: goal.version }, { onSuccess: () => (toast.success('Goal saved'), onClose()), onError: fail })
    } else {
      const list = milestones.split('\n').map((m) => m.trim()).filter(Boolean)
      create.mutate(
        { ...base, ...numeric, progress_method: method, ...(method === 'milestones' && list.length ? { milestones: list } : {}) },
        { onSuccess: (res) => (toast.success('Goal saved'), onClose(), onCreated?.(res!.data)), onError: fail },
      )
    }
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
            <DialogTitle>{goal ? 'Edit goal' : 'New goal'}</DialogTitle>
            <DialogDescription>{goal ? 'Change the details. How progress is measured stays as it is.' : 'Something you are working towards. Break it into milestones, or track a number.'}</DialogDescription>
          </DialogHeader>
          {errors.form ? (
            <p role="alert" className="text-sm font-bold text-destructive">
              {errors.form}
            </p>
          ) : null}
          <FormField label="Title" error={errors.title}>
            <Input value={title} maxLength={120} placeholder="Run a 10k" onChange={(e) => setTitle(e.target.value)} />
          </FormField>
          <FormField label="Why it matters (optional)" error={errors.description}>
            <Textarea value={description} maxLength={4000} rows={2} onChange={(e) => setDescription(e.target.value)} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Life area (optional)" error={errors.life_area}>
              <Input value={area} maxLength={40} placeholder="Body" onChange={(e) => setArea(e.target.value)} />
            </FormField>
            <FormField label="Target date (optional)" error={errors.target_date}>
              <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
            </FormField>
          </div>
          {goal ? null : (
            <fieldset className="grid gap-2">
              <legend className="mb-1 font-bold">How you'll measure it</legend>
              <div role="radiogroup" aria-label="How you'll measure it" className="flex flex-wrap gap-2">
                <Button type="button" role="radio" aria-checked={method === 'milestones'} variant={method === 'milestones' ? 'default' : 'outline'} onClick={() => setMethod('milestones')}>
                  Milestones
                </Button>
                <Button type="button" role="radio" aria-checked={method === 'numeric'} variant={method === 'numeric' ? 'default' : 'outline'} onClick={() => setMethod('numeric')}>
                  A number
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">This can't be changed later.</p>
            </fieldset>
          )}
          {method === 'numeric' ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Target" error={errors.target_value}>
                <Input type="number" inputMode="decimal" min={0} step="any" value={target} placeholder="12" onChange={(e) => setTarget(e.target.value)} />
              </FormField>
              <FormField label="Unit" error={errors.unit}>
                <Input value={unit} maxLength={20} placeholder="books" onChange={(e) => setUnit(e.target.value)} />
              </FormField>
              <FormField label="So far" error={errors.current_value}>
                <Input type="number" inputMode="decimal" min={0} step="any" value={current} onChange={(e) => setCurrent(e.target.value)} />
              </FormField>
            </div>
          ) : goal ? null : (
            <FormField label="Milestones (optional)" hint="One per line. You can add more later." error={errors.milestones}>
              <Textarea value={milestones} rows={4} placeholder={'Run 3 km\nRun 5 km'} onChange={(e) => setMilestones(e.target.value)} />
            </FormField>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving…' : 'Save goal'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
