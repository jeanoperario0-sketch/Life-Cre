import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axeViolations, renderRoute } from '@/test/render'
import { contractExample } from '@/test/contract'
import { server } from '@/test/server'
import { todayIn } from '@/lib/zoned-time'

const FOOD = '0193a0e2-0000-7000-8000-000000002001'
const TRANSPORT = '0193a0e2-0000-7000-8000-000000002002'

function record() {
  const calls: { path: string; method: string; body: unknown }[] = []
  const push = async (request: Request) => {
    const text = await request.text()
    calls.push({ path: new URL(request.url).pathname, method: request.method, body: text ? JSON.parse(text) : null })
  }
  return { calls, push }
}

function meWith(changes: Record<string, unknown>) {
  const me = contractExample('/api/v1/me', 'get', '200') as { data: Record<string, unknown> }
  server.use(http.get('*/api/v1/me', () => HttpResponse.json({ data: { ...me.data, ...changes } })))
}

describe('Money month view (wireframe §6.1, US-102)', () => {
  it('shows the month total, each category with its share printed, the budget and recent records', async () => {
    const { container } = renderRoute('/money')
    expect(await screen.findByText('₱128.30')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Spent this month' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Food: 64% of the month' })).toBeInTheDocument()
    expect(screen.getByText('64%')).toBeInTheDocument()
    expect(screen.getByText('₱83.30')).toBeInTheDocument()
    // Overall budget: of ₱300.00 · ₱171.70 left
    expect(screen.getByText(/left$/).textContent).toBe('of ₱300.00 · ₱171.70 left')
    expect(await screen.findByRole('button', { name: /^Edit.*Lunch.*₱12\.50/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Spending' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByText(/doesn't connect to banks, move money or give financial advice/)).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })

  it('says so when a month has no expenses', async () => {
    server.use(
      http.get('*/api/v1/finance/summary', () => {
        const example = contractExample('/api/v1/finance/summary', 'get', '200') as { data: Record<string, unknown> }
        return HttpResponse.json({ data: { ...example.data, spending: { total_minor: 0, count: 0, categories: [] }, budgets: [] } })
      }),
      http.get('*/api/v1/expenses', () => HttpResponse.json({ data: [], meta: { next_cursor: null, per_page: 25 } })),
    )
    renderRoute('/money')
    expect(await screen.findByText('No expenses this month.')).toBeInTheDocument()
    expect(screen.getByText('₱0.00')).toBeInTheDocument()
  })

  it('moves between months and never past the current one', async () => {
    const user = userEvent.setup()
    const months: string[] = []
    server.use(
      http.get('*/api/v1/finance/summary', ({ request }) => {
        months.push(new URL(request.url).searchParams.get('month')!)
        return HttpResponse.json(contractExample('/api/v1/finance/summary', 'get', '200'))
      }),
    )
    renderRoute('/money')
    const now = todayIn('Asia/Manila').slice(0, 7)
    expect(await screen.findByRole('button', { name: /^Next month/ })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /^Previous month/ }))
    await waitFor(() => expect(months.at(-1)).not.toBe(now))
    expect(months[0]).toBe(now)
  })
})

