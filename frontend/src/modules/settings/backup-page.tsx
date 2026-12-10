import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, Download, FileArchive, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/shared/form-field'
import { FormError } from '@/components/shared/form-dialog'
import { PageHeader } from '@/components/shared/page-header'
import { ErrorState, LoadingState, errorMessage } from '@/components/shared/states'
import { useMember } from '@/app/guards'
import { PinInput } from '@/modules/lock/pin-input'
import { pinSchema } from '@/modules/lock/schemas'
import { readLockStatus, type LockStatus } from '@/modules/lock/api'
import { clearMemberData, LOCK_QUERY_KEY } from '@/services/query-client'
import { ApiError } from '@/services/api-client'
import { getLocalClient } from '@/local/client'
import { useBackupStatus, useExportBackup, useImportBackup, useInspectBackup, type BackupStatus, type BackupSummary } from './api'
import { storagePersisted } from './storage'

export const BACKUP_PRIVATE_TEXT = 'Your backup is protected only by your PIN. Keep the file private: not in shared folders or public links.'
export const NOT_PERSISTED_TEXT = 'Your browser may clear Life OS data when space runs low. Back up often.'
export const RESTORED_TEXT = 'Backup restored. Unlock with the PIN you used when you made it.'
export const UNCHANGED_TEXT = "Your data wasn't changed. Unlock with your own PIN."

const REMINDER_DAYS = 14
const DAY_MS = 86_400_000

function formatInstant(iso: string, locale: string, timeZone: string): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }
  try {
    return new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(iso))
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(new Date(iso))
  }
}

/** Hands the bytes to the browser as a download. */
function saveFile(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  // Revoked after the browser has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Settings → Backup and data: download a backup, restore one, or go to erase. */
export function BackupSettingsPage() {
  return (
    <>
      <Link to="/settings" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ChevronLeft aria-hidden className="size-4" /> Settings
      </Link>
      <PageHeader
        title="Backup and data"
        description="Life OS keeps everything on this device and nowhere else. A backup file lets you bring it back on a new or reset device."
      />
      <div className="grid max-w-xl gap-8">
        <BackUpSection />
        <RestoreSection />
        <EraseSection />
      </div>
    </>
  )
}

/**
 * How fresh the last backup is: the lagoon arc is full right after a backup and drains over the 14 days until the
 * reminder. Decorative; the text beside it says the same.
 */
function FreshnessRing({ lastBackupAt }: { lastBackupAt: string | null }) {
  const r = 22
  const circumference = 2 * Math.PI * r
  const [now] = useState(() => Date.now())
  const age = lastBackupAt ? now - Date.parse(lastBackupAt) : Infinity
  const fraction = Math.min(1, Math.max(0, 1 - age / (REMINDER_DAYS * DAY_MS)))
  return (
    <svg viewBox="0 0 56 56" aria-hidden className="size-14 shrink-0">
      <circle cx="28" cy="28" r={r} fill="none" stroke="var(--track)" strokeWidth="6" />
      {fraction > 0 ? (
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="var(--lagoon)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - fraction)}
          transform="rotate(-90 28 28)"
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700"
        />
      ) : null}
    </svg>
  )
}

function LastBackup({ status }: { status: BackupStatus }) {
  const me = useMember()
  return (
    <div className="flex items-center gap-4">
      <FreshnessRing lastBackupAt={status.last_backup_at} />
      <div className="grid gap-0.5" aria-live="polite">
        {status.last_backup_at ? (
          <>
            <p className="font-bold">
              Last backup: <span className="tabular">{formatInstant(status.last_backup_at, me.locale, me.time_zone)}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {status.reminder_due ? "That's over 2 weeks ago. Back up now." : 'Back up again after you add a lot, or every 2 weeks.'}
            </p>
          </>
        ) : (
          <>
            <p className="font-bold">No backup yet.</p>
            <p className="text-sm text-muted-foreground">If this device is lost or reset, a backup is the only way to get your data back.</p>
          </>
        )}
      </div>
    </div>
  )
}

function BackUpSection() {
  const status = useBackupStatus()
  const backup = useExportBackup()
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let live = true
    void storagePersisted().then((value) => {
      if (live) setPersisted(value)
    })
    return () => {
      live = false
    }
  }, [])

  const download = () => {
    setError(undefined)
    backup.mutate(undefined, {
      onSuccess: ({ file_name, bytes }) => {
        saveFile(file_name, bytes)
        toast.success('Backup downloaded')
      },
      onError: (e) => setError(errorMessage(e)),
      onSettled: () => backup.reset(),
    })
  }

  return (
    <section aria-labelledby="backup-heading" className="grid gap-3">
      <h2 id="backup-heading" className="font-heading text-xl font-bold">
        Back up
      </h2>
      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised">
        {status.isPending ? (
          <LoadingState label="Loading backup status" rows={1} />
        ) : status.error ? (
          <ErrorState title="Backup status didn't load" error={status.error} onRetry={() => void status.refetch()} />
        ) : (
          <LastBackup status={status.data} />
        )}
        <p className="rounded-lg border-l-4 border-sun bg-muted px-3 py-2.5 text-sm">{BACKUP_PRIVATE_TEXT}</p>
        {persisted === false ? (
          <p className="flex gap-2 rounded-lg border border-destructive/40 px-3 py-2.5 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span>{NOT_PERSISTED_TEXT}</span>
          </p>
        ) : null}
        <FormError message={error} />
        <div>
          <Button onClick={download} disabled={backup.isPending}>
            <Download aria-hidden />
            {backup.isPending ? 'Preparing backup…' : 'Download backup'}
          </Button>
        </div>
      </div>
    </section>
  )
}

