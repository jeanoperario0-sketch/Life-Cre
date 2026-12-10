import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'
import type { Entry } from './api'
import { applyFormat } from './apply-format'
import { RichText } from './rich-text'

const ENTRY_ID = '0193a0e2-0000-7000-8000-000000001901'
const entry = (): Entry => contractExample<{ data: Entry }>('/api/v1/journal-entries/{id}', 'get', '200').data

function record() {
  const calls: { path: string; method: string; query: string; body: unknown }[] = []
  const push = async (request: Request) => {
    const url = new URL(request.url)
    const text = request.method === 'GET' || request.method === 'DELETE' ? '' : await request.text()
    calls.push({ path: url.pathname, method: request.method, query: url.search, body: text ? JSON.parse(text) : null })
  }
  return { calls, push }
}

afterEach(() => vi.useRealTimers())

describe('Journal list (FR-JRN-003, 004)', () => {
  it('groups entries by date with previews, tags and image counts, and links to support', async () => {
    const { container } = renderRoute('/journal')
    expect(await screen.findByText('A slow morning')).toBeInTheDocument()
    expect(screen.getByText('Coffee on the balcony before anyone else woke up.')).toBeInTheDocument()
    expect(screen.getByText('#home')).toBeInTheDocument()
    expect(screen.getByText('1 image')).toBeInTheDocument()
    // Two entries on Nov 30 sit under one date heading.
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(2)
    expect(screen.getByRole('link', { name: /A slow morning/ })).toHaveAttribute('href', `/journal/${ENTRY_ID}`)
    expect(screen.getByRole('link', { name: 'Need support? See resources' })).toHaveAttribute('href', '/support')
    expect(screen.getByRole('navigation', { name: 'Journal' })).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('offers the draft of an unsaved entry', async () => {
    server.use(
      http.get('*/api/v1/journal-drafts/:entry', ({ params }) =>
        HttpResponse.json(params.entry === 'new' ? contractExample('/api/v1/journal-drafts/{entry}', 'get', '200') : { data: null }),
      ),
    )
    renderRoute('/journal')
    expect(await screen.findByRole('link', { name: /Continue your draft/ })).toHaveAttribute('href', '/journal/new')
  })

  it('sends search words in the request body, never the address, and says when nothing matched', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/journal-entries/search', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: [], meta: { next_cursor: null, per_page: 25, complete: true } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/journal')
    await user.type(await screen.findByRole('searchbox', { name: 'Search your journal' }), 'balcony')
    expect(await screen.findByText('No entries contain “balcony”.')).toBeInTheDocument()
    expect(calls.at(-1)).toMatchObject({ path: '/api/v1/journal-entries/search', method: 'POST', query: '', body: { q: 'balcony' } })
  })

  it('offers to search older entries when the scan limit stopped early (ADR-0008 §4)', async () => {
    server.use(
      http.post('*/api/v1/journal-entries/search', () => HttpResponse.json({ data: [], meta: { next_cursor: 'abc', per_page: 25, complete: false } })),
    )
    const user = userEvent.setup()
    renderRoute('/journal')
    await user.type(await screen.findByRole('searchbox', { name: 'Search your journal' }), 'tea')
    expect(await screen.findByText('No entries contain “tea” among the entries searched so far.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search older entries' })).toBeInTheDocument()
  })

  it('filters by type through the address', async () => {
    const seen: string[] = []
    server.use(
      http.get('*/api/v1/journal-entries', ({ request }) => {
        seen.push(new URL(request.url).search)
        return HttpResponse.json(contractExample('/api/v1/journal-entries', 'get', '200'))
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/journal')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Type' }), 'reflection')
    await waitFor(() => expect(seen.at(-1)).toContain('type=reflection'))
    expect(router.state.location.search).toBe('?type=reflection')
  })
})

