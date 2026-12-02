import { Link, Outlet } from 'react-router'
import { BrandName, OfflineBanner, SkipLink, UpdateBanner } from '@/components/shared/chrome'

/** Signed-out shell: one centred column, brand, footer links. */
export function PublicLayout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <OfflineBanner />
      <UpdateBanner />
      <header className="px-4 py-5 sm:px-8">
        <Link to="/welcome" className="inline-flex rounded-lg" aria-label="Life OS home">
          <BrandName />
        </Link>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-start justify-center px-4 pt-4 pb-16 outline-none sm:items-center">
        <div className="w-full max-w-md">
          <Outlet />
        </div>
      </main>
      <footer className="px-4 py-6 text-sm text-muted-foreground sm:px-8">
        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link to="/support" className="underline-offset-2 hover:text-foreground hover:underline">
            Get support
          </Link>
          <Link to="/legal/terms" className="underline-offset-2 hover:text-foreground hover:underline">
            Terms
          </Link>
          <Link to="/legal/privacy" className="underline-offset-2 hover:text-foreground hover:underline">
            Privacy notice
          </Link>
        </nav>
        <p className="mt-3 max-w-prose">Life OS is a personal tracking and planning tool. It is not medical or mental-health care.</p>
      </footer>
    </div>
  )
}
