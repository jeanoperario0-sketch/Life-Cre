import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

/**
 * The four parts of Plan (docs/ux/01-navigation-and-journeys.md §2.1, UX-D4): Habits, Goals, Day, Calendar.
 * Shared because the habits, goals and planner modules each render it above their page.
 */
const PLAN_PARTS = [
  { to: '/habits', label: 'Habits' },
  { to: '/plan/goals', label: 'Goals' },
  { to: '/plan/day', label: 'Day' },
  { to: '/plan/calendar', label: 'Calendar' },
] as const

export function PlanTabs({ className }: { className?: string }) {
  return (
    <nav aria-label="Plan" className={cn('mb-5 -mx-1 overflow-x-auto px-1', className)}>
      <ul className="inline-flex gap-1 rounded-xl bg-muted p-1">
        {PLAN_PARTS.map((p) => (
          <li key={p.to}>
            <NavLink
              to={p.to}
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
