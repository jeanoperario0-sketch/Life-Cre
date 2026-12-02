import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { contractExample } from '@/test/contract'
import { axeViolations, renderRoute } from '@/test/render'
import { server } from '@/test/server'

/** Phase 07 R1 self-care UI — US-020, 021, 022, 040, 041, 042, 142. */
type Captured = { body: unknown; headers: Headers }

function capture(method: 'post' | 'patch', path: string, respond: () => Response) {
  const calls: Captured[] = []
  server.use(
    http[method](`*/api/v1${path}`, async ({ request }) => {
      calls.push({ body: await request.json(), headers: request.headers })
      return respond()
    }),
  )
  return calls
}

describe('Self-care page', () => {
  it('shows the four approved areas from the API and labels the rest as not built', async () => {
    renderRoute('/self-care')
    // The route is code-split; allow for the first lazy import in a cold test worker.
    expect(await screen.findByRole('heading', { level: 1, name: 'Self-care' }, { timeout: 5000 })).toBeInTheDocument()
    for (const name of ['Water', 'How you feel', 'Sleep', 'Gratitude', 'Activity', 'Meals', 'Focus', 'Routines']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
    expect(await screen.findByRole('progressbar', { name: 'Water today' })).toHaveAttribute('aria-valuetext', '750 ml of 2,000 ml')
    expect(await screen.findByText('7 h 30 min · quality 4 of 5')).toBeInTheDocument()
    expect(screen.getByText('Sun after rain')).toBeInTheDocument()
    expect(screen.getByRole('note', { name: /Reflection, coping activities and learning sessions/ })).toBeInTheDocument()
  })

  it('adds a glass with an idempotency key', async () => {
    const calls = capture('post', '/water-entries', () => HttpResponse.json(contractExample('/api/v1/water-entries', 'post', '201'), { status: 201 }))
    const user = userEvent.setup()
    renderRoute('/self-care')
    await user.click(await screen.findByRole('button', { name: 'Add a glass' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ amount_ml: 250 })
    expect(calls[0].headers.get('Idempotency-Key')).toMatch(/^act-/)
  })

  it('logs a mood with keyboard selection and tags, and requires a choice', async () => {
    const calls = capture('post', '/mood-checkins', () =>
      HttpResponse.json({ data: (contractExample('/api/v1/mood-checkins', 'get', '200') as { data: unknown[] }).data[0] }, { status: 201 }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    await user.click(await screen.findByRole('button', { name: 'Log how you feel' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Save mood' }))
    expect(within(dialog).getByText('Choose how you feel.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)

    const okay = within(dialog).getByRole('radio', { name: 'Okay' })
    okay.focus()
    await user.keyboard('{ArrowRight}')
    expect(within(dialog).getByRole('radio', { name: 'Good' })).toHaveAttribute('aria-checked', 'true')
    await user.click(await within(dialog).findByRole('button', { name: 'Calm' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save mood' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ mood: 4, note: null, tags: [{ code: 'calm' }] })
  })

  it('offers both versions on an edit conflict and resends on top of the saved version', async () => {
    const saved = { ...(contractExample('/api/v1/mood-checkins', 'get', '200') as { data: Record<string, unknown>[] }).data[0], mood: 5, label: 'Great', version: 2 }
    let attempt = 0
    const calls = capture('patch', '/mood-checkins/:id', () => {
      attempt += 1
      return attempt === 1
        ? HttpResponse.json({ error: { code: 'version_conflict', message: 'This changed on another device. Choose which version to keep.', current: saved } }, { status: 409 })
        : HttpResponse.json({ data: { ...saved, mood: 2, label: 'Meh', version: 3 } })
    })
    const user = userEvent.setup()
    renderRoute('/self-care')
    await user.click(await screen.findByRole('button', { name: 'Edit check-in: Okay' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: 'Meh' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save mood' }))

    const conflict = await screen.findByRole('alertdialog', { name: 'This changed on another device' })
    expect(within(conflict).getByText('Meh')).toBeInTheDocument()
    expect(within(conflict).getByText('Great')).toBeInTheDocument()
    await user.click(within(conflict).getByRole('button', { name: 'Keep mine' }))
    await waitFor(() => expect(calls).toHaveLength(2))
    expect(calls[0].body).toMatchObject({ mood: 2, version: 1 })
    expect(calls[1].body).toMatchObject({ mood: 2, version: 2 })
  })

  it('converts sleep times in the profile time zone and shows the overlap error on the field', async () => {
    const calls = capture('post', '/sleep-logs', () =>
      HttpResponse.json(
        { error: { code: 'sleep_overlap', message: 'This overlaps sleep you already logged. Change the times or edit that entry.', fields: { bed_at: ['This overlaps sleep you already logged. Change the times or edit that entry.'] } } },
        { status: 422 },
      ),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    await user.click(await screen.findByRole('button', { name: 'Log sleep' }))
    const dialog = await screen.findByRole('dialog')
    const [bedDate, wakeDate] = within(dialog).getAllByLabelText('Date')
    const [bedTime, wakeTime] = within(dialog).getAllByLabelText('Time')
    await user.clear(bedDate)
    await user.type(bedDate, '2026-12-01')
    await user.clear(bedTime)
    await user.type(bedTime, '23:30')
    await user.clear(wakeDate)
    await user.type(wakeDate, '2026-12-02')
    await user.clear(wakeTime)
    await user.type(wakeTime, '07:00')
    expect(within(dialog).getByText('Duration: 7 h 30 min')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Save sleep' }))

    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toMatchObject({ bed_at: '2026-12-01T15:30:00Z', wake_at: '2026-12-01T23:00:00Z', quality: 3 })
    expect(await within(dialog).findByText('This overlaps sleep you already logged. Change the times or edit that entry.')).toBeInTheDocument()
  })

  it('saves gratitude with an optional link to today\'s mood', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date())
    const moods = contractExample('/api/v1/mood-checkins', 'get', '200') as { data: Record<string, unknown>[] }
    moods.data[0] = { ...moods.data[0], local_date: today }
    server.use(http.get('*/api/v1/mood-checkins', () => HttpResponse.json(moods)))
    const calls = capture('post', '/gratitude-entries', () =>
      HttpResponse.json({ data: (contractExample('/api/v1/gratitude-entries', 'get', '200') as { data: unknown[] }).data[0] }, { status: 201 }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    await user.click(await screen.findByRole('button', { name: 'Add gratitude' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Gratitude item 1'), 'Tea with Teo')
    await user.click(await within(dialog).findByRole('checkbox'))
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ items: ['Tea with Teo'], mood_checkin_id: moods.data[0].id })
  })

  it('asks before deleting and then deletes', async () => {
    let deleted = ''
    server.use(
      http.delete('*/api/v1/sleep-logs/:id', ({ params }) => {
        deleted = String(params.id)
        return new HttpResponse(null, { status: 204 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    await user.click(await screen.findByRole('button', { name: 'Delete sleep entry' }))
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this sleep entry?' })
    expect(deleted).toBe('')
    await user.click(within(confirm).getByRole('button', { name: 'Delete sleep entry' }))
    await waitFor(() => expect(deleted).toMatch(/^0193a0e2/))
  })

  it('logs an activity with type, duration, distance in the member units and intensity', async () => {
    const calls = capture('post', '/activities', () =>
      HttpResponse.json({ data: (contractExample('/api/v1/activities', 'get', '200') as { data: unknown[] }).data[0] }, { status: 201 }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    expect(await screen.findByText(/^Walk · 30 min · 2.4 km$/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Log activity' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Save activity' }))
    expect(within(dialog).getByText('Choose an activity type.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)

    await user.click(await within(dialog).findByRole('button', { name: 'Yoga' }))
    const date = within(dialog).getByLabelText('Date')
    await user.clear(date)
    await user.type(date, '2026-12-01')
    const time = within(dialog).getByLabelText('Time')
    await user.clear(time)
    await user.type(time, '18:00')
    const minutes = within(dialog).getByLabelText('Minutes')
    await user.clear(minutes)
    await user.type(minutes, '45')
    await user.type(within(dialog).getByLabelText('Distance in km (optional)'), '2.5')
    await user.click(within(dialog).getByRole('radio', { name: 'high' }))
    await user.click(within(dialog).getByRole('button', { name: 'Save activity' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({
      type_code: 'yoga', custom_type_id: null, started_at: '2026-12-01T10:00:00Z', duration_minutes: 45, distance_m: 2500, intensity: 'high', note: null,
    })
  })

  it('saves a meal note at the profile-zone time and requires a description', async () => {
    const calls = capture('post', '/meals', () =>
      HttpResponse.json({ data: (contractExample('/api/v1/meals', 'get', '200') as { data: unknown[] }).data[0] }, { status: 201 }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    expect(await screen.findByText('Lunch · Rice and vegetables')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add meal note' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Save meal note' }))
    expect(within(dialog).getByText('Describe what you ate.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: 'Dinner' }))
    const date = within(dialog).getByLabelText('Date')
    await user.clear(date)
    await user.type(date, '2026-12-01')
    const time = within(dialog).getByLabelText('Time')
    await user.clear(time)
    await user.type(time, '19:30')
    await user.type(within(dialog).getByLabelText('What did you eat?'), 'Soup and bread')
    await user.click(within(dialog).getByRole('button', { name: 'Save meal note' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ meal_type: 'dinner', eaten_at: '2026-12-01T11:30:00Z', description: 'Soup and bread' })
  })

  it('starts a focus session, shows the server clock and stops it', async () => {
    const running = {
      ...(contractExample('/api/v1/focus-sessions/current', 'get', '200') as { data: Record<string, unknown> }).data,
      elapsed_seconds: 420,
    }
    let current: unknown = null
    const starts = capture('post', '/focus-sessions', () => {
      current = running
      return HttpResponse.json({ data: running }, { status: 201 })
    })
    let stopped = false
    server.use(
      http.get('*/api/v1/focus-sessions/current', () => HttpResponse.json({ data: current })),
      http.post('*/api/v1/focus-sessions/:id/stop', () => {
        stopped = true
        current = null
        return HttpResponse.json({ data: { ...running, state: 'ended', ended_at: '2026-12-01T02:30:00Z' } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    const focus = await screen.findByRole('region', { name: 'Focus' })
    expect(await within(focus).findByText('Write report')).toBeInTheDocument()
    await user.click(within(focus).getByRole('radio', { name: '50 min' }))
    await user.click(within(focus).getByRole('button', { name: 'Start focus' }))
    await waitFor(() => expect(starts).toHaveLength(1))
    expect(starts[0].body).toEqual({ label: null, planned_minutes: 50 })
    expect(await within(focus).findByRole('timer')).toHaveTextContent(/^07:\d\d$/)
    await user.click(within(focus).getByRole('button', { name: 'Stop and save' }))
    await waitFor(() => expect(stopped).toBe(true))
    expect(await within(focus).findByRole('button', { name: 'Start focus' })).toBeInTheDocument()
  })

  it('checks a routine step for today and shows the completion from the server (US-024 AC1)', async () => {
    const routine = (contractExample('/api/v1/care-routines', 'get', '200') as { data: Record<string, unknown>[] }).data[0] as {
      id: string
      steps: { id: string; name: string; checked: boolean }[]
    }
    const after = { ...routine, steps: routine.steps.map((s) => ({ ...s, checked: true })), completion: { checked: 4, total: 4, percent: 100 } }
    const checks: string[] = []
    let stored: unknown = routine
    server.use(
      http.get('*/api/v1/care-routines', () => HttpResponse.json({ data: [stored] })),
      http.put('*/api/v1/care-routine-steps/:id/checks/:date', ({ params }) => {
        checks.push(`${params.id as string}@${params.date as string}`)
        stored = after
        return HttpResponse.json({ data: after })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    const region = await screen.findByRole('region', { name: 'Routines' })
    expect(await within(region).findByRole('progressbar', { name: 'Evening skincare today' })).toHaveAttribute('aria-valuetext', '3 of 4 steps, 75%')
    await user.click(within(region).getByRole('checkbox', { name: 'Moisturise' }))
    await waitFor(() => expect(checks).toHaveLength(1))
    expect(checks[0]).toMatch(new RegExp(`^${routine.steps[3].id}@\\d{4}-\\d{2}-\\d{2}$`))
    expect(await within(region).findByRole('progressbar', { name: 'Evening skincare today' })).toHaveAttribute('aria-valuetext', '4 of 4 steps, 100%')
  })

  it('creates a routine with ordered steps and requires a name and a step', async () => {
    const calls = capture('post', '/care-routines', () =>
      HttpResponse.json({ data: (contractExample('/api/v1/care-routines', 'get', '200') as { data: unknown[] }).data[0] }, { status: 201 }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    const region = await screen.findByRole('region', { name: 'Routines' })
    await user.click(await within(region).findByRole('button', { name: 'New routine' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Save routine' }))
    expect(within(dialog).getByText('Give the routine a name.')).toBeInTheDocument()
    expect(within(dialog).getByText('Add at least one step.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)

    await user.type(within(dialog).getByLabelText('Name'), 'Morning hygiene')
    await user.click(within(dialog).getByRole('radio', { name: 'Morning' }))
    await user.click(within(dialog).getByRole('button', { name: 'Saturday' }))
    await user.click(within(dialog).getByRole('button', { name: 'Sunday' }))
    await user.type(within(dialog).getByLabelText('Step 1'), 'Brush teeth')
    await user.type(within(dialog).getByLabelText('Step 2'), 'Shower')
    await user.click(within(dialog).getByRole('button', { name: 'Save routine' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ name: 'Morning hygiene', time_of_day: 'morning', weekdays: [1, 2, 3, 4, 5], steps: ['Brush teeth', 'Shower'] })
  })

  it('sets a routine reminder time from the manage dialog', async () => {
    const routine = (contractExample('/api/v1/care-routines', 'get', '200') as { data: Record<string, unknown>[] }).data[0]
    const calls: unknown[] = []
    server.use(
      http.put('*/api/v1/care-routines/:id/reminders', async ({ request }) => {
        const body = (await request.json()) as { times: string[] }
        calls.push(body)
        return HttpResponse.json({ data: { ...routine, reminder_times: body.times } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/self-care')
    const region = await screen.findByRole('region', { name: 'Routines' })
    expect(await within(region).findByText(/^Reminders at /)).toBeInTheDocument()
    await user.click(within(region).getByRole('button', { name: 'Manage Evening skincare' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Add reminder' }))
    const second = within(dialog).getByLabelText('Reminder 2')
    await user.clear(second)
    await user.type(second, '07:15')
    await user.click(within(dialog).getByRole('button', { name: 'Save reminders' }))
    await waitFor(() => expect(calls).toEqual([{ times: ['21:00', '07:15'] }]))
  })

  it('has no detectable accessibility violations', async () => {
    const { container } = renderRoute('/self-care')
    await screen.findByText('Sun after rain')
    expect(await axeViolations(container)).toEqual([])
  })
})
