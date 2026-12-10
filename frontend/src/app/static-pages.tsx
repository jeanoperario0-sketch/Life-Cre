import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/shared/page-header'
import { UnavailableNotice } from '@/components/shared/states'
import { AndroidAppLink } from '@/pwa/android'

/** Area pages that exist in navigation but are not built yet. They say so plainly. */
export function AreaUnavailablePage({ title, summary, release }: { title: string; summary: string; release: string }) {
  return (
    <>
      <PageHeader title={title} />
      <UnavailableNotice
        title={`${title} isn't built yet`}
        description={
          <>
            {summary} Planned for {release}. Your Today page already shows a read-only summary.{' '}
            <Link to="/today" className="font-bold text-foreground underline underline-offset-2">
              Back to Today
            </Link>
          </>
        }
      />
    </>
  )
}

/**
 * Support resources (FR-EMO-004). Region-specific helplines need approved content (OQ-13);
 * the page states the required emergency guidance now and marks the rest as pending.
 */
export function SupportPage() {
  return (
    <div className="max-w-prose">
      <PageHeader title="Get support" />
      <div className="space-y-5 text-lg leading-relaxed">
        <p className="rounded-xl border-l-4 border-destructive bg-card p-4 font-bold shadow-raised">
          Life OS can&apos;t help in an emergency. If you or someone else is in danger, contact your local emergency services now.
        </p>
        <p>
          Life OS is a personal tracking and planning tool. It doesn&apos;t diagnose or treat any condition and isn&apos;t a substitute for
          professional medical or mental-health care.
        </p>
        <p>If you&apos;re struggling, talking to someone you trust or a qualified professional can help.</p>
        <UnavailableNotice
          title="Local helplines"
          description="A reviewed list of helplines for your region will appear here once the content is approved (OQ-13)."
        />
      </div>
    </div>
  )
}

export function LegalPage({ title }: { title: string }) {
  return (
    <div className="max-w-prose">
      <PageHeader title={title} />
      <UnavailableNotice title={`${title} pending legal review`} description="The final text is being prepared and reviewed (OQ-10). It will be published here before launch." />
    </div>
  )
}

export function WelcomePage() {
  return (
    <div className="space-y-6">
      <h1 id="page-title" tabIndex={-1} className="font-heading text-[clamp(2.5rem,8vw,3.5rem)] leading-[0.95] font-extrabold tracking-[-0.04em] outline-none">
        Your whole day, in one place.
      </h1>
      <p className="text-lg text-muted-foreground">Routines, mood, journal and money, kept on this device and locked with your PIN.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild size="lg">
          <Link to="/today">Open Life OS</Link>
        </Button>
      </div>
      <AndroidAppLink />
    </div>
  )
}

/** Placeholder until erase arrives with backup (it replaces this page). */
export function ErasePlaceholderPage() {
  return (
    <div className="space-y-5">
      <h1 id="page-title" tabIndex={-1} className="font-heading text-3xl font-extrabold tracking-tight outline-none">
        Erase Life OS
      </h1>
      <p>If you forget your PIN, your journal can&apos;t be recovered by anyone. Erasing removes everything on this device so you can start again.</p>
      <UnavailableNotice title="Erase isn't built yet" description="Erase arrives with backup in the next update. Until then, your data stays on this device." />
      <Link to="/unlock" className="inline-block font-bold underline underline-offset-2">
        Back to unlock
      </Link>
    </div>
  )
}

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md space-y-4 p-8">
      <h1 id="page-title" tabIndex={-1} className="font-heading text-4xl font-extrabold outline-none">
        Page not found
      </h1>
      <p className="text-muted-foreground">The address may be mistyped, or the page moved.</p>
      <Button asChild>
        <Link to="/today">Go to Today</Link>
      </Button>
    </div>
  )
}
