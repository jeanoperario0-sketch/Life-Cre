import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import type { Plugin } from 'vite'
import { APP_BUILD, APP_VERSION } from '@/lib/app-version'
import { applyUpdate, checkForUpdate, needsManualInstall, pwaTesting, type InstallPromptEvent } from './pwa'
import { lifeosCsp, lifeosServiceWorker, precacheList } from './vite-plugin'
import { fakeRegistration, fakeServiceWorker, stubServiceWorkerContainer } from '@/test/service-worker'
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

/** Runs the build plugin's configResolved (base path, real public/) and generateBundle; returns what it emitted, by file name. */
function emitted(plugin: Plugin, bundleFiles: string[], base = '/'): Record<string, string> {
  ;(plugin.configResolved as (config: unknown) => void)({ base, publicDir: path.resolve(process.cwd(), 'public') })
  const out: Record<string, string> = {}
  const context = { emitFile: (file: { fileName: string; source: string }) => void (out[file.fileName] = file.source) }
  const hook = plugin.generateBundle as (this: unknown, options: unknown, bundle: Record<string, unknown>) => void
  hook.call(context, {}, Object.fromEntries(bundleFiles.map((f) => [f, {}])))
  return out
}

/** A Request stand-in that resolves relative URLs against the worker's location, as a service worker does. */
class WorkerRequest {
  url: string
  cache?: string
  mode: string
  method = 'GET'
  constructor(url: string, init: { cache?: string; mode?: string } = {}) {
    this.url = new URL(url, 'https://example.github.io/life-os-app/sw.js').href
    this.cache = init.cache
    this.mode = init.mode ?? 'cors'
  }
}

/**
 * Runs the whole worker template against fake `self`, `caches` and `fetch`. `cached` holds this version's cache by
 * absolute URL; `network` answers fetches by absolute URL (missing = offline). `cacheGone`: this version's cache was
 * deleted (by another app on the same origin), so `caches.has` says no and nothing matches until it is refilled.
 */
