import { useId, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/shared/form-field'
import { FormError } from '@/components/shared/form-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { ErrorState, LoadingState, UnavailableNotice } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { formatWallTime } from '@/lib/format'
import { fieldErrors } from '@/lib/field-errors'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/api-client'
import { useQueryClient } from '@tanstack/react-query'
import { usePreferences, useQuietHours, useSavePreference, useSaveQuietHours, type NotificationPreference, type QuietHours } from './api'

/**
 * Settings → Notifications (FR-NOT-003, US-112). In-app per category, security and export emails locked on, quiet hours.
 * Reminder email and push are not offered: OQ-04 has not approved them. Journal prompts are not built, so not listed.
 */
const CATEGORIES: { category: NotificationPreference['category']; label: string; hint: string }[] = [
  { category: 'habit_reminder', label: 'Habit reminders', hint: 'At the times you set on each habit.' },
  { category: 'routine_reminder', label: 'Routine reminders', hint: 'At the times you set on care routines.' },
  { category: 'task_reminder', label: 'Task reminders', hint: 'At the time you set on a task.' },
  { category: 'weekly_summary', label: 'Weekly summary', hint: 'A note when your week is ready to look back on, on the first day of a new week.' },
  { category: 'account_security', label: 'Account and security', hint: 'Sign-ins and changes to your account.' },
  { category: 'export_ready', label: 'Data export ready', hint: 'When your download is ready.' },
]

export function NotificationSettingsPage() {
  const prefs = usePreferences()
  return (
    <>
      <Link to="/settings" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ChevronLeft aria-hidden className="size-4" /> Settings
      </Link>
      <PageHeader title="Notifications" description="Choose what Life OS tells you about, and when it stays quiet." />
      <div className="grid max-w-3xl gap-8">
        <section aria-labelledby="channels-heading" className="grid gap-3">
          <h2 id="channels-heading" className="font-heading text-xl font-bold">
            What you hear about
          </h2>
          {prefs.isPending ? (
            <LoadingState label="Loading notification settings" rows={4} />
          ) : prefs.error ? (
            <ErrorState title="Notification settings didn't load" error={prefs.error} onRetry={() => void prefs.refetch()} />
          ) : (
            <PreferenceList rows={prefs.data} />
          )}
          <p className="text-sm text-muted-foreground">
            Notifications never show what you wrote, how you feel, or amounts. Reminder emails and push notifications aren&apos;t available yet.
          </p>
        </section>
        <QuietHoursSection />
      </div>
    </>
  )
}

function PreferenceList({ rows }: { rows: NotificationPreference[] }) {
  const save = useSavePreference()
  const find = (category: string, channel: string) => rows.find((r) => r.category === category && r.channel === channel)
  const toggle = (row: NotificationPreference, enabled: boolean) =>
    save.mutate(
      { category: row.category, channel: row.channel, enabled },
      {
        onSuccess: () => toast.success(enabled ? 'Turned on' : 'Turned off'),
        onError: (error) => toast.error(fieldErrors(error).form ?? Object.values(fieldErrors(error))[0]),
      },
    )
  return (
    <ul className="divide-y rounded-xl border bg-card shadow-raised">
      {CATEGORIES.map(({ category, label, hint }) => {
        const inApp = find(category, 'in_app')
        const email = find(category, 'email')
        if (!inApp) return null
        return (
          <li key={category} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0">
              <h3 className="font-bold">{label}</h3>
              <p className="text-sm text-muted-foreground">{hint}</p>
              {email?.locked ? (
                <p className="mt-1 inline-flex items-center gap-1.5 text-sm">
                  <Lock aria-hidden className="size-3.5" />
                  {category === 'account_security' ? "Email: always on. Security emails can't be turned off." : 'Email: always on.'}
                </p>
              ) : null}
            </div>
            <Switch
              label={`${label} in the app`}
              checked={inApp.enabled}
              locked={inApp.locked}
              lockedText="Always on"
              disabled={save.isPending}
              onChange={(on) => toggle(inApp, on)}
            />
          </li>
        )
      })}
    </ul>
  )
}

/** On/off control with a visible state word, so the state never depends on colour or position alone. */
function Switch({
  label,
  checked,
  locked,
  lockedText,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  locked: boolean
  lockedText: string
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  if (locked) {
    return (
      <p className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-sm font-bold sm:justify-self-end">
        <Lock aria-hidden className="size-4" />
        <span>
          In the app: {lockedText.toLowerCase()}
        </span>
      </p>
    )
  }
  return (
    <div className="inline-flex min-h-11 items-center gap-3 justify-self-start sm:justify-self-end">
      <span id={`${id}-state`} aria-hidden className="w-24 text-right text-sm text-muted-foreground">
        In the app: <span className="font-bold text-foreground">{checked ? 'on' : 'off'}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60',
          'after:absolute after:-inset-2 motion-safe:transition-colors',
          checked ? 'bg-lagoon' : 'bg-input',
        )}
      >
        <span aria-hidden className={cn('size-6 rounded-full bg-card shadow-raised motion-safe:transition-transform', checked ? 'translate-x-5' : 'translate-x-0')} />
      </button>
    </div>
  )
}

