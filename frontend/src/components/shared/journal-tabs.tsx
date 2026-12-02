import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

/**
 * The parts of Journal (docs/ux/01-navigation-and-journeys.md §2.1): Entries, Notes (R2), Growth (R3).
 * Shared because the journal and personal-development modules both render it.
 */
const JOURNAL_PARTS = [
  { to: '/journal', label: 'Entries', end: true },
  { to: '/journal/notes', label: 'Notes', end: false },
  { to: '/journal/growth', label: 'Growth', end: false },
] as const

export function JournalTabs({ className }: { className?: string }) {
  return (
    <nav aria-label="Journal" className={cn('mb-5 -mx-1 overflow-x-auto px-1', className)}>
      <ul className="inline-flex gap-1 rounded-xl bg-muted p-1">
        {JOURNAL_PARTS.map((p) => (
          <li key={p.to}>
            <NavLink
              to={p.to}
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
