import { useEffect, useState, type ReactNode } from 'react'
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/shared/form-field'
import { FormError } from '@/components/shared/form-dialog'
import { errorMessage } from '@/components/shared/states'
import { ApiError } from '@/services/api-client'
import { cn } from '@/lib/utils'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { LOCK_QUERY_KEY, useLockStatus, useSetup, useUnlock } from './api'
import { PinInput } from './pin-input'
import { PIN_MISMATCH, pinSchema } from './schemas'
import { currencyCodes, currencyLabel, defaultCurrency } from './currency'

/*
 * First run and unlock. Both sit in the public layout under RequireLockState, which has already read the lock
 * status, so these pages never render without it.
 */

export const FORGOT_PIN_TEXT = "If you forget this PIN, your journal can't be recovered by anyone. You can erase everything and start again."
/**
 * The brand ring (BrandMark) at lock-screen size. While a wrong-PIN delay runs, the lagoon arc is the time left
 * and drains to empty; otherwise it rests at the brand's quarter arc. Decorative: text carries the meaning.
 */
function LockRing({ fraction }: { fraction: number | null }) {
  const r = 26
  const circumference = 2 * Math.PI * r
  const shown = fraction ?? 0.29
  return (
    <svg viewBox="0 0 64 64" aria-hidden className="size-16 shrink-0">
      <circle cx="32" cy="32" r={r} fill="none" stroke="var(--track)" strokeWidth="7" />
      <circle
        cx="32"
        cy="32"
        r={r}
        fill="none"
        stroke="var(--lagoon)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - shown)}
        transform="rotate(-90 32 32)"
        className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-1000 motion-safe:ease-linear"
      />
      <path d="M32 32 L32 13" stroke="var(--sun)" strokeWidth="5" strokeLinecap="round" />
    </svg>
  )
}

function LockCard({
  title,
  description,
  ring = null,
  children,
  footer,
}: {
  title: string
  description: string
  ring?: number | null
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <Card className="gap-5 py-6 shadow-raised ring-0">
      <CardHeader className="gap-3 px-6">
        <LockRing fraction={ring} />
        <CardTitle>
          <h1 id="page-title" tabIndex={-1} className="font-heading text-3xl font-extrabold tracking-tight outline-none">
            {title}
          </h1>
        </CardTitle>
        <CardDescription className="text-base">{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-6">{children}</CardContent>
      {footer ? <CardFooter className="flex-col items-start gap-2 border-t px-6 pt-5 text-sm">{footer}</CardFooter> : null}
    </Card>
  )
}

/** Maps a 422 onto form fields; returns the message for anything not tied to a listed field. */
function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: Path<T>[]): string | undefined {
  if (error instanceof ApiError && error.fields) {
    let unmatched: string | undefined
    for (const [name, messages] of Object.entries(error.fields)) {
      if ((fields as string[]).includes(name)) setError(name as Path<T>, { message: messages[0] })
      else unmatched ??= messages[0]
    }
    return unmatched
  }
  return errorMessage(error)
}

const setupSchema = z
  .object({
    display_name: z.string().trim().max(80, 'Use 80 characters or fewer.'),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Choose a currency, like PHP.'),
    pin: pinSchema,
    confirm_pin: z.string(),
  })
  .refine((v) => v.pin === v.confirm_pin, { path: ['confirm_pin'], message: PIN_MISMATCH })
type SetupValues = z.infer<typeof setupSchema>

