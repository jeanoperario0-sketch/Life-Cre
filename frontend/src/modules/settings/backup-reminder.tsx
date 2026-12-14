import { useState } from 'react'
import { Link } from 'react-router'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useBackupStatus } from './api'

/** Session storage: only that the reminder was dismissed in this tab. No member data. */
export const REMINDER_DISMISSED_KEY = 'lifeos.backup-reminder-dismissed'

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(REMINDER_DISMISSED_KEY) === '1'
  } catch {
    return false
  }
}

/** Today: a small nudge when a backup is due. Dismissed, it stays away until the app is opened again. */
export function BackupReminder() {
  const status = useBackupStatus()
  const [dismissed, setDismissed] = useState(readDismissed)
  if (dismissed || !status.data?.reminder_due) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      sessionStorage.setItem(REMINDER_DISMISSED_KEY, '1')
    } catch {
      // Without session storage it stays dismissed until this page reloads.
    }
    // Focus would otherwise drop to the page body with the banner gone.
    document.getElementById('page-title')?.focus()
  }

  return (
    <section aria-label="Backup reminder" className="mb-6 flex items-start gap-3 rounded-xl border-l-4 border-sun bg-card py-3 pr-2 pl-4 shadow-raised">
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold">{status.data.last_backup_at ? 'Your last backup is over 2 weeks old.' : "You don't have a backup yet."}</p>
        <p className="text-muted-foreground">
          Your data is only on this device.{' '}
          <Link to="/settings/backup" className="font-bold text-foreground underline underline-offset-2">
            Back up now
          </Link>
        </p>
      </div>
      <Button variant="ghost" size="icon" aria-label="Dismiss backup reminder" onClick={dismiss}>
        <X aria-hidden />
      </Button>
    </section>
  )
}
