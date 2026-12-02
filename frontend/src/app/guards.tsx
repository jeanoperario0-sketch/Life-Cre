import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router'
import { safeNext } from '@/lib/safe-next'
import { ErrorState, LoadingState } from '@/components/shared/states'
import { useMe } from '@/modules/auth/api'
import { AppLayout } from '@/app/layouts/app-layout'

/*
 * Route guards decide what to SHOW. They are not security: the API enforces
 * authentication, verification state and record ownership on every request (ADR-0004).
 */

function FullPageLoading() {
  return (
    <div className="mx-auto max-w-md p-8">
      <LoadingState label="Loading your account" />
    </div>
  )
}

export function RequireMember() {
  const { data: me, isPending, error, refetch } = useMe()
  const location = useLocation()

  if (isPending) return <FullPageLoading />
  if (error) {
    return (
      <div className="mx-auto max-w-md p-8">
        <ErrorState title="We couldn't load your account" error={error} onRetry={() => void refetch()} />
      </div>
    )
  }
  if (!me) {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/sign-in?next=${next}`} replace />
  }
  if (!me.email_verified) return <Navigate to="/verify-email" replace />
  return <AppLayout me={me} />
}

export function RequireGuest() {
  const { data: me, isPending } = useMe()
  const [params] = useSearchParams()
  if (isPending) return <FullPageLoading />
  if (me?.email_verified) return <Navigate to={safeNext(params.get('next'))} replace />
  if (me && !me.email_verified) return <Navigate to="/verify-email" replace />
  return <Outlet />
}

/** Only for signed-in, unverified accounts. */
export function RequireUnverified() {
  const { data: me, isPending } = useMe()
  if (isPending) return <FullPageLoading />
  if (!me) return <Navigate to="/sign-in" replace />
  if (me.email_verified) return <Navigate to="/today" replace />
  return <Outlet />
}

/** Reads the signed-in account inside AppLayout routes; RequireMember guarantees it exists. */
export function useMember() {
  const { data } = useMe()
  if (!data) throw new Error('useMember used outside RequireMember')
  return data
}