function runWorker(
  precache: string[],
  cached: Record<string, string>,
  network: Record<string, Response> = {},
  { cacheGone = false, failRefill = false } = {},
) {
  const origin = 'https://example.github.io'
  const listeners: Record<string, (event: unknown) => void> = {}
  const self = {
    location: { href: `${origin}/life-os-app/sw.js`, origin },
    registration: { scope: `${origin}/life-os-app/` },
    addEventListener: (type: string, fn: (event: unknown) => void) => void (listeners[type] = fn),
    clients: { claim: async () => undefined },
    skipWaiting: vi.fn(async () => undefined),
  }
  const state = { present: !cacheGone, opened: 0 }
  const added: WorkerRequest[] = []
  const deleted: string[] = []
  const urlOf = (r: string | WorkerRequest) => (typeof r === 'string' ? new URL(r, origin).href : r.url)
  const caches = {
    open: async () => {
      state.opened++
      state.present = true
      return {
        addAll: async (requests: WorkerRequest[]) => {
          if (failRefill) throw new TypeError('Failed to fetch')
          added.push(...requests)
        },
      }
    },
    has: async (name: string) => state.present && name === 'lifeos-shell-test',
    match: async (r: string | WorkerRequest) => (state.present && urlOf(r) in cached ? new Response(cached[urlOf(r)]) : undefined),
    keys: async () => (state.present ? ['lifeos-shell-test'] : []),
    delete: async (name: string) => {
      deleted.push(name)
      if (name === 'lifeos-shell-test') state.present = false
      return true
    },
  }
  const fetch = vi.fn(async (r: string | WorkerRequest) => {
    const hit = network[urlOf(r)]
    if (!hit) throw new TypeError('Failed to fetch')
    return hit.clone()
  })
  const source = readFileSync(path.resolve(process.cwd(), 'src/pwa/sw-template.js'), 'utf8')
    .replace("'__LIFEOS_VERSION__'", '"test"')
    .replace('__LIFEOS_PRECACHE__', JSON.stringify(precache))
  new Function('self', 'caches', 'fetch', 'Request', 'Response', source)(self, caches, fetch, WorkerRequest, Response)

  return {
    added,
    deleted,
    fetch,
    self,
    state,
    async install() {
      let done: Promise<unknown> = Promise.resolve()
      listeners.install({ waitUntil: (p: Promise<unknown>) => void (done = p) })
      await done
    },
    /**
     * Dispatches a fetch event; resolves to the response text, or null when the worker left it to the browser.
     * Waits for any work the worker kept alive with waitUntil.
     */
    async request(url: string, mode = 'cors'): Promise<string | null> {
      let answer: Promise<Response> | null = null
      const kept: Promise<unknown>[] = []
      listeners.fetch({
        request: new WorkerRequest(url, { mode }),
        respondWith: (p: Promise<Response>) => void (answer = p),
        waitUntil: (p: Promise<unknown>) => void kept.push(p),
      })
      const text = answer ? await (await answer as Response).text() : null
      await Promise.all(kept)
      return text
    },
    /** Posts a message to the worker from `sourceUrl` (a window client), or with no source at all. */
    message(data: unknown, sourceUrl: string | null) {
      listeners.message({ data, source: sourceUrl === null ? null : { url: sourceUrl } })
    },
  }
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

  it('fills the precache from the network, never from the HTTP cache, so index.html always matches this version', async () => {
    const worker = runWorker(['index.html', 'manifest.webmanifest', 'assets/index-abc.js'], {})
    await worker.install()
    expect(worker.added.map((r) => [r.url, r.cache])).toEqual([
      ['https://example.github.io/life-os-app/index.html', 'reload'],
      ['https://example.github.io/life-os-app/manifest.webmanifest', 'reload'],
      ['https://example.github.io/life-os-app/assets/index-abc.js', 'reload'],
    ])
  })

  it("opens every page from this version's cached index.html, without asking the network", async () => {
    const worker = runWorker(['index.html'], { 'https://example.github.io/life-os-app/index.html': 'cached shell' }, {
      'https://example.github.io/life-os-app/today': new Response('a newer page from the host'),
    })
    expect(await worker.request('https://example.github.io/life-os-app/today', 'navigate')).toBe('cached shell')
    expect(await worker.request('https://example.github.io/life-os-app/journal/new', 'navigate')).toBe('cached shell')
    expect(worker.fetch).not.toHaveBeenCalled()
  })

  it('goes to the network only when the shell is not cached, and answers a deep-link 404 with index.html', async () => {
    const worker = runWorker(['index.html'], {}, {
      'https://example.github.io/life-os-app/today': new Response('not found', { status: 404 }),
      'https://example.github.io/life-os-app/index.html': new Response('shell from the host'),
    })
    expect(await worker.request('https://example.github.io/life-os-app/today', 'navigate')).toBe('shell from the host')
    expect(await worker.request('https://example.github.io/other-app/', 'navigate')).toBeNull()
  })

  it('serves precached files from the cache', async () => {
    const worker = runWorker(['assets/index-abc.js'], { 'https://example.github.io/life-os-app/assets/index-abc.js': 'code' })
    expect(await worker.request('https://example.github.io/life-os-app/assets/index-abc.js')).toBe('code')
    expect(worker.fetch).not.toHaveBeenCalled()
  })

  it('refills its precache when another app on the origin deleted it, fetching only its own files, then serves from it', async () => {
    const precache = ['index.html', 'manifest.webmanifest', 'assets/index-abc.js']
    const worker = runWorker(precache, { 'https://example.github.io/life-os-app/index.html': 'cached shell' }, {
      'https://example.github.io/life-os-app/today': new Response('not found', { status: 404 }),
      'https://example.github.io/life-os-app/index.html': new Response('shell from the host'),
      'https://example.github.io/life-os-app/assets/index-abc.js': new Response('code from the host'),
    }, { cacheGone: true })
    // The page still opens from the network as before...
    expect(await worker.request('https://example.github.io/life-os-app/today', 'navigate')).toBe('shell from the host')
    // ...and the whole precache is filled again, bypassing the HTTP cache, every URL under the base path.
    expect(worker.added.map((r) => [r.url, r.cache])).toEqual([
      ['https://example.github.io/life-os-app/index.html', 'reload'],
      ['https://example.github.io/life-os-app/manifest.webmanifest', 'reload'],
      ['https://example.github.io/life-os-app/assets/index-abc.js', 'reload'],
    ])
    expect(worker.fetch.mock.calls.map(([r]) => (typeof r === 'string' ? new URL(r, 'https://example.github.io').href : r.url))
      .every((url) => url.startsWith('https://example.github.io/life-os-app/'))).toBe(true)
    // From now on the page opens from the refilled cache, without the network.
    worker.fetch.mockClear()
    expect(await worker.request('https://example.github.io/life-os-app/journal', 'navigate')).toBe('cached shell')
    expect(worker.fetch).not.toHaveBeenCalled()
  })

  it('refills the precache on a missed asset too, and only once while a refill runs', async () => {
    const worker = runWorker(['assets/index-abc.js', 'assets/style-abc.css'], {}, {
      'https://example.github.io/life-os-app/assets/index-abc.js': new Response('code'),
      'https://example.github.io/life-os-app/assets/style-abc.css': new Response('style'),
    }, { cacheGone: true })
    const [a, b] = await Promise.all([
      worker.request('https://example.github.io/life-os-app/assets/index-abc.js'),
      worker.request('https://example.github.io/life-os-app/assets/style-abc.css'),
    ])
    expect([a, b]).toEqual(['code', 'style'])
    expect(worker.state.opened).toBe(1)
    expect(worker.added.map((r) => r.url)).toEqual([
      'https://example.github.io/life-os-app/assets/index-abc.js',
      'https://example.github.io/life-os-app/assets/style-abc.css',
    ])
  })

  it('does not refill while its cache is there, and leaves other paths alone even when the cache is gone', async () => {
    const present = runWorker(['index.html'], {}, { 'https://example.github.io/life-os-app/today': new Response('page') })
    await present.request('https://example.github.io/life-os-app/today', 'navigate')
    expect(present.state.opened).toBe(0)

    const gone = runWorker(['index.html'], {}, {}, { cacheGone: true })
    expect(await gone.request('https://example.github.io/other-app/', 'navigate')).toBeNull()
    expect(await gone.request('https://example.github.io/life-os-app/version.json')).toBeNull()
    expect(gone.state.opened).toBe(0)
    expect(gone.fetch).not.toHaveBeenCalled()
  })

  it('drops a refill that failed (offline), so the next miss tries again', async () => {
    const worker = runWorker(['index.html'], {}, { 'https://example.github.io/life-os-app/today': new Response('shell') }, {
      cacheGone: true,
      failRefill: true,
    })
    expect(await worker.request('https://example.github.io/life-os-app/today', 'navigate')).toBe('shell')
    expect(worker.deleted).toEqual(['lifeos-shell-test'])
    expect(worker.state.present).toBe(false)
  })

  it('activates a waiting version only when Life OS itself asks, never for another app on the same origin', () => {
    const worker = runWorker(['index.html'], {})
    worker.message({ type: 'SKIP_WAITING' }, 'https://example.github.io/neja-app/')
    worker.message({ type: 'SKIP_WAITING' }, 'https://example.github.io/life-os-app-other/')
    worker.message({ type: 'SKIP_WAITING' }, null)
    expect(worker.self.skipWaiting).not.toHaveBeenCalled()
    worker.message({ type: 'OTHER' }, 'https://example.github.io/life-os-app/settings/app')
    expect(worker.self.skipWaiting).not.toHaveBeenCalled()
    worker.message({ type: 'SKIP_WAITING' }, 'https://example.github.io/life-os-app/settings/app')
    expect(worker.self.skipWaiting).toHaveBeenCalledTimes(1)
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
  /** The manifest the build emits for a base path. */
  function builtManifest(base: string) {
    const plugin = lifeosServiceWorker(() => ['manifest.webmanifest'], { version: '1.2.3', build: 'abc1234' })
    return JSON.parse(emitted(plugin, [], base)['manifest.webmanifest'])
  }

  it('keeps start_url, scope and icons relative to itself, so the app installs at the root or under a sub-path', () => {
    const manifest = builtManifest('/life-os-app/')
    expect(manifest).toMatchObject({ name: 'Life OS', start_url: './today', scope: './' })
    for (const icon of manifest.icons) expect(icon.src).toMatch(/^icons\//)
  })

  it("gives the app its own id: the base path, not the site root shared with the owner's other apps", () => {
    expect(builtManifest('/life-os-app/').id).toBe('/life-os-app/')
    expect(builtManifest('/').id).toBe('/')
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
            "default-src 'self'; connect-src 'self'; img-src 'self' blob: data:; worker-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; form-action 'self'; base-uri 'none'; object-src 'none'",
        },
        injectTo: 'head-prepend',
      },
    ])
  })
})

