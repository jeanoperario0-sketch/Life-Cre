import { useState } from 'react'
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { MailCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { FormField } from '@/components/shared/form-field'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { ApiError } from '@/services/api-client'
import { safeNext } from '@/lib/safe-next'
import {
  useForgotPassword,
  useLegalVersions,
  useLogin,
  useLogout,
  useMe,
  useRegister,
  useResendVerification,
  useResetPassword,
  useTwoFactorChallenge,
} from './api'

/** Maps an API 422 onto form fields; returns the message for anything not tied to a field. */
function applyServerErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, fields: Path<T>[]): string | null {
  if (error instanceof ApiError && error.fields) {
    let unmatched: string | null = null
    for (const [name, messages] of Object.entries(error.fields)) {
      if ((fields as string[]).includes(name)) setError(name as Path<T>, { message: messages[0] })
      else unmatched ??= messages[0]
    }
    return unmatched
  }
  return errorMessage(error)
}


function AuthCard({ title, description, children, footer }: { title: string; description?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <Card className="gap-5 py-6 shadow-raised ring-0">
      <CardHeader className="px-6">
        <CardTitle>
          <h1 id="page-title" tabIndex={-1} className="font-heading text-3xl font-extrabold tracking-tight outline-none">
            {title}
          </h1>
        </CardTitle>
        {description ? <CardDescription className="text-base">{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="px-6">{children}</CardContent>
      {footer ? <CardFooter className="flex-col items-start gap-2 border-t px-6 pt-5 text-sm">{footer}</CardFooter> : null}
    </Card>
  )
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  )
}

const signInSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(1, 'Enter your password.'),
})
type SignInValues = z.infer<typeof signInSchema>

export function SignInPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const login = useLogin()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<SignInValues>({ resolver: zodResolver(signInSchema) })
  const next = safeNext(params.get('next'))

  const onSubmit = handleSubmit((values) => {
    setFormError(null)
    login.mutate(values, {
      onSuccess: (res) => {
        if (res.data.two_factor) void navigate(`/two-factor?next=${encodeURIComponent(next)}`)
        else void navigate(next, { replace: true })
      },
      onError: (error) => setFormError(applyServerErrors(error, setError, ['email', 'password'])),
    })
  })

  return (
    <AuthCard
      title="Sign in"
      description="Welcome back."
      footer={
        <>
          <Link to="/forgot-password" className="font-bold underline underline-offset-2">
            Forgot your password?
          </Link>
          <p className="text-muted-foreground">
            New here?{' '}
            <Link to="/register" className="font-bold text-foreground underline underline-offset-2">
              Create an account
            </Link>
          </p>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="Email" error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </FormField>
        <FormField label="Password" error={formState.errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </FormField>
        <Button type="submit" size="lg" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
    </AuthCard>
  )
}

const twoFactorSchema = z.object({ code: z.string().trim().min(1, 'Enter the code from your authenticator app or a recovery code.') })

export function TwoFactorPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const challenge = useTwoFactorChallenge()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof twoFactorSchema>>({ resolver: zodResolver(twoFactorSchema) })

  const onSubmit = handleSubmit(({ code }) => {
    setFormError(null)
    const body = /^\d{6}$/.test(code) ? { code } : { recovery_code: code }
    challenge.mutate(body, {
      onSuccess: () => void navigate(safeNext(params.get('next')), { replace: true }),
      onError: (error) => setFormError(applyServerErrors(error, setError, ['code'])),
    })
  })

  return (
    <AuthCard title="Two-step sign-in" description="Enter the 6-digit code from your authenticator app, or one of your recovery codes.">
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="Code" error={formState.errors.code?.message}>
          <Input autoComplete="one-time-code" inputMode="text" {...register('code')} />
        </FormField>
        <Button type="submit" size="lg" disabled={challenge.isPending}>
          {challenge.isPending ? 'Checking…' : 'Continue'}
        </Button>
      </form>
    </AuthCard>
  )
}

