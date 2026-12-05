import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { needsManualInstall, pwaTesting, type InstallPromptEvent } from './pwa'
import { precacheList } from './vite-plugin'
import { ANDROID_APK_URL, offersAndroidApp } from './android'
import { NotConnectedScreen, isUnconnectedAppBuild } from './not-connected'
import { server, signedOut } from '@/test/server'

afterEach(() => pwaTesting.reset())

/** The worker's routing rule, loaded from the template the build ships (src/pwa/sw-template.js). */
function strategyFor(precache: string[]) {
  const source = readFileSync(path.resolve(process.cwd(), 'src/pwa/sw-template.js'), 'utf8')
  const fn = source.slice(source.indexOf('function strategyFor'), source.indexOf("self.addEventListener('install'"))
  const never = source.match(/const NEVER = (\[[^\]]*\])/)![1]
  return new Function('PRECACHE', `const NEVER = ${never}; ${fn}; return strategyFor`)(precache) as (
    url: URL,
    method: string,
    mode: string,
    origin: string,
  ) => string
}

describe('service worker rules (ADR-0015, OFF-004)', () => {
  const origin = 'https://app.lifeos.example'
  const route = strategyFor(['/index.html', '/assets/index-abc.js'])
  const at = (path: string) => new URL(path, origin)

  it('never handles or caches API, Sanctum or health requests, so member data stays off the device', () => {
    for (const path of ['/api/v1/journal-entries', '/api/v1/me', '/sanctum/csrf-cookie', '/up', '/health/ready']) {
      expect(route(at(path), 'GET', 'cors', origin)).toBe('network')
      expect(route(at(path), 'GET', 'navigate', origin)).toBe('network')
    }
    expect(route(at('/api/v1/expenses'), 'POST', 'cors', origin)).toBe('network')
  })

  it('serves shell files from the cache, navigations network-first, and leaves other sites alone', () => {
    expect(route(at('/assets/index-abc.js'), 'GET', 'no-cors', origin)).toBe('cache')
    expect(route(at('/journal'), 'GET', 'navigate', origin)).toBe('navigate')
    expect(route(new URL('https://elsewhere.example/assets/index-abc.js'), 'GET', 'no-cors', origin)).toBe('network')
    expect(route(at('/assets/not-in-this-build.js'), 'GET', 'no-cors', origin)).toBe('network')
  })

  it('precaches the shell only: no source maps, no worker, nothing outside the build', () => {
    expect(precacheList(['assets/a.js', 'assets/a.js.map', 'sw.js', 'index.html', 'icons/icon-192.png', 'manifest.webmanifest', 'notes.txt'])).toEqual([
      '/assets/a.js',
      '/icons/icon-192.png',
      '/index.html',
      '/manifest.webmanifest',
    ])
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
    server.use(signedOut)
    const welcome = renderRoute('/welcome')
    const link = await screen.findByRole('link', { name: 'Get the Android app' })
    expect(link).toHaveAttribute('href', ANDROID_APK_URL)
    expect(await axeViolations(welcome.container)).toEqual([])
    welcome.unmount()

    server.resetHandlers()
    const user = userEvent.setup()
    renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    expect(await screen.findByRole('menuitem', { name: 'Get the Android app' })).toHaveAttribute('href', ANDROID_APK_URL)
    ua.mockRestore()
  })

  it('is hidden on desktop browsers', async () => {
    server.use(signedOut)
    renderRoute('/welcome')
    await screen.findByRole('link', { name: 'Sign in' })
    expect(screen.queryByRole('link', { name: 'Get the Android app' })).not.toBeInTheDocument()
  })
})

describe('Android app built without a server address (ADR-0025)', () => {
  it('is detected only in the native shell running its bundled copy', () => {
    expect(isUnconnectedAppBuild(true, 'localhost')).toBe(true)
    expect(isUnconnectedAppBuild(true, 'my-pc.tail1234.ts.net')).toBe(false)
    expect(isUnconnectedAppBuild(false, 'localhost')).toBe(false)
  })

  it('says the app is not connected and how to fix it, accessibly', async () => {
    const { container } = render(<NotConnectedScreen />)
    expect(screen.getByRole('heading', { level: 1, name: "This app isn't connected to Life OS yet" })).toBeInTheDocument()
    expect(screen.getByText(/download the app again from the same link/)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })
})
