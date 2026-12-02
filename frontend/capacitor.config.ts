import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Capacitor shells for Android and iOS (ADR-0015, R3). The same Vite build is bundled into each app.
 *
 * Not releasable yet: native sign-in needs the R3 token transport in secure storage (ADR-0003 §2), app lock
 * and privacy screen (FR-JRN-009), and the final product name and app id (OQ-28). The web app's cookie
 * sign-in does not work from capacitor:// or https://localhost origins (PL-06). See docs/operations/mobile.md.
 *
 * Hosted-app build (ADR-0025, Android sideloading for testers): with LIFEOS_APP_URL set at sync time, the app
 * loads that deployed environment instead of the bundled files. The page origin is then the site itself, so
 * the normal cookie sign-in works. Online only, like the web app.
 *   LIFEOS_APP_URL=https://staging.example.com npx cap sync android
 */
const appUrl = process.env.LIFEOS_APP_URL?.replace(/\/+$/, '')
if (appUrl && !/^https:\/\/[^/]+$/.test(appUrl)) {
  throw new Error('LIFEOS_APP_URL must be an https origin with no path, for example https://staging.example.com')
}

const config: CapacitorConfig = {
  // Placeholder until OQ-28 decides the name and a domain the owner controls. Change before the first
  // store upload: the stores never allow it to change afterwards.
  appId: 'com.example.lifeos',
  appName: 'Life OS',
  webDir: 'dist',
  ...(appUrl ? { server: { url: appUrl, cleartext: false } } : {}),
  android: {
    // Release builds must not be debuggable from a desktop browser.
    webContentsDebuggingEnabled: false,
    allowMixedContent: false,
  },
  ios: {
    contentInset: 'automatic',
    limitsNavigationsToAppBoundDomains: true,
  },
}

export default config
