import { isNativeShell } from './pwa'

/**
 * ADR-0025: the Android app loads a hosted Life OS through `server.url`. A build made without
 * LIFEOS_APP_URL opens its own bundled copy (served from https://localhost), which has no server to talk to.
 * It says so instead of failing on the first request with a misleading error.
 */
export function isUnconnectedAppBuild(native = isNativeShell(), hostname = window.location.hostname): boolean {
  return native && hostname === 'localhost'
}

export function NotConnectedScreen() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="font-heading text-3xl font-extrabold tracking-[-0.02em]">This app isn&apos;t connected to Life OS yet</h1>
      <p className="text-lg text-muted-foreground">
        It was built before a Life OS server address was set, so there&apos;s nothing to sign in to. Your data isn&apos;t
        affected.
      </p>
      <p className="text-lg text-muted-foreground">
        When your server is running, download the app again from the same link and install it over this one.
      </p>
    </main>
  )
}