describe('checking for updates', () => {
  const published = (version: string, build = APP_BUILD) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ version, build }))
  let restoreContainer: (() => void) | undefined

  afterEach(() => {
    vi.restoreAllMocks()
    restoreContainer?.()
    restoreContainer = undefined
  })

  it('fetches only the version file under the base path, never from the cache', async () => {
    const fetch = published(APP_VERSION)
    expect(await checkForUpdate()).toBe('current')
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledWith(`${import.meta.env.BASE_URL}version.json`, { cache: 'no-store' })
  })

  it('says available only once the new version has downloaded, and Reload then activates it', async () => {
    restoreContainer = stubServiceWorkerContainer()
    published('99.0.0')
    const worker = fakeServiceWorker('installing')
    pwaTesting.setRegistration(fakeRegistration(worker, { onUpdate: (w) => setTimeout(() => w.moveTo('installed'), 5) }))
    expect(await checkForUpdate()).toBe('available')
    applyUpdate()
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('says downloading while the new version is still on its way', async () => {
    published('99.0.0')
    pwaTesting.setRegistration(fakeRegistration(fakeServiceWorker('installing')))
    expect(await checkForUpdate(20)).toBe('downloading')
  })

  it('says downloading when the published version differs but no new worker has arrived yet', async () => {
    published('99.0.0', 'f00ba12')
    pwaTesting.setRegistration(fakeRegistration(null))
    expect(await checkForUpdate(20)).toBe('downloading')
  })

  it('says error when the download fails', async () => {
    published('99.0.0')
    pwaTesting.setRegistration(fakeRegistration(fakeServiceWorker('installing'), { onUpdate: (w) => setTimeout(() => w.moveTo('redundant'), 5) }))
    expect(await checkForUpdate()).toBe('error')
  })

  it('finds the registration itself when the page is controlled but registration has not finished', async () => {
    published('99.0.0')
    const worker = fakeServiceWorker('installed')
    restoreContainer = stubServiceWorkerContainer({ registration: fakeRegistration(null, { waiting: worker }) })
    expect(await checkForUpdate(20)).toBe('available')
    applyUpdate()
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })

  it('never says available for a controlled page whose registration cannot be found', async () => {
    published('99.0.0')
    restoreContainer = stubServiceWorkerContainer({ registration: undefined })
    expect(await checkForUpdate(20)).toBe('downloading')
  })

  it('says available without a service worker at all, where a reload loads the new version', async () => {
    published('99.0.0')
    expect(await checkForUpdate(20)).toBe('available')
  })

  it('says available without waiting when an update is already waiting', async () => {
    published(APP_VERSION)
    pwaTesting.set({ updateReady: true })
    expect(await checkForUpdate()).toBe('available')
  })

  it('says offline when the version file cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await checkForUpdate()).toBe('offline')
  })

  it('says error when the site answers but not with the version file', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('not found', { status: 404 }))
    expect(await checkForUpdate()).toBe('error')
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

describe('Android app download link (ADR-0025, retired by ADR-0027)', () => {
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'
  const apk = 'https://example.test/life-os.apk'

  it('has no download address in this build, so the link is never offered', () => {
    expect(ANDROID_APK_URL).toBe('')
    expect(offersAndroidApp({ userAgent: android }, false, false)).toBe(false)
  })

  it('would be offered only in Android browsers, not in the installed app, the home-screen copy, or other systems', () => {
    expect(offersAndroidApp({ userAgent: android }, false, false, apk)).toBe(true)
    expect(offersAndroidApp({ userAgent: android }, true, false, apk)).toBe(false)
    expect(offersAndroidApp({ userAgent: android }, false, true, apk)).toBe(false)
    expect(offersAndroidApp({ userAgent: android }, false, false, '')).toBe(false)
    expect(offersAndroidApp({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' }, false, false, apk)).toBe(false)
    expect(offersAndroidApp({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140' }, false, false, apk)).toBe(false)
  })

  it('is absent on the welcome page and in the account menu, even on Android', async () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(android)
    const welcome = renderRoute('/welcome')
    await screen.findByRole('link', { name: 'Open Life OS' })
    expect(screen.queryByRole('link', { name: 'Get the Android app' })).not.toBeInTheDocument()
    welcome.unmount()

    const user = userEvent.setup()
    renderRoute('/today')
    await user.click(await screen.findByRole('button', { name: 'Account menu for Rin' }))
    await screen.findByRole('menu')
    expect(screen.queryByRole('menuitem', { name: 'Get the Android app' })).not.toBeInTheDocument()
    ua.mockRestore()
  })
})