export function SetupPage() {
  const setup = useSetup()
  const unlock = useUnlock()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState<string>()
  const [codes] = useState(currencyCodes)
  const { register, handleSubmit, setError, formState } = useForm<SetupValues>({
    resolver: zodResolver(setupSchema),
    defaultValues: { display_name: '', currency: defaultCurrency(globalThis.navigator?.language ?? 'en'), pin: '', confirm_pin: '' },
  })
  const busy = setup.isPending || unlock.isPending

  // On success the lock status becomes unlocked and RequireLockState opens Today.
  const onSubmit = handleSubmit(async ({ display_name, currency, pin }) => {
    setFormError(undefined)
    let setUp = false
    try {
      await setup.mutateAsync({ pin, display_name: display_name || 'You', currency })
      setUp = true
      await unlock.mutateAsync(pin)
    } catch (error) {
      if (setUp) {
        // Set up but not unlocked: re-read the lock status so the guard moves on to the unlock screen.
        toast.info('Life OS is set up. Enter your PIN to unlock it.')
        void queryClient.invalidateQueries({ queryKey: LOCK_QUERY_KEY })
        return
      }
      // useSetup re-reads the lock status on 409 already_set_up; the guard then opens unlock.
      if (error instanceof ApiError && error.code === 'already_set_up') return
      setFormError(applyServerErrors(error, setError, ['display_name', 'currency', 'pin']))
    } finally {
      // Forget the PIN the mutations were called with.
      setup.reset()
      unlock.reset()
    }
  })

  return (
    <LockCard title="Set up Life OS" description="Everything stays on this device. Choose a PIN to lock it.">
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="Your name (optional)" error={formState.errors.display_name?.message}>
          <Input autoComplete="off" placeholder="You" {...register('display_name')} />
        </FormField>
        <FormField label="Currency" hint="Used for Money." error={formState.errors.currency?.message}>
          <select
            {...register('currency')}
            className="h-10 rounded-lg border border-input bg-card px-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          >
            {codes.map((code) => (
              <option key={code} value={code}>
                {currencyLabel(code)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="PIN" hint="6 to 12 digits." error={formState.errors.pin?.message}>
          <PinInput {...register('pin')} />
        </FormField>
        <FormField label="Confirm PIN" error={formState.errors.confirm_pin?.message}>
          <PinInput {...register('confirm_pin')} />
        </FormField>
        <p className="rounded-lg border-l-4 border-sun bg-muted px-3 py-2.5 text-sm">{FORGOT_PIN_TEXT}</p>
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? 'Setting up…' : 'Set up Life OS'}
        </Button>
      </form>
    </LockCard>
  )
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
const spoken = (seconds: number) => (seconds < 60 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`)

/** Seconds left on a wrong-PIN delay, ticking down on this device. */
function useCountdown(initialSeconds: number) {
  const [delay, setDelay] = useState(() => (initialSeconds > 0 ? { until: Date.now() + initialSeconds * 1000, total: initialSeconds } : null))
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!delay) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= delay.until) setDelay(null)
    }, 250)
    return () => clearInterval(id)
  }, [delay])
  const remaining = delay ? Math.max(0, Math.ceil((delay.until - now) / 1000)) : 0
  return {
    remaining,
    total: delay?.total ?? 0,
    start: (seconds: number) => {
      const t = Date.now()
      setNow(t)
      setDelay({ until: t + seconds * 1000, total: seconds })
    },
  }
}

const unlockSchema = z.object({ pin: pinSchema })

export function UnlockPage() {
  const { data: status } = useLockStatus()
  return <UnlockForm initialWait={status?.state === 'locked' ? status.retry_after_seconds : 0} />
}

function UnlockForm({ initialWait }: { initialWait: number }) {
  const unlock = useUnlock()
  const countdown = useCountdown(initialWait)
  const [formError, setFormError] = useState<string>()
  const { register, handleSubmit, setError, setValue, setFocus, formState } = useForm<z.infer<typeof unlockSchema>>({
    resolver: zodResolver(unlockSchema),
    defaultValues: { pin: '' },
  })
  const waiting = countdown.remaining > 0

  // On success the lock status becomes unlocked and RequireLockState opens the page the member came from.
  const onSubmit = handleSubmit(({ pin }) => {
    setFormError(undefined)
    unlock.mutate(pin, {
      onSuccess: (status) => {
        if (status.state !== 'locked') return
        setValue('pin', '')
        if (status.retry_after_seconds > 0) countdown.start(status.retry_after_seconds)
        else setError('pin', { message: "That PIN isn't right." })
        setFocus('pin')
      },
      onError: (error) => setFormError(applyServerErrors(error, setError, ['pin'])),
      // Forget the PIN the mutation was called with.
      onSettled: () => unlock.reset(),
    })
  })

  return (
    <LockCard
      title="Unlock Life OS"
      description="Enter your PIN."
      ring={waiting ? countdown.remaining / countdown.total : null}
      footer={
        <details className="group w-full">
          <summary className="cursor-pointer font-bold underline underline-offset-2">Forgot your PIN?</summary>
          <div className="mt-2 grid gap-2 text-muted-foreground">
            <p>{FORGOT_PIN_TEXT}</p>
            <Link to="/erase" className="font-bold text-foreground underline underline-offset-2">
              Erase and start again
            </Link>
          </div>
        </details>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="PIN" error={formState.errors.pin?.message}>
          <PinInput autoFocus {...register('pin')} />
        </FormField>
        {waiting ? (
          <div role="status" className="grid gap-0.5">
            <p className="font-bold">Too many tries.</p>
            <p aria-hidden className="tabular text-muted-foreground">
              Try again in {clock(countdown.remaining)}
            </p>
            <span className="sr-only">Wait {spoken(countdown.total)}, then try again.</span>
          </div>
        ) : null}
        <Button type="submit" size="lg" disabled={waiting || unlock.isPending} className={cn(unlock.isPending && 'cursor-progress')}>
          {unlock.isPending ? 'Unlocking…' : 'Unlock'}
        </Button>
      </form>
    </LockCard>
  )
}
