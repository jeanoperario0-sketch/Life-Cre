import type { ReactNode } from 'react'
import { CircleAlert, Clock, Inbox, type LucideIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/services/api-client'
import { cn } from '@/lib/utils'

/** Empty, loading, error and unavailable states (docs/ux/02-wireframes.md "Shared states"). */

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
  className,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  icon?: LucideIcon
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-start gap-3 rounded-xl border border-dashed p-6', className)}>
      <Icon aria-hidden className="size-6 text-muted-foreground" />
      <div className="space-y-1">
        <p className="font-bold">{title}</p>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function LoadingState({ label = 'Loading', rows = 3, className }: { label?: string; rows?: number; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn('space-y-3', className)}>
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  )
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Something went wrong on our side. Try again.'
}

export function ErrorState({
  title = "This didn't load",
  error,
  onRetry,
  className,
}: {
  title?: string
  error: unknown
  onRetry?: () => void
  className?: string
}) {
  return (
    <Alert variant="destructive" role="alert" className={className}>
      <CircleAlert aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        <p>{errorMessage(error)}</p>
        {onRetry ? (
          <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

/** Marks a feature that exists in navigation but is not built yet. Never a fake control. */
export function UnavailableNotice({ title, description, className }: { title: string; description: ReactNode; className?: string }) {
  return (
    <div
      role="note"
      aria-label={`${title}: not available yet`}
      className={cn('flex flex-col items-start gap-3 rounded-xl border border-dashed bg-card/60 p-6', className)}
    >
      <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-muted-foreground">
        <Clock aria-hidden className="size-3.5" />
        Not available yet
      </span>
      <p className="font-bold">{title}</p>
      <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
    </div>
  )
}
