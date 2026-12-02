import { RefreshCw, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useOnlineStatus } from '@/lib/use-online-status'
import { applyUpdate, usePwa } from '@/pwa/pwa'
import { cn } from '@/lib/utils'

export function SkipLink() {
  return (
    <a
      href="#main"
      className="sr-only z-50 rounded-lg bg-primary px-4 py-2 font-bold text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
    >
      Skip to content
    </a>
  )
}

/** Offline banner (OFF-001). Text, not colour, carries the meaning. */
export function OfflineBanner() {
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-2 bg-foreground px-4 py-2 text-sm text-background">
      <WifiOff aria-hidden className="size-4 shrink-0" />
      <span>You&apos;re offline. Changes can&apos;t be saved until you reconnect.</span>
    </div>
  )
}

/**
 * New-version banner (ADR-0015, 05-pwa-and-capacitor.md §2.2). Same bar as the offline banner. It never
 * reloads by itself, so text a member is typing is never lost; they choose when.
 */
export function UpdateBanner() {
  const { updateReady } = usePwa()
  if (!updateReady) return null
  return (
    <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-2 bg-foreground px-4 py-2 text-sm text-background">
      <RefreshCw aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">A new version of Life OS is ready. Save what you&apos;re writing, then reload.</span>
      <Button size="sm" variant="secondary" onClick={applyUpdate}>
        Reload
      </Button>
    </div>
  )
}

/** Brand mark from the prototype: a ring with a marigold "now" hand. Decorative. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('size-7 shrink-0', className)}>
      <circle cx="16" cy="16" r="12" fill="none" stroke="var(--border)" strokeWidth="4" />
      <path d="M16 4a12 12 0 0 1 11.6 15" fill="none" stroke="var(--lagoon)" strokeWidth="4" strokeLinecap="round" />
      <path d="M16 16 L16 6" stroke="var(--sun)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function BrandName({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5 font-heading text-xl font-extrabold tracking-tight', className)}>
      <BrandMark />
      Life OS
    </span>
  )
}