describe('Add expense (wireframe §6.2, US-100)', () => {
  it('sends the amount as an exact decimal string with the chosen category and today', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/expenses', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: (contractExample('/api/v1/expenses', 'get', '200') as { data: unknown[] }).data[0] }, { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/money')
    await user.click(await screen.findByRole('button', { name: 'Add expense' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' })
    const amount = within(dialog).getByRole('textbox', { name: 'Amount' })
    expect(amount).toHaveAttribute('inputmode', 'decimal')
    await user.type(amount, '12.505')
    await user.click(await within(dialog).findByRole('radio', { name: 'Transport' }))
    await user.click(within(dialog).getByRole('button', { name: 'Add expense' }))
    // Refused before sending, never rounded.
    expect(await within(dialog).findByText('PHP has 2 decimal places. Enter an amount like 12.50.')).toBeInTheDocument()
    expect(calls).toHaveLength(0)

    await user.clear(amount)
    await user.type(amount, '12.5')
    await user.type(within(dialog).getByRole('textbox', { name: 'Note (optional)' }), 'Jeepney')
    await user.click(within(dialog).getByRole('button', { name: 'Add expense' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0].body).toEqual({ category_id: TRANSPORT, amount: '12.5', local_date: todayIn('Asia/Manila'), note: 'Jeepney' })
    expect(await screen.findByText('Expense added')).toBeInTheDocument()
  })

  it('uses whole amounts for a currency without decimals (JPY)', async () => {
    meWith({ currency: 'JPY', currency_minor_unit: 0 })
    const user = userEvent.setup()
    renderRoute('/money')
    await user.click(await screen.findByRole('button', { name: 'Add expense' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' })
    const amount = within(dialog).getByRole('textbox', { name: 'Amount' })
    expect(amount).toHaveAttribute('inputmode', 'numeric')
    expect(amount).toHaveAttribute('placeholder', '1250')
    await user.type(amount, '12.5')
    await user.click(within(dialog).getByRole('button', { name: 'Add expense' }))
    expect(await within(dialog).findByText('JPY has no decimal places. Enter a whole amount, like 1250.')).toBeInTheDocument()
  })

  it('shows the server message on the field when the server refuses', async () => {
    server.use(http.post('*/api/v1/expenses', () => HttpResponse.json(contractExample('/api/v1/expenses', 'post', '422'), { status: 422 })))
    const user = userEvent.setup()
    renderRoute('/money')
    await user.click(await screen.findByRole('button', { name: 'Add expense' }))
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Amount' }), '3')
    await user.click(within(dialog).getByRole('button', { name: 'Add expense' }))
    expect(await within(dialog).findByText('PHP has 2 decimal places. Enter an amount like 12.50.')).toBeInTheDocument()
  })
})

describe('Categories (wireframe §6.3, US-101)', () => {
  it('moves the records to the chosen category and then deletes', async () => {
    const { calls, push } = record()
    server.use(
      http.delete('*/api/v1/finance-categories/:id', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { moved: 2 } })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/money/categories')
    await user.click(await screen.findByRole('button', { name: 'Delete Food' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete Food?' })
    expect(within(dialog).getByRole('combobox', { name: 'Move 2 expenses to' })).toHaveValue(TRANSPORT)
    await user.click(within(dialog).getByRole('button', { name: 'Move and delete' }))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({ path: `/api/v1/finance-categories/${FOOD}`, method: 'DELETE', body: { replacement_id: TRANSPORT } })
    expect(await axeViolations(container)).toEqual([])
  })

  it('asks for the password before deleting all money records', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/finance/erase', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: { deleted: {} } })
      }),
    )
    const user = userEvent.setup()
    renderRoute('/money/categories')
    await user.click(await screen.findByRole('button', { name: 'Delete all money records' }))
    const dialog = await screen.findByRole('dialog', { name: 'Delete all money records?' })
    expect(within(dialog).getByRole('button', { name: 'Delete everything' })).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Current password'), 'secret-pass')
    await user.click(within(dialog).getByRole('button', { name: 'Delete everything' }))
    await waitFor(() => expect(calls[0]?.body).toEqual({ current_password: 'secret-pass' }))
  })
})

describe('Budgets (US-104)', () => {
  it('shows an over budget with an icon and words, not colour alone, and sets a category budget', async () => {
    const { calls, push } = record()
    server.use(
      http.put('*/api/v1/budgets', async ({ request }) => {
        await push(request)
        return HttpResponse.json({ data: (contractExample('/api/v1/budgets', 'get', '200') as { data: unknown[] }).data[0] })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/money/budgets')
    expect((await screen.findByText(/over · budget/)).textContent).toBe('₱20.00 over · budget ₱300.00')
    expect(screen.getByRole('img', { name: 'Overall: 106% of budget spent' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Set budget for Food' }))
    const dialog = await screen.findByRole('dialog', { name: 'Budget: Food' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Monthly budget' }), '150')
    await user.click(within(dialog).getByRole('button', { name: 'Save budget' }))
    await waitFor(() => expect(calls[0]?.body).toEqual({ category_id: FOOD, amount: '150' }))
    expect(await axeViolations(container)).toEqual([])
  })
})

describe('Savings (US-105)', () => {
  it('shows progress as words beside the bar and adds a contribution', async () => {
    const { calls, push } = record()
    server.use(
      http.post('*/api/v1/savings-goals/:id/contributions', async ({ request }) => {
        await push(request)
        return HttpResponse.json(contractExample('/api/v1/savings-goals/{id}', 'get', '200'), { status: 201 })
      }),
    )
    const user = userEvent.setup()
    const { container } = renderRoute('/money/savings')
    const bar = await screen.findByRole('progressbar', { name: 'Emergency fund progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '25')
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === '25% · ₱250.00 of ₱1,000.00')).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Open Emergency fund' }))
    const dialog = await screen.findByRole('dialog', { name: 'Emergency fund' })
    expect(await within(dialog).findByText('Bonus')).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: 'Add a contribution' }), '100.00')
    await user.click(within(dialog).getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(calls[0]?.body).toEqual({ amount: '100.00', local_date: todayIn('Asia/Manila'), note: null }))
  })
})
