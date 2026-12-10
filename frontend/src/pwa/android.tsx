import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { isNativeShell, isStandalone } from './pwa'

/**
 * Download link for the Android app (ADR-0025). The APK is retired (ADR-0027): Life OS is installed from the browser,
 * so this build has no address and the link never shows. The component is removed in Plan 7. A build could still set
 * VITE_LIFEOS_APK_URL, but the published site must not: it would point at a retired file.
 */
export const ANDROID_APK_URL: string = (import.meta.env.VITE_LIFEOS_APK_URL as string | undefined) ?? ''

/** Only Android browsers outside the installed app or home-screen copy get the link. */
export function offersAndroidApp(
  nav: Pick<Navigator, 'userAgent'> = navigator,
  standalone = isStandalone(),
  native = isNativeShell(),
  url = ANDROID_APK_URL,
): boolean {
  return url !== '' && /Android/i.test(nav.userAgent) && !standalone && !native
}

const LABEL = 'Get the Android app'

/** Welcome page: a quiet third action under Sign in and Create an account. */
export function AndroidAppLink() {
  if (!offersAndroidApp()) return null
  return (
    <Button asChild variant="ghost" size="lg" className="-ml-3">
      <a href={ANDROID_APK_URL} rel="noopener">
        <Download aria-hidden />
        {LABEL}
      </a>
    </Button>
  )
}

/** Account menu entry, next to Install app. */
export function AndroidAppMenuItem() {
  if (!offersAndroidApp()) return null
  return (
    <DropdownMenuItem asChild>
      <a href={ANDROID_APK_URL} rel="noopener">
        <Download aria-hidden />
        {LABEL}
      </a>
    </DropdownMenuItem>
  )
}
