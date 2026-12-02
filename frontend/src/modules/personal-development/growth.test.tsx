import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'

function record() {
  const calls: { path: string; method: string; body: unknown }[] = []
  const push = async (request: Request) => {
    const text = request.method === 'DELETE' ? '' : await request.text()
    calls.push({ path: new URL(request.url).pathname, method: request.method, body: text ? JSON.parse(text) : null })
  }
  return { calls, push }
}

describe('Growth (FR-DEV-001..003)', () => {
  it('shows skills with level against target and time logged', async () => {
    const { container } = renderRoute('/journal/growth')
    expect(await screen.findByRole('heading', { name: 'Spanish' })).toBeInTheDocument()
    expect(screen.getByText('Mind · Level 2 of 5 · aiming for 4')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Spanish: level 2 of 5, target 4' })).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByText(/^1 h 35 min logged · last on /)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Growth' })).toHaveAttribute('aria-current', 'page')
    expect(await axeViolations(container)).toEqual([])
  })

  it('shows course and reading progress as text beside the bar', async () => {
    const user = userEvent.setup()
    renderRoute('/journal/growth')
    await user.click(await screen.findByRole('radio', { name: 'Courses' }))
    expect(await screen.findByText('3 of 8 lessons · 37%')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'Library' }))
    expect(await screen.findByText('Page 120 of 502 · 23%')).toBeInTheDocument()
    expect(screen.getByText('Book · In progress · Richard Powers')).toBeInTheDocument()
  })

  it('adds a book tracked by percent and sends only that mode', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/library-items', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: {} }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/journal/growth?part=library-items')
    await user.click(await screen.findByRole('button', { name: 'Add to library' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add to library' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Dune')
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Track progress by' }), 'percent')
    await user.clear(within(dialog).getByRole('spinbutton', { name: 'Percent done' }))
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Percent done' }), '10')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ title: 'Dune', creator: null, item_type: 'book', status: 'want', progress_mode: 'percent', progress_percent: 10, rating: null, notes: null })
  })

  it('shows the server field error when done is more than total', async () => {
    server.use(
      http.patch('*/api/v1/courses/:id', () =>
        HttpResponse.json(
          { error: { code: 'validation_failed', message: 'Some fields need attention.', fields: { lessons_done: ['Lessons done cannot be more than the total.'] }, request_id: 'r' } },
          { status: 422 },
        ),
      ),
    )
    const user = userEvent.setup()
    renderRoute('/journal/growth?part=courses')
    await user.click(await screen.findByRole('button', { name: 'Edit Intro to watercolour' }))
    const dialog = await screen.findByRole('dialog', { name: 'Edit course' })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(await within(dialog).findByText('Lessons done cannot be more than the total.')).toBeInTheDocument()
  })

  it('logs learning time against the chosen skill', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/learning-sessions', async ({ request }) => {
        await push(request)
        return HttpResponse.json(
          { data: { id: '0193a0e2-0000-7000-8000-000000001962', skill_id: '0193a0e2-0000-7000-8000-000000001951', course_id: null, library_item_id: null, local_date: '2026-12-02', duration_minutes: 45, note: null, created_at: '2026-12-02T10:00:00Z', version: 1 } },
          { status: 201 },
        )
      }),
    )
    const user = userEvent.setup()
    renderRoute('/journal/growth')
    await user.click(await screen.findByRole('button', { name: 'Log time' }))
    const dialog = await screen.findByRole('dialog', { name: 'Log time: Spanish' })
    await user.clear(within(dialog).getByRole('spinbutton', { name: 'Minutes' }))
    await user.type(within(dialog).getByRole('spinbutton', { name: 'Minutes' }), '45')
    await user.click(within(dialog).getByRole('button', { name: 'Log time' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ skill_id: '0193a0e2-0000-7000-8000-000000001951', duration_minutes: 45, note: null })
    expect(await screen.findByText('Time logged')).toBeInTheDocument()
  })

  it('archives a skill from its editor', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/skills/:id/archive', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: {} })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/journal/growth')
    await user.click(await screen.findByRole('button', { name: 'Edit Spanish' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Edit skill' })).getByRole('button', { name: 'Archive' }))
    await waitFor(() => expect(calls[0]).toMatchObject({ method: 'POST', path: '/api/v1/skills/0193a0e2-0000-7000-8000-000000001951/archive' }))
  })
})
