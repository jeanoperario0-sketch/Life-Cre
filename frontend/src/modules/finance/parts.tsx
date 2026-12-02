import { NavLink, useSearchParams } from 'react-router'
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMember } from '@/app/guards'
import { cn } from '@/lib/utils'
import type { BudgetStatus } from './api'
import { isMonth, money, monthLabel, shiftMonth } from './money'

/** The parts of Money (docs/ux/01-navigation-and-journeys.md: /money, /money/income, /money/budgets, /money/savings). */
const PARTS = [
  { to: '/money', label: 'Spending', end: true },
  { to: '/money/income', label: 'Income', end: false },
  { to: '/money/budgets', label: 'Budgets', end: false },
  { to: '/money/savings', label: 'Savings', end: false },
] as const

export function MoneyTabs() {
  const [params] = useSearchParams()
  const month = params.get('month')
  return (
    <nav aria-label="Money" className="mb-5 -mx-1 overflow-x-auto px-1">
      <ul className="inline-flex gap-1 rounded-xl bg-muted p-1">
        {PARTS.map((p) => (
          <li key={p.to}>
            <NavLink
              to={isMonth(month) && p.to !== '/money/savings' ? `${p.to}?month=${month}` : p.to}
              end={p.end}
              className={({ isActive }) =>
                cn(
                  'inline-flex min-h-9 items-center rounded-lg px-3.5 text-sm font-bold text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none',
                  isActive && 'bg-card text-foreground shadow-raised',
                )
              }
            >
              {p.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}

export function MonthSwitcher({ month, now, onChange }: { month: string; now: string; onChange: (m: string) => void }) {
  const me = useMember()
  return (
    <div className="mb-5 flex items-center gap-1">
      <Button variant="ghost" size="icon-sm" aria-label={`Previous month, ${monthLabel(shiftMonth(month, -1), me.locale)}`} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft aria-hidden />
      </Button>
      <p aria-live="polite" className="min-w-40 text-center font-heading text-lg font-bold">
        {monthLabel(month, me.locale)}
      </p>
      <Button variant="ghost" size="icon-sm" aria-label={`Next month, ${monthLabel(shiftMonth(month, 1), me.locale)}`} disabled={month >= now} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight aria-hidden />
      </Button>
    </div>
  )
}

/** "of ₱300.00 · ₱60.00 left" or "⚠ ₱20.00 over" (wireframe §6.4): icon and words, never colour alone. */
export function BudgetLine({ budget, className }: { budget: BudgetStatus; className?: string }) {
  const me = useMember()
  if (budget.state === 'over') {
    return (
      <p className={cn('inline-flex items-center gap-1 text-sm font-bold text-destructive', className)}>
        <AlertTriangle aria-hidden className="size-4" />
        <span className="tabular">{money(me, budget.over_minor)}</span> over · budget <span className="tabular">{money(me, budget.amount_minor)}</span>
      </p>
    )
  }
  return (
    <p className={cn('text-sm text-muted-foreground', className)}>
      of <span className="tabular">{money(me, budget.amount_minor)}</span> · {budget.state === 'reached' ? 'nothing left' : <><span className="tabular">{money(me, budget.remaining_minor)}</span> left</>}
    </p>
  )
}

/**
 * Share bar with its percentage printed beside it (wireframe §6.1). With a budget, the bar measures spent
 * against the budget instead: a notch marks the limit and the part past it turns to the error colour.
 */
export function Bar({ label, percent, over = false }: { label: string; percent: number; over?: boolean }) {
  const shown = Math.min(percent, 100)
  return (
    <div className="flex items-center gap-3">
      <div role="img" aria-label={label} className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-track">
        <div className={cn('h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500', over ? 'bg-destructive' : 'bg-night')} style={{ width: `${shown}%` }} />
      </div>
      <span aria-hidden className="tabular w-12 text-right text-sm text-muted-foreground">
        {percent}%
      </span>
    </div>
  )
}

export function BudgetMeter({ budget, name }: { budget: BudgetStatus; name: string }) {
  const spentShare = budget.percent_spent ?? 0
  // When over, scale so the budget sits at its notch and the overrun shows past it.
  const notch = budget.state === 'over' ? Math.max(40, Math.floor((budget.amount_minor * 100) / budget.spent_minor)) : 100
  const fill = budget.state === 'over' ? 100 : Math.min(spentShare, 100)
  return (
    <div className="flex items-center gap-3">
      <div role="img" aria-label={`${name}: ${spentShare}% of budget spent`} className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-track">
        {budget.state === 'over' ? (
          <>
            <div className="absolute inset-y-0 left-0 bg-night" style={{ width: `${notch}%` }} />
            <div className="absolute inset-y-0 right-0 bg-destructive" style={{ width: `${100 - notch}%` }} />
            <div aria-hidden className="absolute inset-y-0 w-0.5 bg-foreground" style={{ left: `calc(${notch}% - 1px)` }} />
          </>
        ) : (
          <div className="h-full rounded-full bg-night motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${fill}%` }} />
        )}
      </div>
      <span aria-hidden className="tabular w-12 text-right text-sm text-muted-foreground">
        {spentShare}%
      </span>
    </div>
  )
}

export function NotAdvice() {
  return <p className="mt-10 max-w-prose text-sm text-muted-foreground">Money is for keeping your own records and budgets. It doesn&apos;t connect to banks, move money or give financial advice.</p>
}
