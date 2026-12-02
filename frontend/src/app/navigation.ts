import { BookOpen, CalendarCheck, ChartLine, Heart, Sun, Wallet, type LucideIcon } from 'lucide-react'
import type { ModuleKey } from '@/modules/auth/api'

/** Primary navigation (docs/ux/01-navigation-and-journeys.md §2.1). Order is fixed on every size. R2: "Habits" becomes "Plan" (UX-D4); Insights is sixth (§2.1). */
export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Area that can be hidden in settings (FR-CORE-011). Today is always shown. */
  module?: ModuleKey
  /** Other path prefixes that belong to this item. */
  also?: string[]
  /** Not in the phone bottom bar (UX-D2 option a): reached from the Today "Your week" card and the account menu. */
  wideOnly?: boolean
}

export const PRIMARY_NAV: NavItem[] = [
  { to: '/today', label: 'Today', icon: Sun },
  { to: '/self-care', label: 'Self-care', icon: Heart, module: 'self_care' },
  { to: '/plan', label: 'Plan', icon: CalendarCheck, module: 'habits', also: ['/habits'] },
  { to: '/journal', label: 'Journal', icon: BookOpen, module: 'journal' },
  { to: '/money', label: 'Money', icon: Wallet, module: 'money' },
  { to: '/insights', label: 'Insights', icon: ChartLine, wideOnly: true },
]

export function visibleNav(visibleModules: readonly ModuleKey[]): NavItem[] {
  return PRIMARY_NAV.filter((item) => !item.module || visibleModules.includes(item.module))
}