interface Chosen {
  bytes: Uint8Array
  summary: BackupSummary
}

function RestoreSection() {
  const me = useMember()
  const inspect = useInspectBackup()
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [error, setError] = useState<string>()

  const choose = async (file: File | undefined) => {
    setChosen(null)
    setError(undefined)
    if (!file) return
    const bytes = new Uint8Array(await file.arrayBuffer())
    inspect.mutate(bytes, {
      onSuccess: (summary) => setChosen({ bytes, summary }),
      onError: (e) => setError(errorMessage(e)),
      onSettled: () => inspect.reset(),
    })
  }

  return (
    <section aria-labelledby="restore-heading" className="grid gap-3">
      <h2 id="restore-heading" className="font-heading text-xl font-bold">
        Restore from a backup
      </h2>
      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised">
        <p className="text-sm text-muted-foreground">Restoring replaces everything on this device with the backup.</p>
        <FormField label="Backup file" hint="A .lifeos file you downloaded from Life OS." error={error}>
          <Input
            type="file"
            accept=".lifeos"
            disabled={inspect.isPending}
            onChange={(e) => void choose(e.target.files?.[0])}
            className="h-auto py-2 file:mr-3 file:font-bold"
          />
        </FormField>
        {chosen ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2.5">
            <p className="inline-flex items-center gap-2 text-sm">
              <FileArchive aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span>
                Made on <span className="tabular font-bold">{formatInstant(chosen.summary.created_at, me.locale, me.time_zone)}</span>
              </span>
            </p>
            <RestoreDialog file={chosen.bytes} />
          </div>
        ) : null}
      </div>
    </section>
  )
}

/**
 * Confirms the replacement and asks for the PIN the backup was made with. Focus goes to the PIN when it opens,
 * back to it after a refusal, and back to the trigger when it closes.
 */
function RestoreDialog({ file }: { file: Uint8Array }) {
  const restore = useImportBackup()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const pinRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [pinError, setPinError] = useState<string>()
  const [formError, setFormError] = useState<string>()

  const close = (next: boolean) => {
    if (restore.isPending) return
    setOpen(next)
    if (!next) {
      setPin('')
      setPinError(undefined)
      setFormError(undefined)
    }
  }

  const refuse = (message: string, field: boolean) => {
    setPin('')
    if (field) setPinError(message)
    else setFormError(message)
    pinRef.current?.focus()
  }

  /** The worker is locked now: nothing from before may stay on screen; the unlock screen shows `message`. */
  const toUnlock = (message: string, kind: 'success' | 'error') => {
    clearMemberData(queryClient)
    queryClient.setQueryData<LockStatus>(LOCK_QUERY_KEY, (old) => ({
      state: 'locked',
      retry_after_seconds: 0,
      auto_lock_minutes: old?.auto_lock_minutes ?? 5,
    }))
    toast[kind](message, { duration: Infinity, closeButton: true })
    navigate('/unlock', { replace: true })
  }

  /**
   * Only a wrong PIN belongs to the PIN field; file problems belong to the form. The worker locks just before it
   * replaces the data, so a failure after that point leaves the device locked: then the data was put back and the
   * member's own PIN opens it. `restore_incomplete` means it could not be put back yet; a fresh worker tries again.
   */
  const failed = async (error: unknown) => {
    if (error instanceof ApiError && error.code === 'wrong_pin') {
      refuse(error.message, true)
      return
    }
    if (error instanceof ApiError && error.code === 'restore_incomplete') {
      getLocalClient()?.retry()
      toUnlock(error.message, 'error')
      return
    }
    const status = await readLockStatus().catch(() => null)
    if (status && status.state !== 'unlocked') {
      toUnlock(`${errorMessage(error)} ${UNCHANGED_TEXT}`, 'error')
      return
    }
    refuse(errorMessage(error), false)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setPinError(undefined)
    setFormError(undefined)
    const parsed = pinSchema.safeParse(pin)
    if (!parsed.success) {
      refuse(parsed.error.issues[0]?.message ?? 'Use 6 to 12 digits.', true)
      return
    }
    restore.mutate(
      { file, pin: parsed.data },
      {
        // The worker has replaced the data and locked.
        onSuccess: () => toUnlock(RESTORED_TEXT, 'success'),
        onError: (e) => void failed(e),
        // Forget the PIN and the file the mutation was called with.
        onSettled: () => restore.reset(),
      },
    )
  }

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogTrigger asChild>
        <Button variant="outline">Restore this backup</Button>
      </AlertDialogTrigger>
      <AlertDialogContent
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          pinRef.current?.focus()
        }}
      >
        <form onSubmit={submit} noValidate className="grid gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the data on this device?</AlertDialogTitle>
            <AlertDialogDescription>
              Everything on this device now is replaced by the backup. Your PIN becomes the one you used when you made this backup.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormError message={formError} />
          <FormField label="PIN used for this backup" error={pinError}>
            <PinInput ref={pinRef} value={pin} onChange={(e) => setPin(e.target.value)} />
          </FormField>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={restore.isPending}>
              Cancel
            </AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={restore.isPending}>
              {restore.isPending ? 'Restoring…' : 'Replace my data'}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}

function EraseSection() {
  return (
    <section aria-labelledby="erase-heading" className="grid gap-3">
      <h2 id="erase-heading" className="font-heading text-xl font-bold">
        Erase this device
      </h2>
      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised">
        <p className="text-sm text-muted-foreground">
          Deletes everything Life OS keeps on this device, including your PIN. Download a backup first if you want to keep your data.
        </p>
        <div>
          <Button asChild variant="outline" className="text-destructive">
            <Link to="/erase">Erase Life OS on this device</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}
