import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/services/api-client'
import { OfflineBanner } from './chrome'
import { FormField } from './form-field'
import { EmptyState, ErrorState, LoadingState, UnavailableNotice } from './states'
import { axeViolations } from '@/test/render'

describe('state components', () => {
  it('LoadingState announces politely', () => {
    render(<LoadingState label="Loading habits" />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading habits…')
  })

  it('ErrorState shows the API message and retries', async () => {
    const retry = vi.fn()
    render(<ErrorState error={new ApiError({ status: 0, code: 'network_error', message: "Can't reach Life OS." })} onRetry={retry} />)
    expect(screen.getByRole('alert')).toHaveTextContent("Can't reach Life OS.")
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('ErrorState hides internal details of unknown errors', () => {
    render(<ErrorState error={new Error('SQLSTATE[23505] leaked detail')} />)
    expect(screen.getByRole('alert')).not.toHaveTextContent('SQLSTATE')
  })

  it('EmptyState and UnavailableNotice are readable and labelled', async () => {
    const { container } = render(
      <>
        <EmptyState title="No expenses this month" description="Add your first expense." />
        <UnavailableNotice title="Meals" description="Coming later." />
      </>,
    )
    expect(screen.getByText('No expenses this month')).toBeInTheDocument()
    expect(screen.getByRole('note', { name: 'Meals: not available yet' })).toBeInTheDocument()
    expect(await axeViolations(container)).toEqual([])
  })
})

describe('FormField', () => {
  it('connects label, hint and error to the control', () => {
    render(
      <FormField label="Amount" hint="In your currency." error="Enter an amount greater than 0, like 12.50.">
        <Input />
      </FormField>,
    )
    const input = screen.getByLabelText('Amount')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('In your currency. Enter an amount greater than 0, like 12.50.')
  })
})

describe('OfflineBanner', () => {
  it('appears when the browser goes offline and disappears when back online', () => {
    const spy = vi.spyOn(navigator, 'onLine', 'get')
    spy.mockReturnValue(true)
    render(<OfflineBanner />)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    spy.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toHaveTextContent("You're offline. Changes can't be saved until you reconnect.")

    spy.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    spy.mockRestore()
  })
})