describe('Journal editor (FR-JRN-001, 005, 006, 008)', () => {
  it('opens an entry, counts characters and saves with its version and tags', async () => {
    const { calls, push } = record()
    server.use(
      http.patch('*/api/v1/journal-entries/:id', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { ...entry(), version: 3 } })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute(`/journal/${ENTRY_ID}`)
    const body = await screen.findByRole('textbox', { name: 'Entry' })
    expect(body).toHaveValue(entry().body)
    expect(screen.getByText(`${entry().body!.length} / 20,000`)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Image 1 in this entry' })).toHaveAttribute('src', `/api/v1/journal-attachments/0193a0e2-0000-7000-8000-000000001921`)
    expect(screen.getByText(/stored without encryption/)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])

    const tag = screen.getByRole('textbox', { name: 'Add a tag' })
    await user.type(tag, 'calm{Enter}')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ method: 'PATCH', path: `/api/v1/journal-entries/${ENTRY_ID}`, body: { version: 2, tags: ['home', 'calm'], body: entry().body } })
    expect(calls[0].body).not.toHaveProperty('entry_type')
  })

  it('blocks saving over the P-10 limit and says by how much', async () => {
    renderRoute(`/journal/${ENTRY_ID}`)
    const body = await screen.findByRole('textbox', { name: 'Entry' })
    fireEvent.change(body, { target: { value: 'x'.repeat(20_005) } })
    expect(screen.getByText('5 over the limit')).toBeInTheDocument()
    expect(body).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', { name: 'Save entry' })).toBeDisabled()
  })

  it('autosaves a draft P-11 after typing stops and shows when (FR-JRN-006)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { calls, push } = record()
    server.use(
      http.put('*/api/v1/journal-drafts/:entry', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { journal_entry_id: null, entry_type: 'free', entry_date: '2026-12-02', title: null, body: 'First line', updated_at: '2026-12-02T02:42:00Z' } })
      }),
    )
    renderRoute('/journal/new')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Entry' }), { target: { value: 'First line' } })
    await act(() => vi.advanceTimersByTimeAsync(4_000))
    expect(calls).toHaveLength(0)
    await act(() => vi.advanceTimersByTimeAsync(1_500))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toMatchObject({ method: 'PUT', path: '/api/v1/journal-drafts/new', body: { entry_type: 'free', body: 'First line' } })
    expect(await screen.findByText(/^Draft saved · /)).toBeInTheDocument()
  })

  it('autosaves the draft without a connection too: everything stays on this device', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { calls, push } = record()
    server.use(
      http.put('*/api/v1/journal-drafts/:entry', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { journal_entry_id: null, entry_type: 'free', entry_date: '2026-12-02', title: null, body: 'Quiet morning', updated_at: '2026-12-02T02:42:00Z' } })
      }),
    )
    renderRoute('/journal/new')
    fireEvent.change(await screen.findByRole('textbox', { name: 'Entry' }), { target: { value: 'Quiet morning' } })
    await act(() => vi.advanceTimersByTimeAsync(5_500))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(await screen.findByText(/^Draft saved · /)).toBeInTheDocument()
    expect(screen.queryByText(/offline/i)).not.toBeInTheDocument()
    online.mockRestore()
  })

  it('restores a newer draft over the saved entry and can discard it', async () => {
    const { calls, push } = record()
    server.use(
      http.get('*/api/v1/journal-drafts/:entry', () =>
        HttpResponse.json({ data: { journal_entry_id: ENTRY_ID, entry_type: 'free', entry_date: '2026-12-02', title: 'A slow morning', body: 'Unsaved words', updated_at: '2026-12-02T09:00:00Z' } }),
      ),
      http.delete('*/api/v1/journal-drafts/:entry', async ({ request }) => {
        await push(request)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderRoute(`/journal/${ENTRY_ID}`)
    expect(await screen.findByRole('textbox', { name: 'Entry' })).toHaveValue('Unsaved words')
    await user.click(screen.getByRole('button', { name: 'Discard draft' }))
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Entry' })).toHaveValue(entry().body))
    expect(calls[0]).toMatchObject({ method: 'DELETE', path: `/api/v1/journal-drafts/${ENTRY_ID}` })
  })

  it('creates a reflection from a template with an idempotency key', async () => {
    let key: string | null = null
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/journal-entries', async ({ request }) => {
        key = request.headers.get('Idempotency-Key')
        await push(request)
        return HttpResponse.json({ data: { ...entry(), id: '0193a0e2-0000-7000-8000-000000001999', entry_type: 'reflection', body: null, answers: [], attachments: [] } }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute('/journal/new?type=reflection')
    await screen.findByRole('option', { name: 'Sunday review' })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Start from a template' }), 'Sunday review')
    expect(screen.getByRole('textbox', { name: 'Question 1' })).toHaveValue('What went well this week?')
    await user.type(screen.getByRole('textbox', { name: 'Answer 1' }), 'Shipped it')
    await user.click(screen.getByRole('button', { name: 'Save entry' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/journal/0193a0e2-0000-7000-8000-000000001999'))
    expect(key).toBeTruthy()
    expect(calls[0].body).toMatchObject({
      entry_type: 'reflection',
      answers: [
        { question: 'What went well this week?', answer: 'Shipped it' },
        { question: 'What will I change next week?', answer: '' },
      ],
    })
  })

  it('uploads an image as form data to the entry', async () => {
    // jsdom's FormData cannot cross into Node's fetch, so the outgoing request is read at fetch itself.
    const realFetch = globalThis.fetch
    const sent: { url: string; body: unknown; headers: Record<string, string> }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input)
      if (url.includes('/attachments') && init?.method === 'POST') {
        sent.push({ url, body: init.body, headers: init.headers as Record<string, string> })
        return Promise.resolve(new Response(JSON.stringify({ data: entry().attachments[0] }), { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }
      return realFetch(input, init)
    })
    const user = userEvent.setup()
    const { container } = renderRoute(`/journal/${ENTRY_ID}`)
    await screen.findByRole('button', { name: 'Add image' })
    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!
    await user.upload(input, new File(['png'], 'photo.png', { type: 'image/png' }))
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0].url).toMatch(new RegExp(`/api/v1/journal-entries/${ENTRY_ID}/attachments$`))
    expect(sent[0].body).toBeInstanceOf(FormData)
    expect(((sent[0].body as FormData).get('file') as File).name).toBe('photo.png')
    expect(sent[0].headers).not.toHaveProperty('Content-Type') // the browser sets the multipart boundary
    expect(await screen.findByText('Image added')).toBeInTheDocument()
    vi.restoreAllMocks()
  })

  it('deletes after confirmation and returns to the list', async () => {
    const { calls, push } = record()
    server.use(
      http.delete('*/api/v1/journal-entries/:id', async ({ request }) => {
        await push(request)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    const { router } = renderRoute(`/journal/${ENTRY_ID}`)
    await user.click(await screen.findByRole('button', { name: 'Delete entry' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText("This can't be undone.")).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Delete entry' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/journal'))
    expect(calls[0]).toMatchObject({ method: 'DELETE', path: `/api/v1/journal-entries/${ENTRY_ID}` })
  })

  it('shows not found for an entry that is not yours', async () => {
    server.use(
      http.get('*/api/v1/journal-entries/:id', () =>
        HttpResponse.json({ error: { code: 'not_found', message: "We couldn't find that.", request_id: 'r' } }, { status: 404 }),
      ),
    )
    renderRoute(`/journal/${ENTRY_ID}`)
    expect(await screen.findByText("This entry didn't open")).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Entry' })).not.toBeInTheDocument()
  })
})

describe('rich_text_v1 rendering', () => {
  it('renders bold, italic, lists and http links as elements', () => {
    render(<RichText text={'**Bold** and *soft*\n\n- one\n- two\n\n[site](https://example.org)'} />)
    expect(screen.getByText('Bold').tagName).toBe('STRONG')
    expect(screen.getByText('soft').tagName).toBe('EM')
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    const link = screen.getByRole('link', { name: 'site' })
    expect(link).toHaveAttribute('href', 'https://example.org')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
  })

  it('never renders stored HTML or script links', () => {
    const { container } = render(<RichText text={'<img src=x onerror="alert(1)"> [click](javascript:alert(1))'} />)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">')
  })

  it('wraps the selection when formatting', () => {
    const el = document.createElement('textarea')
    el.value = 'make this bold'
    el.setSelectionRange(10, 14)
    expect(applyFormat(el, 'bold').value).toBe('make this **bold**')
    el.setSelectionRange(0, 0)
    expect(applyFormat(el, 'list').value).toBe('- itemmake this bold')
  })
})

describe('Notes (FR-JRN-007)', () => {
  it('lists pinned notes first and creates a note with tags', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/notes', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: contractExample<{ data: unknown }>('/api/v1/notes/{id}', 'get', '200').data }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/journal/notes')
    expect(await screen.findByText('Books to borrow')).toBeInTheDocument()
    expect(screen.getByText('Pinned')).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])

    await user.click(screen.getByRole('button', { name: 'New note' }))
    const dialog = await screen.findByRole('dialog', { name: 'New note' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Note' }), 'Buy seeds')
    await user.type(within(dialog).getByRole('textbox', { name: 'Add a tag' }), 'garden{Enter}')
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ title: null, body: 'Buy seeds', is_pinned: false, tags: ['garden'] })
  })

  it('refuses an empty note on the client', async () => {
    const user = userEvent.setup()
    renderRoute('/journal/notes')
    await user.click(await screen.findByRole('button', { name: 'New note' }))
    const dialog = await screen.findByRole('dialog', { name: 'New note' })
    await user.click(within(dialog).getByRole('button', { name: 'Save note' }))
    expect(await within(dialog).findByText('Write something before you save.')).toBeInTheDocument()
  })
})
