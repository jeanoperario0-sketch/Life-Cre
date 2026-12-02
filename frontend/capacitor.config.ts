import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Capacitor shells for Android and iOS (ADR-0015, R3). The same Vite build is bundled into each app.
 *
 * Not releasable yet: native sign-in needs the R3 token transport in secure storage (ADR-0003 §2), app lock
 * and privacy screen (FR-JRN-009), and the final product name and app id (OQ-28). The web app's cookie
 * sign-in does not work from capacitor:// or https://localhost origins (PL-06). See docs/operations/mobile.md.
 */
const config: CapacitorConfig = {
  // Placeholder until OQ-28 decides the name and a domain the owner controls. Change before the first
  // store upload: the stores never allow it to change afterwards.
  appId: 'com.example.lifeos',
  appName: 'Life OS',
  webDir: 'dist',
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
