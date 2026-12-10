import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import type { Plugin } from 'vite'
import { APP_BUILD, APP_VERSION } from '@/lib/app-version'
import { checkForUpdate, needsManualInstall, pwaTesting, type InstallPromptEvent } from './pwa'
import { lifeosCsp, lifeosServiceWorker, precacheList } from './vite-plugin'
import { ANDROID_APK_URL, offersAndroidApp } from './android'

afterEach(() => pwaTesting.reset())

/** The worker's routing rules, loaded from the template the build ships (src/pwa/sw-template.js). */
function workerRules(precache: string[]) {
  const source = readFileSync(path.resolve(process.cwd(), 'src/pwa/sw-template.js'), 'utf8')
  const fn = source.slice(source.indexOf('function strategyFor'), source.indexOf("self.addEventListener('install'"))
  return new Function('PRECACHE', `${fn}; return { strategyFor, navigationFallback }`)(precache) as {
    strategyFor: (url: URL, method: string, mode: string, origin: string, base: string) => string
    navigationFallback: (base: string) => string
  }
}

/** Runs the build plugin's generateBundle and returns what it emitted, by file name. */
function emitted(plugin: Plugin, bundleFiles: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  const context = { emitFile: (file: { fileName: string; source: string }) => void (out[file.fileName] = file.source) }
  const hook = plugin.generateBundle as (this: unknown, options: unknown, bundle: Record<string, unknown>) => void
  hook.call(context, {}, Object.fromEntries(bundleFiles.map((f) => [f, {}])))
  return out
}

describe('service worker rules (ADR-0015, OFF-004)', () => {
  const origin = 'https://example.github.io'
  const base = '/life-os-app/'
  const { strategyFor, navigationFallback } = workerRules(['index.html', 'assets/index-abc.js', 'assets/sqlite3-abc.wasm'])
  const at = (p: string) => new URL(p, origin)

  it('serves the app\'s own files from the cache under the base path, navigations with a fallback', () => {
    expect(strategyFor(at('/life-os-app/assets/index-abc.js'), 'GET', 'no-cors', origin, base)).toBe('cache')
    expect(strategyFor(at('/life-os-app/assets/sqlite3-abc.wasm'), 'GET', 'cors', origin, base)).toBe('cache')
    expect(strategyFor(at('/life-os-app/journal'), 'GET', 'navigate', origin, base)).toBe('navigate')
    expect(navigationFallback(base)).toBe('/life-os-app/index.html')
    expect(navigationFallback('/')).toBe('/index.html')
  })

  it('leaves everything outside the app alone: other sites, other paths, files not in this build, writes', () => {
    expect(strategyFor(new URL('https://elsewhere.example/life-os-app/assets/index-abc.js'), 'GET', 'no-cors', origin, base)).toBe('network')
    expect(strategyFor(at('/assets/index-abc.js'), 'GET', 'no-cors', origin, base)).toBe('network')
    expect(strategyFor(at('/other-app/today'), 'GET', 'navigate', origin, base)).toBe('network')
    expect(strategyFor(at('/life-os-app/assets/not-in-this-build.js'), 'GET', 'no-cors', origin, base)).toBe('network')
    expect(strategyFor(at('/life-os-app/version.json'), 'GET', 'cors', origin, base)).toBe('network')
    expect(strategyFor(at('/life-os-app/assets/index-abc.js'), 'POST', 'cors', origin, base)).toBe('network')
  })

  it('finds cached files whatever the host varies on, so crossorigin module scripts load offline', () => {
    const source = readFileSync(path.resolve(process.cwd(), 'src/pwa/sw-template.js'), 'utf8')
    // A host that answers with "Vary: Origin" would otherwise miss for <script type="module" crossorigin>.
    const lookups = source.split('\n').filter((line) => line.includes('caches.match('))
    expect(lookups).toHaveLength(2)
    for (const line of lookups) expect(line).toContain('ignoreVary: true')
  })

  it('precaches the app with paths relative to the worker: wasm included, no source maps, no worker, no version file', () => {
    expect(
      precacheList(['assets/a.js', 'assets/a.js.map', 'assets/sqlite3-x.wasm', 'sw.js', 'version.json', 'index.html', 'icons/icon-192.png', 'manifest.webmanifest', 'notes.txt']),
    ).toEqual(['assets/a.js', 'assets/sqlite3-x.wasm', 'icons/icon-192.png', 'index.html', 'manifest.webmanifest'])
  })

  it('emits sw.js with relative paths and version.json with the version and build', () => {
    const files = emitted(lifeosServiceWorker(() => ['icons/icon-192.png', 'manifest.webmanifest'], { version: '1.2.3', build: 'abc1234' }), [
      'assets/index-abc.js',
      'assets/sqlite3-abc.wasm',
    ])
    expect(JSON.parse(files['version.json'])).toEqual({ version: '1.2.3', build: 'abc1234' })
    expect(files['sw.js']).toContain('"assets/sqlite3-abc.wasm"')
    expect(files['sw.js']).toContain('"index.html"')
    expect(files['sw.js']).not.toMatch(/"\/(assets|icons|index)/)
  })
})

describe('web app manifest', () => {
  it('uses paths relative to itself, so the app installs at the site root or under a sub-path', () => {
    const manifest = JSON.parse(readFileSync(path.resolve(process.cwd(), 'public/manifest.webmanifest'), 'utf8'))
    expect(manifest).toMatchObject({ id: './', name: 'Life OS', start_url: './today', scope: './' })
    for (const icon of manifest.icons) expect(icon.src).toMatch(/^icons\//)
  })
})

describe('content security policy (no member data leaves the device)', () => {
  it('is added to the built page only, never in development', () => {
    const plugin = lifeosCsp()
    expect(plugin.apply).toBe('build')
    const transform = plugin.transformIndexHtml as (html: string) => { tag: string; attrs: Record<string, string>; injectTo: string }[]
    expect(transform('<html></html>')).toEqual([
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content:
            "default-src 'self'; connect-src 'self'; img-src 'self' blob: data:; worker-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'",
        },
        injectTo: 'head-prepend',
      },
    ])
  })
})

