import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server, signedOut } from '@/test/server'
import { safeNext } from '@/lib/safe-next'

describe('sign in', () => {
  it('validates fields and links errors to inputs', async () => {
    server.use(signedOut)
    const user = userEvent.setup()
    renderRoute('/sign-in')
    await user.click(await screen.findByRole('button', { name: 'Sign in' }))
    const email = screen.getByLabelText('Email')
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter a valid email address.')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password.')
  })

  it('shows the server message for bad credentials', async () => {
    server.use(
      signedOut,
      http.post('*/api/v1/auth/login', () =>
        HttpResponse.json(
          { error: { code: 'validation_failed', message: 'Some fields need attention.', fields: { email: ['These credentials do not match our records.'] } } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'rin@example.test')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('These credentials do not match our records.')).toBeInTheDocument()
  })

  it('shows rate limiting without revealing whether the account exists', async () => {
    server.use(
      signedOut,
      http.post('*/api/v1/auth/login', () => HttpResponse.json(contractExample('/api/v1/auth/login', 'post', '429'), { status: 429 })),
    )
    const user = userEvent.setup()
    renderRoute('/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'rin@example.test')
    await user.type(screen.getByLabelText('Password'), 'x')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Too many attempts. Try again in a minute.')).toBeInTheDocument()
  })

  it('goes to the requested page after sign-in', async () => {
    let signedIn = false
    server.use(
      http.get('*/api/v1/me', () =>
        signedIn
          ? HttpResponse.json(contractExample('/api/v1/me', 'get', '200'))
          : HttpResponse.json(contractExample('/api/v1/me', 'get', '401'), { status: 401 }),
      ),
      http.post('*/api/v1/auth/login', () => {
        signedIn = true
        return HttpResponse.json(contractExample('/api/v1/auth/login', 'post', '200'))
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/sign-in?next=%2Fnotifications')
    await user.type(await screen.findByLabelText('Email'), 'rin@example.test')
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/notifications'))
  })

  it('asks for the second factor when the API requires it', async () => {
    server.use(signedOut, http.post('*/api/v1/auth/login', () => HttpResponse.json({ data: { two_factor: true } })))
    const user = userEvent.setup()
    const { router } = renderRoute('/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'rin@example.test')
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/two-factor'))
    expect(await screen.findByRole('heading', { name: 'Two-step sign-in' })).toBeInTheDocument()
  })

  it('has no detectable accessibility violations', async () => {
    server.use(signedOut)
    const { container } = renderRoute('/sign-in')
    await screen.findByRole('heading', { name: 'Sign in' })
    expect(await axeViolations(container)).toEqual([])
  })
})

describe('safeNext', () => {
  it('only allows in-app paths', () => {
    expect(safeNext('/journal')).toBe('/journal')
    expect(safeNext('https://evil.example')).toBe('/today')
    expect(safeNext('//evil.example')).toBe('/today')
    expect(safeNext('/\\evil.example')).toBe('/today')
    expect(safeNext(null)).toBe('/today')
  })
})

describe('forgot password', () => {
  it('shows the same confirmation whether or not the account exists', async () => {
    server.use(signedOut, http.post('*/api/v1/auth/forgot-password', () => HttpResponse.json(contractExample('/api/v1/auth/forgot-password', 'post', '202'), { status: 202 })))
    const user = userEvent.setup()
    renderRoute('/forgot-password')
    await user.type(await screen.findByLabelText('Email'), 'nobody@example.test')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument()
  })
})

describe('reset password', () => {
  it('explains an invalid link and offers a new one', async () => {
    server.use(signedOut)
    renderRoute('/reset-password')
    expect(await screen.findByRole('heading', { name: 'This link is no longer valid' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password')
  })
})

describe('register', () => {
  it('requires terms acceptance and sends the current legal versions and invitation', async () => {
    let body: Record<string, unknown> | null = null
    server.use(
      signedOut,
      http.post('*/api/v1/auth/register', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(contractExample('/api/v1/auth/register', 'post', '201'), { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/register?invite=inv_8f3c2a')
    await user.type(await screen.findByLabelText('Your name'), 'Rin')
    await user.type(screen.getByLabelText('Email'), 'rin@example.test')
    await user.type(screen.getByLabelText('Password'), 'correct-horse-battery')
    await user.type(screen.getByLabelText('Confirm password'), 'correct-horse-battery')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByText('Accept the terms and privacy notice to continue.')).toBeInTheDocument()
    expect(body).toBeNull()

    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/verify-email'))
    expect(body).toMatchObject({
      display_name: 'Rin',
      email: 'rin@example.test',
      invitation_token: 'inv_8f3c2a',
      accepted_terms_version: '2026-12-01',
      accepted_privacy_version: '2026-12-01',
    })
    expect(body).not.toHaveProperty('accept')
  })
})
