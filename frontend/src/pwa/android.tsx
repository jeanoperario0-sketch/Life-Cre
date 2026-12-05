import { Download } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { isNativeShell, isStandalone } from './pwa'

/**
 * Download link for the Android app (ADR-0025). Points at the APK on the "android-latest" release; a build can
 * override it with VITE_LIFEOS_APK_URL, or hide the link with an empty value.
 */
export const ANDROID_APK_URL: string =
  (import.meta.env.VITE_LIFEOS_APK_URL as string | undefined) ??
  'https://github.com/jeanoperario0-sketch/Life-Cre/releases/download/android-latest/life-os.apk'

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