describe('checking for updates', () => {
  afterEach(() => vi.restoreAllMocks())

  it('fetches only the version file under the base path, never from the cache', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ version: APP_VERSION, build: APP_BUILD }))
    expect(await checkForUpdate()).toBe('current')
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
  })

  it('says available when the published version differs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ version: '99.0.0', build: APP_BUILD }))
    expect(await checkForUpdate()).toBe('available')
  })

  it('says offline when the version file cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await checkForUpdate()).toBe('offline')
  })
})

describe('being offline', () => {
  it('shows no banner: the app works the same without a connection', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    renderRoute('/today')
    await screen.findByRole('heading', { level: 1 })
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.queryByText(/offline/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/reconnect/i)).not.toBeInTheDocument()
    online.mockRestore()
    // TanStack Query's online manager heard 'offline'; tell it the connection is back for the tests that follow.
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
  })
})

describe('update banner (05-pwa-and-capacitor.md §2.2)', () => {
  it('offers Reload when a new version is ready and never reloads by itself', async () => {
    const { container } = renderRoute('/today')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByText(/new version of Life OS/)).not.toBeInTheDocument()

    pwaTesting.set({ updateReady: true })
    const banner = (await screen.findByText(/new version of Life OS is ready/)).closest('[role="status"]') as HTMLElement
    expect(within(banner).getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })
})

describe('installing the app (PL-04, PL-05)', () => {
  it('offers the browser install prompt only when the browser provides one', async () => {
    const user = userEvent.setup()
    renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    expect(screen.queryByRole('menuitem', { name: 'Install app' })).not.toBeInTheDocument()
    await user.keyboard('{Escape}')

    const prompt = vi.fn().mockResolvedValue(undefined)
    pwaTesting.set({ installPrompt: { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) } as unknown as InstallPromptEvent })
    await user.click(screen.getByRole('button', { name: 'Account menu for Rin' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Install app' }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(await screen.findByText('Life OS installed')).toBeInTheDocument()
  })

  it('shows Add to Home Screen steps on iPhone Safari, not once installed', async () => {
    const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', platform: 'iPhone', maxTouchPoints: 5 } as Navigator
    expect(needsManualInstall(iphone, false)).toBe(true)
    expect(needsManualInstall(iphone, true)).toBe(false)
    expect(needsManualInstall({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', platform: 'Win32', maxTouchPoints: 0 } as Navigator, false)).toBe(false)

    const user = userEvent.setup()
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(iphone.userAgent)
    renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Add to Home Screen' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add Life OS to your Home Screen' })
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      "1Tap  Share in Safari's toolbar.",
      '2Scroll down and tap Add to Home Screen.',
      '3Tap Add.',
    ])
    expect(await axeViolations(dialog)).toEqual([])
    ua.mockRestore()
  })
})

describe('Android app download link (ADR-0025)', () => {
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'

  it('is offered only in Android browsers, not in the installed app, the home-screen copy, or other systems', () => {
    expect(offersAndroidApp({ userAgent: android }, false, false)).toBe(true)
    expect(offersAndroidApp({ userAgent: android }, true, false)).toBe(false)
    expect(offersAndroidApp({ userAgent: android }, false, true)).toBe(false)
    expect(offersAndroidApp({ userAgent: android }, false, false, '')).toBe(false)
    expect(offersAndroidApp({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' }, false, false)).toBe(false)
    expect(offersAndroidApp({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140' }, false, false)).toBe(false)
  })

  it('shows Get the Android app on the welcome page and in the account menu on Android', async () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(android)
    const welcome = renderRoute('/welcome')
    const link = await screen.findByRole('link', { name: 'Get the Android app' })
    expect(link).toHaveAttribute('href', ANDROID_APK_URL)
    expect(await axeViolations(welcome.container)).toEqual([])
    welcome.unmount()

    const user = userEvent.setup()
    renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    expect(await screen.findByRole('menuitem', { name: 'Get the Android app' })).toHaveAttribute('href', ANDROID_APK_URL)
    ua.mockRestore()
  })

  it('is hidden on desktop browsers', async () => {
    renderRoute('/welcome')
    await screen.findByRole('link', { name: 'Open Life OS' })
    expect(screen.queryByRole('link', { name: 'Get the Android app' })).not.toBeInTheDocument()
  })
})