function QuietHoursSection() {
  const quiet = useQuietHours()
  // Kept here so the message survives the form reloading with the other device's times.
  const [conflict, setConflict] = useState(false)
  if (quiet.isPending) return <LoadingState label="Loading quiet hours" rows={1} />
  if (quiet.error) return <ErrorState title="Quiet hours didn't load" error={quiet.error} onRetry={() => void quiet.refetch()} />
  return <QuietHoursForm key={quiet.data.version} current={quiet.data} conflict={conflict} onConflict={setConflict} />
}

/** Starts from the saved times; a new saved version remounts it (keyed), so no effect copies server data into state. */
function QuietHoursForm({ current, conflict, onConflict }: { current: QuietHours; conflict: boolean; onConflict: (c: boolean) => void }) {
  const me = useMember()
  const save = useSaveQuietHours()
  const queryClient = useQueryClient()
  const [start, setStart] = useState(current.start ?? '')
  const [end, setEnd] = useState(current.end ?? '')
  const [errors, setErrors] = useState<Record<string, string>>(
    conflict ? { form: 'Quiet hours changed on another device. Check the times below and save again.' } : {},
  )

  const submit = (input: Omit<QuietHours, 'version'>, done: string) => {
    const local: Record<string, string> = {}
    if (input.start !== null || input.end !== null) {
      if (!input.start) local.start = 'Choose when quiet hours start, like 22:00.'
      if (!input.end) local.end = 'Choose when quiet hours end, like 07:00.'
      if (input.start && input.start === input.end) local.end = 'Quiet hours must end at a different time than they start.'
    }
    setErrors(local)
    if (Object.keys(local).length) return
    save.mutate(
      { ...input, version: current.version },
      {
        onSuccess: () => {
          onConflict(false)
          toast.success(done)
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === 'version_conflict') {
            onConflict(true)
            setErrors({ form: 'Quiet hours changed on another device. Check the times below and save again.' })
            void queryClient.invalidateQueries({ queryKey: ['quiet-hours'] })
            return
          }
          setErrors(fieldErrors(error))
        },
      },
    )
  }

  const overnight = start && end && end < start
  return (
    <section aria-labelledby="quiet-heading" className="grid gap-3">
      <h2 id="quiet-heading" className="font-heading text-xl font-bold">
        Quiet hours
      </h2>
      <p className="text-muted-foreground">
        Reminders and summaries that fall inside quiet hours wait until they end, then arrive once. Times are in your time zone ({me.time_zone}).
      </p>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          submit({ start: start || null, end: end || null }, 'Quiet hours saved')
        }}
        className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Start" error={errors.start}>
            <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </FormField>
          <FormField label="End" error={errors.end}>
            <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </FormField>
        </div>
        <p aria-live="polite" className="text-sm">
          {start && end && start !== end
            ? `Quiet from ${formatWallTime(start, me.locale)} to ${formatWallTime(end, me.locale)}${overnight ? ' the next morning' : ''}.`
            : current.start
              ? null
              : 'Quiet hours are off.'}
        </p>
        <FormError message={errors.form} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={save.isPending}>
            Save quiet hours
          </Button>
          {current.start ? (
            <Button
              type="button"
              variant="outline"
              disabled={save.isPending}
              onClick={() => {
                setStart('')
                setEnd('')
                submit({ start: null, end: null }, 'Quiet hours turned off')
              }}
            >
              Turn off quiet hours
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  )
}

/** Settings index. Notifications, Security, Backup and data, and App are built; the others are listed honestly as not built yet. */
const SECTIONS = [
  { to: '/settings/notifications', label: 'Notifications', hint: 'Reminders, weekly summary, quiet hours', built: true },
  { to: '/settings/profile', label: 'Profile and preferences', hint: 'Name, time zone, currency, first day of week', built: false },
  { to: '/settings/areas', label: 'Areas', hint: 'Show or hide parts of Life OS', built: false },
  { to: '/settings/security', label: 'Security', hint: 'PIN and auto-lock', built: true },
  { to: '/settings/backup', label: 'Backup and data', hint: 'Back up, restore or erase your data', built: true },
  { to: '/settings/app', label: 'App', hint: 'Install, updates and version', built: true },
]

export function SettingsIndexPage() {
  return (
    <>
      <PageHeader title="Settings" />
      <ul className="grid max-w-3xl gap-2">
        {SECTIONS.map((s) => (
          <li key={s.to}>
            {s.built ? (
              <Link to={s.to} className="block rounded-xl border bg-card p-4 shadow-raised transition-colors hover:bg-accent">
                <span className="font-bold">{s.label}</span>
                <span className="block text-sm text-muted-foreground">{s.hint}</span>
              </Link>
            ) : (
              <div className="rounded-xl border border-dashed p-4">
                <span className="font-bold text-muted-foreground">{s.label}</span>
                <span className="block text-sm text-muted-foreground">{s.hint} · not built in the app yet</span>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

export function SettingsSectionUnavailable() {
  return (
    <>
      <Link to="/settings" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ChevronLeft aria-hidden className="size-4" /> Settings
      </Link>
      <PageHeader title="Settings" />
      <UnavailableNotice title="This section isn't built yet" description="Notifications, Security, Backup and data, and App are the only settings sections in the app so far. The rest arrive in a later phase." />
    </>
  )
}
