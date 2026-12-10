import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { CircleAlert, CircleCheck, ChevronLeft, CloudDownload, Download, RefreshCw, WifiOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { BrandMark } from '@/components/shared/chrome'
import { PageHeader } from '@/components/shared/page-header'
import { APP_BUILD, APP_VERSION } from '@/lib/app-version'
import { cn } from '@/lib/utils'
import { InstallStepsDialog } from '@/pwa/install'
import { applyUpdate, checkForUpdate, isStandalone, needsManualInstall, promptInstall, usePwa, type UpdateCheck } from '@/pwa/pwa'

/** Settings → App: install Life OS, check for a new version, and see which version this is. */
export function AppSettingsPage() {
  return (
    <>
      <Link to="/settings" className="mb-3 inline-flex items-center gap-1 text-sm font-bold text-muted-foreground hover:text-foreground">
        <ChevronLeft aria-hidden className="size-4" /> Settings
      </Link>
      <PageHeader title="App" description="Install Life OS to open it like any other app, with or without a connection." />
      <div className="grid max-w-xl gap-8">
        <InstallSection />
        <UpdateSection />
        <VersionSection />
      </div>
    </>
  )
}

function InstallSection() {
  const { installPrompt } = usePwa()
  const [steps, setSteps] = useState(false)
  const manual = needsManualInstall()
  const installed = isStandalone()

  const install = () => {
    if (!installPrompt) return setSteps(true)
    void promptInstall().then((outcome) => {
      if (outcome === 'accepted') toast.success('Life OS installed')
    })
  }

  return (
    <section aria-labelledby="install-heading" className="grid gap-3">
      <h2 id="install-heading" className="font-heading text-xl font-bold">
        Install
      </h2>
      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised">
        {installed ? (
          <p className="flex items-center gap-2 text-sm">
            <CircleCheck aria-hidden className="size-4 shrink-0 text-lagoon" />
            Life OS is installed on this device.
          </p>
        ) : installPrompt || manual ? (
          <>
            <p className="text-sm text-muted-foreground">It gets its own icon and window, and opens even with no connection.</p>
            <div>
              <Button onClick={install}>
                <Download aria-hidden />
                Install Life OS
              </Button>
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Your browser hasn&apos;t offered to install Life OS here. Look for Install or Add to Home Screen in your browser&apos;s menu.
          </p>
        )}
      </div>
      <InstallStepsDialog open={steps} onOpenChange={setSteps} />
    </section>
  )
}

type Outcome = UpdateCheck

const OUTCOME_TEXT: Record<Outcome, string> = {
  current: 'You have the latest version',
  available: 'A new version is ready',
  downloading: 'A new version is downloading. Check again in a minute.',
  offline: "You're offline",
  error: "Couldn't check for updates. Try again later.",
}

const OUTCOME_ICON: Record<Outcome, ReactNode> = {
  current: <CircleCheck aria-hidden className="size-4 shrink-0 text-lagoon" />,
  available: <RefreshCw aria-hidden className="size-4 shrink-0 text-lagoon" />,
  downloading: <CloudDownload aria-hidden className="size-4 shrink-0 text-lagoon" />,
  offline: <WifiOff aria-hidden className="size-4 shrink-0 text-muted-foreground" />,
  error: <CircleAlert aria-hidden className="size-4 shrink-0 text-destructive" />,
}

function UpdateSection() {
  const [checking, setChecking] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  const check = () => {
    setChecking(true)
    setOutcome(null)
    void checkForUpdate()
      .then(setOutcome)
      .finally(() => setChecking(false))
  }

  return (
    <section aria-labelledby="updates-heading" className="grid gap-3">
      <h2 id="updates-heading" className="font-heading text-xl font-bold">
        Updates
      </h2>
      <div className="grid gap-4 rounded-xl border bg-card p-4 shadow-raised">
        <p className="text-sm text-muted-foreground">
          New versions download only when you&apos;re online. Checking sends nothing about you or your data.
        </p>
        <div>
          <Button variant="outline" onClick={check} disabled={checking}>
            <RefreshCw aria-hidden className={cn(checking && 'motion-safe:animate-spin')} />
            {checking ? 'Checking…' : 'Check for updates'}
          </Button>
        </div>
        <div role="status" aria-live="polite">
          {outcome ? (
            <div
              className={cn(
                'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 text-sm',
                outcome === 'available' ? 'border-l-4 border-lagoon bg-muted' : 'bg-muted',
              )}
            >
              {OUTCOME_ICON[outcome]}
              <span className="flex-1 font-bold">{OUTCOME_TEXT[outcome]}</span>
              {outcome === 'available' ? (
                <Button size="sm" onClick={applyUpdate}>
                  Reload
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
        {outcome === 'available' ? (
          <p className="text-sm text-muted-foreground">Save what you&apos;re writing first. Your data stays as it is.</p>
        ) : outcome === 'offline' ? (
          <p className="text-sm text-muted-foreground">Life OS works the same without a connection. Check again when you&apos;re online.</p>
        ) : null}
      </div>
    </section>
  )
}

function VersionSection() {
  return (
    <section aria-labelledby="version-heading" className="grid gap-3">
      <h2 id="version-heading" className="font-heading text-xl font-bold">
        This version
      </h2>
      <div className="flex items-center gap-4 rounded-xl border bg-card p-4 shadow-raised">
        <BrandMark className="size-10" />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Version</dt>
          <dd className="tabular font-medium">{APP_VERSION}</dd>
          <dt className="text-muted-foreground">Build</dt>
          <dd className="tabular font-medium">{APP_BUILD}</dd>
        </dl>
      </div>
    </section>
  )
}
