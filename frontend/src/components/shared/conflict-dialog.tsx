import type { ReactNode } from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

/**
 * W-11 / US-142: a save hit `version_conflict`. Shows both versions; the member chooses.
 * "Keep mine" re-sends the edit on top of the saved version; "Keep the saved version" discards the edit.
 */
export function ConflictDialog({
  open,
  mine,
  saved,
  onKeepMine,
  onKeepSaved,
}: {
  open: boolean
  mine: ReactNode
  saved: ReactNode
  onKeepMine: () => void
  onKeepSaved: () => void
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onKeepSaved()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>This changed on another device</AlertDialogTitle>
          <AlertDialogDescription>Choose which version to keep.</AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-lg border p-3">
            <dt className="mb-1 font-bold">Your version</dt>
            <dd>{mine}</dd>
          </div>
          <div className="rounded-lg border p-3">
            <dt className="mb-1 font-bold">Saved version</dt>
            <dd>{saved}</dd>
          </div>
        </dl>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onKeepSaved}>Keep the saved version</AlertDialogCancel>
          <AlertDialogAction onClick={onKeepMine}>Keep mine</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
