import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'
import { APP_BUILD, APP_VERSION } from '@/lib/app-version'
import { pwaTesting, type InstallPromptEvent } from '@/pwa/pwa'
import { fakeRegistration, fakeServiceWorker, stubServiceWorkerContainer } from '@/test/service-worker'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1'

afterEach(() => {
  pwaTesting.reset()
  vi.restoreAllMocks()
})

describe('Settings → App', () => {
  it('opens from the Settings list and shows the version and build', async () => {
    const user = userEvent.setup()
    const { router, container } = renderRoute('/settings')
    await user.click(await screen.findByRole('link', { name: /Install, updates and version/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/app'))
    expect(await screen.findByRole('heading', { level: 1, name: 'App' })).toBeInTheDocument()
    expect(screen.getByText(APP_VERSION)).toBeInTheDocument()
    expect(screen.getByText(APP_BUILD)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('installs with the browser prompt when the browser offers one', async () => {
    const user = userEvent.setup()
    const prompt = vi.fn().mockResolvedValue(undefined)
    pwaTesting.set({ installPrompt: { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) } as unknown as InstallPromptEvent })
    renderRoute('/settings/app')
    await user.click(await screen.findByRole('button', { name: 'Install Life OS' }))
    expect(prompt).toHaveBeenCalledOnce()
    expect(await screen.findByText('Life OS installed')).toBeInTheDocument()
  })

  it('shows the Add to Home Screen steps on iPhone Safari', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE)
    renderRoute('/settings/app')
    await user.click(await screen.findByRole('button', { name: 'Install Life OS' }))
    expect(await screen.findByRole('dialog', { name: 'Add Life OS to your Home Screen' })).toBeInTheDocument()
  })

  it('explains where to install when the browser offers no prompt', async () => {
    renderRoute('/settings/app')
    await screen.findByRole('heading', { level: 1, name: 'App' })
    expect(screen.queryByRole('button', { name: 'Install Life OS' })).not.toBeInTheDocument()
    expect(screen.getByText(/browser's menu/)).toBeInTheDocument()
  })

  it('says when this is the latest version', async () => {
    const user = userEvent.setup()
    server.use(http.get('*/version.json', () => HttpResponse.json({ version: APP_VERSION, build: APP_BUILD })))
    renderRoute('/settings/app')
    await user.click(await screen.findByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText('You have the latest version')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument()
  })

  it('offers Reload once the new version has downloaded, and Reload switches to it', async () => {
    const user = userEvent.setup()
    server.use(http.get('*/version.json', () => HttpResponse.json({ version: '99.0.0', build: 'f00ba12' })))
    const restore = stubServiceWorkerContainer()
    try {
      const worker = fakeServiceWorker('installing')
      pwaTesting.setRegistration(fakeRegistration(worker, { onUpdate: (w) => setTimeout(() => w.moveTo('installed'), 5) }))
      const { container } = renderRoute('/settings/app')
      await user.click(await screen.findByRole('button', { name: 'Check for updates' }))
      const result = (await screen.findByText('A new version is ready')).closest('[role="status"]') as HTMLElement
      await user.click(within(result).getByRole('button', { name: 'Reload' }))
      expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
      expect(await axeViolations(container)).toEqual([])
    } finally {
      restore()
    }
  })

  it('says a new version is downloading when it has not arrived yet', async () => {
    const user = userEvent.setup()
    server.use(http.get('*/version.json', () => HttpResponse.json({ version: '99.0.0', build: 'f00ba12' })))
    pwaTesting.setRegistration({ installing: null, waiting: null, update: async () => undefined })
    renderRoute('/settings/app')
    await user.click(await screen.findByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText('A new version is downloading. Check again in a minute.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument()
  })

  it("says it couldn't check when the site answers with an error", async () => {
    const user = userEvent.setup()
    server.use(http.get('*/version.json', () => new HttpResponse('not found', { status: 404 })))
    renderRoute('/settings/app')
    await user.click(await screen.findByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText("Couldn't check for updates. Try again later.")).toBeInTheDocument()
  })

  it("says you're offline when the check cannot reach the app's site", async () => {
    const user = userEvent.setup()
    server.use(http.get('*/version.json', () => HttpResponse.error()))
    renderRoute('/settings/app')
    await user.click(await screen.findByRole('button', { name: 'Check for updates' }))
    expect(await screen.findByText("You're offline")).toBeInTheDocument()
  })
})
