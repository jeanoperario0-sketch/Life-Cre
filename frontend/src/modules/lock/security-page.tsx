import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router'
import { ChevronLeft } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/shared/form-field'
import { FormError } from '@/components/shared/form-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { ApiError } from '@/services/api-client'
import { cn } from '@/lib/utils'
import { AUTO_LOCK_CHOICES, useChangePin, useLockStatus, useSetAutoLock, type AutoLockMinutes } from './api'
import { PinInput } from './pin-input'
import { PIN_MISMATCH, pinSchema } from './schemas'

/** Settings → Security: change the PIN and choose when Life OS locks itself. */
export function SecuritySettingsPage() {
  return (
    <>
      <Link to="/settings" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ChevronLeft aria-hidden className="size-4" /> Settings
      </Link>
      <PageHeader title="Security" description="Your PIN locks Life OS on this device." />
      <div className="grid max-w-xl gap-8">
        <ChangePinSection />
        <AutoLockSection />
      </div>
    </>
  )
}

const changeSchema = z
  .object({
    current_pin: z.string().min(1, 'Enter your current PIN.'),
    new_pin: pinSchema,
    confirm_pin: z.string(),
  })
  .refine((v) => v.new_pin === v.confirm_pin, { path: ['confirm_pin'], message: PIN_MISMATCH })
type ChangeValues = z.infer<typeof changeSchema>

function ChangePinSection() {
  const change = useChangePin()
  const [formError, setFormError] = useState<string>()
  const { register, handleSubmit, setError, reset, formState } = useForm<ChangeValues>({
    resolver: zodResolver(changeSchema),
    defaultValues: { current_pin: '', new_pin: '', confirm_pin: '' },
  })

  const onSubmit = handleSubmit(({ current_pin, new_pin }) => {
    setFormError(undefined)
    change.mutate(
      { current_pin, new_pin },
      {
        onSuccess: () => {
          reset()
          toast.success('PIN changed')
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fields) {
            for (const name of ['current_pin', 'new_pin'] as const) {
              const message = error.fields[name]?.[0]
              if (message) setError(name, { message })
            }
            return
          }
          setFormError(errorMessage(error))
        },
        // Forget the PINs the mutation was called with.
        onSettled: () => change.reset(),
      },
    )
  })

  return (
    <section aria-labelledby="pin-heading" className="grid gap-3">
      <h2 id="pin-heading" className="font-heading text-xl font-bold">
        PIN
      </h2>
      <p className="text-muted-foreground">
        The lock stops someone using Life OS on this device. Someone who copies the device&apos;s storage could guess a short PIN, so a
        longer PIN is stronger.
      </p>
      <form onSubmit={onSubmit} noValidate className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised">
        <FormError message={formError} />
        <FormField label="Current PIN" error={formState.errors.current_pin?.message}>
          <PinInput {...register('current_pin')} />
        </FormField>
        <FormField label="New PIN" hint="6 to 12 digits." error={formState.errors.new_pin?.message}>
          <PinInput {...register('new_pin')} />
        </FormField>
        <FormField label="Confirm new PIN" error={formState.errors.confirm_pin?.message}>
          <PinInput {...register('confirm_pin')} />
        </FormField>
        <div>
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? 'Changing PIN…' : 'Change PIN'}
          </Button>
        </div>
      </form>
    </section>
  )
}

const minutesLabel = (m: number) => (m === 1 ? '1 minute' : `${m} minutes`)

function AutoLockSection() {
  const status = useLockStatus()
  if (status.isPending) return <LoadingState label="Loading auto-lock" rows={1} />
  if (status.error) return <ErrorState title="Auto-lock didn't load" error={status.error} onRetry={() => void status.refetch()} />
  return <AutoLockChoices saved={status.data.auto_lock_minutes} />
}

/**
 * The choice shows at once and stays while it saves; it goes back to the saved value only if the save fails.
 * Never disabled while saving: disabling the focused radio would drop keyboard focus to the page.
 */
function AutoLockChoices({ saved }: { saved: number }) {
  const save = useSetAutoLock()
  const [chosen, setChosen] = useState<number | null>(null)
  const [error, setError] = useState<string>()
  const current = chosen ?? saved

  const choose = (minutes: AutoLockMinutes) => {
    if (save.isPending || minutes === current) return
    setError(undefined)
    setChosen(minutes)
    save.mutate(minutes, {
      // The lock status was re-read before this runs (useSetAutoLock awaits it), so the saved value is current.
      onSuccess: () => {
        setChosen(null)
        toast.success(`Auto-lock set to ${minutesLabel(minutes)}`)
      },
      onError: (e) => {
        setChosen(null)
        setError(errorMessage(e))
      },
    })
  }

  return (
    <section aria-labelledby="auto-lock-heading" className="grid gap-3">
      <h2 id="auto-lock-heading" className="font-heading text-xl font-bold">
        Auto-lock
      </h2>
      <fieldset className="grid gap-3 rounded-xl border bg-card p-4 shadow-raised" aria-busy={save.isPending || undefined}>
        <legend className="sr-only">Lock Life OS after it's hidden for</legend>
        <p aria-hidden className="text-muted-foreground">
          Lock Life OS after it&apos;s hidden for
        </p>
        <div className="flex flex-wrap gap-2">
          {AUTO_LOCK_CHOICES.map((m) => (
            <label
              key={m}
              className={cn(
                'tabular inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-input px-3 font-bold',
                'has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                m === current ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
              )}
            >
              <input type="radio" name="auto-lock" value={m} checked={m === current} onChange={() => choose(m)} className="sr-only" />
              {minutesLabel(m)}
            </label>
          ))}
        </div>
        <FormError message={error} />
      </fieldset>
    </section>
  )
}