const registerSchema = z
  .object({
    display_name: z.string().trim().min(1, 'Enter your name.').max(80, 'Use 80 characters or fewer.'),
    email: z.email('Enter a valid email address.'),
    password: z.string().min(12, 'Use at least 12 characters.').max(128, 'Use 128 characters or fewer.'),
    password_confirmation: z.string(),
    accept: z.literal(true, { error: 'Accept the terms and privacy notice to continue.' }),
  })
  .refine((v) => v.password === v.password_confirmation, {
    path: ['password_confirmation'],
    message: "Passwords don't match.",
  })
type RegisterValues = z.input<typeof registerSchema>

export function RegisterPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const legal = useLegalVersions()
  const registerAccount = useRegister()
  const [formError, setFormError] = useState<string | null>(null)
  const invitationToken = params.get('invite') ?? undefined
  const { register, handleSubmit, setError, setValue, watch, formState } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { accept: false as unknown as true },
  })
  const accepted = watch('accept')

  if (legal.isPending) return <LoadingState label="Loading registration" />
  if (legal.error) return <ErrorState title="Registration isn't available right now" error={legal.error} onRetry={() => void legal.refetch()} />

  const onSubmit = handleSubmit(({ accept: _accept, ...values }) => {
    setFormError(null)
    registerAccount.mutate(
      {
        ...values,
        invitation_token: invitationToken,
        accepted_terms_version: legal.data.terms_version,
        accepted_privacy_version: legal.data.privacy_version,
        // Starting values only; the member can change them in settings (FR-CORE-009).
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        locale: navigator.language,
      },
      {
        onSuccess: () => void navigate('/verify-email', { replace: true }),
        onError: (error) =>
          setFormError(applyServerErrors(error, setError, ['display_name', 'email', 'password', 'password_confirmation'])),
      },
    )
  })

  return (
    <AuthCard
      title="Create your account"
      description={invitationToken ? 'You were invited to Life OS.' : 'Only you can see what you track and write.'}
      footer={
        <p className="text-muted-foreground">
          Already have an account?{' '}
          <Link to="/sign-in" className="font-bold text-foreground underline underline-offset-2">
            Sign in
          </Link>
        </p>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="Your name" error={formState.errors.display_name?.message}>
          <Input autoComplete="name" {...register('display_name')} />
        </FormField>
        <FormField label="Email" error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </FormField>
        <FormField label="Password" hint="At least 12 characters. A short sentence works well." error={formState.errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </FormField>
        <FormField label="Confirm password" error={formState.errors.password_confirmation?.message}>
          <Input type="password" autoComplete="new-password" {...register('password_confirmation')} />
        </FormField>
        <div className="rounded-xl bg-muted p-4 text-sm">
          Life OS is a personal tracking and planning tool. It isn&apos;t medical or mental-health care.{' '}
          <Link to="/support" className="font-bold underline underline-offset-2">
            Get support
          </Link>
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-start gap-3">
            <Checkbox
              id="accept"
              checked={accepted === true}
              onCheckedChange={(value) => setValue('accept', (value === true) as true, { shouldValidate: formState.isSubmitted })}
              aria-invalid={formState.errors.accept ? true : undefined}
              aria-describedby={formState.errors.accept ? 'accept-error' : undefined}
              className="mt-0.5"
            />
            <label htmlFor="accept" className="text-sm">
              I accept the{' '}
              <Link to="/legal/terms" className="font-bold underline underline-offset-2">
                terms
              </Link>{' '}
              and{' '}
              <Link to="/legal/privacy" className="font-bold underline underline-offset-2">
                privacy notice
              </Link>
              .
            </label>
          </div>
          {formState.errors.accept ? (
            <p id="accept-error" role="alert" className="text-sm font-bold text-destructive">
              {formState.errors.accept.message}
            </p>
          ) : null}
        </div>
        <Button type="submit" size="lg" disabled={registerAccount.isPending}>
          {registerAccount.isPending ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthCard>
  )
}

const emailOnly = z.object({ email: z.email('Enter a valid email address.') })

export function ForgotPasswordPage() {
  const forgot = useForgotPassword()
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof emailOnly>>({ resolver: zodResolver(emailOnly) })

  if (forgot.isSuccess) {
    return (
      <AuthCard title="Check your inbox" description="If an account uses that address, we sent a link to reset your password. The link expires in 60 minutes.">
        <Button asChild variant="outline">
          <Link to="/sign-in">Back to sign in</Link>
        </Button>
      </AuthCard>
    )
  }

  const onSubmit = handleSubmit((values) => {
    setFormError(null)
    forgot.mutate(values, { onError: (error) => setFormError(applyServerErrors(error, setError, ['email'])) })
  })

  return (
    <AuthCard title="Reset your password" description="Enter your email and we'll send you a reset link.">
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="Email" error={formState.errors.email?.message}>
          <Input type="email" autoComplete="email" {...register('email')} />
        </FormField>
        <Button type="submit" size="lg" disabled={forgot.isPending}>
          {forgot.isPending ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
    </AuthCard>
  )
}

const resetSchema = z
  .object({
    password: z.string().min(12, 'Use at least 12 characters.').max(128, 'Use 128 characters or fewer.'),
    password_confirmation: z.string(),
  })
  .refine((v) => v.password === v.password_confirmation, { path: ['password_confirmation'], message: "Passwords don't match." })

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const reset = useResetPassword()
  const [formError, setFormError] = useState<string | null>(null)
  const token = params.get('token')
  const email = params.get('email')
  const { register, handleSubmit, setError, formState } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema) })

  if (!token || !email) {
    return (
      <AuthCard title="This link is no longer valid" description="Reset links work once and expire after 60 minutes.">
        <Button asChild>
          <Link to="/forgot-password">Request a new link</Link>
        </Button>
      </AuthCard>
    )
  }

  const onSubmit = handleSubmit((values) => {
    setFormError(null)
    reset.mutate(
      { token, email, ...values },
      {
        onSuccess: () => {
          toast.success('Password changed. Sign in with your new password.')
          void navigate('/sign-in', { replace: true })
        },
        onError: (error) => setFormError(applyServerErrors(error, setError, ['password', 'password_confirmation'])),
      },
    )
  })

  return (
    <AuthCard title="Choose a new password" description={`For ${email}. You'll be signed out on all other devices.`}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <FormError message={formError} />
        <FormField label="New password" hint="At least 12 characters." error={formState.errors.password?.message}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </FormField>
        <FormField label="Confirm new password" error={formState.errors.password_confirmation?.message}>
          <Input type="password" autoComplete="new-password" {...register('password_confirmation')} />
        </FormField>
        <Button type="submit" size="lg" disabled={reset.isPending}>
          {reset.isPending ? 'Saving…' : 'Save new password'}
        </Button>
      </form>
    </AuthCard>
  )
}

export function VerifyEmailPage() {
  const { data: me } = useMe()
  const resend = useResendVerification()
  const logout = useLogout()
  const navigate = useNavigate()

  return (
    <AuthCard
      title="Check your inbox"
      description={`We sent a verification link to ${me?.email ?? 'your email address'}. Open it on this device to finish setting up your account.`}
    >
      <div className="grid gap-3">
        <MailCheck aria-hidden className="size-8 text-lagoon" />
        {resend.isSuccess ? (
          <p role="status" className="text-sm font-bold">
            New link sent.
          </p>
        ) : null}
        {resend.error ? <FormError message={errorMessage(resend.error)} /> : null}
        <Button onClick={() => resend.mutate()} disabled={resend.isPending}>
          {resend.isPending ? 'Sending…' : 'Send a new link'}
        </Button>
        <Button
          variant="ghost"
          onClick={() => logout.mutate(undefined, { onSettled: () => void navigate('/sign-in', { replace: true }) })}
        >
          Use a different account
        </Button>
      </div>
    </AuthCard>
  )
}
