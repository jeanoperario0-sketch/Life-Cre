import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { CircleAlert, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { safeNext } from '@/lib/safe-next'
import { Button } from '@/components/ui/button'
import { BrandName } from '@/components/shared/chrome'
import { ErrorState, LoadingState } from '@/components/shared/states'
import { getLocalClient, useWorkerState, type WorkerState } from '@/local/client'
import { useMe } from '@/modules/auth/api'
import { useLockStatus } from '@/modules/lock/api'
import { ApiError } from '@/services/api-client'
import { clearMemberData } from '@/services/query-client'
import { useQueryClient } from '@tanstack/react-query'
import { reloadToNewestVersion } from '@/pwa/pwa'
import { AppLayout } from '@/app/layouts/app-layout'

/*
 * Route guards decide what to SHOW. The worker enforces the lock: every route but the lock screens answers
 * 423 `locked` until the PIN has unlocked the key (src/local/handlers/foundation.ts).
 */

export const RESTORED_NOTICE = "An update couldn't finish, so Life OS went back to your data from before the update."
export const IMPORT_RESTORED_NOTICE = "A restore didn't finish, so Life OS went back to your data from before it."

function FullPageLoading({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-md p-8">
      <LoadingState label={label} />
    </div>
  )
}

/** Worker problems shown before any page: centred, with the brand, so the app never looks broken. */
function WorkerScreen({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-md gap-6 px-4 py-10">
      <BrandName />
      <div role="alert" className="grid gap-3 rounded-xl bg-card p-6 shadow-raised">
        {icon}
        <h1 id="page-title" tabIndex={-1} className="font-heading text-2xl font-extrabold tracking-tight outline-none">
          {title}
        </h1>
        {children}
      </div>
    </div>
  )
}

const retry = () => getLocalClient()?.retry()

/** What to show for a worker that is not ready; null once it is. */
const NEWER_PROGRESS: Record<'working' | 'downloading' | 'error', string> = {
  working: 'Getting the newer version…',
  downloading: "The newer version hasn't arrived yet. Check your connection, then try again.",
  error: "Couldn't get the newer version. Try again later.",
}

/**
 * The data is from a newer Life OS. Reload switches to that version through the service worker: a plain reload
 * would open this cached older copy again. This screen shows outside the layouts, so the update banner is not here.
 */
function NewerDataScreen({ message }: { message: string }) {
  const [progress, setProgress] = useState<keyof typeof NEWER_PROGRESS | null>(null)
  const reload = () => {
    setProgress('working')
    void reloadToNewestVersion().then((result) => setProgress(result === 'reloading' ? 'working' : result))
  }
  return (
    <WorkerScreen icon={<CircleAlert aria-hidden className="size-6 text-destructive" />} title="Life OS didn't open">
      <p>{message}</p>
      <div>
        <Button onClick={reload} disabled={progress === 'working'}>
          Reload
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {progress ? NEWER_PROGRESS[progress] : null}
      </p>
    </WorkerScreen>
  )
}

function workerGate(worker: WorkerState): ReactNode {
  if (worker.kind === 'starting') return <FullPageLoading label="Opening Life OS" />
  if (worker.kind === 'busy') {
    return (
      <WorkerScreen icon={<Copy aria-hidden className="size-6 text-muted-foreground" />} title="Life OS is open in another tab or window">
        <p className="text-muted-foreground">Close it there, then retry here.</p>
        <div>
          <Button onClick={retry}>Retry</Button>
        </div>
      </WorkerScreen>
    )
  }
  // Data from a newer Life OS: retrying this copy cannot help and erasing would lose it.
  if (worker.kind === 'failed' && worker.reload) return <NewerDataScreen message={worker.message} />
  if (worker.kind === 'failed') {
    return (
      <WorkerScreen icon={<CircleAlert aria-hidden className="size-6 text-destructive" />} title="Life OS didn't open">
        <p>{worker.message}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={retry}>Retry</Button>
          {/* Erase works without the data opening, so a broken device can always start again. */}
          <Link to="/erase" className="text-sm font-bold underline underline-offset-2">
            Erase Life OS on this device
          </Link>
        </div>
      </WorkerScreen>
    )
  }
  return null
}

const noticed = new WeakSet<object>()

/**
 * Once per worker start (each start reports a new ready state): says when a failed update, or a restore that
 * did not finish, put the data back as it was.
 */
function useRestoredNotice(worker: WorkerState) {
  useEffect(() => {
    if (worker.kind !== 'ready' || noticed.has(worker)) return
    noticed.add(worker)
    if (worker.importRestored) toast.info(IMPORT_RESTORED_NOTICE, { duration: Infinity, closeButton: true })
    if (worker.migration.status === 'restored') toast.info(RESTORED_NOTICE, { duration: Infinity, closeButton: true })
  }, [worker])
}

/** Worker ready + lock status; the shared start of both guards. */
function useLockGate() {
  const worker = useWorkerState()
  useRestoredNotice(worker)
  const ready = worker.kind === 'ready'
  const lock = useLockStatus(ready)
  return { gate: workerGate(worker), lock }
}

export function RequireUnlocked() {
  const { gate, lock } = useLockGate()
  const state = lock.data?.state
  const unlocked = state === 'unlocked'
  const me = useMe(unlocked)
  const location = useLocation()
  const queryClient = useQueryClient()

  // The worker can lock without the app asking (restart, retry). Whatever the path, no member data stays cached.
  useEffect(() => {
    if (state === 'locked' || state === 'no_pin') clearMemberData(queryClient)
  }, [state, queryClient])

  if (gate) return gate
  if (lock.isPending) return <FullPageLoading label="Opening Life OS" />
  if (lock.error) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState title="Life OS didn't open" error={lock.error} onRetry={() => void lock.refetch()} />
      </div>
    )
  }
  if (lock.data.state === 'no_pin') return <Navigate to="/setup" replace />
  if (lock.data.state === 'locked') {
    return <Navigate to={`/unlock?next=${encodeURIComponent(location.pathname + location.search)}`} replace />
  }
  // A 423 here means the worker locked meanwhile; the lock status is being re-read and will redirect.
  if (me.isPending || (me.error instanceof ApiError && me.error.code === 'locked')) return <FullPageLoading label="Loading your profile" />
  if (me.error || !me.data) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState title="We couldn't load your profile" error={me.error} onRetry={() => void me.refetch()} />
      </div>
    )
  }
  return <AppLayout me={me.data} />
}

/** The setup and unlock screens: each shows only in its own lock state, otherwise sends the member on. */
export function RequireLockState({ state }: { state: 'no_pin' | 'locked' }) {
  const { gate, lock } = useLockGate()
  const [params] = useSearchParams()
  const location = useLocation()

  if (gate) return gate
  if (lock.isPending) return <FullPageLoading label="Opening Life OS" />
  if (lock.error) return <ErrorState title="Life OS didn't open" error={lock.error} onRetry={() => void lock.refetch()} />
  const current = lock.data.state
  if (current === state) return <Outlet />
  if (current === 'no_pin') return <Navigate to="/setup" replace />
  if (current === 'locked') return <Navigate to={`/unlock${location.search}`} replace />
  return <Navigate to={safeNext(params.get('next'))} replace />
}

export { useMember } from '@/app/member-context'
